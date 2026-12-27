'use strict';

// The flow builder: a new flow, its trigger and its steps, a test of a step and of the whole flow, publishing, and a
// call to the published flow's webhook.
//
// A step is named by its number on the canvas, as a person reads it ("1. Catch Webhook", "2. Code"): step 1 is the
// trigger, and in a flow without branches step n is the (n - 1)th action after it. Every flow a scenario makes is
// removed at its end. The waits are the platform's own answers: the flow's save after an edit, the step test's run,
// the test run's result, the publish call.

const { When, Then } = require('@cucumber/cucumber');
const ap = require('./activepieces-support');
const { OWN_LENGTH, readUntil, clickLocator, smartSettle, gotoUrl } = require('webship-js/tests/step-definitions/webship');

const FLOW_SAVE = /^\/api\/v1\/flows\/[^/]+$/;

/** The step's name inside the flow for its number on the canvas: 1 is the trigger, 2 is step_1, … */
function stepName(number) {
  const n = Number(number);
  return n <= 1 ? 'trigger' : `step_${n - 1}`;
}

/** The side panel of the open step. */
/** Wait for a button to become enabled (a form of the side panel saved), up to the time of an element. */
async function expectEnabled(page, button) {
  // webship-js's readUntil reads the button again until it is enabled, within the step length (no sleep).
  const disabled = await readUntil(ap.world(), () => button.isDisabled(), (d) => d === false, ap.WAIT.element);
  if (disabled !== false) throw ap.failure(page, 'The button stayed disabled.', { hint: 'A required input of the step is still empty: the side panel marks it with "*".' });
}

function sidebar(page) {
  return page.getByTestId('right-sidebar');
}

/** The builder must be open (a flow made or opened by an earlier step). */
function builder(world) {
  if (!world.apBuilder) {
    throw ap.friendly({ message: 'No flow is open in the builder.', hint: 'Start with "When I create a flow named "…"" (or open one) before this step.' });
  }
  return world.apBuilder;
}

/** Wait for the flow's save that follows an edit. */
function saved(page) {
  return page.waitForResponse((r) => r.request().method() === 'POST' && FLOW_SAVE.test(new URL(r.url()).pathname), { timeout: ap.WAIT.request });
}

/** Replace the whole text of an editor (code or JSON) of the open step, and wait for the flow's save. */
async function replaceEditor(world, testId, text) {
  const page = world.page;
  const field = sidebar(page).getByTestId(testId).getByRole('textbox');
  await field.waitFor({ timeout: ap.WAIT.element }).catch(() => { throw ap.failure(page, `The open step has no ${testId === 'code-editor' ? 'code' : 'JSON'} editor.`, { hint: 'Open the step that has one (a Code step, or Return Response with a JSON body).' }); });
  const save = saved(page);
  await field.click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.insertText(text);
  await save;
}

/** Pick a piece and one of its triggers or actions in the open piece picker. */
async function pick(world, piece, item) {
  const page = world.page;
  const search = page.getByTestId('pieces-search-input');
  await search.waitFor({ timeout: ap.WAIT.element });
  await search.fill(piece);
  const choice = page.getByTestId(`action-or-trigger-${item}`).first();
  // A search lists the matching triggers and actions at once for most pieces; for others (and the built-in Code,
  // Router and Loop) it lists the piece, whose entry shows them.
  let found = await choice.waitFor({ timeout: ap.WAIT.lookup }).then(() => true, () => false);
  if (!found) {
    const entry = page.getByRole('dialog').getByTestId(piece).first();
    if (await entry.isVisible().catch(() => false)) await entry.click();
    found = await choice.waitFor({ timeout: ap.WAIT.element }).then(() => true, () => false);
  }
  if (!found) {
    const listed = await page.locator('[data-testid^="action-or-trigger-"]').evaluateAll((els) => els.map((e) => e.dataset.testid.replace(/^action-or-trigger-/, ''))).catch(() => []);
    throw ap.failure(page, `The piece picker has no "${item}" for "${piece}".`, { found: listed.slice(0, 12).map((t) => `"${t}"`).join(', ') || 'nothing', hint: 'Use the names the picker shows, for example "Catch Webhook" of "Webhook".' });
  }
  await choice.click();
  await search.waitFor({ state: 'hidden', timeout: ap.WAIT.element }).catch(() => {});
}

