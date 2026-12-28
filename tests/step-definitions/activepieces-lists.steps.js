'use strict';

// The lists of a project: its automations (flows), its runs and the log of one run, its connections; and the users of
// the platform. Flows a scenario imports or makes, and connections it makes, are removed at its end.

const fs = require('fs');
const path = require('path');
const { Given, When, Then } = require('@cucumber/cucumber');
const ap = require('./activepieces-support');
const { OWN_LENGTH, readUntil, fillLocator, clickLocator, gotoUrl, smartSettle } = require('webship-js/tests/step-definitions/webship');

/**
 * Open a page of the project of the signed-in account (the administrator's when none is signed in yet), and let it
 * settle. A list page draws its rows once its list answers, and draws them again as new elements when its last
 * requests answer (the pieces, the account): a dialog or a menu opened from a row before that goes with the row. So
 * the page settles first (webship-js's smartSettle, within the lookup length), as a person waits for it to load.
 */
async function openProjectPage(world, tail) {
  if (!world.apSignedInAs) await ap.openSession(world, 'administrator');
  await gotoUrl(world.page, await ap.projectPath(world, tail));
  await smartSettle(world.page, ap.WAIT.lookup);
}

/** A row of a list by the whole text of one of its cells. */
function row(page, name) {
  return page.getByRole('row').filter({ has: page.getByText(name, { exact: true }) });
}

/** The rows of the automations list whose name is the whole text given. */
function flowRow(page, name) {
  return page.getByTestId('automations-row').filter({ has: page.getByTestId('automations-row-name').filter({ hasText: new RegExp(`^${ap.escape(name)}$`) }) });
}

/** Open the automations list searched for a name (the search keeps the list to it, whatever else the project holds). */
async function automationsWith(world, name) {
  await openProjectPage(world, `automations?${new URLSearchParams({ search: name })}`);
  await world.page.getByTestId('automations-loading').waitFor({ state: 'detached', timeout: ap.WAIT.element }).catch(() => {});
}

