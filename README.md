# adonis-debugbar

A **Nuxt DevTools-inspired**, **AdonisJS-themed** debug bar & profiler for **AdonisJS 7**, built with **JetBrains Mono** (ligatures enabled) and full **Symfony Profiler-style** collectors.

## Features

- **Nuxt-style Floating Pill + Resizable Drawer** in AdonisJS Royal Indigo & Obsidian dark theme
- **JetBrains Mono** typography with active ligatures (`font-feature-settings: "liga" 1, "calt" 1`)
- **Shadow DOM isolation** so host application styles are never affected
- **SQL / Lucid Collector** (`db:query`): query count, execution time, bindings, slow-query warnings, **N+1 / duplicate query detection**, and Copy SQL
- **Request & Response Overview**: method, status, route, controller, headers, query/route params, body, memory usage, and Node/Adonis runtime info
- **Timeline Waterfall**: request phases, SQL spans, and custom `debugbar.startMeasure()` / `stopMeasure()` spans
- **Auth & Session**: active guard, authenticated user, session ID/driver, flash messages, and cookies
- **Logs & Events**: request-scoped logs with level filters (`debug`, `info`, `warn`, `error`) and captured events
- **Routes Inspector**: searchable table of all registered AdonisJS routes with current route highlighted
- **Exception Inspector**: captures thrown errors and stack traces
- **Request History**: switch between the current page and recent API/XHR requests (`X-Debugbar-Id`)
- **Automatic Sensitive Data Masking**: masks `password`, `token`, `secret`, `authorization`, `api_key`, etc.

## Installation

```bash
npm install adonis-debugbar
node ace configure adonis-debugbar
```

`node ace configure adonis-debugbar` will:
1. Create `config/debugbar.ts`
2. Register `adonis-debugbar/debugbar_provider` in `adonisrc.ts`
3. Register `adonis-debugbar/debugbar_middleware` in `start/kernel.ts`

> **Tip for Lucid SQL capture:** Make sure `debug: app.inDev` is enabled in your `config/database.ts` connection so Lucid emits `db:query` events.

## Programmatic Usage

```ts
import debugbar from 'adonis-debugbar/services/debugbar'

debugbar.info('Checkout started', { cartId: 42 })
debugbar.startMeasure('stripe', 'Stripe Payment Intent')
// ...
debugbar.stopMeasure('stripe')
```
