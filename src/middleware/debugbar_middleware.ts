import type { HttpContext } from '@adonisjs/core/http'
import type { NextFn } from '@adonisjs/core/types/http'
import type { Debugbar } from '../debugbar.js'
import { hookEdgeInstance, hookEdgeView, hookInertia, hookLogger } from '../hooks/runtime_hooks.js'
import { injectDebugbarIntoHtml, renderDebugbarHtml } from '../ui/render_script.js'

/**
 * HTTP middleware that tracks request lifecycle, SQL queries, logs, session, auth,
 * and injects the Nuxt-style AdonisJS Debugbar into HTML responses.
 */
export default class DebugbarMiddleware {
  async handle(ctx: HttpContext, next: NextFn): Promise<unknown> {
    let debugbar: Debugbar | undefined
    let router: unknown

    try {
      debugbar = await ctx.containerResolver.make('debugbar')
      router = await ctx.containerResolver.make('router')
    } catch {
      return next()
    }

    if (!debugbar || !debugbar.isEnabled() || debugbar.shouldIgnore(ctx.request.url(false))) {
      return next()
    }

    const activeCtx = debugbar.createRequestContext()

    hookLogger((ctx as any).logger, debugbar)
    if ((ctx as any).view) {
      try {
        const edgeMod = await import('edge.js')
        if (edgeMod?.default) hookEdgeInstance(edgeMod.default, debugbar)
      } catch {
        // Ignore if edge.js is not installed
      }
      hookEdgeView((ctx as any).view, debugbar)
    }
    hookInertia((ctx as any).inertia, debugbar)

    return debugbar.tracker.run(activeCtx, async () => {
      try {
        await next()
      } catch (error) {
        debugbar!.recordException(error)
        throw error
      } finally {
        const rawContent = (ctx.response as any).content
        const body =
          typeof (ctx.response as any).getBody === 'function'
            ? (ctx.response as any).getBody()
            : Array.isArray(rawContent)
              ? rawContent[0]
              : rawContent

        const responseSize =
          typeof body === 'string'
            ? Buffer.byteLength(body, 'utf8')
            : Buffer.isBuffer(body)
              ? body.byteLength
              : undefined

        const profile = debugbar!.finalizeRequest(ctx, activeCtx, router, responseSize)
        ctx.response.header('X-Debugbar-Id', profile.id)

        if (debugbar!.config.injectHtml && typeof body === 'string') {
          const contentType = String(ctx.response.getHeader('content-type') ?? '').toLowerCase()
          const isHtml =
            contentType.includes('text/html') ||
            (!contentType && /<html|<body|<!doctype/i.test(body))

          if (isHtml) {
            const snippet = renderDebugbarHtml(profile, debugbar!.config.routePrefix)
            const injected = injectDebugbarIntoHtml(body, snippet)
            const generateEtag = Array.isArray(rawContent) ? rawContent[1] : undefined
            ctx.response.send(injected, generateEtag)
          }
        }
      }
    })
  }
}
