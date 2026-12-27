'use strict';

// Signing in and out of the automations platform, and the refusals of its sign-in and sign-up forms.
//
// The accounts are worldParameters.users of cucumber.js ({ handle: { email, password } }): the build makes them, and
// no step makes or removes one. A password goes on its field from inside the page, never through an action that types
// it (an action's arguments are what a trace keeps).

const { Given, When, Then } = require('@cucumber/cucumber');
const ap = require('./activepieces-support');
const { gotoUrl } = require('webship-js/tests/step-definitions/webship');

/**
 * Set a password on its field from inside the page, the way the field's own input event expects. A value setter, kept
 * on purpose: webship-js has no fill yet that keeps a secret out of a trace (a fill's arguments are what a trace
 * keeps; npm run test:secrets checks it). It goes once webship-js has one.
 */
async function setPassword(world, locator, value) {
  await locator.evaluate((input, v) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, v);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, value);
}

/** The sign-in form, on the page: the password way, and the sign-in side of the card (not the sign-up side). */
async function signInForm(world) {
  const page = world.page;
  await gotoUrl(page, `${ap.base(world)}/sign-in`);
  await page.evaluate(() => { window.localStorage.removeItem('token'); });
  await page.reload({ waitUntil: 'domcontentloaded' });
  const email = page.getByTestId('sign-in-email');
  const usePassword = page.getByTestId('auth-use-password');
  const signUpEmail = page.getByTestId('sign-up-email');
  await email.or(usePassword).or(signUpEmail).first().waitFor({ timeout: ap.WAIT.element });
  if (await usePassword.isVisible()) await usePassword.click();
  if (!(await email.isVisible())) {
    const switchMode = page.getByTestId('auth-switch-mode');
    if (!(await switchMode.count())) {
      throw ap.failure(page, 'The sign-in card offers only to create an account: the platform has no account yet.', { hint: 'Build the platform with its accounts first (the first account made becomes its administrator).' });
    }
    await switchMode.click();
    await email.waitFor({ timeout: ap.WAIT.element });
  }
}

/** The sign-up side of the card. */
async function signUpForm(world) {
  const page = world.page;
  await gotoUrl(page, `${ap.base(world)}/sign-up`);
  await page.evaluate(() => { window.localStorage.removeItem('token'); });
  await page.reload({ waitUntil: 'domcontentloaded' });
  const email = page.getByTestId('sign-up-email');
  const signInEmail = page.getByTestId('sign-in-email');
  const usePassword = page.getByTestId('auth-use-password');
  await email.or(signInEmail).or(usePassword).first().waitFor({ timeout: ap.WAIT.element });
  if (await usePassword.isVisible()) await usePassword.click();
  if (!(await email.isVisible())) {
    await page.getByTestId('auth-switch-mode').click();
    await email.waitFor({ timeout: ap.WAIT.element });
  }
}

/**
 * Open the platform with an account's session, signed in through the platform's sign-in API once a run (the same
 * call its sign-in form makes) and kept for the rest of the run. The page lands on the account's automations.
 *
 * Example #1: Given I am signed in to the automations platform as "administrator"
 * Example #2: Given I am signed in to the automations platform as "member"
 * Example #3: Given I am signed in to the automations platform as "builder"
 * Example #4: When I am signed in to the automations platform as "administrator"
 * Example #5: And I am signed in to the automations platform as "member"
 */
Given(/^I am signed in to the automations platform as "([^"]+)"$/, async function (handle) {
  await ap.openSession(this, handle);
  await gotoUrl(this.page, await ap.projectPath(this, 'automations'));
  await this.page.getByRole('tab', { name: 'Automations' }).or(this.page.getByRole('heading', { name: /Get started/ })).first()
    .waitFor({ timeout: ap.WAIT.element })
    .catch(() => { throw ap.failure(this.page, `The automations of "${handle}" did not open.`, { hint: 'Check that the account has a project, and that the platform answers at the launch URL.' }); });
});

/**
 * Sign in through the sign-in form, as a person does: e-mail address, password, "Sign in". The page waits until it has
 * left the sign-in page with a session.
 *
 * Example #1: When I sign in to the automations platform through its form as "administrator"
 * Example #2: When I sign in to the automations platform through its form as "member"
 * Example #3: Given I sign in to the automations platform through its form as "administrator"
 * Example #4: And I sign in to the automations platform through its form as "member"
 * Example #5: When I sign in to the automations platform through its form as "reviewer"
 */