/** The piece versions the platform has now, put into a flow's steps (an export keeps the versions of where it was made). */
async function withVersions(world, trigger) {
  const text = JSON.stringify(trigger);
  const names = [...new Set([...text.matchAll(/"pieceName":"([^"]+)"/g)].map((m) => m[1]))];
  const versions = {};
  for (const name of names) versions[name] = (await ap.waitForPiece(world, name)).version;
  return JSON.parse(text, (key, value) => (value && typeof value === 'object' && typeof value.pieceName === 'string' && 'pieceVersion' in value ? { ...value, pieceVersion: versions[value.pieceName] } : value));
}

/**
 * Rename through a dialog: wait for it to open, wait for its field to show the old name (the dialog fills it in a
 * moment after it opens), fill in the new one (webship-js's fillLocator), check it is there, and press the dialog's
 * button once.
 */
async function renameInDialog(world, dialog, from, to, button, saveRequest, what) {
  const page = world.page;
  const field = dialog.getByRole('textbox').first();
  const opened = await field.waitFor({ timeout: ap.WAIT.element }).then(() => true, () => false);
  if (!opened) {
    throw ap.failure(page, `The rename dialog of the ${what} "${from}" did not open.`, {
      hint: 'The click on its rename control opened nothing, or the list drew its rows again after the click and closed it. On a slow platform, raise worldParameters.timeouts.lookup (WEBSHIP_WAIT_LOOKUP): the page settles that long before the click.',
    });
  }
  // The dialog fills its field in a moment: webship-js's readUntil waits (the lookup length) for the old name.
  await readUntil(world, () => field.inputValue(), (value) => value === from, ap.WAIT.lookup);
  await fillLocator(page, field, to, `the ${what}'s name`);
  const value = await field.inputValue();
  if (value !== to) throw ap.failure(page, `The ${what}'s new name did not take: its field shows "${value}".`, { hint: 'The dialog may have filled its field again: try once more.' });
  const save = page.waitForResponse(saveRequest, { timeout: ap.WAIT.request }).catch(() => null);
  await clickLocator(page, dialog.getByRole('button', { name: button, exact: true }), `"${button}"`, { world });
  const res = await save;
  if (!res) throw ap.failure(page, `The platform was not asked to rename the ${what}: the dialog's "${button}" sent nothing.`, { hint: 'Check that the new name is allowed (not empty, not taken).' });
  if (!res.ok()) throw ap.failure(page, `The platform did not rename the ${what} (it answered ${res.status()}).`, { hint: `Check that the account may change ${what}s.` });
  await dialog.waitFor({ state: 'hidden', timeout: ap.WAIT.element }).catch(() => {});
}

/**
 * Import a flow from a file the "Export" of a flow's menu wrote (relative to the project, or to this pack's
 * tests/fixtures/), name it, and publish it, through the platform's API as the administrator: data a scenario needs
 * but does not test. The flow is removed at the scenario's end.
 *
 * Example #1: Given the flow "Webship Echo" is imported from "tests/fixtures/echo-flow.json" and published
 * Example #2: Given the flow "Order Echo" is imported from "echo-flow.json" and published
 * Example #3: And the flow "Webship Echo" is imported from "tests/fixtures/echo-flow.json" and published
 * Example #4: Given the flow "Nightly Echo" is imported from "fixtures/echo-flow.json" and published
 * Example #5: When the flow "Second Echo" is imported from "tests/fixtures/echo-flow.json" and published
 */
Given(/^the flow "([^"]+)" is imported from "([^"]+)" and published$/, OWN_LENGTH, ap.long(async function (name, file) {
  const candidates = [path.resolve(process.cwd(), file), path.resolve(__dirname, '..', 'fixtures', path.basename(file))];
  const found = candidates.find((f) => fs.existsSync(f));
  if (!found) throw ap.friendly({ message: `The flow file "${file}" was not found.`, hint: `Looked at ${candidates.join(' and ')}.` });
  let exported;
  try { exported = JSON.parse(fs.readFileSync(found, 'utf8').replace(/^﻿/, '')); } catch (e) {
    throw ap.friendly({ message: `The flow file "${file}" is not JSON: ${e.message}.`, hint: 'Use the file the "Export" of a flow\'s menu downloads.' });
  }
  const source = Array.isArray(exported.flows) ? exported.flows[0] : exported;
  if (!source || !source.trigger) throw ap.friendly({ message: `The flow file "${file}" holds no flow.`, hint: 'Use the file the "Export" of a flow\'s menu downloads.' });
  const s = await ap.session(this, 'administrator');
  const flow = await ap.apiOk(this, 'POST', '/api/v1/flows', { displayName: name, projectId: s.projectId });
  ap.trackFlow(this, flow.id);
  const trigger = await withVersions(this, source.trigger);
  await ap.apiOk(this, 'POST', `/api/v1/flows/${flow.id}`, { type: 'IMPORT_FLOW', request: { displayName: name, trigger, schemaVersion: source.schemaVersion || (flow.version && flow.version.schemaVersion) || null, notes: null } });
  await ap.apiOk(this, 'POST', `/api/v1/flows/${flow.id}`, { type: 'LOCK_AND_PUBLISH', request: {} });
  this.apBuilder = { flowId: flow.id, name };
}));

/**
 * Call a published flow's webhook (its address and "/sync") with a query parameter, so it runs once, and keep its
 * answer. A newly published flow takes a moment to listen: the call is tried for a while.
 *
 * Example #1: When I call the webhook of the flow "Webship Echo" with "value" "7"
 * Example #2: When I call the webhook of the flow "Order Echo" with "order" "1001"
 * Example #3: And I call the webhook of the flow "Webship Echo" with "name" "Webship"
 * Example #4: Given I call the webhook of the flow "Nightly Echo" with "value" "1"
 * Example #5: When I call the webhook of the flow "Second Echo" with "city" "Amman"
 */
When(/^I call the webhook of the flow "([^"]+)" with "([^"]+)" "([^"]*)"$/, OWN_LENGTH, ap.long(async function (name, key, value) {
  const flow = await ap.flowNamed(this, name);
  const url = `${await ap.webhookUrl(this, flow.id)}/sync?${new URLSearchParams({ [key]: value })}`;
  // webship-js's readUntil calls again until the webhook answers 200, within the pack's run length.
  const res = await readUntil(this, () => this.page.request.get(url, { failOnStatusCode: false, timeout: ap.WAIT.request }), (r) => r && r.status() === 200, ap.WAIT.run);
  if (res && res.status() === 200) { this.apWebhookAnswer = await res.text(); return; }
  throw ap.failure(this.page, `The webhook of the flow "${name}" did not answer 200 (last: ${res ? res.status() : 'no answer'}).`, { hint: 'Check that the flow is published and ends with a Return Response step.' });
}));

