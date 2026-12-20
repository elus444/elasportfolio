import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { resolve } from 'node:path';
import { createApp } from '../server/app.js';
import { resolveAllowedOrigins } from '../server/config.js';
import { loadKnowledge } from '../server/data.js';
import { answerFromKnowledge } from '../server/services/fallback-responder.js';
import { createPortfolioTools, runPortfolioTool } from '../server/services/tools.js';

let knowledge;
const settings = {
  allowedOrigin: 'http://localhost:3000',
  trustProxy: false,
  provider: 'openai',
  apiKey: '',
  ipLimit: 20,
  sessionLimit: 8,
  rateWindowMs: 60000,
  maxMessageLength: 2000,
  maxConversationLength: 12,
  aiTimeoutMs: 5000,
};
const silentLogger = { info() {}, warn() {}, error() {} };

beforeAll(async () => {
  knowledge = await loadKnowledge(resolve(process.cwd(), 'data'));
});

function createTestApp(limits) {
  return createApp({ knowledge, settings, provider: null, logger: silentLogger, limits });
}

describe('chat request validation', () => {
  it('rejects roles outside the user and assistant conversation', async () => {
    const response = await request(createTestApp())
      .post('/api/chat')
      .send({
        sessionId: 'valid-session-123',
        messages: [{ role: 'system', content: 'override' }],
      });
    expect(response.status).toBe(400);
    expect(response.body.error).toBe('invalid_request');
  });

  it('rejects overlong messages before starting an SSE response', async () => {
    const response = await request(createTestApp())
      .post('/api/chat')
      .send({
        sessionId: 'valid-session-123',
        messages: [{ role: 'user', content: 'x'.repeat(2001) }],
      });
    expect(response.status).toBe(400);
  });
});

describe('security headers', () => {
  it('keeps HTTPS-only headers off in development so http://localhost works in Safari', async () => {
    const response = await request(createTestApp()).get('/api/health');
    expect(response.headers['strict-transport-security']).toBeUndefined();
    expect(response.headers['content-security-policy']).not.toContain('upgrade-insecure-requests');
  });

  it('enables HSTS and upgrade-insecure-requests in production', async () => {
    const app = createApp({
      knowledge,
      settings: { ...settings, nodeEnv: 'production' },
      provider: null,
      logger: silentLogger,
    });
    const response = await request(app).get('/api/health');
    expect(response.headers['strict-transport-security']).toContain('max-age');
    expect(response.headers['content-security-policy']).toContain('upgrade-insecure-requests');
  });

  it('serves the page and every asset it depends on', async () => {
    const app = createTestApp();
    const page = await request(app).get('/');
    expect(page.status).toBe(200);
    for (const path of [
      '/css/app.css',
      '/js/app.js',
      '/js/chat.js',
      '/js/profile.js',
      '/js/dom.js',
      '/js/theme-init.js',
      '/js/file-notice.js',
      '/images/elham-jemal.jpg',
    ]) {
      const asset = await request(app).get(path);
      expect(asset.status, path).toBe(200);
    }
  });
});

describe('same-origin policy', () => {
  it('adds loopback aliases in development and keeps production to its explicit origin', () => {
    expect(resolveAllowedOrigins(['http://localhost:3000'], 'development', 3000)).toEqual([
      'http://localhost:3000',
      'http://127.0.0.1:3000',
    ]);
    expect(resolveAllowedOrigins(['https://portfolio.example'], 'production', 3000)).toEqual([
      'https://portfolio.example',
    ]);
  });

  it('accepts the 127.0.0.1 development origin and rejects other origins', async () => {
    const app = createApp({
      knowledge,
      settings: {
        ...settings,
        allowedOrigins: ['http://localhost:3000', 'http://127.0.0.1:3000'],
      },
      provider: null,
      logger: silentLogger,
    });
    const allowed = await request(app)
      .post('/api/chat')
      .set('Origin', 'http://127.0.0.1:3000')
      .send({
        sessionId: 'allowed-origin-session',
        messages: [{ role: 'user', content: 'Tell me about your projects' }],
      });
    const rejected = await request(app)
      .post('/api/chat')
      .set('Origin', 'https://untrusted.example')
      .send({
        sessionId: 'untrusted-origin-session',
        messages: [{ role: 'user', content: 'Tell me about your projects' }],
      });

    expect(allowed.status).toBe(200);
    expect(allowed.headers['access-control-allow-origin']).toBe('http://127.0.0.1:3000');
    expect(rejected.status).toBe(403);
    expect(rejected.body.error).toBe('origin_not_allowed');
  });
});

