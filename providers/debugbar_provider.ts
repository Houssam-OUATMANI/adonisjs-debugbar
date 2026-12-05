import type { ApplicationService } from '@adonisjs/core/types'
import { Debugbar } from '../src/debugbar.js'
import { hookEdgeInstance, hookLogger, resolveHostEdge } from '../src/hooks/runtime_hooks.js'
import type { DebugbarConfig, RequestProfile } from '../src/types.js'
import { renderDebugbarHtml } from '../src/ui/render_script.js'

declare module '@adonisjs/core/types' {
  export interface ContainerBindings {
    debugbar: Debugbar
  }
}

export default class DebugbarProvider {
  constructor(protected app: any) {}

  private get appService(): ApplicationService {
    return this.app
  }

  register(): void {
    this.appService.container.singleton('debugbar', () => {
      const config = this.appService.config.get<Partial<DebugbarConfig>>('debugbar', {})
      const defaultEnabled = config.enabled ?? this.appService.inDev
      return new Debugbar({
        ...config,
        enabled: defaultEnabled,
      })
    })
  }

  async boot(): Promise<void> {
    const debugbar = await this.appService.container.make('debugbar')
    if (!debugbar.isEnabled()) {
      return
    }

    const emitter = await this.appService.container.make('emitter')
    debugbar.hookEmitter(emitter as any)

    try {
      const logger = await this.appService.container.make('logger')
      hookLogger(logger, debugbar)
    } catch {
      // Logger binding may not be present in minimal setups
    }

    const hostEdge = await resolveHostEdge()
    if (hostEdge) {
      hookEdgeInstance(hostEdge, debugbar)
    }

    const router = await this.appService.container.make('router')
    const prefix = debugbar.config.routePrefix

    router.get(prefix, async ({ response }) => {
      const latest = debugbar.storage.latest() ?? createEmptyProfile()
      const snippet = renderDebugbarHtml(latest, prefix, true)
      const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>AdonisJS Debugbar Profiler</title>
  <style>
    html, body {
      margin: 0;
      padding: 0;
      min-height: 100vh;
      background: #0d0d10;
      color: #ffffff;
      font-family: 'JetBrains Mono', monospace;
    }
  </style>
</head>
<body>
  ${snippet}
</body>
</html>`
      return response.type('text/html; charset=utf-8').send(html)
    })

    router.get(`${prefix}/api/requests`, async ({ response }) => {
      return response.json({
        requests: debugbar.listSummaries(),
      })
    })

    router.get(`${prefix}/api/requests/:id`, async ({ params, response }) => {
      const profile = debugbar.getProfile(params.id)
      if (!profile) {
        return response.notFound({ error: 'Request profile not found' })
      }
      return response.json(profile)
    })

    router.delete(`${prefix}/api/requests`, async ({ response }) => {
      debugbar.clear()
      return response.json({ cleared: true })
    })

    router.get(`${prefix}/api/clear`, async ({ response }) => {
      debugbar.clear()
      return response.json({ cleared: true })
    })

    router.get(`${prefix}/api/stream`, async ({ request, response }) => {
      const rawRes = response.response
      rawRes.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      })
      rawRes.write(': connected\n\n')

      const unsubscribe = debugbar.subscribe((summary) => {
        if (!rawRes.writableEnded) {
          rawRes.write(`event: request\ndata: ${JSON.stringify(summary)}\n\n`)
        }
      })

      const heartbeat = setInterval(() => {
        if (!rawRes.writableEnded) {
          rawRes.write(': ping\n\n')
        }
      }, 25_000)

      await new Promise<void>((resolve) => {
        request.request.on('close', () => {
          clearInterval(heartbeat)
          unsubscribe()
          if (!rawRes.writableEnded) rawRes.end()
          resolve()
        })
      })
    })

    router.get(`${prefix}/api/explain`, async ({ request, response }) => {
      const { requestId, queryId } = request.qs()
      if (!requestId || !queryId) {
        return response.badRequest({ error: 'Missing requestId or queryId' })
      }

      const profile = debugbar.getProfile(String(requestId))
      const query = profile?.sql.queries.find((q) => q.id === String(queryId))
      if (!query) {
        return response.notFound({ error: 'SQL query not found' })
      }

      if (!/^\s*select\b/i.test(query.sql)) {
        return response.badRequest({ error: 'EXPLAIN is only supported for SELECT queries' })
      }

      try {
        const db: any = await this.appService.container.make('lucid.db' as any)
        const conn =
          typeof db?.connection === 'function' ? db.connection(query.connection) : db
        const result = await conn.rawQuery(`EXPLAIN ${query.sql}`, query.bindings ?? [])
        const rows = result?.rows ?? result?.[0] ?? result
        return response.json({ sql: `EXPLAIN ${query.sql}`, plan: rows })
      } catch (err: any) {
        return response.status(500).json({
          error: err?.message ? String(err.message) : 'Failed to execute EXPLAIN',
        })
      }
    })
  }
}

function createEmptyProfile(): RequestProfile {
  return {
    id: 'empty',
    timestamp: Date.now(),
    method: 'GET',
    url: '/__debugbar',
    path: '/__debugbar',
    statusCode: 200,
    durationMs: 0,
    memory: process.memoryUsage(),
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
    validation: { count: 0, source: 'none', errors: [] },
    app: {
      nodeVersion: process.version,
      env: process.env.NODE_ENV ?? 'development',
      platform: `${process.platform} (${process.arch})`,
      uptimeSec: Math.round(process.uptime()),
    },
  }
}