/**
 * The automations list shows a flow by its whole name (the list searched for it, so other flows never hide it).
 *
 * Example #1: Then the automations list should show the flow "Webship Echo"
 * Example #2: Then the automations list should not show the flow "Webship Echo"
 * Example #3: And the automations list should show the flow "Renamed Echo"
 * Example #4: But the automations list should not show the flow "Old Name"
 * Example #5: Then the automations list should show the flow "Order Echo"
 */
Then(/^the automations list should( not)? show the flow "([^"]+)"$/, async function (not, name) {
  const page = this.page;
  await automationsWith(this, name);
  const target = flowRow(page, name);
  const ok = not
    ? await page.getByTestId('automations-no-results').or(page.getByTestId('automations-row')).first().waitFor({ timeout: ap.WAIT.element }).then(async () => (await target.count()) === 0, () => false)
    : await target.first().waitFor({ timeout: ap.WAIT.element }).then(() => true, () => false);
  if (!ok) {
    const names = await page.getByTestId('automations-row-name').allInnerTexts().catch(() => []);
    throw ap.failure(page, `The automations list ${not ? 'shows' : 'does not show'} the flow "${name}".`, { found: names.map((n) => `"${n.trim()}"`).join(', ') || 'no flows', hint: not ? 'The flow is still there: was it deleted?' : 'Check its name, and that it is in the project of the signed-in account.' });
  }
});

/**
 * Rename a flow from its row's "Actions" menu ("Rename").
 *
 * Example #1: When I rename the flow "Webship Echo" to "Webship Echo Renamed"
 * Example #2: When I rename the flow "Order Echo" to "Orders"
 * Example #3: And I rename the flow "Webship Echo" to "Echo"
 * Example #4: Given I rename the flow "A" to "B"
 * Example #5: When I rename the flow "Nightly Echo" to "Daily Echo"
 */
When(/^I rename the flow "([^"]+)" to "([^"]+)"$/, async function (from, to) {
  const page = this.page;
  await automationsWith(this, from);
  const target = flowRow(page, from);
  await target.first().waitFor({ timeout: ap.WAIT.element }).catch(() => { throw ap.failure(page, `There is no flow "${from}" in the automations list.`, { hint: 'Check its name.' }); });
  await target.getByRole('button', { name: 'Actions' }).click();
  await page.getByRole('menuitem', { name: 'Rename' }).click();
  const dialog = page.getByRole('dialog', { name: 'Rename' });
  await renameInDialog(this, dialog, from, to, 'Rename', (r) => r.request().method() === 'POST' && /^\/api\/v1\/flows\/[^/]+$/.test(new URL(r.url()).pathname), 'flow');
});

/**
 * Delete a flow from its row's "Actions" menu ("Delete", then "Delete" in its dialog).
 *
 * Example #1: When I delete the flow "Webship Echo"
 * Example #2: When I delete the flow "Webship Echo Renamed"
 * Example #3: And I delete the flow "Order Echo"
 * Example #4: Given I delete the flow "Old Flow"
 * Example #5: Then I delete the flow "Nightly Echo"
 */
When(/^I delete the flow "([^"]+)"$/, async function (name) {
  const page = this.page;
  await automationsWith(this, name);
  const target = flowRow(page, name);
  await target.first().waitFor({ timeout: ap.WAIT.element }).catch(() => { throw ap.failure(page, `There is no flow "${name}" in the automations list.`, { hint: 'Check its name.' }); });
  await target.getByRole('button', { name: 'Actions' }).click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  const dialog = page.getByRole('dialog', { name: 'Delete flow' });
  const gone = page.waitForResponse((r) => r.request().method() === 'DELETE' && /^\/api\/v1\/flows\/[^/]+$/.test(new URL(r.url()).pathname), { timeout: ap.WAIT.request });
  await dialog.getByRole('button', { name: 'Delete', exact: true }).click();
  const res = await gone;
  if (!res.ok()) throw ap.failure(page, `The platform did not delete the flow (it answered ${res.status()}).`, { hint: 'Check that the account may delete flows.' });
});

