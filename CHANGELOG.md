# Changelog

All notable changes to `@browdacode/adonisjs-debugbar` will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.2] - 2026-12-06

### Added
- Added `repository`, `homepage`, and `bugs` metadata pointing to `https://github.com/Houssam-OUATMANI/adonisjs-debugbar` in `package.json`.
- Included `CHANGELOG.md` in published package files.

## [1.0.1] - 2026-12-06

### Fixed
- Removed unescaped backticks in `stubs/config/debugbar.stub` that caused a Tempura `SyntaxError` during `node ace configure @browdacode/adonisjs-debugbar`.
- Added automated Tempura stub compilation test in `tests/debugbar.test.ts`.

## [1.0.0] - 2026-12-06

### Added
- Initial release of `@browdacode/adonisjs-debugbar` for **AdonisJS 7**.
- Nuxt DevTools-inspired floating pill & resizable drawer UI in Shadow DOM with official AdonisJS branding (`#5943FF` / `#0D0D10`), Dark & Light theme toggle, and **JetBrains Mono** with active contextual ligatures.
- Standalone full-page Profiler at `/__debugbar` and real-time SSE stream at `/__debugbar/api/stream`.
- Collectors:
  - **SQL / Lucid**: `db:query` tracking, bindings, application caller stack frame, slow-query warnings, N+1 duplicate detection, **Copy w/ Bindings**, and live `EXPLAIN` endpoint.
  - **Edge.js & Inertia.js**: views, layouts (`@layouts.*`), components, partials, render duration, and clean template state.
  - **Validation**: VineJS `E_VALIDATION_ERROR` and session flash validation errors (`inputErrorsBag`, `errorsBag`, `errors`) without masking error messages.
  - **Redirect Tracking**: links `3xx` redirects to the subsequent `GET` request.
  - **Auth & Session**: guard, authenticated user, session metadata/values, flash messages, and cookies.
  - **Logs & Events**: automatic Pino logger hook and `@adonisjs/events` (`onAny`) capture, including class-based `Event.dispatch()`.
  - **Mail, Cache, Redis & Drive**: outgoing mail capture, cache hit/miss ratio, Redis commands, and Drive operations.
  - **Routes, Timeline & Exceptions**: searchable route table, visual waterfall, and stack traces.
- Storage drivers: `MemoryStorage` (ring buffer) and `FileStorage` (JSONL persistence across dev restarts).
- Keyboard navigation (`Ctrl/Cmd+Shift+D`, `Esc`, `←`/`→`, `1`–`9`, `/`, `t`).
- Comprehensive `README.md`, MIT `LICENSE` (Houssam OUATMANI), and GitHub Actions CI workflow.
