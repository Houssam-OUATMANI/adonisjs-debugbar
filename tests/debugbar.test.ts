import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { Edge } from 'edge.js'
import { Debugbar } from '../src/debugbar.js'
import { hookEdgeInstance, hookEdgeView } from '../src/hooks/runtime_hooks.js'
import DebugbarMiddleware from '../src/middleware/debugbar_middleware.js'
import { FileStorage } from '../src/storage/file_storage.js'
import { MemoryStorage } from '../src/storage/memory_storage.js'
import { injectDebugbarIntoHtml, renderDebugbarHtml } from '../src/ui/render_script.js'
import {
  hrtimeToMs,
  interpolateSql,
  maskSensitiveData,
  normalizeSql,
} from '../src/utils/mask.js'

describe('Utils: maskSensitiveData, normalizeSql, hrtimeToMs', () => {
  it('masks sensitive keys recursively and handles circular references', () => {
    const obj: Record<string, unknown> = {
      username: 'arox',
      password: 'super-secret-password',
      nested: {
        api_key: '12345',
        authorization: 'Bearer abc',
        safe: 'ok',
      },
    }
    obj.self = obj

    const masked = maskSensitiveData(obj, ['password', 'api_key', 'authorization']) as Record<
      string,
      any
    >

    assert.equal(masked.username, 'arox')
    assert.equal(masked.password, '********')
    assert.equal(masked.nested.api_key, '********')
    assert.equal(masked.nested.authorization, '********')
    assert.equal(masked.nested.safe, 'ok')
    assert.equal(masked.self, '[Circular]')
  })

  it('normalizes SQL queries for N+1 duplicate detection', () => {
    const q1 = normalizeSql("SELECT * FROM users WHERE id = 42 AND status = 'active'")
    const q2 = normalizeSql("SELECT   * FROM users WHERE id = 99 AND status = 'pending'")
    assert.equal(q1, q2)
    assert.equal(q1, 'SELECT * FROM users WHERE id = ? AND status = ?')
  })

  it('converts hrtime tuples and numbers to milliseconds', () => {
    assert.equal(hrtimeToMs([0, 12_500_000]), 12.5)
    assert.equal(hrtimeToMs(45.678), 45.68)
    assert.equal(hrtimeToMs(undefined), 0)
  })

  it('interpolates SQL ? and $n bindings safely', () => {
    assert.equal(
      interpolateSql('SELECT * FROM users WHERE id = ? AND active = ?', [42, true]),
      'SELECT * FROM users WHERE id = 42 AND active = TRUE'
    )
    assert.equal(
      interpolateSql("SELECT * FROM users WHERE email = $1 AND role = $2", ["o'brien@test.com", null]),
      "SELECT * FROM users WHERE email = 'o''brien@test.com' AND role = NULL"
    )
  })
})

describe('MemoryStorage', () => {
  it('evicts oldest profiles when exceeding maxRequests', () => {
    const storage = new MemoryStorage(2)
    const base = {
      timestamp: Date.now(),
      method: 'GET',
      url: '/',
      path: '/',
      statusCode: 200,
      durationMs: 10,
      memory: { rss: 1, heapUsed: 1, heapTotal: 1, external: 0 },
      request: { headers: {}, query: {}, params: {}, body: undefined },
      response: { headers: {} },
      sql: { queries: [], totalDurationMs: 0, duplicateCount: 0, slowCount: 0 },
      session: { available: false, values: {}, flashMessages: {}, cookies: {} },
      auth: { available: false, authenticated: false },
      logs: [],
      timeline: [],
      events: [],
      routes: [],
      views: [],
      mails: [],
      cache: [],
      drive: [],
      validation: { count: 0, source: 'none' as const, errors: [] },
      app: { nodeVersion: 'v24.0.0', env: 'test', platform: 'win32', uptimeSec: 1 },
    }

    storage.save({ ...base, id: 'req-1' })
    storage.save({ ...base, id: 'req-2' })
    storage.save({ ...base, id: 'req-3' })

    assert.equal(storage.size(), 2)
    assert.equal(storage.get('req-1'), undefined)
    assert.equal(storage.latest()?.id, 'req-3')
    assert.deepEqual(
      storage.listSummaries().map((s) => s.id),
      ['req-3', 'req-2']
    )
  })
})

