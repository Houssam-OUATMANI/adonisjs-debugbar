import type { ApplicationService } from '@adonisjs/core/types'
import { Debugbar } from '../src/debugbar.js'
import type { DebugbarConfig } from '../src/types.js'

declare module '@adonisjs/core/types' {
  export interface ContainerBindings {
    debugbar: Debugbar
  }
}

export default class DebugbarProvider {
  constructor(protected app: ApplicationService) {}

  register(): void {
    this.app.container.singleton('debugbar', () => {
      const config = this.app.config.get<Partial<DebugbarConfig>>('debugbar', {})
      const defaultEnabled = config.enabled ?? this.app.inDev
      return new Debugbar({
        ...config,
        enabled: defaultEnabled,
      })
    })
  }

  async boot(): Promise<void> {
    const debugbar = await this.app.container.make('debugbar')
    if (!debugbar.isEnabled()) {
      return
    }

    const emitter = await this.app.container.make('emitter')
    debugbar.hookEmitter(emitter as any)

    const router = await this.app.container.make('router')
    const prefix = debugbar.config.routePrefix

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