/**
 * The runs list (the flow's runs, newest first) shows a run of a flow with a status: "Succeeded", "Failed", "Running"
 * and the others the list shows. Read again for a while: a run is listed once the worker has it.
 *
 * Example #1: Then the latest run of the flow "Webship Echo" should be "Succeeded"
 * Example #2: Then the latest run of the flow "Webship Echo" should be "Failed"
 * Example #3: And the latest run of the flow "Order Echo" should be "Succeeded"
 * Example #4: But the latest run of the flow "Webship Doubler" should be "Succeeded"
 * Example #5: Then the latest run of the flow "Nightly Echo" should be "Running"
 */
Then(/^the latest run of the flow "([^"]+)" should be "([^"]+)"$/, OWN_LENGTH, ap.long(async function (name, status) {
  const page = this.page;
  const flow = await ap.flowNamed(this, name);
  // The runs list is read again (the page opened again, its latest row waited for the lookup length) until the run
  // has the status: webship-js's readUntil, within the pack's run length.
  const read = async () => {
    await openProjectPage(this, `runs?${new URLSearchParams({ flowId: flow.id })}`);
    const latest = page.getByRole('row').filter({ hasText: name }).first();
    await latest.waitFor({ timeout: ap.WAIT.lookup });
    return (await latest.innerText()).replace(/\s+/g, ' ').trim();
  };
  const seen = (await readUntil(this, read, (text) => text.includes(status), ap.WAIT.run)) || '';
  if (seen.includes(status)) { this.apRunFlow = flow; return; }
  throw ap.failure(page, `The latest run of the flow "${name}" is not "${status}".`, { found: seen ? `"${seen}"` : 'no run listed', hint: 'A run is listed once the flow has been called; check the flow\'s trigger.' });
}));

/**
 * Open the latest run of a flow from the runs list: its log opens on the canvas, each step marked.
 *
 * Example #1: When I open the latest run of the flow "Webship Echo"
 * Example #2: When I open the latest run of the flow "Order Echo"
 * Example #3: And I open the latest run of the flow "Webship Echo"
 * Example #4: Given I open the latest run of the flow "Webship Doubler"
 * Example #5: When I open the latest run of the flow "Nightly Echo"
 */
When(/^I open the latest run of the flow "([^"]+)"$/, OWN_LENGTH, ap.long(async function (name) {
  const page = this.page;
  const flow = await ap.flowNamed(this, name);
  await openProjectPage(this, `runs?${new URLSearchParams({ flowId: flow.id })}`);
  const latest = page.getByRole('row').filter({ hasText: name }).first();
  await latest.waitFor({ timeout: ap.WAIT.element }).catch(() => { throw ap.failure(page, `The flow "${name}" has no run in the runs list.`, { hint: 'Call the flow first.' }); });
  await latest.click();
  await page.waitForURL(/\/runs\/[^/?#]+/, { timeout: ap.WAIT.element });
}));

/**
 * The open run's log says how the run ended ("Run Succeeded", "Run Failed").
 *
 * Example #1: Then the run log should say "Run Succeeded"
 * Example #2: Then the run log should say "Run Failed"
 * Example #3: And the run log should say "Run Succeeded"
 * Example #4: But the run log should say "Run Succeeded"
 * Example #5: Then the run log should say "Run Failed"
 */
Then(/^the run log should say "(Run Succeeded|Run Failed)"$/, OWN_LENGTH, ap.long(async function (status) {
  const page = this.page;
  const shown = await page.getByText(status, { exact: true }).first().waitFor({ timeout: ap.WAIT.run }).then(() => true, () => false);
  if (!shown) throw ap.failure(page, `The run log does not say "${status}".`, { hint: 'Open a run first ("When I open the latest run of the flow …").' });
}));