describe('FileStorage', () => {
  it('persists profiles to JSONL across instances and clears cleanly', () => {
    const dir = mkdtempSync(join(tmpdir(), 'adonis-debugbar-file-'))
    try {
      const filePath = join(dir, 'requests.jsonl')
      const base = {
        timestamp: Date.now(),
        method: 'GET',
        url: '/',
        path: '/',
        statusCode: 200,
        durationMs: 12,
        memory: { rss: 1, heapUsed: 1, heapTotal: 1, external: 0 },
        request: { headers: {}, query: {}, params: {}, body: undefined },
        response: { headers: {} },
        sql: { queries: [], totalDurationMs: 0, duplicateCount: 0, slowCount: 0 },
        session: { available: false, values: {}, flashMessages: {}, cookies: {} },
        auth: { available: false, authenticated: false },
        logs: [],
        timeline: [],
        events: [],
        routes: [],
        views: [],
        mails: [],
        cache: [],
        drive: [],
        validation: { count: 0, source: 'none' as const, errors: [] },
        app: { nodeVersion: 'v24.0.0', env: 'test', platform: 'win32', uptimeSec: 1 },
      }

      const s1 = new FileStorage(filePath, 2)
      s1.save({ ...base, id: 'f-1' })
      s1.save({ ...base, id: 'f-2' })
      s1.save({ ...base, id: 'f-3' })

      // Reload from disk in a fresh FileStorage instance
      const s2 = new FileStorage(filePath, 2)
      assert.equal(s2.size(), 2)
      assert.equal(s2.get('f-1'), undefined)
      assert.equal(s2.latest()?.id, 'f-3')

      s2.clear()
      assert.equal(s2.size(), 0)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('Debugbar Engine & Collectors', () => {
  it('records SQL queries, detects slow & N+1 duplicates, logs, timeline, and events', async () => {
    const debugbar = new Debugbar({
      enabled: true,
      slowQueryThresholdMs: 50,
      detectDuplicateQueries: true,
    })

    const active = debugbar.createRequestContext()
    const fakeCtx = {
      request: {
        method: () => 'GET',
        url: (qs?: boolean) => (qs ? '/users?page=1' : '/users'),
        headers: () => ({ host: 'localhost:3333', authorization: 'Bearer secret' }),
        qs: () => ({ page: '1' }),
        params: () => ({}),
        body: () => ({}),
        ip: () => '127.0.0.1',
        cookiesList: () => ({ session_id: 'abc' }),
      },
      response: {
        getStatus: () => 200,
        getHeaders: () => ({ 'content-type': 'text/html' }),
        getHeader: (k: string) => (k === 'content-type' ? 'text/html' : undefined),
      },
      route: { pattern: '/users', name: 'users.index', handler: 'UsersController.index' },
      session: {
        sessionId: 'sess-123',
        driverName: 'cookie',
        all: () => ({ theme: 'dark', token: 'hidden' }),
        flashMessages: {
          all: () => ({
            success: 'Saved!',
            password: 'raw-password-value',
            inputErrorsBag: {
              email: ['The email field must be a valid email address'],
              password: ['The password field must have at least 8 characters'],
            },
          }),
        },
      },
      auth: {
        isAuthenticated: true,
        defaultGuard: 'web',
        user: { id: 1, email: 'arox@adonisjs.com', password: 'hash' },
      },
    } as any

    const fakeRouter = {
      toJSON: () => ({
        root: [
          {
            pattern: '/users',
            name: 'users.index',
            methods: ['GET'],
            handler: { reference: 'UsersController.index' },
            middleware: [],
          },
        ],
      }),
    }

    const profile = await debugbar.tracker.run(active, async () => {
      debugbar.startMeasure('render', 'Render Users View', 'view')
      debugbar.recordQuery({
        sql: 'SELECT * FROM users WHERE id = 1',
        bindings: [1],
        duration: [0, 10_000_000],
        connection: 'pg',
        model: 'User',
      })
      debugbar.recordQuery({
        sql: 'SELECT * FROM users WHERE id = 2',
        bindings: [2],
        duration: [0, 75_000_000],
        connection: 'pg',
        model: 'User',
      })
      debugbar.info('Fetched users', { count: 2, api_key: 'xyz' })
      debugbar.recordEvent('user:listed', { count: 2 })
      debugbar.recordCache('hit', 'users:page:1', 'cache', { durationMs: 1.2, store: 'redis' })
      debugbar.recordCache('command', 'GET session:1', 'redis', { durationMs: 0.8 })
      debugbar.recordDrive('put', 'avatars/1.png', 's3', { sizeBytes: 4096, durationMs: 14 })
      debugbar.stopMeasure('render')

      return debugbar.finalizeRequest(fakeCtx, active, fakeRouter, 512)
    })

    assert.equal(profile.sql.queries.length, 2)
    assert.equal(profile.sql.slowCount, 1)
    assert.equal(profile.sql.duplicateCount, 2)
    assert.equal(profile.request.headers.authorization, '********')
    assert.equal(profile.session.values.token, '********')
    assert.equal(profile.auth.authenticated, true)
    assert.equal(profile.auth.user?.password, '********')
    assert.equal(profile.logs.length, 1)
    assert.equal(profile.logs[0].context?.api_key, '********')
    assert.equal(profile.events.length, 1)
    assert.equal(profile.cache.length, 2)
    assert.equal(profile.cache[0].operation, 'hit')
    assert.equal(profile.cache[1].driver, 'redis')
    assert.equal(profile.drive.length, 1)
    assert.equal(profile.drive[0].disk, 's3')
    assert.equal(profile.routes[0].isCurrent, true)
    assert.equal(profile.validation.count, 2)
    assert.equal(profile.validation.source, 'flash')
    assert.equal(profile.validation.errors[0].field, 'email')
    assert.equal(profile.validation.errors[1].field, 'password')
    assert.equal(
      profile.validation.errors[1].message,
      'The password field must have at least 8 characters'
    )
    assert.equal(profile.session.flashMessages.password, '********')
    assert.ok(profile.timeline.length >= 3)
  })
})

describe('UI Renderer & Middleware', () => {
  it('renders JetBrains Mono with active ligatures and safely injects into HTML', () => {
    const debugbar = new Debugbar({ enabled: true })
    const active = debugbar.createRequestContext()
    const profile = debugbar.finalizeRequest(
      {
        request: {
          method: () => 'GET',
          url: () => '/',
          headers: () => ({}),
          qs: () => ({}),
          params: () => ({}),
          body: () => undefined,
          ip: () => '127.0.0.1',
          cookiesList: () => ({}),
        },
        response: {
          getStatus: () => 200,
          getHeaders: () => ({}),
          getHeader: () => 'text/html',
        },
      } as any,
      active
    )

    const snippet = renderDebugbarHtml(profile, '/__debugbar')
    assert.ok(snippet.includes('JetBrains+Mono'))
    assert.ok(snippet.includes('font-feature-settings: \\"liga\\" 1, \\"calt\\" 1'))
    assert.ok(snippet.includes('font-variant-ligatures: contextual common-ligatures'))
    assert.ok(snippet.includes('[data-theme=\\"light\\"]'))
    assert.ok(snippet.includes('data-theme-toggle'))
    assert.ok(snippet.includes('AdonisJS'))
    assert.ok(snippet.includes('m13.333 1.333'))
    assert.ok(snippet.includes("e.key === 'Escape'"))
    assert.ok(snippet.includes('hookKeyboard'))
    assert.ok(snippet.includes('/api/stream'))
    assert.ok(snippet.includes('Copy w/ Bindings'))
    assert.ok(snippet.includes('data-explain-id'))
    assert.ok(!/[⏱🗄👤📋💾▾]/.test(snippet))

    const html = '<!doctype html><html><body><h1>Hello</h1></body></html>'
    const out = injectDebugbarIntoHtml(html, snippet)
    assert.ok(out.includes('<adonis-debugbar id="__adonis_debugbar__"></adonis-debugbar>'))
    assert.ok(out.endsWith('</body></html>'))
  })

  it('middleware injects debugbar into HTML response and sets X-Debugbar-Id', async () => {
    const debugbar = new Debugbar({ enabled: true })
    const middleware = new DebugbarMiddleware()
    const headers: Record<string, string> = {}
    let sentBody = '<html><body><p>AdonisJS 7</p></body></html>'
    let loggerCalled = false

    const ctx = {
      containerResolver: {
        make: async (key: string) => {
          if (key === 'debugbar') return debugbar
          if (key === 'router') return { toJSON: () => [] }
          return undefined
        },
      },
      logger: {
        info: (_msg: string) => {
          loggerCalled = true
        },
      },
      view: {
        locals: { appName: 'AdonisJS 7' },
        edge: {
          loader: {
            resolve: (tpl: string) => ({ templatePath: `/resources/views/${tpl}.edge` }),
          },
          asyncCompiler: {
            compile: (tpl: string) => ({ template: tpl }),
          },
        },
        render: async (_tpl: string, _data?: Record<string, unknown>) => {
          ctx.view.edge.loader.resolve('layouts/auth')
          ctx.view.edge.asyncCompiler.compile('components/form/index')
          ctx.view.edge.asyncCompiler.compile('components/field/root')
          ctx.view.edge.asyncCompiler.compile('components/button')
          ctx.view.edge.loader.resolve('partials/navbar')
          return sentBody
        },
      },
      request: {
        method: () => 'GET',
        url: () => '/dashboard',
        headers: () => ({}),
        qs: () => ({}),
        params: () => ({}),
        body: () => undefined,
        ip: () => '127.0.0.1',
        cookiesList: () => ({}),
      },
      response: {
        content: [sentBody, true],
        getBody: () => sentBody,
        getStatus: () => 200,
        getHeaders: () => ({}),
        getHeader: () => undefined,
        header: (k: string, v: string) => {
          headers[k] = v
        },
        send: (body: string) => {
          sentBody = body
        },
      },
    } as any

    await middleware.handle(ctx, async () => {
      ctx.logger.info('Rendering dashboard')
      await ctx.view.render('pages/dashboard', { user: 'arox', token: 'secret-token' })
    })

    assert.equal(loggerCalled, true)
    assert.ok(headers['X-Debugbar-Id'])
    assert.ok(sentBody.includes('<adonis-debugbar id="__adonis_debugbar__"></adonis-debugbar>'))
    const summaries = debugbar.listSummaries()
    assert.equal(summaries.length, 1)
    assert.equal(summaries[0].logCount, 1)
    assert.equal(summaries[0].viewCount, 6)

    const saved = debugbar.getProfile(headers['X-Debugbar-Id'])!
    const mainView = saved.views.find((v) => v.kind === 'view')!
      assert.equal(mainView.template, 'pages/dashboard')
      assert.equal(mainView.engine, 'edge')
      assert.equal(mainView.data?.user, 'arox')
      assert.equal(mainView.data?.token, '********')
    assert.equal(saved.views.find((v) => v.kind === 'layout')?.template, 'layouts/auth')
    assert.equal(saved.views.filter((v) => v.kind === 'component').length, 3)
    assert.equal(saved.views.find((v) => v.kind === 'partial')?.template, 'partials/navbar')
  })

  it('captures real Edge.js v6 fragmented views with @layouts.auth, @form, and @!button', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'adonis-debugbar-edge-'))
    try {
      mkdirSync(join(dir, 'components', 'layouts'), { recursive: true })
      mkdirSync(join(dir, 'components', 'form'), { recursive: true })
      mkdirSync(join(dir, 'pages'), { recursive: true })

      writeFileSync(
        join(dir, 'components', 'layouts', 'auth.edge'),
        '<html><body><main>{{{ await $slots.main() }}}</main></body></html>'
      )
      writeFileSync(
        join(dir, 'components', 'form', 'index.edge'),
        '<form>{{{ await $slots.main() }}}</form>'
      )
      writeFileSync(join(dir, 'components', 'button.edge'), '<button>{{ text }}</button>')
      writeFileSync(
        join(dir, 'pages', 'login.edge'),
        '@layouts.auth()\n@form()\n@!button({ text: "Sign in" })\n@end\n@end'
      )

      const edge = Edge.create()
      edge.global('nl2br', () => {})
      edge.mount(dir)

      const debugbar = new Debugbar({ enabled: true })
      hookEdgeInstance(edge, debugbar)

      class FooEvent {
        constructor(public userId: number) {}
      }
      const listeners: Array<(event: any, payload: any) => void> = []
      debugbar.hookEmitter({
        on: () => {},
        onAny: (cb) => {
          listeners.push(cb)
        },
      })

      const renderer = edge.createRenderer()
      hookEdgeView(renderer, debugbar)

      const active = debugbar.createRequestContext()
      let html = ''
      const profile = await debugbar.tracker.run(active, async () => {
        for (const cb of listeners) cb(FooEvent, new FooEvent(42))
        html = await renderer.render('pages/login', { title: 'Welcome', password: 'secret' })
        return debugbar.finalizeRequest(
          {
            request: {
              method: () => 'GET',
              url: () => '/login',
              headers: () => ({}),
              qs: () => ({}),
              params: () => ({}),
              body: () => undefined,
              ip: () => '127.0.0.1',
              cookiesList: () => ({}),
            },
            response: {
              getStatus: () => 200,
              getHeaders: () => ({}),
              getHeader: () => undefined,
            },
          } as any,
          active
        )
      })

      assert.ok(html.includes('<form><button>Sign in</button></form>'))
      const mainView = profile.views.find((v) => v.kind === 'view')!
      assert.equal(mainView.template, 'pages/login')
      assert.equal(mainView.data?.nl2br, undefined)
      assert.equal(mainView.data?.title, 'Welcome')
      assert.equal(mainView.data?.password, '********')
      assert.ok(mainView.resolvedPath?.endsWith('login.edge'))

      assert.equal(profile.events.length, 1)
      assert.equal(profile.events[0].name, 'FooEvent')
      assert.deepEqual(profile.events[0].payload, { userId: 42 })

      const layout = profile.views.find((v) => v.kind === 'layout')
      assert.equal(layout?.template, 'components/layouts/auth')
      assert.ok(layout?.resolvedPath?.endsWith('auth.edge'))

      const components = profile.views.filter((v) => v.kind === 'component').map((v) => v.template)
      assert.ok(components.includes('components/form/index'))
      assert.ok(components.includes('components/button'))
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('tracks 302 redirects to the next GET request and notifies SSE subscribers', async () => {
    const debugbar = new Debugbar({ enabled: true })
    const middleware = new DebugbarMiddleware()
    const streamed: string[] = []
    const unsub = debugbar.subscribe((s) => streamed.push(`${s.method}:${s.path}:${s.statusCode}`))

    // 1. POST /login -> 302 redirect
    const postSetCookies: string[] = []
    const postCtx = {
      containerResolver: {
        make: async (key: string) => (key === 'debugbar' ? debugbar : { toJSON: () => [] }),
      },
      request: {
        method: () => 'POST',
        url: () => '/login',
        header: () => undefined,
        headers: () => ({}),
        qs: () => ({}),
        params: () => ({}),
        body: () => ({}),
        ip: () => '127.0.0.1',
        cookiesList: () => ({}),
      },
      response: {
        content: undefined,
        getBody: () => undefined,
        getStatus: () => 302,
        getHeaders: () => ({}),
        getHeader: () => undefined,
        header: (k: string, v: any) => {
          if (k.toLowerCase() === 'set-cookie') {
            postSetCookies.push(...(Array.isArray(v) ? v : [v]))
          }
        },
        send: () => {},
      },
    } as any

    await middleware.handle(postCtx, async () => {})
    const redirectCookie = postSetCookies.find((c) => c.startsWith('__adonis_debugbar_redirect='))
    assert.ok(redirectCookie)
    const cookiePair = redirectCookie.split(';')[0]

    // 2. Subsequent GET /dashboard carrying the redirect cookie
    let getHtml = '<html><body>Dashboard</body></html>'
    const getHeaders: Record<string, string> = {}
    const getCtx = {
      containerResolver: {
        make: async (key: string) => (key === 'debugbar' ? debugbar : { toJSON: () => [] }),
      },
      request: {
        method: () => 'GET',
        url: () => '/dashboard',
        header: (name: string) => (name.toLowerCase() === 'cookie' ? cookiePair : undefined),
        headers: () => ({}),
        qs: () => ({}),
        params: () => ({}),
        body: () => undefined,
        ip: () => '127.0.0.1',
        cookiesList: () => ({}),
      },
      response: {
        content: [getHtml, true],
        getBody: () => getHtml,
        getStatus: () => 200,
        getHeaders: () => ({}),
        getHeader: () => undefined,
        header: (k: string, v: string) => {
          getHeaders[k] = v
        },
        send: (b: string) => {
          getHtml = b
        },
      },
    } as any

    await middleware.handle(getCtx, async () => {})
    unsub()

    const getProfile = debugbar.getProfile(getHeaders['X-Debugbar-Id'])!
    assert.equal(getProfile.redirectedFrom?.method, 'POST')
    assert.equal(getProfile.redirectedFrom?.path, '/login')
    assert.equal(getProfile.redirectedFrom?.statusCode, 302)
    assert.deepEqual(streamed, ['POST:/login:302', 'GET:/dashboard:200'])
  })

  it('compiles debugbar.stub cleanly with Tempura (no unescaped backticks)', async () => {
    const { compile } = await import('tempura')
    const stub = readFileSync(join(process.cwd(), 'stubs', 'config', 'debugbar.stub'), 'utf8')
    const fn = compile(stub, {
      async: true,
      blocks: {
        exports: () => '',
      },
    })
    assert.equal(typeof fn, 'function')
  })
})
