import { createHash, randomUUID } from 'node:crypto';

export function createLogger(sink = console) {
  function write(level, event, fields = {}) {
    const record = {
      time: new Date().toISOString(),
      level,
      event,
      ...fields,
    };
    sink[level === 'error' ? 'error' : 'log'](JSON.stringify(record));
  }

  return {
    info: (event, fields) => write('info', event, fields),
    warn: (event, fields) => write('warn', event, fields),
    error: (event, fields) => write('error', event, fields),
  };
}

export function createRequestId() {
  return randomUUID();
}

export function fingerprint(value) {
  return createHash('sha256')
    .update(String(value || ''))
    .digest('hex')
    .slice(0, 10);
}
