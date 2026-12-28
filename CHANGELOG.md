# bedrock-meter-usage-reporter ChangeLog

## 10.4.2 - 2026-12-28

### Fixed
- Preserve cumulative compute usage in the local meter record across reports.

## 10.4.1 - 2026-12-11

### Fixed
- Default missing `unreported.compute` to zero when reporting usage.
  Pending `operations` from older versions are not included in the report.

## 10.4.0 - 2026-12-11

### Added
- Send signed, sequenced usage reports to meter services that return current
  storage and compute usage.

### Changed
- Use local usage for limit checks on established meters and refresh their
  limits in the background.
- Preserve all supplied limits, including attenuations. Omitting `limits`
  keeps an existing meter's limits and gives a new meter unlimited compute
  and storage.
- Use `compute` for usage and resource checks. Accept deprecated `operations`
  inputs to `meters.use()` and `meters.hasAvailable()`, and accept
  `limits.operations` when `limits.compute` is omitted.
- Continue returning `meter.usage.available.operations` from
  `meters.hasAvailable()`.

## 10.3.6 - 2026-11-30

### Fixed
- Fix cache flush scheduling so `flush()` will run within the configured
  timeout if no previous `flush()` has been scheduled.
- Fix meter limit change detection and initialization of meter usage.

## 10.3.5 - 2026-11-02

### Fixed
- Improve error handling during meter reporting.

## 10.3.4 - 2026-10-29

### Fixed
- Add meter settle period when checking new meters. A new meter might need
  to have its `controller` adjusted, so until it is no longer considered new
  (~5 minutes), the `controller` provided via the remote copy of the meter is
  used for meter checks.

## 10.3.3 - 2026-10-26

### Fixed
- Fix test function for flushing use cache.

## 10.3.2 - 2026-10-26

### Fixed
- Ensure remote changes to meter limits are applied locally.

## 10.3.1 - 2026-10-26

### Fixed
- Ensure meter `controller` is stored and updated (if changed on the remote
  end).

## 10.3.0 - 2026-10-26

### Added
- Add local estimates for meter usage to improve performance and enforcement
  of resource limits. Enforcement of limits is now possible without relying on
  remote usage reporting to run, allowing the reporting to continue to run on
  a relatively slower schedule than is needed for sufficiently accurate limit
  enforcement. Storage usage is now tracked along with operations via the
  existing operation cache -- and this cache is now periodically flushed (on
  a short duration schedule) so that local estimates can be used to check
  availability. When remote usage reporting does run, the accurate aggregated
  results are used to update local estimates, improving accuracy. Additionally,
  remote usage will still be fetched in parallel when checking for resource
  availability (for new resource creation), however, if a meter has been
  previously stored, the remote result it is not awaited as the local meter
  usage estimates can be used instead. Note: As a side effect, new meters are
  automatically upserted, such that dependent services may be able to remove
  now-redundant calls to `meters.upsert()`.

## 10.2.0 - 2026-10-25

### Added
- Add `intervalFuzzTime` as a configurable option for applying randomized
  fuzzing to the reporting interval to spread the reporting load.

### Changed
- Update dependencies.

## 10.1.0 - 2025-10-16

### Changed
- Replace `lodash.shuffle` with local shuffle implementation.

## 10.0.0 - 2025-03-07

### Changed
- Update dependencies.
  - `@digitalbazaar/ed25519-signature-2020@5.4.0`.
  - `@digitalbazaar/ezcap@4.1.0`.
- Update peer dependencies.
  - `@bedrock/core@6.3.0`.
  - `@bedrock/https-agent@4.1.0`.
  - **BREAKING**: `@bedrock/mongodb@11`.
    - Use MongoDB driver 6.x and update error names and details.
    - See changelog for details.
  - `@bedrock/server@5.1.0`.
- Update dev dependencies.
- Update test dependencies.

