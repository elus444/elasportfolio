import express from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { buildSystemPrompt } from '../services/prompt.js';
import { answerFromKnowledge, streamText } from '../services/fallback-responder.js';
import {
  createPortfolioTools,
  createToolDefinitions,
  runPortfolioTool,
} from '../services/tools.js';
import { hasProviderCredentials } from '../config.js';
import { createRequestId, fingerprint } from '../logger.js';

function createBodySchema(settings) {
  const messageSchema = z
    .object({
      role: z.enum(['user', 'assistant']),
      content: z.string().min(1).max(settings.maxMessageLength),
    })
    .strict();
  return z
    .object({
      messages: z.array(messageSchema).min(1).max(settings.maxConversationLength),
      sessionId: z
        .string()
        .min(8)
        .max(64)
        .regex(/^[a-zA-Z0-9_-]+$/),
    })
    .strict()
    .superRefine((value, context) => {
      const total = value.messages.reduce((length, message) => length + message.content.length, 0);
      if (total > 12000)
        context.addIssue({ code: z.ZodIssueCode.custom, message: 'Conversation is too long.' });
    });
}

// Control characters are removed before text enters the prompt; output is still rendered as text.
// eslint-disable-next-line no-control-regex
const CONTROL_CHARACTERS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

function cleanMessages(messages) {
  return messages
    .map((message) => ({
      role: message.role,
      content: message.content.replace(CONTROL_CHARACTERS, '').trim(),
    }))
    .filter((message) => message.content.length > 0)
    .slice(-8);
}

function sendEvent(response, event, payload) {
  if (response.writableEnded || response.destroyed) return;
  response.write('event: ' + event + '\n');
  response.write('data: ' + JSON.stringify(payload) + '\n\n');
}

function createSessionLimiter({ limit, windowMs, now = Date.now }) {
  const sessions = new Map();
  return (req, res, next) => {
    const sessionId = req.validatedChat?.sessionId;
    if (!sessionId) return next();
    const time = now();
    const entry = sessions.get(sessionId);
    if (!entry || entry.resetAt <= time) {
      sessions.set(sessionId, { count: 1, resetAt: time + windowMs });
      return next();
    }
    if (entry.count >= limit) {
      const retryAfterSeconds = Math.max(1, Math.ceil((entry.resetAt - time) / 1000));
      res.set('Retry-After', String(retryAfterSeconds));
      return res.status(429).json({ error: 'rate_limited', retryAfterSeconds });
    }
    entry.count += 1;
    if (sessions.size > 10000) {
      for (const [id, value] of sessions) if (value.resetAt <= time) sessions.delete(id);
    }
    next();
  };
}

function validateChat(settings) {
  const schema = createBodySchema(settings);
  return (req, res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      return res.status(400).json({
        error: 'invalid_request',
        message: 'Please send a valid message and conversation session.',
      });
    }
    const messages = cleanMessages(result.data.messages);
    if (!messages.length || messages.at(-1).role !== 'user') {
      return res.status(400).json({
        error: 'invalid_request',
        message: 'Your latest message must be a non-empty user message.',
      });
    }
    req.validatedChat = { sessionId: result.data.sessionId, messages };
    next();
  };
}

function createIpLimiter({ limit, windowMs }) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler(req, res) {
      const retryAfterSeconds = Number(res.getHeader('Retry-After')) || Math.ceil(windowMs / 1000);
      res.status(429).json({ error: 'rate_limited', retryAfterSeconds });
    },
  });
}

async function useFallback({ response, profile, facts, messages, signal, replaced = false }) {
  const result = answerFromKnowledge({ messages, profile, facts });
  if (replaced) sendEvent(response, 'replace', { text: '' });
  result.cards.forEach((card) => sendEvent(response, 'card', card));
  await streamText(result.text, (text) => sendEvent(response, 'token', { text }), signal);
  return result;
}

