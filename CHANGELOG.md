# Changelog

All notable changes on the `2.0.x` branch of `@webship-js/activepieces-steps`, newest first.
The format follows [Keep a Changelog 1.1.0](https://keepachangelog.com/en/1.1.0/), and the project uses
[Semantic Versioning](https://semver.org/).

## [Unreleased]

## [2.0.4] - 2026-12-28

### Changed

- Smart waits from webship-js: no literal timeouts, deadline loops or sleeps (#12).
- Needs webship-js ^2.0.25.

### Fixed

- The list pages settle after they open, so the connection rename no longer clicks while the list still draws its rows
  and loses the dialog it opened; a rename dialog that does not open fails with a hint (#15).

## [2.0.3] - 2026-12-17

### Changed

- The README: a Links block under the title and one Install section (#7).
- The README gets a "Users and roles" section: each test user with its real role on the platform.

## [2.0.2] - 2026-12-12

### Added

- A Sponsor section in the README and a funding link in package.json (#5).

## [2.0.1] - 2026-12-10

### Fixed

- fix: [#3](https://github.com/webship/activepieces-steps/issues/3) Creating a flow on a platform just made: the click on Create New is made again when the button went away ([#4](https://github.com/webship/activepieces-steps/pull/4))

## [2.0.0] - 2026-12-10

### Added

- feat: [#1](https://github.com/webship/activepieces-steps/issues/1) Add step definitions for Activepieces: sign-in and sign-up, the flow builder, the automations list, runs and the run log, connections and the platform's users ([#2](https://github.com/webship/activepieces-steps/pull/2))

[Unreleased]: https://github.com/webship/activepieces-steps/compare/v2.0.1...2.0.x
[2.0.1]: https://github.com/webship/activepieces-steps/compare/v2.0.0...v2.0.1
[2.0.0]: https://github.com/webship/activepieces-steps/releases/tag/v2.0.0