/**
 * The open run's log shows a step, by its number and name as the canvas shows it ("2. Return Response"); opened, its
 * input or output shows a key with a value.
 *
 * Example #1: Then step 2 of the run log should show "value" "7"
 * Example #2: Then step 1 of the run log should show "value" "7"
 * Example #3: And step 2 of the run log should show "status" "200"
 * Example #4: But step 1 of the run log should show "order" "1001"
 * Example #5: Then step 3 of the run log should show "doubled" "14"
 */
Then(/^step (\d+) of the run log should show "([^"]+)" "([^"]*)"$/, async function (number, key, value) {
  const page = this.page;
  const name = Number(number) <= 1 ? 'trigger' : `step_${Number(number) - 1}`;
  const node = page.getByTestId(`rf__node-${name}`);
  await node.waitFor({ timeout: ap.WAIT.element }).catch(() => { throw ap.failure(page, `The run log has no step ${number}.`, { hint: 'Number the steps as the canvas does: 1 is the trigger.' }); });
  await node.click();
  const panel = page.getByTestId('right-sidebar');
  const pattern = new RegExp(`${ap.escape(key)}:?\\s*"?${ap.escape(value)}"?`);
  // webship-js's readUntil reads the side panel again until it shows the value, within the step length.
  const text = (await readUntil(this, () => panel.innerText(), (t) => pattern.test(t), ap.WAIT.element)) || '';
  if (pattern.test(text)) return;
  throw ap.failure(page, `Step ${number} of the run log does not show "${key}" "${value}".`, { found: ap.hide(this, text.replace(/\s+/g, ' ').slice(0, 200)), hint: 'Read the step\'s input and output in the side panel.' });
});

/**
 * Make a connection on the connections page ("New Connection"): the piece searched and picked, the connection's name,
 * and one field of its form with a value. The value is kept out of every report; the connection is removed at the
 * scenario's end.
 *
 * Example #1: When I create a "Activepieces Platform" connection named "Webship Key" with the "API Key" "made-up-key-1"
 * Example #2: When I create a "Activepieces Platform" connection named "Second Key" with the "API Key" "made-up-key-2"
 * Example #3: And I create a "Activepieces Platform" connection named "Test Key" with the "API Key" "abc123"
 * Example #4: Given I create a "Activepieces Platform" connection named "Key A" with the "API Key" "k-a"
 * Example #5: When I create a "Activepieces Platform" connection named "Key B" with the "API Key" "k-b"
 */
When(/^I create a "([^"]+)" connection named "([^"]+)" with the "([^"]+)" "([^"]*)"$/, async function (piece, name, field, value) {
  ap.remember(this, value);
  const page = this.page;
  const dialog = await openConnectDialog(this, piece, name);
  // A value setter, kept on purpose: webship-js has no fill yet that keeps a secret out of a trace (see setPassword).
  await dialog.getByLabel(field).evaluate((input, v) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, v);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
  const created = page.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname === '/api/v1/app-connections', { timeout: ap.WAIT.request });
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  const res = await created;
  const body = await res.json().catch(() => ({}));
  if (!res.ok()) throw ap.failure(page, `The platform did not save the connection (it answered ${res.status()}).`, { hint: 'Check the connection\'s fields.' });
  ap.trackConnection(this, body.id);
  await dialog.waitFor({ state: 'hidden', timeout: ap.WAIT.element }).catch(() => {});
});

/** The connections page with the piece picker, the piece chosen, and its "Connect to …" dialog with the name filled in. */
async function openConnectDialog(world, piece, name) {
  const page = world.page;
  await openProjectPage(world, 'connections');
  await page.getByRole('button', { name: 'New Connection', exact: true }).click();
  const picker = page.getByRole('dialog', { name: 'New Connection' });
  await picker.getByTestId('new-connection-search').fill(piece);
  const choice = picker.getByRole('button', { name: piece, exact: true });
  await choice.waitFor({ timeout: ap.WAIT.element }).catch(() => { throw ap.failure(page, `The piece "${piece}" is not offered for a new connection.`, { hint: 'Use the piece\'s name as the picker shows it.' }); });
  await choice.click();
  const dialog = page.getByRole('dialog', { name: /^Connect to / });
  await dialog.getByLabel('Connection Name').fill(name);
  return dialog;
}

