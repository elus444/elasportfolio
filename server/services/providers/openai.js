function parseSseEvent(block) {
  const data = block
    .split(/\r?\n/)
    .filter((line) => line.startsWith('data:'))
    .map((line) => line.slice(5).trim())
    .join('\n');
  if (!data || data === '[DONE]') return null;
  try {
    return JSON.parse(data);
  } catch (_error) {
    return null;
  }
}

async function wait(ms, signal) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    if (!signal) return;
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason || new Error('Request aborted'));
    };
    if (signal.aborted) onAbort();
    else signal.addEventListener('abort', onAbort, { once: true });
  });
}

export class ProviderError extends Error {
  constructor(code, status = 502) {
    super(code);
    this.name = 'ProviderError';
    this.code = code;
    this.status = status;
  }
}

async function fetchWithRetry(url, options, attempts = 3) {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    let response;
    try {
      response = await fetch(url, options);
    } catch (_error) {
      if (options.signal?.aborted) throw new ProviderError('provider_aborted', 504);
      if (attempt + 1 === attempts) throw new ProviderError('provider_unavailable', 502);
      await wait(200 * 2 ** attempt, options.signal);
      continue;
    }

    if (response.ok) return response;
    if (
      (response.status === 408 || response.status === 429 || response.status >= 500) &&
      attempt + 1 < attempts
    ) {
      const retryAfter = Number(response.headers.get('retry-after'));
      await response.body?.cancel().catch(() => {});
      await wait(
        Number.isFinite(retryAfter) && retryAfter > 0
          ? Math.min(retryAfter * 1000, 1200)
          : 200 * 2 ** attempt,
        options.signal,
      );
      continue;
    }
    await response.body?.cancel().catch(() => {});
    const code =
      response.status === 401 || response.status === 403
        ? 'provider_auth_error'
        : 'provider_request_failed';
    throw new ProviderError(code, response.status >= 500 ? 502 : response.status);
  }
  throw new ProviderError('provider_unavailable', 502);
}

export async function* streamOpenAIResponse({ input, instructions, tools, signal, settings }) {
  const response = await fetchWithRetry(settings.baseUrl + '/responses', {
    method: 'POST',
    headers: {
      authorization: 'Bearer ' + settings.apiKey,
      'content-type': 'application/json',
      accept: 'text/event-stream',
    },
    body: JSON.stringify({
      model: settings.model,
      instructions,
      input,
      tools,
      stream: true,
      max_output_tokens: 2000,
    }),
    signal,
  });

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let completionSeen = false;
  try {
    while (true) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value || new Uint8Array(), { stream: !done });
      let boundary = buffer.search(/\r?\n\r?\n/);
      while (boundary !== -1) {
        const match = buffer.slice(0, boundary);
        const separator = buffer.slice(boundary).match(/^\r?\n\r?\n/)[0];
        buffer = buffer.slice(boundary + separator.length);
        const event = parseSseEvent(match);
        if (event) {
          if (event.type === 'response.output_text.delta')
            yield { type: 'token', text: event.delta };
          if (event.type === 'response.completed') {
            completionSeen = true;
            yield { type: 'completed', response: event.response };
          }
          if (
            event.type === 'response.failed' ||
            event.type === 'response.incomplete' ||
            event.type === 'error'
          ) {
            throw new ProviderError('provider_generation_failed', 502);
          }
        }
        boundary = buffer.search(/\r?\n\r?\n/);
      }
      if (done) break;
    }
  } catch (error) {
    if (error instanceof ProviderError) throw error;
    if (signal?.aborted) throw new ProviderError('provider_aborted', 504);
    throw new ProviderError('provider_stream_interrupted', 502);
  } finally {
    reader.releaseLock();
  }
  if (!completionSeen) throw new ProviderError('provider_stream_interrupted', 502);
}

export function createProvider(settings) {
  if (settings.provider !== 'openai' || !settings.apiKey) return null;
  return {
    stream: (options) => streamOpenAIResponse({ ...options, settings }),
  };
}
