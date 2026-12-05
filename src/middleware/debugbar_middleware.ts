import type { HttpContext } from '@adonisjs/core/http'
import type { NextFn } from '@adonisjs/core/types/http'
import type { Debugbar } from '../debugbar.js'
import {
  hookEdgeInstance,
  hookEdgeView,
  hookInertia,
  hookLogger,
  resolveHostEdge,
} from '../hooks/runtime_hooks.js'
import { injectDebugbarIntoHtml, renderDebugbarHtml } from '../ui/render_script.js'

const REDIRECT_COOKIE = '__adonis_debugbar_redirect'

function readCookie(cookieHeader: string | undefined, name: string): string | undefined {
  if (!cookieHeader) return undefined
  for (const part of cookieHeader.split(';')) {
    const [k, ...rest] = part.trim().split('=')
    if (k === name) return decodeURIComponent(rest.join('='))
  }
  return undefined
}

function appendSetCookie(ctx: HttpContext, value: string): void {
  const res = (ctx.response as any).response
  if (res && typeof res.appendHeader === 'function') {
    res.appendHeader('Set-Cookie', value)
    return
  }
  const existing = ctx.response.getHeader('set-cookie')
  if (Array.isArray(existing)) {
    ctx.response.header('Set-Cookie', [...existing, value] as any)
  } else if (typeof existing === 'string' && existing) {
    ctx.response.header('Set-Cookie', [existing, value] as any)
  } else {
    ctx.response.header('Set-Cookie', value)
  }
}

/**
 * HTTP middleware that tracks request lifecycle, SQL queries, logs, session, auth,
 * redirects, and injects the Nuxt-style AdonisJS Debugbar into HTML responses.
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

    const rawCookieHeader =
      typeof ctx.request.header === 'function'
        ? ctx.request.header('cookie')
        : ctx.request.headers?.()?.cookie
    const prevRedirectId = readCookie(
      rawCookieHeader ? String(rawCookieHeader) : undefined,
      REDIRECT_COOKIE
    )
    if (prevRedirectId) {
      const prevProfile = debugbar.getProfile(prevRedirectId)
      if (prevProfile) {
        activeCtx.redirectedFrom = {
          id: prevProfile.id,
          method: prevProfile.method,
          path: prevProfile.path,
          statusCode: prevProfile.statusCode,
        }
      }
      appendSetCookie(ctx, `${REDIRECT_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`)
    }

    hookLogger((ctx as any).logger, debugbar)
    if ((ctx as any).view) {
      const hostEdge = await resolveHostEdge()
      if (hostEdge) hookEdgeInstance(hostEdge, debugbar)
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

        if (profile.statusCode >= 300 && profile.statusCode < 400) {
          appendSetCookie(
            ctx,
            `${REDIRECT_COOKIE}=${encodeURIComponent(profile.id)}; Path=/; Max-Age=15; SameSite=Lax`
          )
        }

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
