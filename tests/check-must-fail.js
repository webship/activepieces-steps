#!/usr/bin/env node
'use strict';

// Runs the scenarios of tests/must-fail/ and checks that every one of them FAILS, at its last step, with the message
// its description announces ("Fails with: ..."), and that the message carries a hint.
//
// A step that cannot fail proves nothing. Each scenario here asserts something that is not true of the demo platform;
// the steps before the last one must pass. What a scenario makes is removed at its end. They carry the tag
// @must-fail, which the default run of cucumber.js leaves out. MUST_FAIL_TAGS narrows the first run:
// MUST_FAIL_TAGS="@must-fail and not @wip".
//
// Two runs: the scenarios against the platform, and those tagged @unreachable against an address nothing answers
// (a closed port). Then every output and report of the runs is scanned: no account's password, no session token.
//
// Usage: node tests/check-must-fail.js   (the demo platform of cucumber.js must be up; LINE names its version)

const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const line = process.env.LINE || '0.94.0-hotfix.1';
const launchUrl = process.env.LAUNCH_URL || 'http://127.0.0.1:8792';
// The line in the report's name, so the report of one line's run is never read as another's.
const reportName = `must-fail-${line}`;
const lane = ['@must-fail', 'not @wip'].join(' and ');
const features = fs.readdirSync(path.join(root, 'tests', 'must-fail')).filter((file) => file.endsWith('.feature')).map((file) => `tests/must-fail/${file}`);

// The accounts' passwords, as cucumber.js reads them: the runs' output and reports are scanned for them.
const passwords = ['ADMINISTRATOR', 'MEMBER'].map((h) => process.env[`${h}_PASSWORD`] || 'dD.123123ddd');
const runs = [
  [`${process.env.MUST_FAIL_TAGS || lane} and not @unreachable`, reportName, {}],
  [`${lane} and @unreachable`, `${reportName}-unreachable`, { LAUNCH_URL: 'http://127.0.0.1:9' }],
];
const reports = runs.map(([, name]) => path.join(root, 'tests', 'reports', `${name}.json`));
for (const r of reports) fs.rmSync(r, { force: true });
const output = [];
const started = Date.now();
for (const [tags, name, env] of runs) {
  const run = spawnSync('npx', ['cucumber-js', '--config', 'cucumber.js'], {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, LAUNCH_URL: launchUrl, ...env, FEATURES: features.join(','), CUCUMBER_TAGS: tags, REPORT_NAME: name, WEBSHIP_SCREENSHOT_ON_FAILED: 'false' },
  });
  output.push(run.stdout || '', run.stderr || '');
}

if (reports.some((r) => !fs.existsSync(r))) {
  console.error('A must-fail run wrote no report: cucumber-js did not start.');
  process.exit(1);
}

const strip = (text) => String(text || '').replace(/\u001b\[[0-9;]*m/g, '');
const problems = [];
let count = 0;
for (const feature of reports.flatMap((r) => JSON.parse(fs.readFileSync(r, 'utf8')))) {
  for (const scenario of feature.elements || []) {
    count += 1;
    const where = `${feature.uri}:${scenario.line} "${scenario.name}"`;
    const wanted = (strip(scenario.description).match(/Fails with:\s*(.+)/) || [])[1];
    const steps = (scenario.steps || []).filter((step) => !step.hidden);
    const last = steps[steps.length - 1];
    const earlier = steps.slice(0, -1).filter((step) => step.result.status !== 'passed');
    if (!wanted) { problems.push(`${where}: no "Fails with:" line in its description.`); continue; }
    if (earlier.length) { problems.push(`${where}: an earlier step did not pass (${earlier[0].keyword}${earlier[0].name}: ${earlier[0].result.status}) ${strip(earlier[0].result.error_message).split('\n')[0]}`); continue; }
    if (!last || last.result.status !== 'failed') { problems.push(`${where}: its last step ${last ? last.result.status : 'is missing'}; it must fail.`); continue; }
    const message = strip(last.result.error_message);
    if (!message.includes(wanted.trim())) { problems.push(`${where}: failed, but not with "${wanted.trim()}":\n      ${message.split('\n').slice(0, 3).join('\n      ')}`); continue; }
    if (!/Hint:/.test(message)) { problems.push(`${where}: the failure carries no hint:\n      ${message.split('\n')[0]}`); continue; }
    console.log(`  fails as it must: ${scenario.name}\n      ${message.split('\n')[0].trim()}`);
  }
}

if (!count) problems.push('No must-fail scenario ran.');
const expected = features.reduce((n, f) => n + (fs.readFileSync(path.join(root, f), 'utf8').match(/^\s*Scenario:/gm) || []).length, 0);
if (!process.env.MUST_FAIL_TAGS && count !== expected) problems.push(`${count} must-fail scenario(s) ran, not the ${expected} of tests/must-fail/.`);

// No secret anywhere: not an account's password, not a session token (a JWT), in the runs' output, in a report (JSON
// or HTML) of these runs, or in what they leave beside them.
const SHAPES = [[/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/, 'a session token']];
const scanned = fs.readdirSync(path.join(root, 'tests', 'reports')).filter((f) => /\.(json|html)$/.test(f) && fs.statSync(path.join(root, 'tests', 'reports', f)).mtimeMs >= started);
const texts = [...output.map((t, i) => [`the output of run ${Math.floor(i / 2) + 1}`, t]), ...scanned.map((f) => [`tests/reports/${f}`, fs.readFileSync(path.join(root, 'tests', 'reports', f), 'utf8')])];
for (const [where, text] of texts) {
  for (const p of passwords) if (p && text.includes(p)) problems.push(`${where} holds an account's password.`);
  for (const [re, what] of SHAPES) if (re.test(text)) problems.push(`${where} holds ${what}.`);
}
if (!scanned.some((f) => f.endsWith('.html'))) problems.push('The must-fail runs wrote no HTML report to scan.');
if (problems.length) {
  console.error(`\n${problems.length} problem(s) in ${count} must-fail scenario(s):\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log(`\n${count} must-fail scenarios on the platform ${line}: each failed at its last step with the announced message and a hint.`);
console.log(`No account's password or session token in the runs' output or in ${scanned.length} report(s).`);
