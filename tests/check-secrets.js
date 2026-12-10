#!/usr/bin/env node
'use strict';

// Checks that no step definition hands a password or a secret value to a Playwright action that types it (fill, type,
// pressSequentially): an action's arguments are what a trace keeps when a project turns tracing on. A password is set
// on its field from inside the page instead.
//
// Usage: node tests/check-secrets.js   (npm run test:secrets)

const fs = require('fs');
const path = require('path');

const dir = path.join(__dirname, 'step-definitions');
const problems = [];
for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.js'))) {
  const lines = fs.readFileSync(path.join(dir, file), 'utf8').split('\n');
  lines.forEach((line, i) => {
    if (/\.(fill|type|pressSequentially)\(\s*[^)]*\b(password|wrong|secret|token)\b/i.test(line)) {
      problems.push(`${file}:${i + 1}  a secret goes into an action's arguments: ${line.trim()}`);
    }
  });
}
if (problems.length) {
  console.error(`${problems.length} problem(s):\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log('No step definition types a password or a secret value through an action.');