When(/^I sign in to the automations platform through its form as "([^"]+)"$/, async function (handle) {
  const { email, password } = ap.account(this, handle);
  const page = this.page;
  await signInForm(this);
  await page.getByTestId('sign-in-email').fill(email);
  await setPassword(this, page.getByTestId('sign-in-password'), password);
  await page.getByTestId('sign-in-button').click();
  const signedIn = await page.waitForFunction(() => Boolean(window.localStorage.getItem('token')) && !/^\/(sign-in|sign-up)/.test(window.location.pathname), null, { timeout: ap.WAIT.request })
    .then(() => true, () => false);
  if (!signedIn) {
    const said = await page.getByTestId('sign-in-error').innerText().catch(() => '');
    throw ap.failure(page, `The sign-in form did not sign "${handle}" in${said ? `: "${said}"` : ''}.`, { hint: `Check worldParameters.users.${handle} (its e-mail address and password).` });
  }
  this.apSignedInAs = handle;
});

/**
 * Try a password the platform must refuse for an account: the form is sent, the page stays on the sign-in page and
 * keeps no session.
 *
 * Example #1: When I try to sign in to the automations platform as "administrator" with a wrong password
 * Example #2: When I try to sign in to the automations platform as "member" with a wrong password
 * Example #3: And I try to sign in to the automations platform as "administrator" with a wrong password
 * Example #4: Given I try to sign in to the automations platform as "member" with a wrong password
 * Example #5: When I try to sign in to the automations platform as "reviewer" with a wrong password
 */
When(/^I try to sign in to the automations platform as "([^"]+)" with a wrong password$/, async function (handle) {
  const { email, password } = ap.account(this, handle);
  const page = this.page;
  const wrong = `${password}-not-${Date.now()}`;
  ap.remember(this, wrong);
  await signInForm(this);
  await page.getByTestId('sign-in-email').fill(email);
  await setPassword(this, page.getByTestId('sign-in-password'), wrong);
  const answered = page.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname === '/api/v1/authentication/sign-in', { timeout: ap.WAIT.request });
  await page.getByTestId('sign-in-button').click();
  this.apSignInStatus = (await answered).status();
});

/**
 * The refusal of the sign-in form: its message, the page still on the sign-in page, and no session kept.
 *
 * Example #1: Then the sign-in form should refuse it with "Invalid email or password"
 * Example #2: Then the sign-in form should refuse it with "Invalid email"
 * Example #3: And the sign-in form should refuse it with "Invalid email or password"
 * Example #4: Then the sign-in form should refuse it with "or password"
 * Example #5: But the sign-in form should refuse it with "Invalid email or password"
 */
Then(/^the sign-in form should refuse it with "([^"]+)"$/, async function (message) {
  const page = this.page;
  const error = page.getByTestId('sign-in-error');
  const shown = await error.waitFor({ timeout: ap.WAIT.element }).then(() => true, () => false);
  const text = shown ? (await error.innerText()).trim() : '';
  if (!text.includes(message)) {
    throw ap.failure(page, `The sign-in form did not refuse with "${message}".`, { found: text ? `"${text}"` : 'no message', hint: 'Read the message under the password field: it is the platform\'s own words.' });
  }
  const token = await page.evaluate(() => window.localStorage.getItem('token'));
  if (token || !new URL(page.url()).pathname.startsWith('/sign-in')) {
    throw ap.failure(page, 'The sign-in form showed its refusal, but the browser has a session or has left the sign-in page.', { hint: 'A refused sign-in must open no session.' });
  }
});

/**
 * Sign out through the account menu at the foot of the side bar ("Sign out"), as a person does.
 *
 * Example #1: When I sign out of the automations platform
 * Example #2: And I sign out of the automations platform
 * Example #3: Then I sign out of the automations platform
 * Example #4: Given I sign out of the automations platform
 * Example #5: But I sign out of the automations platform
 */
When(/^I sign out of the automations platform$/, async function () {
  const page = this.page;
  const { email } = ap.account(this, this.apSignedInAs || 'administrator');
  const menu = page.getByRole('button', { name: new RegExp(ap.escape(email)) }).last();
  await menu.waitFor({ timeout: ap.WAIT.element }).catch(() => { throw ap.failure(page, 'The account menu was not found, so the step could not sign out.', { hint: 'Open a page of the platform first, signed in.' }); });
  await menu.click();
  await page.getByRole('menuitem', { name: /sign out|log out/i }).click();
  await page.waitForURL((u) => u.pathname.startsWith('/sign-in'), { timeout: ap.WAIT.element }).catch(() => {});
  this.apSignedInAs = null;
});

/**
 * The browser is signed out: on the sign-in page, with no session token kept.
 *
 * Example #1: Then I should be signed out of the automations platform
 * Example #2: And I should be signed out of the automations platform
 * Example #3: Then I should be signed out of the automations platform
 * Example #4: But I should be signed out of the automations platform
 * Example #5: Given I should be signed out of the automations platform
 */