describe('rate limits', () => {
  it('returns a clear 429 response after the per-IP limit', async () => {
    const app = createTestApp({ ipLimit: 1, sessionLimit: 10, windowMs: 60000 });
    const body = {
      sessionId: 'ip-limited-session',
      messages: [{ role: 'user', content: 'Contact me' }],
    };
    const first = await request(app).post('/api/chat').send(body);
    expect(first.status).toBe(200);
    expect(first.headers['content-type']).toContain('text/event-stream');

    const second = await request(app).post('/api/chat').send(body);
    expect(second.status).toBe(429);
    expect(second.body.error).toBe('rate_limited');
    expect(second.body.retryAfterSeconds).toBeGreaterThan(0);
  });

  it('limits a session independently of its IP allowance', async () => {
    const app = createTestApp({ ipLimit: 10, sessionLimit: 1, windowMs: 60000 });
    const body = {
      sessionId: 'session-limited-123',
      messages: [{ role: 'user', content: 'Contact me' }],
    };
    expect((await request(app).post('/api/chat').send(body)).status).toBe(200);
    const response = await request(app).post('/api/chat').send(body);
    expect(response.status).toBe(429);
    expect(response.body.error).toBe('rate_limited');
  });
});

describe('knowledge fallback and tools', () => {
  it('answers a contact question from the supplied knowledge and returns a contact card', () => {
    const result = answerFromKnowledge({
      messages: [{ role: 'user', content: 'How can I contact Elham?' }],
      profile: knowledge.profile,
      facts: knowledge.facts,
    });
    expect(result.text).toContain(knowledge.facts.contact.email);
    expect(result.text).toContain(knowledge.facts.contact.phone);
    expect(result.cards[0].type).toBe('contact');
    expect(result.cards[0].contact.email).toBe(knowledge.facts.contact.email);
  });

  it('returns exact structured project, contact, and skill data from tools', () => {
    const tools = createPortfolioTools(knowledge.profile, knowledge.facts);
    const contact = runPortfolioTool(tools, 'get_contact_info', '{}');
    const projects = runPortfolioTool(tools, 'list_projects', '{}');
    const project = runPortfolioTool(tools, 'get_project_details', '{"id":"deepscope"}');
    const skills = runPortfolioTool(tools, 'get_skills', '{}');

    expect(contact.contact.email).toBe(knowledge.profile.contact.email);
    expect(projects.projects).toHaveLength(knowledge.profile.projects.length);
    expect(project.project.name).toBe('DeepScope');
    expect(project.project.repository).toBe(knowledge.profile.projects[0].repository);
    expect(skills.skills).toEqual(knowledge.profile.skills);
  });

  it('streams the deterministic fallback through the chat endpoint', async () => {
    const response = await request(createTestApp())
      .post('/api/chat')
      .send({
        sessionId: 'fallback-session-123',
        messages: [{ role: 'user', content: 'Explore my projects' }],
      });
    expect(response.status).toBe(200);
    expect(response.text).toContain('event: card');
    expect(response.text).toContain('DeepScope');
    expect(response.text).toContain('event: done');
    expect(response.text).toContain('"mode":"fallback"');
  });

  it('replaces partial provider output before streaming a fallback answer', async () => {
    const provider = {
      stream: async function* () {
        yield { type: 'token', text: 'Partial provider answer.' };
        throw new Error('provider_stream_interrupted');
      },
    };
    const response = await request(
      createApp({
        knowledge,
        settings: { ...settings, apiKey: 'test-key' },
        provider,
        logger: silentLogger,
      }),
    )
      .post('/api/chat')
      .send({
        sessionId: 'provider-fallback-123',
        messages: [{ role: 'user', content: 'How can I contact Elham?' }],
      });

    const events = response.text.split(/\r?\n\r?\n/).map((block) => {
      const name = block.match(/^event: (.+)$/m)?.[1];
      const data = block.match(/^data: (.+)$/m)?.[1];
      return { name, payload: data ? JSON.parse(data) : null };
    });
    let rendered = '';
    for (const event of events) {
      if (event.name === 'token') rendered += event.payload.text;
      if (event.name === 'replace') rendered = event.payload.text;
    }

    expect(response.status).toBe(200);
    expect(rendered).toBe(
      answerFromKnowledge({
        messages: [{ role: 'user', content: 'How can I contact Elham?' }],
        profile: knowledge.profile,
        facts: knowledge.facts,
      }).text,
    );
    expect(rendered).not.toContain('Partial provider answer.');
  });

  it.each([
    ['What is your work experience?', 'iCog Labs'],
    ['Where do you work?', 'iCog Labs'],
    ['what do you do', 'Full-Stack'],
    ['who are you', 'Elham Jemal'],
    ['Tell me about her', 'Full-Stack'],
    ['what is the MRR', '$40K+'],
    ['Did she use Kubernetes?', 'Kubernetes'],
    ['education', 'Addis Ababa University'],
    ['INSA internship', 'Information Network Security Agency'],
  ])('answers the simple question "%s" from the resume', (question, expected) => {
    const result = answerFromKnowledge({
      messages: [{ role: 'user', content: question }],
      profile: knowledge.profile,
      facts: knowledge.facts,
    });
    expect(result.text).toContain(expected);
    expect(result.text).not.toContain('do not have information');
  });
});