async function runProviderTurn({
  provider,
  instructions,
  input,
  definitions,
  tools,
  response,
  signal,
  logger,
  requestId,
}) {
  let promptItems = input;
  let textSoFar = '';
  const maxToolRounds = 2;

  for (let round = 0; round <= maxToolRounds; round += 1) {
    let completion = null;
    for await (const event of provider.stream({
      input: promptItems,
      instructions,
      tools: definitions,
      signal,
    })) {
      if (event.type === 'token') {
        textSoFar += event.text;
        sendEvent(response, 'token', { text: event.text });
      }
      if (event.type === 'completed') completion = event.response;
    }

    const truncated =
      completion?.status === 'incomplete' &&
      completion.incomplete_details?.reason === 'max_output_tokens' &&
      textSoFar.trim().length > 0;
    if (!truncated && (!completion || completion.status !== 'completed')) {
      throw new Error('provider_incomplete');
    }
    const calls = (completion.output || []).filter((item) => item.type === 'function_call');
    if (calls.length === 0) return { text: textSoFar, usedTools: round > 0 };

    if (round === maxToolRounds) throw new Error('provider_tool_limit');
    promptItems = promptItems.concat(completion.output);
    for (const call of calls) {
      const result = runPortfolioTool(tools, call.name, call.arguments);
      if (result && ['contact', 'projects', 'project'].includes(result.type)) {
        if (result.type === 'projects') {
          result.projects.forEach((project) =>
            sendEvent(response, 'card', { type: 'project', project }),
          );
        } else {
          sendEvent(response, 'card', result);
        }
      }
      promptItems.push({
        type: 'function_call_output',
        call_id: call.call_id,
        output: JSON.stringify(result),
      });
    }
  }

  logger.warn('assistant_tool_limit', { requestId });
  return { text: textSoFar, usedTools: true };
}

export function createChatRouter({ knowledge, provider, settings, logger, limits = {} }) {
  const router = express.Router();
  const ipLimit = limits.ipLimit ?? settings.ipLimit;
  const sessionLimit = limits.sessionLimit ?? settings.sessionLimit;
  const windowMs = limits.windowMs ?? settings.rateWindowMs;
  router.post(
    '/chat',
    createIpLimiter({ limit: ipLimit, windowMs }),
    validateChat(settings),
    createSessionLimiter({ limit: sessionLimit, windowMs }),
    async (req, res, next) => {
      const requestId = createRequestId();
      const started = Date.now();
      const { profile, facts, narrative } = knowledge;
      const messages = req.validatedChat.messages;
      const sessionFingerprint = fingerprint(req.validatedChat.sessionId);
      const controller = new AbortController();
      const timeout = setTimeout(
        () => controller.abort(new Error('timeout')),
        settings.aiTimeoutMs,
      );
      res.on('close', () => {
        if (!res.writableEnded) controller.abort(new Error('client disconnected'));
      });

      res.status(200);
      res.set({
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      });
      res.flushHeaders?.();
      sendEvent(res, 'status', { status: 'thinking' });

      try {
        const prompt = buildSystemPrompt({ profile, facts, narrative });
        if (!provider || !hasProviderCredentials(settings)) {
          await useFallback({ response: res, profile, facts, messages, signal: controller.signal });
          sendEvent(res, 'done', { mode: 'fallback' });
          logger.info('chat_completed', {
            requestId,
            session: sessionFingerprint,
            mode: 'fallback',
            durationMs: Date.now() - started,
          });
          return res.end();
        }

        const tools = createPortfolioTools(profile, facts);
        const definitions = createToolDefinitions(profile);
        const input = messages.map((message) => ({ role: message.role, content: message.content }));
        try {
          await runProviderTurn({
            provider,
            instructions: prompt,
            input,
            definitions,
            tools,
            response: res,
            signal: controller.signal,
            logger,
            requestId,
          });
          sendEvent(res, 'done', { mode: 'openai' });
          logger.info('chat_completed', {
            requestId,
            session: sessionFingerprint,
            mode: 'openai',
            durationMs: Date.now() - started,
          });
          return res.end();
        } catch (error) {
          if (controller.signal.aborted) {
            if (!res.writableEnded && !res.destroyed)
              sendEvent(res, 'error', {
                error: 'timeout',
                message: 'The answer took too long. Please try again.',
              });
            logger.warn('chat_interrupted', { requestId, session: sessionFingerprint });
            if (!res.destroyed) return res.end();
            return;
          }
          const safeCode =
            error?.code ||
            (error?.message === 'provider_incomplete'
              ? 'provider_failed'
              : 'provider_stream_error');
          logger.warn('provider_fallback', {
            requestId,
            session: sessionFingerprint,
            code: safeCode,
          });
          await useFallback({
            response: res,
            profile,
            facts,
            messages,
            signal: controller.signal,
            replaced: true,
          });
          sendEvent(res, 'done', { mode: 'fallback' });
          return res.end();
        }
      } catch (error) {
        logger.error('chat_error', { requestId, session: sessionFingerprint });
        next(error);
      } finally {
        clearTimeout(timeout);
      }
    },
  );
  return router;
}
