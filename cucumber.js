// A feature file, a scenario (file:line), a folder or a rerun file named on
// the command line of cucumber-js runs alone: `npx cucumber-js
// tests/features/friends.feature`. cucumber-js 12 adds the paths of the command
// line to the `paths` of this file instead of using them alone, so `paths` is
// left empty when the command line names any, as in webship-js.
const OPTIONS_WITH_A_VALUE = new Set([
  '-c', '--config', '-f', '--format', '--format-options', '--i18n-keywords',
  '-i', '--import', '-l', '--loader', '--language', '--name', '--order',
  '-p', '--profile', '--parallel', '--plugin', '--plugin-options',
  '-r', '--require', '--require-module', '--retry', '--retry-tag-filter',
  '--shard', '-t', '--tags', '--world-parameters',
]);

function commandLinePaths() {
  // Only when cucumber-js itself runs, not when another script reads this file.
  if (!/cucumber(-js|\.js)?$/.test(String(process.argv[1] || ''))) return [];
  const args = process.argv.slice(2);
  const paths = [];
  for (let i = 0; i < args.length; i += 1) {
    if (args[i].startsWith('-')) {
      if (OPTIONS_WITH_A_VALUE.has(args[i])) i += 1;
    } else {
      paths.push(args[i]);
    }
  }
  return paths;
}

// The default is the demo that .github/scripts/build-demo.sh runs on this machine (http://127.0.0.1:8792), never a
// platform of somebody else: the suite signs in with the accounts below, makes flows and a connection, and removes
// them again. LAUNCH_URL points it at another platform.
const launchUrl = (process.env.LAUNCH_URL || 'http://127.0.0.1:8792').replace(/\/+$/, '');

/**
 * An account of the users registry: the <HANDLE>_EMAIL and <HANDLE>_PASSWORD variables replace its values. The
 * sign-in form asks for the e-mail address.
 */
function account(handle, email) {
  const env = handle.toUpperCase();
  return {
    email: process.env[`${env}_EMAIL`] || email,
    password: process.env[`${env}_PASSWORD`] || 'dD.123123ddd',
  };
}

module.exports = {
  default: {
    // The step timeout is webship-js's (45 s, set when it loads): WEBSHIP_STEP_TIMEOUT=<milliseconds> changes it; a `timeout` key here is ignored.
    requireModule: ['tsx/cjs'],
    require: [
      'node_modules/webship-js/tests/step-definitions/**/*.js',          // Webship-js core step definitions (auto HTML report on exit; disable: WEBSHIP_REPORT_DISABLE=1).
      'tests/step-definitions/**/*.js',                                  // This pack (a project lists node_modules/@webship-js/activepieces-steps/tests/step-definitions/**/*.js instead).
    ],
    // FEATURES=tests/features/session.feature,tests/features/flows.feature runs a subset too.
    paths: process.env.FEATURES ? process.env.FEATURES.split(',') : (commandLinePaths().length ? [] : ['tests/features/**/*.feature']),
    // CUCUMBER_TAGS=@flows runs a lane. The default leaves out work in progress and the assertions that must fail
    // (tests/check-must-fail.js runs them).
    tags: process.env.CUCUMBER_TAGS || 'not @wip and not @must-fail',
    format: [
      '@cucumber/pretty-formatter',
      // REPORT_NAME=must-fail keeps the report of another run (tests/check-must-fail.js) apart.
      `json:tests/reports/${process.env.REPORT_NAME || 'cucumber_report'}.json`,
    ],
    formatOptions: {
      // Colours follow the terminal (GitHub Actions counts as one); FORCE_COLOR=1
      // or FORCE_COLOR=0 sets them. cucumber-js 12 deprecated `colorsEnabled`.
      theme: {
        'feature keyword': ['bold', 'blue'],
        'feature name': ['blue', 'underline'],
        'feature description': ['blueBright'],
        'scenario keyword': ['bold', 'magenta'],
        'scenario name': ['magenta', 'underline'],
        'step keyword': ['bold', 'green'],
        'step text': ['greenBright', 'italic'],
      },
    },
    worldParameters: {
      launchUrl,
      // Video of the browser: 'off', 'on', 'on-failure' or 'tag' (scenarios tagged @video; @no-video opts out).
      video: { mode: process.env.WEBSHIP_VIDEO || 'off', dir: './videos', size: { width: 1280, height: 720 }, filenamePattern: '{datetime}.{feature_file}.{scenario}.{status}.{ext}' },
      // JavaScript errors the page raises: 'warn' reports them, 'fail' fails the scenario, 'off' ignores them;
      // @js-fail, @js-warn and @js-off per scenario. The Community Edition asks for an endpoint only the other
      // editions serve (GET /api/v1/platform-billing/info, 404), so its console shows that request's errors on every
      // project page of an administrator: 'warn' reports them and does not fail the run.
      javascript: { mode: process.env.WEBSHIP_JS_ERROR_MODE || 'warn', levels: ['error'], beforeScenario: false, afterScenario: true },
      // The accounts the steps sign in as, by handle. They are configuration, not test data: the build makes them
      // (.github/scripts/build-demo.sh, or the Webship Workspace's builder) and a feature never makes or removes one.
      // "administrator" made the platform (the first account), "member" joined it by invitation.
      users: {
        administrator: account('administrator', 'administrator@example.com'),
        member: account('member', 'member@example.com'),
      },
      // The wait lengths of webship-js's waitBudget(), in milliseconds: lookup (something that shows only sometimes),
      // step (something the page shows) and page (an answer of the platform). WEBSHIP_WAIT_<KIND> changes one.
      timeouts: {
        lookup: 5000,
        step: 20000,
        page: 30000,
      },
      // The pack's own lengths, longer than webship-js's 45 s step timeout (milliseconds): `step`, how long a long
      // step may take; `run`, a step test, a flow test or a run (the worker loads the piece the first time it runs
      // it); `piece`, a piece the platform has not listed yet (at its first start it fetches the pieces' metadata).
      // ACTIVEPIECES_WAIT_STEP, ACTIVEPIECES_WAIT_RUN and ACTIVEPIECES_WAIT_PIECE change them.
      activepieces: {
        waits: { step: 360000, run: 90000, piece: 300000 },
      },
      minWaitTime: {
        page: 3000,
        before_scenario: 0,
        after_scenario: 0,
        before_step: 0,
        after_step: 0,
      },
      selectors: {
        css: {},
        xpath: {},
        filesPath: './tests/selectors/',
        files: [],
        offset: 60,
        breakpoints: {
          xs:   { width: 375,  height: 667  },
          sm:   { width: 576,  height: 800  },
          md:   { width: 768,  height: 1024 },
          lg:   { width: 992,  height: 768  },
          xl:   { width: 1200, height: 900, default: true },
          xxl:  { width: 1400, height: 900  },
          xxxl: { width: 1920, height: 1080 },
        },
      },
      screenshot: {
        dir: './screenshots',
        purge: false,
        onFailed: true,
        onEveryStep: false,
        alwaysFullscreen: false,
        failedPrefix: 'failed_',
        filenamePattern: '{datetime}.{feature_file}.feature_{step_line}.{ext}',
        filenamePatternFailed: '{failed_prefix}{datetime}.{feature_file}.feature_{step_line}.{ext}',
        infoTypes: '',
      },
    },
  },
};
