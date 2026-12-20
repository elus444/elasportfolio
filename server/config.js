import 'dotenv/config';

function positiveInteger(value, fallback) {
  const parsed = Number.parseInt(value || '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

const port = positiveInteger(process.env.PORT, 3000);
const nodeEnv = process.env.NODE_ENV || 'development';
const configuredOrigins = (process.env.ALLOWED_ORIGIN || '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);
export function resolveAllowedOrigins(origins, environment, appPort) {
  const localOrigins = [`http://localhost:${appPort}`, `http://127.0.0.1:${appPort}`];
  const allowed = environment === 'production' ? origins : [...origins, ...localOrigins];
  return Object.freeze([...new Set(allowed)]);
}

const allowedOrigins = resolveAllowedOrigins(configuredOrigins, nodeEnv, port);

export const config = Object.freeze({
  port,
  nodeEnv,
  allowedOrigins,
  trustProxy: process.env.TRUST_PROXY === '1',
  provider: (process.env.AI_PROVIDER || 'openai').toLowerCase(),
  apiKey: process.env.OPENAI_API_KEY || '',
  model: process.env.OPENAI_MODEL || 'gpt-6-luna',
  baseUrl: (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, ''),
  aiTimeoutMs: positiveInteger(process.env.AI_TIMEOUT_MS, 25000),
  ipLimit: positiveInteger(process.env.IP_RATE_LIMIT, 60),
  sessionLimit: positiveInteger(process.env.SESSION_RATE_LIMIT, 30),
  rateWindowMs: positiveInteger(process.env.RATE_WINDOW_MS, 15 * 60 * 1000),
  maxMessageLength: positiveInteger(process.env.MAX_MESSAGE_LENGTH, 2000),
  maxConversationLength: positiveInteger(process.env.MAX_CONVERSATION_LENGTH, 12),
});

export function hasProviderCredentials(settings = config) {
  return settings.provider === 'openai' && Boolean(settings.apiKey);
}