/**
 * Make a new flow from the automations page ("Start from scratch" in an empty project, "Create New" > "New Flow"
 * otherwise) and name it in the builder's breadcrumb. The flow is removed at the scenario's end.
 *
 * Example #1: When I create a flow named "Webship Doubler"
 * Example #2: When I create a flow named "Order Echo"
 * Example #3: And I create a flow named "Nightly Report"
 * Example #4: Given I create a flow named "Webship Echo"
 * Example #5: When I create a flow named "A flow with spaces"
 */
When(/^I create a flow named "([^"]+)"$/, OWN_LENGTH, ap.long(async function (name) {
  const page = this.page;
  if (!this.apSignedInAs) await ap.openSession(this, 'administrator');
  await gotoUrl(page, await ap.projectPath(this, 'automations'));
  const scratch = page.getByRole('button', { name: 'Start from scratch' }).first();
  const createNew = page.getByRole('button', { name: 'Create New' });
  await scratch.or(createNew).first().waitFor({ timeout: ap.WAIT.element });
  // The page can show its buttons a moment before it answers them, and the list renders them again while it loads:
  // the page settles first (webship-js's smartSettle, within the lookup length), then one click as a person makes it.
  await smartSettle(page, ap.WAIT.lookup);
  const created = page.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname === '/api/v1/flows', { timeout: ap.WAIT.request }).catch(() => null);
  if (await createNew.isVisible()) {
    await clickLocator(page, createNew, '"Create New"', { world: this });
    await clickLocator(page, page.getByRole('menuitem', { name: 'New Flow' }), '"New Flow"', { world: this });
  } else {
    await clickLocator(page, scratch, '"Start from scratch"', { world: this });
  }
  const res = await created;
  if (!res) throw ap.failure(page, 'The platform made no flow: "Start from scratch" (or "Create New" > "New Flow") sent nothing.', { hint: 'Check that the account may make flows in its project.' });
  const flow = await res.json().catch(() => ({}));
  if (!res.ok() || !flow.id) throw ap.failure(page, `The platform did not make the flow (it answered ${res.status()}).`, { hint: 'Check that the account may make flows in its project.' });
  ap.trackFlow(this, flow.id);
  this.apBuilder = { flowId: flow.id, name };
  const breadcrumb = page.getByRole('navigation', { name: 'breadcrumb' });
  // A new flow's builder loads its canvas first; its name shows in the breadcrumb a moment later.
  await breadcrumb.getByText('Untitled', { exact: true }).click({ timeout: ap.WAIT.request });
  await page.keyboard.press('ControlOrMeta+a');
  const save = saved(page);
  await page.keyboard.insertText(name);
  await page.keyboard.press('Enter');
  await save;
  await breadcrumb.getByText(name, { exact: true }).waitFor({ timeout: ap.WAIT.element });
}));

/**
 * Choose the flow's trigger: click step 1 of the canvas, search the piece, and pick its trigger.
 *
 * Example #1: When I choose the "Catch Webhook" trigger of "Webhook"
 * Example #2: When I choose the "Every Day" trigger of "Schedule"
 * Example #3: And I choose the "Catch Webhook" trigger of "Webhook"
 * Example #4: Given I choose the "Manual Trigger" trigger of "Manual Trigger"
 * Example #5: When I choose the "Every Hour" trigger of "Schedule"
 */
