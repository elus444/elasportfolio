import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { z } from 'zod';

const ProjectSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  category: z.string().min(1),
  detailCategory: z.string().min(1),
  description: z.string().min(1),
  detailDescription: z.string().min(1),
  cardSkills: z.array(z.string()),
  stack: z.array(z.string()),
  repository: z.string().url(),
});

const ProfileSchema = z
  .object({
    name: z.string().min(1),
    role: z.string().min(1),
    heroIntro: z.string().min(1),
    avatar: z.object({ src: z.string().min(1), alt: z.string().min(1) }),
    heroSkills: z.array(z.string()).length(3),
    skills: z.array(z.string()),
    projects: z.array(ProjectSchema),
    contact: z.object({
      email: z.string().email(),
      location: z.string().min(1),
      github: z.string().url(),
    }),
    chat: z.object({
      greeting: z.string().min(1),
      starterPrompts: z.array(z.string()).min(1),
      inputPlaceholder: z.string().min(1),
    }),
  })
  .passthrough();

const KnowledgeSchema = z
  .object({
    contact: z.object({
      phone: z.string().min(1),
      email: z.string().email(),
      github: z.string().url(),
      openToRemote: z.string().min(1),
    }),
    summary: z.string().min(1),
    skills: z.record(z.string(), z.array(z.string())),
    experience: z.array(
      z.object({
        role: z.string(),
        organization: z.string(),
        dates: z.string(),
        highlights: z.array(z.string()),
      }),
    ),
    education: z.object({
      degree: z.string(),
      institution: z.string(),
      dates: z.string(),
    }),
    projects: z.array(
      z.object({
        id: z.string(),
        title: z.string(),
        demo: z.string().url(),
        repository: z.string().url(),
        highlights: z.array(z.string()),
        stack: z.array(z.string()),
      }),
    ),
  })
  .passthrough();

async function readJson(path) {
  const source = await readFile(path, 'utf8');
  return JSON.parse(source.replace(/^\uFEFF/, ''));
}

export async function loadKnowledge(dataDirectory = resolve(process.cwd(), 'data')) {
  const [rawProfile, rawFacts, narrative] = await Promise.all([
    readJson(resolve(dataDirectory, 'profile.json')),
    readJson(resolve(dataDirectory, 'knowledge.json')),
    readFile(resolve(dataDirectory, 'knowledge.md'), 'utf8'),
  ]);
  const profile = ProfileSchema.parse(rawProfile);
  const facts = KnowledgeSchema.parse(rawFacts);
  const ids = new Set(profile.projects.map((project) => project.id));
  if (ids.size !== profile.projects.length) {
    throw new Error('Project IDs must be unique in data/profile.json');
  }
  return { profile, facts, narrative: narrative.replace(/^\uFEFF/, '').trim() };
}
