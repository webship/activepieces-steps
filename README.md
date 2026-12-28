# activepieces-steps

<!-- links:start -->
**Links:** [npm](https://www.npmjs.com/package/@webship-js/activepieces-steps) · [GitHub](https://github.com/webship/activepieces-steps) · [Issues](https://github.com/webship/activepieces-steps/issues) · [Changelog](https://github.com/webship/activepieces-steps/blob/2.0.x/CHANGELOG.md) · [Docs](https://webship.co/docs/webship-js/2.0.x/activepieces-step-definitions) · [Webship-js](https://webship.co/docs/webship-js/2.0.x)
<!-- links:end -->

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/webship/activepieces-steps/2.0.x/assets/logo-dark.svg">
    <img src="https://raw.githubusercontent.com/webship/activepieces-steps/2.0.x/assets/logo.svg" alt="Activepieces logo: this pack supports Activepieces" width="280">
  </picture>
</p>

Cucumber step definitions for [Activepieces](https://github.com/activepieces/activepieces), for
[webship-js](https://webship.co/docs/webship-js/2.0.x), a BDD browser automation harness built on Playwright and
Cucumber-js.

Activepieces builds automations: a flow starts from a trigger (a webhook, a schedule, an app's event) and runs its
steps, each a piece's action or a bit of code; a test shows what a step gives before the flow is published, and every
run keeps a log of what each step got and gave. The steps drive Activepieces' own pages the way a person does: the
sign-in form, the flow builder's canvas and side panel, the automations list, the runs, the connections and the
platform's users.

## What you can test

| Area | What a scenario can do and check |
| --- | --- |
| **Signing in and up** | Sign in through the form or straight into a session; a wrong password refused with the form's own message; sign out; a sign-up refused without an invitation, or by the form's own password rules before anything is sent. |
| **The flow builder** | Make a flow and name it; choose a trigger; add a piece's action after any step; give a Code step its inputs and its code; set a JSON body; test the trigger with a real call to its webhook; test a step and read its output; test the whole flow; publish it. |
| **A published flow** | Call its webhook and check its answer (`/sync` with a Return Response step), import one from the file the platform's "Export" writes. |
| **The automations list** | A flow listed or not (searched for by its whole name), renamed and deleted from its row's menu. |
| **Runs and the run log** | The latest run of a flow Succeeded or Failed; its log opened, how it ended, and what a step got or gave. |
| **Connections** | Made with a piece's form, renamed, deleted; one whose required field is empty refused, with nothing saved. |
| **The platform's users** | An account listed with its role; Platform Admin closed to a member. |

Every flow and connection a scenario makes is removed at its end, through the platform's own API, so a suite run twice
passes twice.

No step phrase names the platform: a scenario reads `When I create a flow named "Webship Doubler"` and
`Then a call to the flow's webhook with "value" "50" should answer "doubled" "100"`.

## Requirements

- Node.js 24 or newer.
- webship-js 2.0.20 or newer.
- An Activepieces **Community Edition** platform and two accounts on it: its administrator (the first account signed
  up) and a member. The pack is proven on **0.94.0-hotfix.1** (the latest release, 2026-12-01), from the official image
  `ghcr.io/activepieces/activepieces` by digest, with PostgreSQL 17.

### Releases

Activepieces releases often, and its pages change with it: 0.93.0 (2026-11) has another sign-in message, another
automations list and another canvas, and most of the suite fails there. The pack follows the latest release. To take
a newer one: read its digest (`docker buildx imagetools inspect ghcr.io/activepieces/activepieces:<release>`), put it
in `.github/scripts/build-demo.sh` and the CI matrix, and run the suite on it: the pull request is green when the
steps hold on the new release.

### Community Edition only

Activepieces is MIT, except two folders under a commercial licence: `packages/ee/` and
`packages/server/api/src/app/ee/`. This pack uses and tests the Community Edition only (`AP_EDITION=ce`): no step
drives a feature of the Enterprise or Cloud editions (projects and roles, audit log, SSO, custom branding, billing),
and the pack carries no code of the platform.

## Install

In a folder of its own (or the tests folder of your project):

```bash
npm init -y
npm install --save-dev webship-js @webship-js/activepieces-steps
npx init-webship-js
```

In the `cucumber.js` that `init-webship-js` wrote, list the pack's step definitions after webship-js's own, and give
the world the platform's address and its accounts:

```js
require: [
  'node_modules/webship-js/tests/step-definitions/**/*.js',
  'node_modules/@webship-js/activepieces-steps/tests/step-definitions/**/*.js',
  'tests/step-definitions/**/*.js',
],
worldParameters: {
  launchUrl: process.env.LAUNCH_URL || 'http://127.0.0.1:8792',
  users: {
    administrator: { email: 'administrator@example.com', password: process.env.ADMINISTRATOR_PASSWORD },
    member: { email: 'member@example.com', password: process.env.MEMBER_PASSWORD },
  },
  // … the rest of what init-webship-js wrote
},
```

A handle (`administrator`, `member`, or any other) names an account in the steps. The passwords come from the
environment, so they never sit in a file you commit:

```bash
ADMINISTRATOR_PASSWORD=… MEMBER_PASSWORD=… npx cucumber-js
```

In the [Webship Workspace](https://webship.co/docs/webship-workspace/1.0.x) (container-based, DDEV by default), the [`@webship.co/workspace-activepieces`](https://webship.co/docs/webship-workspace/1.0.x/plugins/activepieces) plugin builds a site and wires this pack into its tests: see [its Install section](https://github.com/webship/workspace-activepieces#install).

## Quick start

Save it as `tests/features/doubler.feature` and run `npx cucumber-js`:

```gherkin
Feature: A webhook flow that doubles a value

  Scenario: The flow answers the call with the doubled value
    Given I am signed in to the automations platform as "administrator"
    When I create a flow named "Webship Doubler"
    And I choose the "Catch Webhook" trigger of "Webhook"
    And I test the trigger with a call that has "value" "21"
    And I add the "Code" action of "Code" after step 1
    And I give the step the input "value" with "{{trigger['output']['queryParams']['value']}}"
    And I set the code of the step to:
      """
      export const code = async (inputs) => {
        return { doubled: Number(inputs.value) * 2 };
      };
      """
    And I test the step
    Then the step test should succeed with "doubled" "42"
    When I add the "Return Response" action of "Webhook" after step 2
    And I set the JSON body of the step to:
      """
      {"doubled": "{{step_1['output']['doubled']}}"}
      """
    And I test the whole flow
    Then the flow test should end with "Run Succeeded"
    When I publish the flow
    Then a call to the flow's webhook with "value" "50" should answer "doubled" "100"
```

## Examples

A flow made from a file, called, and its run read back:

```gherkin
Scenario: A call to a published flow is listed as a run that succeeded, with its log
  Given I am signed in to the automations platform as "administrator"
  And the flow "Webship Echo Runs" is imported from "tests/fixtures/echo-flow.json" and published
  When I call the webhook of the flow "Webship Echo Runs" with "value" "seven"
  Then the latest run of the flow "Webship Echo Runs" should be "Succeeded"
  When I open the latest run of the flow "Webship Echo Runs"
  Then the run log should say "Run Succeeded"
  And step 1 of the run log should show "value" "seven"
```

A connection, and one the form refuses:

```gherkin
Scenario: A connection is made, renamed and deleted
  Given I am signed in to the automations platform as "administrator"
  When I create a "Activepieces Platform" connection named "Webship Key" with the "API Key" "made-up-key-for-a-test"
  Then the connections page should show "Webship Key"
  When I rename the connection "Webship Key" to "Webship Key Renamed"
  Then the connections page should not show "Webship Key"
  When I delete the connection "Webship Key Renamed"
  Then the connections page should not show "Webship Key Renamed"

Scenario: A connection without its key is not saved
  Given I am signed in to the automations platform as "administrator"
  Then saving a "Activepieces Platform" connection named "Webship Empty Key" without its "API Key" should be refused
```

Who may see what:

```gherkin
Scenario: Platform Admin is closed to a member
  Given I am signed in to the automations platform as "member"
  Then the platform admin should be closed to me
```

The features of this repository, in `tests/features/`, are worked examples of every step.

## From nothing to a green run

```bash
git clone https://github.com/webship/activepieces-steps.git && cd activepieces-steps
npm ci && npx playwright install chromium
bash .github/scripts/build-demo.sh 0.94.0-hotfix.1   # the demo at http://127.0.0.1:8792
npx cucumber-js
npm run test:must-fail
bash .github/scripts/remove-demo.sh 0.94.0-hotfix.1
```

The demo uses the demo password of `cucumber.js` (it answers on 127.0.0.1 only). To use your own, put it in a file
only you can read and give it to both: `ACTIVEPIECES_DEMO_PASSWORD_FILE=<file>` to the build, and
`ADMINISTRATOR_PASSWORD` and `MEMBER_PASSWORD` to the runs. A password needs a special character.

### The demo

`.github/scripts/build-demo.sh` runs the Community Edition of a release from GHCR by digest (the app and its worker in
one container) and PostgreSQL 17 by digest on a network of their own, at `127.0.0.1:8792`. It then:

- signs up `administrator@example.com`, who becomes the platform's administrator;
- invites `member@example.com` as a member, accepts the invitation and signs the member up;
- waits for the pieces the suite needs (Webhook, Code): at its first start the platform fetches the pieces' metadata,
  which takes a few minutes.

**Memory.** The app starts at about 1.3 GB and came to 2.6 GB with its first piece sync and two runs of the suite
(a 2 GB cap stopped it once; a 1 GB cap stops it at its start, its server out of heap), so the demo caps it at 4 GB;
PostgreSQL is capped at 512 MB and stayed under 350 MB. Start it with 6 GB free.

### What the suite tests

12 scenarios in `tests/features/`, 58 steps: the session (form sign-in and sign-out, a wrong password, sign-up refused
two ways, a member's session), the builder's whole journey above, the automations list, runs and the run log,
connections, and the platform's users. Run twice, it passes twice.

## Users and roles

The accounts this suite signs in as, each with a real role of Activepieces (the build makes them with its own tools).

| User | Role in Activepieces | What they can do |
| --- | --- | --- |
| `administrator` | platform admin (first account) | Everything |
| `member` | project member (invited) | Builds and runs flows |

Roles as Activepieces documents them: https://github.com/activepieces/activepieces/blob/main/brain/knowledge/platform-editions-ee/ee-projects-rbac.md

## Settings

| Setting | Where | What it is |
| --- | --- | --- |
| `launchUrl` | `worldParameters` | The platform's address (`LAUNCH_URL` in the pack's own `cucumber.js`). |
| `users.<handle>` | `worldParameters` | `{ email, password }` of an account the steps name by its handle. |
| `timeouts.lookup`, `.step`, `.page` | `worldParameters` | webship-js's wait lengths, in milliseconds (5000, 20000, 30000 in the pack's own `cucumber.js`): something that shows only sometimes (and the settle of a list page after it opens), something the page shows, an answer of the platform. `WEBSHIP_WAIT_<KIND>` wins. |
| `activepieces.waits.step`, `.run`, `.piece` | `worldParameters` | The pack's own lengths past webship-js's 45 s step timeout, in milliseconds (360000, 90000, 300000): how long a long step may take, a test or a run, a piece not listed yet. `ACTIVEPIECES_WAIT_<NAME>` wins. |

The pack needs webship-js 2.0.23 or later: its waits are webship-js's `waitBudget`, `readUntil`, `smartSettle`, `OWN_LENGTH` and `withinTimeLimit`.

## Steps

### `activepieces-session.steps.js` (9)

- `Given I am signed in to the automations platform as "<handle>"`
- `When I sign in to the automations platform through its form as "<handle>"`
- `When I try to sign in to the automations platform as "<handle>" with a wrong password`
- `Then the sign-in form should refuse it with "<message>"`
- `When I sign out of the automations platform`
- `Then I should be signed out of the automations platform`
- `When I try to sign up to the automations platform as "<email>" with the password "<password>"`
- `Then the sign-up form should refuse it with "<message>"`
- `Then the sign-up form should have sent nothing`

### `activepieces-builder.steps.js` (13)

- `When I create a flow named "<name>"`
- `When I choose the "<trigger>" trigger of "<piece>"`
- `When I add the "<action>" action of "<piece>" after step <n>`
- `When I give the step the input "<key>" with "<value>"`
- `When I set the code of the step to:` (a doc string)
- `When I set the JSON body of the step to:` (a doc string)
- `When I test the trigger with a call that has "<key>" "<value>"`
- `When I test the step`
- `Then the step test should succeed with "<key>" "<value>"`
- `When I test the whole flow`
- `Then the flow test should end with "Run Succeeded"` / `"Run Failed"`
- `When I publish the flow`
- `Then a call to the flow's webhook with "<key>" "<value>" should answer "<key>" "<value>"`

A step is named by its number on the canvas: 1 is the trigger, then 2, 3, … in order.

### `activepieces-lists.steps.js` (16)

- `Given the flow "<name>" is imported from "<file>" and published`
- `When I call the webhook of the flow "<name>" with "<key>" "<value>"`
- `Then the automations list should show the flow "<name>"` / `should not show`
- `When I rename the flow "<name>" to "<new name>"`
- `When I delete the flow "<name>"`
- `Then the latest run of the flow "<name>" should be "<status>"`
- `When I open the latest run of the flow "<name>"`
- `Then the run log should say "Run Succeeded"` / `"Run Failed"`
- `Then step <n> of the run log should show "<key>" "<value>"`
- `When I create a "<piece>" connection named "<name>" with the "<field>" "<value>"`
- `Then saving a "<piece>" connection named "<name>" without its "<field>" should be refused`
- `Then the connections page should show "<name>"` / `should not show`
- `When I rename the connection "<name>" to "<new name>"`
- `When I delete the connection "<name>"`
- `Then the platform's users should list "<email>" as "<role>"`
- `Then the platform admin should be closed to me`

Each step's JSDoc in `tests/step-definitions/` gives five examples of its phrasing.

## Secrets

- Passwords come from `worldParameters.users`, which the pack's `cucumber.js` fills from the environment.
- The sign-in form gets its password from inside the page, never through an action that types it (an action's
  arguments are what a trace keeps): `npm run test:secrets` checks every step file for it.
- A connection's value is set on its field from inside the page and masked in every failure. It is written in the
  scenario's own words, which the reports show: give a test connection a made-up value.
- Every failure, and webship-js's list of the browser's errors, masks the passwords and any session token (a JWT).
- `npm run test:must-fail` scans the runs' output and reports for the accounts' passwords and for session tokens.

## What a run leaves behind

The reports in `tests/reports/`, and a screenshot of a failed step in `screenshots/`. On the platform: the runs of the
flows a scenario called (a run belongs to the platform's history); the flows and connections themselves are removed.

## Phrases shared with other packs

None that is meant to be shared: every step names "the automations platform", a flow, a step of the canvas, a run or a
connection.

## Testing this package

```bash
npm run test:examples     # each step's five examples match its own definition only; no phrase names the platform
npm run test:paths        # a feature named on the command line runs alone
npm run test:secrets      # no step types a password through an action (a trace would keep it)
npx cucumber-js --dry-run # no undefined or ambiguous step
npx cucumber-js           # the suite (the demo up)
npm run test:must-fail    # the assertions that must fail, each with its message and a hint, and the leak scan
```

CI runs all of them on 0.94.0-hotfix.1, on Node.js 24 and 26.

## Sponsor

Webship-js, its step packs, Webship Workspace and its plugins are free and open source. If they help your team, please [sponsor Webship](https://webship.co/sponsor). Sponsorship keeps them working with every new release of the platforms they test.

## License

MIT. See [LICENSE](LICENSE).

## Logo

The logo is Activepieces' own (`docs/resources/logo/light.svg` and `dark.svg` of github.com/activepieces/activepieces),
unmodified. It is part of Activepieces' repository, under its MIT licence ("Copyright (c) 2020-2024 Activepieces
Inc."); that licence's notice applies to it, and it is not covered by this package's licence.

---

Activepieces and its logo belong to Activepieces Inc. This project is not endorsed by or affiliated with Activepieces
or its maintainers.