/**
 * Try to save a connection with a required field left empty: the field is marked invalid, the dialog stays open, and
 * the platform has no connection of that name.
 *
 * Example #1: Then saving a "Activepieces Platform" connection named "Empty Key" without its "API Key" should be refused
 * Example #2: Then saving a "Activepieces Platform" connection named "No Key" without its "API Key" should be refused
 * Example #3: And saving a "Activepieces Platform" connection named "Blank" without its "API Key" should be refused
 * Example #4: But saving a "Activepieces Platform" connection named "Missing" without its "API Key" should be refused
 * Example #5: Then saving a "Activepieces Platform" connection named "Nothing" without its "API Key" should be refused
 */
Then(/^saving a "([^"]+)" connection named "([^"]+)" without its "([^"]+)" should be refused$/, async function (piece, name, field) {
  const page = this.page;
  const dialog = await openConnectDialog(this, piece, name);
  let sent = 0;
  const count = (r) => { if (r.method() === 'POST' && new URL(r.url()).pathname === '/api/v1/app-connections') sent += 1; };
  page.on('request', count);
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  const marked = await page.waitForFunction((label) => {
    const el = [...document.querySelectorAll('[role="dialog"] [aria-invalid="true"]')];
    return el.length > 0 && el.some((e) => (e.getAttribute('aria-label') || '').includes(label) || (e.id && document.querySelector(`label[for="${e.id}"]`) && document.querySelector(`label[for="${e.id}"]`).textContent.includes(label)));
  }, field, { timeout: ap.WAIT.element }).then(() => true, () => false);
  page.off('request', count);
  const open = await dialog.isVisible();
  const list = await ap.apiOk(this, 'GET', `/api/v1/app-connections?projectId=${(await ap.session(this, this.apSignedInAs || 'administrator')).projectId}&limit=1000`);
  const saved = (list.data || []).filter((c) => c.displayName === name);
  for (const c of saved) ap.trackConnection(this, c.id);
  if (!marked || !open || sent || saved.length) {
    throw ap.failure(page, `Saving the connection without its "${field}" was not refused as it should be.`, {
      found: `field marked invalid: ${marked}, dialog open: ${open}, requests sent: ${sent}, saved: ${saved.length}`,
      hint: 'A required field left empty must keep the dialog open, mark the field, and save nothing.',
    });
  }
  await page.keyboard.press('Escape');
});

/**
 * The connections page shows a connection by its whole name.
 *
 * Example #1: Then the connections page should show "Webship Key"
 * Example #2: Then the connections page should not show "Webship Key"
 * Example #3: And the connections page should show "Renamed Key"
 * Example #4: But the connections page should not show "Old Key"
 * Example #5: Then the connections page should show "Second Key"
 */
Then(/^the connections page should( not)? show "([^"]+)"$/, async function (not, name) {
  const page = this.page;
  await openProjectPage(this, 'connections');
  const target = row(page, name);
  const settled = await page.getByRole('row').nth(1).or(page.getByTestId('data-table-empty-state')).first().waitFor({ timeout: ap.WAIT.element }).then(() => true, () => false);
  const shown = settled && (not ? (await target.count()) > 0 : await target.first().waitFor({ timeout: ap.WAIT.element }).then(() => true, () => false));
  if (not ? shown : !shown) {
    throw ap.failure(page, `The connections page ${not ? 'shows' : 'does not show'} "${name}".`, { hint: not ? 'Was it deleted?' : 'Check its name, and the project of the signed-in account.' });
  }
});

/**
 * Rename a connection from its row ("Rename").
 *
 * Example #1: When I rename the connection "Webship Key" to "Webship Key Renamed"
 * Example #2: When I rename the connection "Second Key" to "Spare Key"
 * Example #3: And I rename the connection "Key A" to "Key C"
 * Example #4: Given I rename the connection "Old" to "New"
 * Example #5: When I rename the connection "Test Key" to "Live Key"
 */
