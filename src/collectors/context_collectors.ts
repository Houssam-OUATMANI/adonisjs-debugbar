import type { HttpContext } from '@adonisjs/core/http'
import type {
  AuthData,
  DebugbarConfig,
  RouteInfo,
  SessionData,
  ValidationErrorEntry,
} from '../types.js'
import { maskSensitiveData } from '../utils/mask.js'

/**
 * Collects session, flash messages, and cookies from HttpContext if @adonisjs/session is active.
 */
export function collectSession(ctx: HttpContext, config: DebugbarConfig): SessionData {
  const anyCtx = ctx as unknown as Record<string, any>
  const cookies = safeCall(() => ctx.request.cookiesList?.()) ?? {}
  const maskedCookies = maskSensitiveData(cookies, config.maskKeys) as Record<string, unknown>

  const session = anyCtx.session
  if (!session) {
    return {
      available: false,
      values: {},
      flashMessages: {},
      cookies: maskedCookies,
    }
  }

  const rawValues = safeCall(() => session.all?.()) ?? {}
  const rawFlash = safeCall(() => session.flashMessages?.all?.()) ?? {}

  const maskedFlash = maskSensitiveData(rawFlash, config.maskKeys) as Record<string, unknown>
  // Preserve human-readable validation error messages (e.g. for `password` fields)
  if (rawFlash && typeof rawFlash === 'object') {
    const rf = rawFlash as Record<string, unknown>
    if (rf.inputErrorsBag !== undefined) maskedFlash.inputErrorsBag = rf.inputErrorsBag
    if (rf.errorsBag !== undefined) maskedFlash.errorsBag = rf.errorsBag
    if (rf.errors !== undefined) maskedFlash.errors = rf.errors
  }

  return {
    available: true,
    id: session.sessionId ? String(session.sessionId) : undefined,
    driver: session.driverName ? String(session.driverName) : undefined,
    values: maskSensitiveData(rawValues, config.maskKeys) as Record<string, unknown>,
    flashMessages: maskedFlash,
    cookies: maskedCookies,
  }
}

/**
 * Collects authentication state and sanitized user details if @adonisjs/auth is active.
 */
export function collectAuth(ctx: HttpContext, config: DebugbarConfig): AuthData {
  const anyCtx = ctx as unknown as Record<string, any>
  const auth = anyCtx.auth

  if (!auth) {
    return {
      available: false,
      authenticated: false,
    }
  }

  const authenticated = Boolean(auth.isAuthenticated)
  const rawUser = auth.user ?? auth.authenticatedUser ?? null
  let userObj: Record<string, unknown> | null = null

  if (rawUser && typeof rawUser === 'object') {
    const serialized =
      typeof rawUser.serialize === 'function'
        ? safeCall(() => rawUser.serialize())
        : rawUser.$attributes ?? rawUser
    userObj = maskSensitiveData(serialized, config.maskKeys) as Record<string, unknown>
  }

  return {
    available: true,
    authenticated,
    guard: auth.defaultGuard ? String(auth.defaultGuard) : undefined,
    user: userObj,
  }
}

/**
 * Collects registered routes from AdonisJS Router and marks the matched route.
 */
export function collectRoutes(router: unknown, currentPattern?: string): RouteInfo[] {
  if (!router || typeof (router as any).toJSON !== 'function') {
    return []
  }

  const raw = safeCall(() => (router as any).toJSON())
  if (!raw || typeof raw !== 'object') {
    return []
  }

  const routes: RouteInfo[] = []
  const list: any[] = Array.isArray(raw)
    ? raw
    : Object.values(raw).flat()

  for (const r of list) {
    if (!r || !r.pattern) continue
    const methods = Array.isArray(r.methods) ? r.methods.map(String) : ['GET']
    const handler = formatHandler(r.handler)
    const middleware = Array.isArray(r.middleware)
      ? r.middleware.map((m: any) => (typeof m === 'string' ? m : m?.name || 'closure'))
      : []

    routes.push({
      pattern: String(r.pattern),
      name: r.name ? String(r.name) : undefined,
      methods,
      handler,
      middleware,
      isCurrent: Boolean(currentPattern && r.pattern === currentPattern),
    })
  }

  return routes.slice(0, 300)
}

export function formatHandler(handler: unknown): string {
  if (!handler) return 'unknown'
  if (typeof handler === 'string') return handler
  if (typeof handler === 'function') return handler.name || 'Closure'
  if (typeof handler === 'object') {
    const h = handler as Record<string, unknown>
    if (typeof h.reference === 'string') return h.reference
    if (Array.isArray(h.reference)) return h.reference.map(String).join('.')
    if (typeof h.name === 'string') return h.name
  }
  return 'Closure'
}

/**
 * Extracts VineJS / AdonisJS validation errors from session flashMessages
 * (`errorsBag`, `inputErrorsBag`, `errors`).
 */
export function collectFlashValidationErrors(flashMessages: Record<string, unknown>): ValidationErrorEntry[] {
  const entries: ValidationErrorEntry[] = []

  const extractFromBag = (bag: unknown) => {
    if (!bag || typeof bag !== 'object') return

    if (Array.isArray(bag)) {
      for (const item of bag) {
        if (item && typeof item === 'object') {
          const obj = item as Record<string, unknown>
          entries.push({
            field: String(obj.field ?? 'general'),
            rule: obj.rule ? String(obj.rule) : undefined,
            message: String(obj.message ?? JSON.stringify(obj)),
          })
        } else if (typeof item === 'string') {
          entries.push({ field: 'general', message: item })
        }
      }
      return
    }

    for (const [field, val] of Object.entries(bag as Record<string, unknown>)) {
      if (Array.isArray(val)) {
        for (const msg of val) {
          if (msg && typeof msg === 'object') {
            const obj = msg as Record<string, unknown>
            entries.push({
              field: String(obj.field ?? field),
              rule: obj.rule ? String(obj.rule) : undefined,
              message: String(obj.message ?? JSON.stringify(obj)),
            })
          } else {
            entries.push({ field, message: String(msg) })
          }
        }
      } else if (typeof val === 'string') {
        entries.push({ field, message: val })
      }
    }
  }

  extractFromBag(flashMessages.inputErrorsBag)
  if (entries.length === 0) {
    extractFromBag(flashMessages.errorsBag)
  }
  if (entries.length === 0) {
    extractFromBag(flashMessages.errors)
  }

  return entries
}

function safeCall<T>(fn: () => T): T | undefined {
  try {
    return fn()
  } catch {
    return undefined
  }
}