Then(/^I should be signed out of the automations platform$/, async function () {
  const page = this.page;
  await gotoUrl(page, `${ap.base(this)}/`);
  const out = await page.waitForURL((u) => u.pathname.startsWith('/sign-in') || u.pathname.startsWith('/sign-up'), { timeout: ap.WAIT.element }).then(() => true, () => false);
  const token = await page.evaluate(() => window.localStorage.getItem('token'));
  if (!out || token) {
    throw ap.failure(page, 'The browser is still signed in to the automations platform.', { hint: token ? 'A session token is still kept in the browser.' : 'Its home page did not send it to the sign-in page.' });
  }
});

/**
 * Try to make an account through the sign-up form. The refusals only: a scenario never makes an account (the build
 * does), so the address is a new one the platform must refuse, or the form's own rules refuse the values.
 *
 * Example #1: When I try to sign up to the automations platform as "visitor@example.org" with the password "dD.123123ddd"
 * Example #2: When I try to sign up to the automations platform as "visitor@example.org" with the password "plain"
 * Example #3: And I try to sign up to the automations platform as "someone@example.com" with the password "dD.123123ddd"
 * Example #4: Given I try to sign up to the automations platform as "guest@example.org" with the password "nospecial123"
 * Example #5: When I try to sign up to the automations platform as "x@example.org" with the password "a.b"
 */
When(/^I try to sign up to the automations platform as "([^"]+)" with the password "([^"]*)"$/, async function (email, password) {
  const page = this.page;
  this.apSignUpEmail = email;
  this.apSignUpCalls = [];
  page.on('request', (r) => { if (r.method() === 'POST' && new URL(r.url()).pathname === '/api/v1/authentication/sign-up') this.apSignUpCalls.push(r.url()); });
  await signUpForm(this);
  await page.getByTestId('sign-up-first-name').fill('Visiting');
  await page.getByTestId('sign-up-last-name').fill('Tester');
  await page.getByTestId('sign-up-email').fill(email);
  await setPassword(this, page.getByTestId('sign-up-password'), password);
  const answered = page.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname === '/api/v1/authentication/sign-up', { timeout: ap.WAIT.lookup }).catch(() => null);
  await page.getByTestId('sign-up-button').click();
  await answered;
});

/**
 * The refusal of the sign-up form: its message (a field's error, or the platform's own answer), and no account made
 * for the address it was given.
 *
 * Example #1: Then the sign-up form should refuse it with "Sign up is restricted"
 * Example #2: Then the sign-up form should refuse it with "Password must contain at least one special character"
 * Example #3: And the sign-up form should refuse it with "You need an invitation to join"
 * Example #4: Then the sign-up form should refuse it with "Email is required"
 * Example #5: But the sign-up form should refuse it with "Sign up is restricted. You need an invitation to join."
 */
Then(/^the sign-up form should refuse it with "([^"]+)"$/, async function (message) {
  const page = this.page;
  const said = page.getByTestId('sign-up-server-error').or(page.locator('form p').filter({ hasText: message })).first();
  const shown = await said.waitFor({ timeout: ap.WAIT.element }).then(() => true, () => false);
  const text = shown ? (await said.innerText()).trim() : '';
  if (!text.includes(message)) {
    const all = (await page.locator('form p').allInnerTexts().catch(() => [])).map((t) => t.trim()).filter(Boolean);
    throw ap.failure(page, `The sign-up form did not refuse with "${message}".`, { found: all.map((t) => `"${t}"`).join(', ') || 'no message', hint: 'Read the messages under the fields and above the button.' });
  }
  const users = await ap.apiOk(this, 'GET', '/api/v1/users?limit=2000');
  const made = (users.data || []).some((u) => String(u.email).toLowerCase() === String(this.apSignUpEmail).toLowerCase());
  if (made) {
    throw ap.failure(page, `The sign-up form showed "${message}", but the platform has an account for ${this.apSignUpEmail}.`, { hint: 'A refused sign-up must make no account; remove it from Platform Admin > Users.' });
  }
});

/**
 * The form refused the values itself: it sent nothing to the platform.
 *
 * Example #1: Then the sign-up form should have sent nothing
 * Example #2: And the sign-up form should have sent nothing
 * Example #3: But the sign-up form should have sent nothing
 * Example #4: Then the sign-up form should have sent nothing
 * Example #5: And the sign-up form should have sent nothing
 */
Then(/^the sign-up form should have sent nothing$/, async function () {
  const sent = (this.apSignUpCalls || []).length;
  if (sent) {
    throw ap.failure(this.page, `The sign-up form sent ${sent} request(s) to the platform.`, { hint: 'A value the form refuses by its own rules should never reach the platform.' });
  }
});