When(/^I choose the "([^"]+)" trigger of "([^"]+)"$/, OWN_LENGTH, ap.long(async function (trigger, piece) {
  builder(this);
  const page = this.page;
  await page.getByTestId('rf__node-trigger').click();
  await pick(this, piece, trigger);
  await sidebar(page).waitFor({ timeout: ap.WAIT.element });
}));

/**
 * Add an action after a step of the canvas: the "+" after it, the piece searched, and its action picked. The new
 * step opens in the side panel.
 *
 * Example #1: When I add the "Code" action of "Code" after step 1
 * Example #2: When I add the "Return Response" action of "Webhook" after step 2
 * Example #3: And I add the "Delay For" action of "Delay" after step 2
 * Example #4: Given I add the "Send HTTP request" action of "HTTP" after step 1
 * Example #5: When I add the "Code" action of "Code" after step 3
 */
When(/^I add the "([^"]+)" action of "([^"]+)" after step (\d+)$/, OWN_LENGTH, ap.long(async function (action, piece, number) {
  builder(this);
  const page = this.page;
  await page.getByRole('button', { name: 'Fit to view', exact: true }).click().catch(() => {});
  const plus = page.locator(`[data-testid="add-action-button"][data-parent-step="${stepName(number)}"][data-step-location="AFTER"]`);
  const there = await plus.waitFor({ timeout: ap.WAIT.element }).then(() => true, () => false);
  if (!there) throw ap.failure(page, `There is no "+" after step ${number} on the canvas.`, { hint: 'Number the steps as the canvas does: 1 is the trigger, then 2, 3, … in order.' });
  await plus.click();
  await pick(this, piece, action);
}));

/**
 * Give the open step an input of its own (the "Add Item" list of a Code step): a key, and a value that may name data
 * of an earlier step ("{{trigger['queryParams']['value']}}").
 *
 * Example #1: When I give the step the input "value" with "{{trigger['queryParams']['value']}}"
 * Example #2: When I give the step the input "name" with "Webship"
 * Example #3: And I give the step the input "count" with "3"
 * Example #4: Given I give the step the input "value" with "21"
 * Example #5: When I give the step the input "label" with "{{trigger['body']['label']}}"
 */
When(/^I give the step the input "([^"]+)" with "([^"]*)"$/, async function (key, value) {
  builder(this);
  const page = this.page;
  const panel = sidebar(page);
  await panel.getByRole('button', { name: 'Add Item' }).click();
  await panel.getByRole('textbox', { name: 'Key', exact: true }).last().fill(key);
  const save = saved(page);
  await panel.getByRole('textbox', { name: 'Value', exact: true }).last().click();
  await page.keyboard.insertText(value);
  await save;
});

/**
 * Replace the code of the open Code step.
 *
 * Example #1: When I set the code of the step to:
 * Example #2: And I set the code of the step to:
 * Example #3: Given I set the code of the step to:
 * Example #4: When I set the code of the step to:
 * Example #5: Then I set the code of the step to:
 */
When(/^I set the code of the step to:$/, async function (code) {
  builder(this);
  await replaceEditor(this, 'code-editor', code);
});

/**
 * Replace the JSON body of the open step (Return Response with a JSON body).
 *
 * Example #1: When I set the JSON body of the step to:
 * Example #2: And I set the JSON body of the step to:
 * Example #3: Given I set the JSON body of the step to:
 * Example #4: When I set the JSON body of the step to:
 * Example #5: Then I set the JSON body of the step to:
 */
When(/^I set the JSON body of the step to:$/, async function (json) {
  builder(this);
  await replaceEditor(this, 'json-editor', json);
});

/**
 * Test the webhook trigger the way a person does: "Test Trigger", then a call to the webhook's test address (the
 * live address and "/test") with a query parameter, repeated until the panel shows it as sample data.
 *
 * Example #1: When I test the trigger with a call that has "value" "21"
 * Example #2: When I test the trigger with a call that has "order" "1001"
 * Example #3: And I test the trigger with a call that has "name" "Webship"
 * Example #4: Given I test the trigger with a call that has "value" "7"
 * Example #5: When I test the trigger with a call that has "city" "Amman"
 */
When(/^I test the trigger with a call that has "([^"]+)" "([^"]*)"$/, OWN_LENGTH, ap.long(async function (key, value) {
  const flow = builder(this);
  const page = this.page;
  const url = await ap.webhookUrl(this, flow.flowId);
  const test = page.getByTestId('test-trigger-button');
  // A webhook trigger of the newer piece (0.3 on) asks for its authentication, and "Test Trigger" waits for an
  // answer. The calls of this step carry none, so it is the open address ("None"), as the older piece had it.
  const open = sidebar(page).getByText('Open URL', { exact: true });
  if (await open.isVisible().catch(() => false) && await test.isDisabled().catch(() => false)) {
    await open.click();
    await expectEnabled(page, test);
  }
  await test.click();
  await page.getByRole('button', { name: 'Generate Sample Data' }).waitFor({ timeout: ap.WAIT.element }).catch(() => {});
  const sample = sidebar(page).getByRole('button', { name: `${key} ${value}` }).or(sidebar(page).getByRole('button', { name: `${key}: ${value}` })).first();
  // Call the trigger's test address, then look (the lookup length) for the sample: again until it shows, with
  // webship-js's readUntil, within the pack's run length.
  const call = async () => {
    await page.request.get(`${url}/test?${new URLSearchParams({ [key]: value })}`, { failOnStatusCode: false }).catch(() => null);
    return sample.waitFor({ timeout: ap.WAIT.lookup }).then(() => true, () => false);
  };
  if (!(await readUntil(this, call, Boolean, ap.WAIT.run))) {
    throw ap.failure(page, `The trigger shows no sample data with "${key}" "${value}" after calls to its test address.`, { hint: 'Check that the trigger is "Catch Webhook" and that the platform\'s webhook address (AP_FRONTEND_URL) answers from this machine.' });
  }
  this.apBuilder.sample = { key, value };
}));

/**
 * Test the open step: "Test Step", and its result in the panel ("Tested Successfully" or "Test Failed").
 *
 * Example #1: When I test the step
 * Example #2: And I test the step
 * Example #3: Then I test the step
 * Example #4: Given I test the step
 * Example #5: When I test the step
 */
When(/^I test the step$/, OWN_LENGTH, ap.long(async function () {
  builder(this);
  const page = this.page;
  const started = page.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname === '/api/v1/sample-data/test-step', { timeout: ap.WAIT.request });
  await sidebar(page).getByTestId('test-step-button').click();
  const res = await started;
  if (!res.ok()) throw ap.failure(page, `The platform did not start the step's test (it answered ${res.status()}).`, { hint: 'Check that the step has every input it needs.' });
  const ok = sidebar(page).getByText('Tested Successfully');
  const bad = sidebar(page).getByText('Test Failed');
  await ok.or(bad).first().waitFor({ timeout: ap.WAIT.run }).catch(() => {});
  this.apBuilder.stepTest = (await ok.isVisible()) ? 'succeeded' : ((await bad.isVisible()) ? 'failed' : 'no result');
}));

