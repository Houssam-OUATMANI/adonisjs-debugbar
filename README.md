# @browdacode/adonisjs-debugbar

A **Nuxt DevTools-inspired**, **AdonisJS-branded** debug bar & full-page profiler for **AdonisJS 7**, built with **JetBrains Mono** (contextual ligatures enabled), Shadow DOM isolation, and Symfony Profiler-grade collectors.

---

## Features

- **Nuxt-style Floating Pill & Resizable Drawer** — Official AdonisJS branding (`#5943FF` / `#0D0D10`), Dark & Light themes with `localStorage` persistence, and Shadow DOM isolation.
- **JetBrains Mono with Active Ligatures** — `font-variant-ligatures: contextual common-ligatures` and `font-feature-settings: "liga" 1, "calt" 1`.
- **Standalone Profiler (`/__debugbar`)** — Full-screen profiler dashboard for inspecting HTML, API, XHR, and background requests.
- **Real-time SSE Live Stream (`/__debugbar/api/stream`)** — Incoming `fetch` / API / webhook requests appear live in the history dropdown with a `LIVE` indicator.
- **Redirect Tracking (`302` → `GET`)** — Automatically links `3xx` redirects to the subsequent `GET` request with a one-click **Inspect Previous Request** banner.
- **SQL / Lucid Collector** — Captures `db:query` events, bindings, duration, application caller stack frame, slow-query warnings, **N+1 / duplicate detection**, **Copy w/ Bindings**, and live **`EXPLAIN`** plans.
- **Edge.js & Inertia.js Collector** — Tracks rendered views, layouts (`@layouts.*`), components (`@form`, `@!button`, etc.), partials, render duration, and explicit template state.
- **Validation Errors Collector** — Captures VineJS `E_VALIDATION_ERROR` exceptions and `session.flashMessages` (`inputErrorsBag` / `errorsBag` / `errors`) without masking validation messages.
- **Auth & Session** — Guard, authenticated user, session ID/driver, session values, flash messages, and cookies.
- **Logs & Events** — Automatically hooks Pino (`ctx.logger` & `logger`) and `@adonisjs/events` (`emitter.onAny`, including class-based `Event.dispatch()`).
- **Mail, Cache, Redis & Drive** — Captures outgoing emails (`mail:sending` / `mail:sent`), cache hits/misses/hit-ratio, Redis commands, and Drive operations.
- **Timeline Waterfall** — Visual breakdown of SQL queries, view renders, and custom `startMeasure` / `stopMeasure` spans.
- **Routes & Exceptions** — Searchable AdonisJS route table (current route highlighted) and full exception stack traces.
- **Optional File Persistence (`FileStorage`)** — Persist request profiles in JSONL across dev server restarts.

---

## Requirements

- **Node.js** `>= 24.0.0`
- **AdonisJS** `^7.0.0` (`@adonisjs/core`)

---

## Installation

```bash
npm install @browdacode/adonisjs-debugbar
node ace configure @browdacode/adonisjs-debugbar
```

Running `node ace configure @browdacode/adonisjs-debugbar` automatically:
1. Publishes `config/debugbar.ts`
2. Registers `@browdacode/adonisjs-debugbar/debugbar_provider` in `adonisrc.ts`
3. Registers `@browdacode/adonisjs-debugbar/debugbar_middleware` in `start/kernel.ts`

### Manual Setup (if needed)

In `adonisrc.ts`:
```ts
export default defineConfig({
  providers: [
    // ...
    () => import('@browdacode/adonisjs-debugbar/debugbar_provider'),
  ],
})
```

In `start/kernel.ts`:
```ts
router.use([
  // ...
  () => import('@browdacode/adonisjs-debugbar/debugbar_middleware'),
])
```

### Enable Lucid SQL Queries

For `@adonisjs/lucid` to emit `db:query` events, ensure `debug: app.inDev` is enabled in `config/database.ts`:

```ts
connections: {
  postgres: {
    client: 'pg',
    connection: { /* ... */ },
    debug: app.inDev,
  },
}
```

---

## Configuration (`config/debugbar.ts`)