### Fixed
- Use `result.*Count` to enable newer mongodb driver versions.

## 9.0.3 - 2025-03-04

### Fixed
- Do not pass `writeOptions` in database calls.

## 9.0.2 - 2025-03-04

### Fixed
- Remove unused `background` option from mongodb index creation.

## 9.0.1 - 2023-09-21

### Fixed
- Update usage of `delay.range` API to `rangeDelay`.

## 9.0.0 - 2023-09-18

### Changed
- **BREAKING**: Drop support for Node.js < 18.
- Use `@digitalbazaar/ed25519-signature-2020@5`.
- Use `@digitalbazaar/ezcap@4`.
- Use `delay@6`. This version requires Node.js 16+.

## 8.0.0 - 2022-06-21

### Changed
- **BREAKING**: Require Node.js >=16.
- Updated dependencies.
- Use `package.json` `files` field.
- Lint module.

## 7.0.0 - 2022-04-29

### Changed
- **BREAKING**: Update peer deps:
  - `@bedrock/core@6`
  - `@bedrock/app-identity@3`
  - `@bedrock/https-agent@4`
  - `@bedrock/mongodb@10`
  - `@bedrock/server@5`.

## 6.0.0 - 2022-04-05

### Changed
- **BREAKING**: Rename package to `@bedrock/meter-usage-reporter`.
- **BREAKING**: Convert to module (ESM).
- **BREAKING**: Remove default export.
- **BREAKING**: Require node 14.x.

## 5.1.0 - 2022-01-17

### Added
- Add additional tests and expose private test helper functions in API.

## 5.0.1 - 2022-01-11

### Fixed
- Fix dependencies and test dependencies.

## 5.0.0 - 2022-01-11

### Changed
- **BREAKING**: Use ezcap@2.

## 4.2.1 - 2022-01-11

### Fixed
- Fixed a number of bugs in reporting code that surfaced with new tests.

### Changed
- Updated tests.

## 4.2.0 - 2021-11-22

### Added
- Get `disabled` flag when obtaining usage if provided. Include `disabled`
  flag in meter information in `hasAvailable` and set availability to `false`
  if a meter is disabled.

## 4.1.1 - 2021-10-08

### Fixed
- Remove obsolete `ensureConfigOverride` setting.

## 4.1.0 - 2021-10-08

### Added
- Add debug logging around reporter shutdown.

### Changed
- Changed variable names to improve readability.
- Make usage of `logger` consistent with other modules.

## 4.0.1 - 2021-10-07

### Fixed
- Use `lodash.shuffle` instead of `lodash` package to reduce potential
  vulnerability surface.

## 4.0.0 - 2021-09-02
- **BREAKING**: Meter usage no longer uses named clients and now depends
  on `bedrock-app-identity` for identity information for services.

## 3.0.0 - 2021-08-31

### Changed
- **BREAKING**: Meter usage reporting now only requires a meter ID and not
  a meter capability. This version of the library must be paired with a
  metering service that sets the root controller for a meter usage endpoint
  to be the ID of the service that is paired with the meter. Such a metering
  service allows the service to invoke the root zcap for the usage endpoint
  to read or write usage without needing a delegated zcap, simplifying
  management and setup.
- **BREAKING**: All APIs that previously required a `meterCapability` now
  require an `id` property with the value of the full URL that identifies
  the meter instead. The `hasAvailable` API additionally requires that the
  expected `serviceType` for the meter be passed.

## 2.0.0 - 2021-08-17

### Changed
- **BREAKING**: The configuration now supports multiple named clients to
  enable multiple services to run within the same application. While some
  systems will be deployed in a microservices architecture whereby each
  service runs independently, others will bundle all services; this change
  allows both architectures to be supported. Applications that use this
  module only need to update their configuration settings to use the new
  format, no other changes are necessary.

## 1.0.0 - 2021-07-22

### Added
- Added core files.
- See git history for changes.
