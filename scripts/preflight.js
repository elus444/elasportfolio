// Runs before `npm run dev` and `npm start` to catch the most common setup problems
// with a plain-English message instead of a confusing stack trace.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const [major, minor] = process.versions.node.split('.').map(Number);
const problems = [];

if (major < 20 || (major === 20 && minor < 11)) {
  problems.push(
    `Node.js ${process.versions.node} is too old. Install Node.js 20.11 or newer from https://nodejs.org`,
  );
}
if (!existsSync(resolve(root, 'node_modules', 'express'))) {
  problems.push('Dependencies are not installed. Run:  npm install');
}

if (problems.length) {
  console.error('\n  Cannot start the portfolio yet:\n');
  for (const problem of problems) console.error('   - ' + problem);
  console.error('');
  process.exit(1);
}
