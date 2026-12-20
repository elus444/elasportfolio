import express from 'express';
import helmet from 'helmet';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { createChatRouter } from './routes/chat.js';
import { createProvider } from './services/providers/openai.js';

const currentDirectory = dirname(fileURLToPath(import.meta.url));
const publicDirectory = resolve(currentDirectory, '..', 'public');

export function createApp({
  knowledge,
  settings,
  logger,
  provider = createProvider(settings),
  limits,
} = {}) {
  if (!knowledge) throw new Error('Knowledge data is required');
  const app = express();
  app.disable('x-powered-by');
  if (settings?.trustProxy) app.set('trust proxy', 1);

  // HTTPS-only protections (HSTS and upgrade-insecure-requests) must stay off in
  // development: on http://localhost they make Safari rewrite every CSS/JS request
  // to https:// (which does not exist locally) and make browsers refuse plain HTTP.
  const isProduction = settings?.nodeEnv === 'production';

  app.use(
    helmet({
      hsts: isProduction,
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          baseUri: ["'self'"],
          connectSrc: ["'self'"],
          fontSrc: ["'self'", 'https://fonts.gstatic.com'],
          formAction: ["'self'"],
          frameAncestors: ["'none'"],
          imgSrc: ["'self'", 'data:'],
          objectSrc: ["'none'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", 'https://fonts.googleapis.com'],
          upgradeInsecureRequests: isProduction ? [] : null,
        },
      },
      crossOriginEmbedderPolicy: false,
    }),
  );

  app.use((req, res, next) => {
    const origin = req.get('origin');
    if (!origin) return next();
    const allowedOrigins = settings.allowedOrigins ?? [settings.allowedOrigin].filter(Boolean);
    if (!allowedOrigins.includes(origin))
      return res.status(403).json({ error: 'origin_not_allowed' });
    res.set('Access-Control-Allow-Origin', origin);
    res.set('Vary', 'Origin');
    res.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.set('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  });

  app.use(express.json({ limit: '32kb', strict: true }));

  app.get('/api/health', (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json({ status: 'ok', assistant: provider ? 'openai' : 'fallback' });
  });

  app.get('/api/profile', (req, res) => {
    res.set('Cache-Control', 'public, max-age=300, stale-while-revalidate=60');
    res.json(knowledge.profile);
  });

  app.get('/api/projects', (req, res) => {
    res.set('Cache-Control', 'public, max-age=300, stale-while-revalidate=60');
    res.json(knowledge.profile.projects);
  });

  app.get('/api/projects/:id', (req, res) => {
    const project = knowledge.profile.projects.find((item) => item.id === req.params.id);
    if (!project) return res.status(404).json({ error: 'project_not_found' });
    res.set('Cache-Control', 'public, max-age=300, stale-while-revalidate=60');
    res.json(project);
  });

  app.use('/api', createChatRouter({ knowledge, provider, settings, logger, limits }));
  app.use(
    express.static(publicDirectory, {
      index: 'index.html',
      maxAge: '1h',
      etag: true,
      setHeaders(res, filePath) {
        if (filePath.endsWith('index.html')) res.setHeader('Cache-Control', 'no-cache');
      },
    }),
  );

  app.use((req, res) => {
    if (req.path.startsWith('/api/')) return res.status(404).json({ error: 'not_found' });
    res.status(404).send('Not found');
  });

  app.use((error, req, res, next) => {
    logger?.error('request_error', { method: req.method, path: req.path });
    if (res.headersSent) {
      if (!res.writableEnded) res.end();
      return next(error);
    }
    const status = error?.type === 'entity.too.large' ? 413 : 500;
    res.status(status).json({
      error: status === 413 ? 'request_too_large' : 'server_error',
      message:
        status === 413 ? 'The request is too large.' : 'Something went wrong. Please try again.',
    });
  });

  return app;
}
