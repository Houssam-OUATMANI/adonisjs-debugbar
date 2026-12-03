import type { ApplicationService } from '@adonisjs/core/types'
import { Debugbar } from '../src/debugbar.js'
import { hookEdgeInstance, hookLogger } from '../src/hooks/runtime_hooks.js'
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

    try {
      const edgeModule = await import('edge.js')
      if (edgeModule?.default) {
        hookEdgeInstance(edgeModule.default, debugbar)
      }
    } catch {
      // Edge.js may not be installed in API-only apps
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
    validation: { count: 0, source: 'none', errors: [] },
    app: {
      nodeVersion: process.version,
      env: process.env.NODE_ENV ?? 'development',
      platform: `${process.platform} (${process.arch})`,
      uptimeSec: Math.round(process.uptime()),
    },
  }
}
