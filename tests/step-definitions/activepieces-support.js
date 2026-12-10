'use strict';

// Shared helpers for the step files of this pack.
//
// Not a step file: it registers no step definitions, only two hooks (one that keeps secrets out of webship-js's list
// of the browser's errors, one that removes what a scenario made). It holds what the steps share, and what a project
// can require for steps of its own: the accounts (worldParameters.users), the sessions (one per account and address,
// signed in once a run through the platform's own sign-in API), the platform's API as an account, the flows and
// connections a scenario made (removed at its end), and the masking of every secret.
//
// A secret is never shown: not an account's password (set on its field from inside the page, never typed through an
// action), not a session token (a JWT), not a value a scenario gives a connection.

const { Before, After, AfterStep } = require('@cucumber/cucumber');
// Playwright as webship-js has it (the pack adds no copy of its own).
const { request: playwrightRequest } = require(require.resolve('playwright', { paths: [require.resolve('webship-js/package.json')] }));
const webship = require('webship-js/tests/step-definitions/webship');

// The budgets of the waits (milliseconds): each is a ceiling, not a pause.
const WAIT = {
  // The time a long step may take (a run, a piece sync): cucumber's own default is shorter.
  step: 360000,
  element: 20000,
  request: 30000,
  // A step test, a flow test or a run: the worker loads the piece the first time it runs it.
  run: 90000,
  // A piece the platform has not listed yet: at its first start it fetches the pieces' metadata, which takes minutes.
  piece: 300000,
};

// The scenario that runs now: a failure's whole text (with the page's address webship-js adds, "Page: …") is masked.
let current = null;
// The sessions of the run, by address and account: { token, projectId, userId }.
const sessions = new Map();

/** webship-js's failure, its whole message masked. */
function failure(page, message, options) {
  const e = webship.failure(page, message, options);
  if (current && e && e.message) { e.message = hide(current, e.message); e.stack = e.message; }
  return e;
}

/** webship-js's friendly error, its whole message masked. */
function friendly(options) {
  const e = webship.friendly(options);
  if (current && e && e.message) { e.message = hide(current, e.message); e.stack = e.message; }
  return e;
}

/** The platform's address, the launch URL of cucumber.js, without a trailing slash. */
function base(world) {
  const url = (world.parameters && world.parameters.launchUrl) || world.launchUrl || '';
  if (!url) throw friendly({ message: 'No launch URL is set, so the automations platform has no address.', hint: 'Set worldParameters.launchUrl in cucumber.js, or LAUNCH_URL in the environment.' });
  return String(url).replace(/\/+$/, '');
}

/** An account of worldParameters.users, by its handle: { email, password }. */
function account(world, handle) {
  const users = (world.parameters && world.parameters.users) || {};
  const found = users[handle];
  if (!found || !found.email || !found.password) {
    throw friendly({
      message: `There is no account "${handle}" in worldParameters.users.`,
      hint: `Add it to cucumber.js: users: { ${handle}: { email: '…', password: '…' } }. Known: ${Object.keys(users).join(', ') || 'none'}.`,
    });
  }
  remember(world, found.password);
  return found;
}

/** A value the reports must never show. */
function remember(world, secret) {
  if (secret && !world.apSecrets.includes(secret)) world.apSecrets.push(secret);
}

/** Every secret taken out of a text: the passwords and values of the scenario, and any session token (a JWT). */
function hide(world, text) {
  let out = String(text === undefined || text === null ? '' : text);
  for (const s of (world.apSecrets || []).filter((x) => x && x.length >= 4)) out = out.split(s).join('…');
  return out.replace(/eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, '…');
}