/**
 * The step's test succeeded, and its output shows a key with a value.
 *
 * Example #1: Then the step test should succeed with "doubled" "42"
 * Example #2: Then the step test should succeed with "greeting" "Hello Webship"
 * Example #3: And the step test should succeed with "total" "3"
 * Example #4: Then the step test should succeed with "doubled" "14"
 * Example #5: But the step test should succeed with "name" "Webship"
 */
Then(/^the step test should succeed with "([^"]+)" "([^"]*)"$/, async function (key, value) {
  const flow = builder(this);
  const page = this.page;
  if (flow.stepTest !== 'succeeded') {
    const said = await sidebar(page).innerText().catch(() => '');
    throw ap.failure(page, `The step test did not succeed (${flow.stepTest || 'not run'}).`, { found: ap.hide(this, said.split('\n').slice(0, 6).join(' | ')), hint: 'Read the step\'s output in the side panel: the error is there.' });
  }
  const output = sidebar(page).getByRole('tabpanel', { name: 'Friendly View' });
  const pattern = new RegExp(`${ap.escape(key)}:?\\s*"?${ap.escape(value)}"?`);
  const shown = await page.waitForFunction(({ src, flags }) => {
    const panel = document.querySelector('[data-testid="right-sidebar"] [role="tabpanel"]');
    return panel && new RegExp(src, flags).test(panel.innerText);
  }, { src: pattern.source, flags: pattern.flags }, { timeout: ap.WAIT.element }).then(() => true, () => false);
  if (!shown) {
    throw ap.failure(page, `The step's output does not show "${key}" "${value}".`, { found: ap.hide(this, (await output.innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 200)), hint: 'Check the step\'s code or inputs.' });
  }
});

/**
 * Test the whole flow ("Test Flow") with the trigger's sample data, and wait for the run's result.
 *
 * Example #1: When I test the whole flow
 * Example #2: And I test the whole flow
 * Example #3: Then I test the whole flow
 * Example #4: Given I test the whole flow
 * Example #5: When I test the whole flow
 */
When(/^I test the whole flow$/, OWN_LENGTH, ap.long(async function () {
  builder(this);
  const page = this.page;
  await page.getByRole('button', { name: /^Test Flow/ }).click();
  const ok = page.getByText('Run Succeeded');
  const bad = page.getByText('Run Failed');
  await ok.or(bad).first().waitFor({ timeout: ap.WAIT.run }).catch(() => {});
  this.apBuilder.flowTest = (await ok.isVisible()) ? 'Run Succeeded' : ((await bad.isVisible()) ? 'Run Failed' : 'no result');
}));

/**
 * The flow's test run ended as named, then the builder goes back to editing ("Edit flow").
 *
 * Example #1: Then the flow test should end with "Run Succeeded"
 * Example #2: Then the flow test should end with "Run Failed"
 * Example #3: And the flow test should end with "Run Succeeded"
 * Example #4: But the flow test should end with "Run Succeeded"
 * Example #5: Then the flow test should end with "Run Failed"
 */
Then(/^the flow test should end with "(Run Succeeded|Run Failed)"$/, async function (wanted) {
  const flow = builder(this);
  const page = this.page;
  if (flow.flowTest !== wanted) {
    throw ap.failure(page, `The flow test ended with "${flow.flowTest}", not "${wanted}".`, { hint: 'Open the steps of the test run on the canvas: the failed one is marked.' });
  }
  await page.getByRole('button', { name: 'Edit flow', exact: true }).click().catch(() => {});
});

/**
 * Publish the flow ("Publish") and wait for the platform's answer and for the button to go.
 *
 * Example #1: When I publish the flow
 * Example #2: And I publish the flow
 * Example #3: Then I publish the flow
 * Example #4: Given I publish the flow
 * Example #5: When I publish the flow
 */
When(/^I publish the flow$/, OWN_LENGTH, ap.long(async function () {
  builder(this);
  const page = this.page;
  const button = page.getByRole('button', { name: 'Publish', exact: true });
  const published = page.waitForResponse((r) => r.request().method() === 'POST' && FLOW_SAVE.test(new URL(r.url()).pathname) && (r.request().postDataJSON() || {}).type === 'LOCK_AND_PUBLISH', { timeout: ap.WAIT.request });
  await button.click();
  const res = await published;
  if (!res.ok()) throw ap.failure(page, `The platform did not publish the flow (it answered ${res.status()}).`, { hint: 'Every step must be valid: the canvas marks the one that is not.' });
  await button.waitFor({ state: 'hidden', timeout: ap.WAIT.run }).catch(() => {});
}));

/**
 * Call the published flow's webhook and wait for its answer (the address and "/sync", which waits for a Return
 * Response step): the answer is JSON with a key and a value. Tried for a while: a newly published flow takes a moment
 * to listen.
 *
 * Example #1: Then a call to the flow's webhook with "value" "50" should answer "doubled" "100"
 * Example #2: Then a call to the flow's webhook with "name" "Webship" should answer "greeting" "Hello Webship"
 * Example #3: And a call to the flow's webhook with "value" "7" should answer "doubled" "14"
 * Example #4: Then a call to the flow's webhook with "order" "1001" should answer "status" "received"
 * Example #5: But a call to the flow's webhook with "value" "1" should answer "doubled" "2"
 */
Then(/^a call to the flow's webhook with "([^"]+)" "([^"]*)" should answer "([^"]+)" "([^"]*)"$/, OWN_LENGTH, ap.long(async function (key, value, outKey, outValue) {
  const flow = builder(this);
  const page = this.page;
  const url = `${await ap.webhookUrl(this, flow.flowId)}/sync?${new URLSearchParams({ [key]: value })}`;
  // Call until the flow listens (an answer 200), with webship-js's readUntil within the pack's run length: once it
  // answered, another call would give the same answer.
  const call = async () => {
    const res = await page.request.get(url, { failOnStatusCode: false, timeout: ap.WAIT.request }).catch((e) => ({ status: () => 0, text: async () => e.message }));
    const text = await res.text();
    let body = null;
    try { body = JSON.parse(text); } catch (e) { body = null; }
    return { status: res.status(), text, body };
  };
  const answer = await readUntil(this, call, (a) => a.status === 200, ap.WAIT.run);
  const last = answer ? `${answer.status} ${answer.text.slice(0, 160)}` : 'no answer';
  if (answer && answer.status === 200 && answer.body && String(answer.body[outKey]) === outValue) return;
  throw ap.failure(page, `The flow's webhook did not answer "${outKey}" "${outValue}".`, { found: ap.hide(this, last), hint: 'Check that the flow is published and ends with a Return Response step.' });
}));

module.exports = { stepName };