When(/^I rename the connection "([^"]+)" to "([^"]+)"$/, async function (from, to) {
  const page = this.page;
  await openProjectPage(this, 'connections');
  const target = row(page, from);
  await target.first().waitFor({ timeout: ap.WAIT.element }).catch(() => { throw ap.failure(page, `There is no connection "${from}".`, { hint: 'Check its name.' }); });
  await clickLocator(page, target.getByTestId('connection-rename'), `the rename control of the connection "${from}"`, { world: this });
  const dialog = page.getByRole('dialog', { name: 'Rename Connection' });
  await renameInDialog(this, dialog, from, to, 'Rename', (r) => r.request().method() === 'POST' && /^\/api\/v1\/app-connections\/[^/]+$/.test(new URL(r.url()).pathname), 'connection');
});

/**
 * Delete a connection: its row ticked, "Delete (1)", then "Delete" in the dialog.
 *
 * Example #1: When I delete the connection "Webship Key"
 * Example #2: When I delete the connection "Webship Key Renamed"
 * Example #3: And I delete the connection "Second Key"
 * Example #4: Given I delete the connection "Old Key"
 * Example #5: Then I delete the connection "Key A"
 */
When(/^I delete the connection "([^"]+)"$/, async function (name) {
  const page = this.page;
  await openProjectPage(this, 'connections');
  const target = row(page, name);
  await target.first().waitFor({ timeout: ap.WAIT.element }).catch(() => { throw ap.failure(page, `There is no connection "${name}".`, { hint: 'Check its name.' }); });
  await target.getByRole('checkbox').click();
  await page.getByRole('button', { name: /^Delete \(\d+\)$/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Delete Connections' });
  const gone = page.waitForResponse((r) => r.request().method() === 'DELETE' && /^\/api\/v1\/app-connections\/[^/]+$/.test(new URL(r.url()).pathname), { timeout: ap.WAIT.request });
  await dialog.getByRole('button', { name: 'Delete', exact: true }).click();
  const res = await gone;
  if (!res.ok()) throw ap.failure(page, `The platform did not delete the connection (it answered ${res.status()}).`, { hint: 'Check that the account may delete connections.' });
});

/**
 * Platform Admin > Users lists an account by its e-mail address with a role ("Admin", "Member"). The administrator's
 * page.
 *
 * Example #1: Then the platform's users should list "member@example.com" as "Member"
 * Example #2: Then the platform's users should list "administrator@example.com" as "Admin"
 * Example #3: And the platform's users should list "member@example.com" as "Member"
 * Example #4: But the platform's users should list "editor@example.com" as "Member"
 * Example #5: Then the platform's users should list "owner@example.org" as "Admin"
 */
Then(/^the platform's users should list "([^"]+)" as "([^"]+)"$/, async function (email, role) {
  const page = this.page;
  if (!this.apSignedInAs) await ap.openSession(this, 'administrator');
  await gotoUrl(page, `${ap.base(this)}/platform/users`);
  const target = page.getByRole('row').filter({ hasText: email }).first();
  const shown = await target.waitFor({ timeout: ap.WAIT.element }).then(() => true, () => false);
  const text = shown ? (await target.innerText()).replace(/\s+/g, ' ') : '';
  if (!shown || !text.includes(role)) {
    throw ap.failure(page, `The platform's users do not list "${email}" as "${role}".`, { found: text ? `"${text}"` : 'no such row', hint: 'Platform Admin > Users is the administrator\'s page; check the address and the role.' });
  }
});

/**
 * Platform Admin is closed to the signed-in account: its users page sends it back to its own project, and shows no
 * user of the platform.
 *
 * Example #1: Then the platform admin should be closed to me
 * Example #2: And the platform admin should be closed to me
 * Example #3: But the platform admin should be closed to me
 * Example #4: Then the platform admin should be closed to me
 * Example #5: And the platform admin should be closed to me
 */
Then(/^the platform admin should be closed to me$/, async function () {
  const page = this.page;
  await gotoUrl(page, `${ap.base(this)}/platform/users`);
  const sentAway = await page.waitForURL((u) => !u.pathname.startsWith('/platform'), { timeout: ap.WAIT.element }).then(() => true, () => false);
  const users = await page.getByRole('row').filter({ hasText: '@' }).count();
  if (!sentAway || users) {
    throw ap.failure(page, 'Platform Admin is open to this account.', { found: `${new URL(page.url()).pathname}, ${users} user row(s)`, hint: 'Only the platform\'s administrators may open Platform Admin.' });
  }
});