/** Escape a text for a regular expression. */
function escape(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** A request context for the platform's API (no cookies: the API takes the token as a header). */
async function requests(world) {
  if (!world.apRequests) world.apRequests = await playwrightRequest.newContext({ baseURL: base(world), ignoreHTTPSErrors: true });
  return world.apRequests;
}

/**
 * The session of an account, signed in once a run through the platform's own sign-in API (the same call its sign-in
 * form makes): { token, projectId, userId }.
 */
async function session(world, handle) {
  const key = `${base(world)} ${handle}`;
  if (sessions.has(key)) return sessions.get(key);
  const { email, password } = account(world, handle);
  const ctx = await requests(world);
  let res;
  try {
    res = await ctx.post('/api/v1/authentication/sign-in', { data: { email, password }, failOnStatusCode: false, timeout: WAIT.request });
  } catch (e) {
    throw failure(world.page, `The automations platform did not answer at ${base(world)}: ${hide(world, e.message).split('\n')[0]}`, { hint: 'Check that it is up at the launch URL (its first start takes some minutes).' });
  }
  if (!res.ok()) {
    throw failure(world.page, `The automations platform did not sign "${handle}" (${email}) in: it answered ${res.status()}.`, {
      hint: `Check the account's e-mail address and password (worldParameters.users.${handle}, or ${handle.toUpperCase()}_EMAIL and ${handle.toUpperCase()}_PASSWORD), and that the build made it.`,
    });
  }
  const body = await res.json();
  const made = { token: body.token, projectId: body.projectId, userId: body.id, platformRole: body.platformRole };
  sessions.set(key, made);
  return made;
}

/** A call to the platform's API as an account (the administrator by default): { status, body }. */
async function api(world, method, path, data, handle = 'administrator') {
  const { token } = await session(world, handle);
  const ctx = await requests(world);
  const res = await ctx.fetch(path, { method, data, headers: { Authorization: `Bearer ${token}` }, failOnStatusCode: false, timeout: WAIT.request });
  let body = null;
  try { body = await res.json(); } catch (e) { body = null; }
  return { status: res.status(), body };
}

/** The same, failing with a readable message unless the platform answered 2xx. */
async function apiOk(world, method, path, data, handle = 'administrator') {
  const res = await api(world, method, path, data, handle);
  if (res.status < 200 || res.status > 299) {
    const said = res.body && (res.body.message || (res.body.params && res.body.params.message) || res.body.code);
    throw failure(world.page, `The automations platform answered ${res.status} to ${method} ${path}${said ? `: ${hide(world, said)}` : ''}.`, {
      hint: 'Check that the account may do this, and that the platform is the Community Edition this pack is proven on.',
    });
  }
  return res.body;
}

/** Put an account's session into the page (the token and project the sign-in form would keep), on the platform's address. */
async function openSession(world, handle) {
  const s = await session(world, handle);
  const page = world.page;
  if (!page.url().startsWith(base(world))) await page.goto(`${base(world)}/sign-in`, { waitUntil: 'domcontentloaded' });
  await page.evaluate(({ token, projectId }) => {
    window.localStorage.setItem('token', token);
    window.localStorage.setItem('projectId', projectId);
  }, s);
  world.apSignedInAs = handle;
  return s;
}

/** The address of a page of the account's project: projectPath(world, 'automations'). */
async function projectPath(world, tail) {
  const s = await session(world, world.apSignedInAs || 'administrator');
  return `${base(world)}/projects/${s.projectId}/${tail}`;
}

/** Wait until the platform lists a piece (it fetches the pieces' metadata at its first start). */
async function waitForPiece(world, pieceName) {
  const deadline = Date.now() + WAIT.piece;
  const path = `/api/v1/pieces/${encodeURIComponent(pieceName)}`;
  for (;;) {
    const res = await api(world, 'GET', path, undefined, world.apSignedInAs || 'administrator');
    if (res.status === 200) return res.body;
    if (Date.now() > deadline) {
      throw failure(world.page, `The automations platform does not list the piece ${pieceName} (it answered ${res.status}).`, {
        hint: 'At its first start the platform fetches the pieces\' metadata, which takes some minutes; AP_PIECES_SYNC_MODE=NONE leaves the list empty.',
      });
    }
    await new Promise((r) => setTimeout(r, 3000));
  }
}

/** Note a flow a scenario made: removed at its end. */
function trackFlow(world, id) { if (id && !world.apFlows.includes(id)) world.apFlows.push(id); }

/** Note a connection a scenario made: removed at its end. */
function trackConnection(world, id) { if (id && !world.apConnections.includes(id)) world.apConnections.push(id); }

/** The flows of the administrator's project, by name: [{ id, name, status }]. */
async function flows(world, handle = 'administrator') {
  const s = await session(world, handle);
  const body = await apiOk(world, 'GET', `/api/v1/flows?projectId=${s.projectId}&limit=1000`, undefined, handle);
  return (body.data || []).map((f) => ({ id: f.id, name: f.version && f.version.displayName, status: f.status, publishedVersionId: f.publishedVersionId }));
}

/** The flow of a name, or a failure that names the flows there are. */
async function flowNamed(world, name, handle = 'administrator') {
  const all = await flows(world, handle);
  const found = all.filter((f) => f.name === name);
  if (found.length !== 1) {
    throw failure(world.page, found.length ? `There are ${found.length} flows named "${name}", so the step cannot tell which one is meant.` : `There is no flow named "${name}".`, {
      found: all.map((f) => `"${f.name}"`).join(', ') || 'no flows',
      hint: 'Give each flow a scenario makes a name of its own.',
    });
  }
  return found[0];
}

/** The webhook address of a flow (the platform's own prefix and the flow's id). */
async function webhookUrl(world, flowId) {
  const flags = await apiOk(world, 'GET', '/api/v1/flags');
  return `${flags.WEBHOOK_URL_PREFIX}/${flowId}`;
}

Before(async function () {
  current = this;
  this.apSecrets = [];
  this.apFlows = [];
  this.apConnections = [];
  this.apRequests = null;
  this.apSignedInAs = null;
  this.apBuilder = null;
});

// webship-js keeps the browser's errors for its report: a session token in one of them is masked.
function redactErrors(world) {
  for (const e of world._jsErrors || []) {
    if (e.message) e.message = hide(world, e.message);
    if (e.url) e.url = hide(world, e.url);
  }
}

AfterStep(function () { redactErrors(this); });

// What the scenario made, removed by its id (newest first), also when it failed.
After(async function () {
  const problems = [];
  for (const id of [...this.apFlows].reverse()) {
    const res = await api(this, 'DELETE', `/api/v1/flows/${id}`).catch((e) => ({ status: 0, body: { message: e.message } }));
    if (![200, 204, 404].includes(res.status)) problems.push(`flow ${id}: ${res.status}`);
  }
  for (const id of [...this.apConnections].reverse()) {
    const res = await api(this, 'DELETE', `/api/v1/app-connections/${id}`).catch((e) => ({ status: 0, body: { message: e.message } }));
    if (![200, 204, 404].includes(res.status)) problems.push(`connection ${id}: ${res.status}`);
  }
  if (this.apRequests) await this.apRequests.dispose();
  this.apRequests = null;
  redactErrors(this);
  current = null;
  if (problems.length) throw friendly({ message: `What the scenario made could not all be removed: ${problems.join(', ')}.`, hint: 'Remove them by hand from the automations list or the connections page.' });
});

module.exports = {
  WAIT,
  failure,
  friendly,
  base,
  account,
  remember,
  hide,
  escape,
  session,
  api,
  apiOk,
  openSession,
  projectPath,
  waitForPiece,
  trackFlow,
  trackConnection,
  flows,
  flowNamed,
  webhookUrl,
};
