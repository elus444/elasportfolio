import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { createApp } from './app.js';
import { config } from './config.js';
import { loadKnowledge } from './data.js';
import { createLogger } from './logger.js';

const currentDirectory = dirname(fileURLToPath(import.meta.url));
const projectDirectory = resolve(currentDirectory, '..');
const logger = createLogger();
const knowledge = await loadKnowledge(resolve(projectDirectory, 'data'));
const app = createApp({ knowledge, settings: config, logger });
const server = app.listen(config.port);

server.once('listening', () => {
  logger.info('server_started', {
    port: config.port,
    mode: config.nodeEnv,
    assistant: config.apiKey && config.provider === 'openai' ? 'openai' : 'fallback',
  });
  if (config.nodeEnv !== 'production') {
    console.log(`\n  Portfolio is running. Open http://localhost:${config.port}\n`);
  }
});

server.once('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(
      `\n  Port ${config.port} is already in use. Stop the other app, or start this one on a different port:\n` +
        `    PORT=3001 npm run dev      (Mac/Linux)\n` +
        `    set PORT=3001 && npm run dev   (Windows)\n`,
    );
  } else {
    logger.error('server_start_failed', { code: error.code });
  }
  process.exit(1);
});

function shutdown(signal) {
  logger.info('server_shutdown', { signal });
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 10000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