```ts
import app from '@adonisjs/core/services/app'
import { defineConfig } from '@browdacode/adonisjs-debugbar'

export default defineConfig({
  enabled: app.inDev,
  routePrefix: '/__debugbar',
  maxRequests: 50,
  slowQueryThresholdMs: 100,
  detectDuplicateQueries: true,
  injectHtml: true,
  storage: 'memory', // 'memory' | 'file'
  storagePath: 'tmp/debugbar/requests.jsonl',
})
```

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `enabled` | `boolean` | `app.inDev` | Enables/disables the debugbar and its routes. |
| `routePrefix` | `string` | `'/__debugbar'` | Base URL for the standalone profiler and API endpoints. |
| `maxRequests` | `number` | `50` | Maximum number of request profiles retained. |
| `slowQueryThresholdMs` | `number` | `100` | Threshold (ms) above which SQL queries are flagged `SLOW`. |
| `detectDuplicateQueries` | `boolean` | `true` | Detects repeated normalized SQL queries (N+1). |
| `maskKeys` | `string[]` | `DEFAULT_MASK_KEYS` | Keys masked as `********` in headers, body, session, auth, and logs. |
| `ignorePaths` | `(string \| RegExp)[]` | `DEFAULT_IGNORE_PATHS` | Paths excluded from profiling (assets, Vite HMR, `/__debugbar`). |
| `captureLogs` | `boolean` | `true` | Captures Pino logs (`ctx.logger` / `logger`). |
| `captureSql` | `boolean` | `true` | Captures Lucid `db:query` events. |
| `captureEvents` | `boolean` | `true` | Captures AdonisJS emitter events. |
| `injectHtml` | `boolean` | `true` | Injects the Web Component UI into `text/html` responses. |
| `storage` | `'memory' \| 'file'` | `'memory'` | Storage backend (`'file'` persists profiles as JSONL). |
| `storagePath` | `string` | `'tmp/debugbar/requests.jsonl'` | File path used when `storage: 'file'`. |

---

## Programmatic API

Import the `debugbar` service anywhere in your AdonisJS 7 application:

```ts
import debugbar from '@browdacode/adonisjs-debugbar/services/debugbar'

// Custom logs
debugbar.info('Checkout started', { cartId: 42 })
debugbar.warn('Inventory low', { sku: 'ABC-123' })

// Custom timeline spans
debugbar.startMeasure('stripe', 'Stripe Payment Intent')
await stripe.paymentIntents.create(/* ... */)
debugbar.stopMeasure('stripe')

// Manual Cache / Drive / Validation recording (optional)
debugbar.recordCache('hit', 'users:page:1', 'cache', { durationMs: 1.4, store: 'redis' })
debugbar.recordDrive('put', 'avatars/1.png', 's3', { sizeBytes: 4096, durationMs: 12 })
debugbar.recordValidationErrors([{ field: 'email', rule: 'email', message: 'Invalid email' }])
```

---

## Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl+Shift+D` / `Cmd+Shift+D` | Toggle the debugbar drawer |
| `Esc` | Close the debugbar drawer |
| `←` / `→` | Switch between tabs |
| `1` – `9` | Jump directly to tab 1–9 |
| `/` | Focus search input in `SQL`, `Logs`, or `Routes` |
| `t` | Toggle Dark / Light theme |

---

## Endpoints

When enabled, the provider registers the following routes under `routePrefix` (default `/__debugbar`):

- `GET /__debugbar` — Standalone full-page Profiler UI
- `GET /__debugbar/api/requests` — List captured request summaries
- `GET /__debugbar/api/requests/:id` — Fetch a full `RequestProfile`
- `GET /__debugbar/api/stream` — Real-time Server-Sent Events (SSE) stream
- `GET /__debugbar/api/explain?requestId=...&queryId=...` — Execute `EXPLAIN` on a captured `SELECT` query
- `DELETE /__debugbar/api/requests` & `GET /__debugbar/api/clear` — Clear captured history

---

## Security

- Disabled by default in production (`enabled: app.inDev`).
- Sensitive keys (`password`, `token`, `secret`, `authorization`, `cookie`, `api_key`, `credit_card`, etc.) are recursively masked as `********` while preserving human-readable validation messages.
- `EXPLAIN` endpoint strictly permits `SELECT` queries only.

---

## Publishing

```bash
npm run typecheck
npm run build
npm test
npm publish --access public
```

---

## License

MIT © 2026 **Houssam OUATMANI** — see [LICENSE](LICENSE).
