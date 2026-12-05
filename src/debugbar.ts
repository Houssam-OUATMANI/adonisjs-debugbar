import { randomUUID } from 'node:crypto'
import type { HttpContext } from '@adonisjs/core/http'
import { defineConfig } from './config.js'
import {
  collectAuth,
  collectFlashValidationErrors,
  collectRoutes,
  collectSession,
  formatHandler,
} from './collectors/context_collectors.js'
import { RequestTracker, type ActiveRequestContext } from './context/request_tracker.js'
import { FileStorage } from './storage/file_storage.js'
import { MemoryStorage } from './storage/memory_storage.js'
import { extractAppCaller } from './hooks/runtime_hooks.js'
import type {
  CacheEntry,
  DebugbarConfig,
  DebugbarStorage,
  DriveEntry,
  ExceptionData,
  LogLevel,
  RequestProfile,
  RequestSummary,
  SqlQueryEntry,
  TimelineSpan,
  ValidationErrorEntry,
  ViewEntry,
} from './types.js'
import { hrtimeToMs, maskSensitiveData, normalizeSql } from './utils/mask.js'

/**
 * Core AdonisJS Debugbar engine: manages request tracking, collectors,
 * SQL/Log/Timeline recording, and in-memory profile storage.
 */
export class Debugbar {
  readonly config: DebugbarConfig
  readonly storage: DebugbarStorage
  readonly tracker: RequestTracker

  private emitterHooked = false
  private streamListeners = new Set<(summary: RequestSummary) => void>()

  constructor(config: Partial<DebugbarConfig> = {}) {
    this.config = defineConfig(config)
    this.storage =
      this.config.storage === 'file'
        ? new FileStorage(
            this.config.storagePath ?? 'tmp/debugbar/requests.jsonl',
            this.config.maxRequests
          )
        : new MemoryStorage(this.config.maxRequests)
    this.tracker = new RequestTracker()
  }

  /**
   * Subscribes to newly finalized request summaries (used for SSE live stream).
   */
  subscribe(listener: (summary: RequestSummary) => void): () => void {
    this.streamListeners.add(listener)
    return () => {
      this.streamListeners.delete(listener)
    }
  }

  isEnabled(): boolean {
    return this.config.enabled
  }

  shouldIgnore(path: string): boolean {
    if (path.startsWith(this.config.routePrefix)) {
      return true
    }
    for (const pattern of this.config.ignorePaths) {
      if (typeof pattern === 'string') {
        if (path === pattern || path.startsWith(pattern)) {
          return true
        }
      } else if (pattern.test(path)) {
        return true
      }
    }
    return false
  }

  createRequestContext(): ActiveRequestContext {
    return {
      id: randomUUID(),
      startHrTime: process.hrtime.bigint(),
      startTimestamp: Date.now(),
      queries: [],
      logs: [],
      timeline: [],
      events: [],
      views: [],
      mails: [],
      cache: [],
      drive: [],
      activeMeasures: new Map(),
      validationErrors: [],
    }
  }

  /**
   * Hooks into AdonisJS emitter for `db:query`, `mail:sending`, `mail:sent`,
   * and all application events (including class-based `Event.dispatch()`).
   */
  hookEmitter(emitter: {
    on: (event: any, listener: (payload: any) => void) => void
    onAny?: (listener: (event: any, payload: any) => void) => void
  }): void {
    if (this.emitterHooked || !this.config.enabled) {
      return
    }
    this.emitterHooked = true

    if (this.config.captureSql) {
      emitter.on('db:query', (query: any) => {
        this.recordQuery(query)
      })
    }

    emitter.on('mail:sending', (payload: any) => {
      this.recordMail(payload, 'sending')
    })

    emitter.on('mail:sent', (payload: any) => {
      this.recordMail(payload, 'sent')
    })

    // @adonisjs/cache & @adonisjs/redis events
    emitter.on('cache:hit', (p: any) => this.recordCache('hit', p?.key ?? '', 'cache', p))
    emitter.on('cache:miss', (p: any) => this.recordCache('miss', p?.key ?? '', 'cache', p))
    emitter.on('cache:missed', (p: any) => this.recordCache('miss', p?.key ?? '', 'cache', p))
    emitter.on('cache:written', (p: any) => this.recordCache('set', p?.key ?? '', 'cache', p))
    emitter.on('cache:deleted', (p: any) => this.recordCache('delete', p?.key ?? '', 'cache', p))
    emitter.on('cache:cleared', (p: any) => this.recordCache('clear', '*', 'cache', p))
    emitter.on('redis:command', (p: any) =>
      this.recordCache('command', p?.command ?? 'CMD', 'redis', p)
    )

    if (this.config.captureEvents && typeof emitter.onAny === 'function') {
      emitter.onAny((event: any, payload: any) => {
        const name =
          typeof event === 'function'
            ? event.name || 'AnonymousEvent'
            : typeof event === 'symbol'
              ? event.toString()
              : String(event)

        if (
          name === 'db:query' ||
          name === 'http:request_completed' ||
          name === 'mail:sending' ||
          name === 'mail:sent' ||
          name.startsWith('cache:') ||
          name === 'redis:command'
        ) {
          return
        }

        this.recordEvent(name, payload)
      })
    }
  }

  /**
   * Records a Lucid SQL query into the active HTTP request context.
   */
  recordQuery(query: {
    sql?: string
    bindings?: unknown[]
    duration?: unknown
    connection?: string
    method?: string
    model?: string
  }): void {
    if (!this.config.enabled || !this.config.captureSql) return
    const active = this.tracker.getCurrent()
    if (!active) return

    const sql = String(query?.sql ?? '').trim()
    if (!sql) return

    const durationMs = hrtimeToMs(query.duration)
    const normalizedSql = normalizeSql(sql)
    const isSlow = durationMs >= this.config.slowQueryThresholdMs

    const entry: SqlQueryEntry = {
      id: randomUUID(),
      sql,
      normalizedSql,
      bindings: Array.isArray(query.bindings)
        ? (maskSensitiveData(query.bindings, this.config.maskKeys) as unknown[])
        : [],
      durationMs,
      connection: String(query.connection ?? 'default'),
      method: query.method ? String(query.method) : undefined,
      model: query.model ? String(query.model) : undefined,
      caller: extractAppCaller(),
      isSlow,
      isDuplicate: false,
      timestamp: Date.now(),
    }

    active.queries.push(entry)
    active.timeline.push({
      id: entry.id,
      name: `sql:${entry.connection}`,
      label: sql.length > 64 ? `${sql.slice(0, 64)}…` : sql,
      category: 'sql',
      startOffsetMs: Math.max(0, this.tracker.elapsedMs(active) - durationMs),
      durationMs,
    })
  }

  /**
   * Records a log entry into the active HTTP request context.
   */
  log(level: LogLevel, message: string, context?: Record<string, unknown>): void {
    if (!this.config.enabled || !this.config.captureLogs) return
    const active = this.tracker.getCurrent()
    if (!active) return

    active.logs.push({
      id: randomUUID(),
      level,
      message,
      context: context
        ? (maskSensitiveData(context, this.config.maskKeys) as Record<string, unknown>)
        : undefined,
      timestamp: Date.now(),
    })
  }

  debug(message: string, context?: Record<string, unknown>): void {
    this.log('debug', message, context)
  }

  info(message: string, context?: Record<string, unknown>): void {
    this.log('info', message, context)
  }

  warn(message: string, context?: Record<string, unknown>): void {
    this.log('warn', message, context)
  }

  error(message: string, context?: Record<string, unknown>): void {
    this.log('error', message, context)
  }

  /**
   * Starts a named timeline measurement for the active request.
   */
  startMeasure(
    name: string,
    label = name,
    category: TimelineSpan['category'] = 'custom'
  ): void {
    if (!this.config.enabled) return
    const active = this.tracker.getCurrent()
    if (!active) return

    active.activeMeasures.set(name, {
      id: randomUUID(),
      name,
      label,
      category,
      startHrTime: process.hrtime.bigint(),
    })
  }

  /**
   * Stops a named timeline measurement and records its span.
   */
  stopMeasure(name: string): void {
    if (!this.config.enabled) return
    const active = this.tracker.getCurrent()
    if (!active) return

    const measure = active.activeMeasures.get(name)
    if (!measure) return

    active.activeMeasures.delete(name)
    const now = process.hrtime.bigint()
    const durationMs = Math.round((Number(now - measure.startHrTime) / 1_000_000) * 100) / 100
    const startOffsetMs =
      Math.round((Number(measure.startHrTime - active.startHrTime) / 1_000_000) * 100) / 100

    active.timeline.push({
      id: measure.id,
      name: measure.name,
      label: measure.label,
      category: measure.category,
      startOffsetMs: Math.max(0, startOffsetMs),
      durationMs,
    })
  }

  /**
   * Records an application event into the active request.
   */
  recordEvent(name: string, payload?: unknown): void {
    if (!this.config.enabled || !this.config.captureEvents) return
    const active = this.tracker.getCurrent()
    if (!active) return

    active.events.push({
      id: randomUUID(),
      name,
      payload: payload !== undefined ? maskSensitiveData(payload, this.config.maskKeys) : undefined,
      timestamp: Date.now(),
      offsetMs: this.tracker.elapsedMs(active),
    })
  }

  /**
   * Records a rendered Edge / Inertia / custom view, layout, component, or partial.
   */
  recordView(
    template: string,
    data?: Record<string, unknown>,
    durationMs = 0,
    engine: ViewEntry['engine'] = 'edge',
    kind: ViewEntry['kind'] = 'view',
    resolvedPath?: string
  ): void {
    if (!this.config.enabled) return
    const active = this.tracker.getCurrent()
    if (!active) return

    let inheritedResolvedPath = resolvedPath

    // If the top-level view or compiler entry is recorded after loader.resolve, merge cleanly
    const normalizedTpl = template.replace(/\\/g, '/')
    const existingIdx = active.views.findIndex(
      (v) =>
        v.template === template ||
        (v.resolvedPath &&
          (v.resolvedPath.replace(/\\/g, '/').endsWith(`/${normalizedTpl}.edge`) ||
            v.resolvedPath.replace(/\\/g, '/').endsWith(`/${normalizedTpl}`)))
    )

    if (kind === 'view') {
      if (existingIdx !== -1) {
        inheritedResolvedPath = inheritedResolvedPath ?? active.views[existingIdx].resolvedPath
        active.views.splice(existingIdx, 1)
      }
    } else if (existingIdx !== -1) {
      const existing = active.views[existingIdx]
      if (!template.includes('\\') && !template.includes(':\\') && existing.template !== template) {
        existing.resolvedPath = existing.resolvedPath ?? existing.template
        existing.template = template
      }
      if (inheritedResolvedPath && !existing.resolvedPath) {
        existing.resolvedPath = inheritedResolvedPath
      }
      return
    }

    const entry: ViewEntry = {
      id: randomUUID(),
      engine,
      kind,
      template,
      resolvedPath: inheritedResolvedPath,
      durationMs: Math.round(durationMs * 100) / 100,
      data: data ? (maskSensitiveData(data, this.config.maskKeys) as Record<string, unknown>) : undefined,
      timestamp: Date.now(),
    }

    if (kind === 'view') {
      active.views.unshift(entry)
      active.timeline.push({
        id: entry.id,
        name: `${engine}:${template}`,
        label: `${engine.toUpperCase()} ${template}`,
        category: 'view',
        startOffsetMs: Math.max(0, this.tracker.elapsedMs(active) - entry.durationMs),
        durationMs: entry.durationMs,
      })
    } else {
      active.views.push(entry)
    }
  }

  /**
   * Attaches a resolved disk path from Edge's loader to an existing view/component entry,
   * or records it if not yet tracked.
   */
  attachEdgeResolvedPath(rawTemplatePath: string, resolvedPath: string, durationMs = 0): void {
    if (!this.config.enabled) return
    const active = this.tracker.getCurrent()
    if (!active) return

    const normalizedResolved = resolvedPath.replace(/\\/g, '/')
    const match = active.views.find(
      (v) =>
        v.template === rawTemplatePath ||
        normalizedResolved.endsWith(`/${v.template}.edge`) ||
        normalizedResolved.endsWith(`/${v.template}`)
    )

    if (match) {
      match.resolvedPath = resolvedPath
      return
    }

    // Fallback when loader.resolve was called directly without asyncCompiler.compile
    const normalizedKind =
      normalizedResolved.includes('layout')
        ? 'layout'
        : normalizedResolved.includes('partial') || normalizedResolved.includes('include')
          ? 'partial'
          : 'component'
    this.recordView(rawTemplatePath, undefined, durationMs, 'edge', normalizedKind, resolvedPath)
  }

  /**
   * Records an outgoing email from @adonisjs/mail events.
   */
  recordMail(payload: any, status: 'sending' | 'sent' = 'sent'): void {
    if (!this.config.enabled) return
    const active = this.tracker.getCurrent()
    if (!active) return

    const msg = payload?.message ?? payload ?? {}
    const rawTo = msg.to ?? []
    const toList = Array.isArray(rawTo)
      ? rawTo.map((r: any) => (typeof r === 'string' ? r : r?.address ?? JSON.stringify(r)))
      : [String(rawTo)]

    active.mails.push({
      id: randomUUID(),
      mailer: payload?.mailerName ? String(payload.mailerName) : undefined,
      from: typeof msg.from === 'string' ? msg.from : msg.from?.address,
      to: toList,
      subject: String(msg.subject ?? '(no subject)'),
      html: typeof msg.html === 'string' ? msg.html.slice(0, 8000) : undefined,
      text: typeof msg.text === 'string' ? msg.text.slice(0, 4000) : undefined,
      status,
      timestamp: Date.now(),
    })
  }

  /**
   * Records a Cache or Redis operation into the active request.
   */
  recordCache(
    operation: CacheEntry['operation'],
    key: string,
    driver: CacheEntry['driver'] = 'cache',
    meta?: { durationMs?: number; duration?: unknown; store?: string }
  ): void {
    if (!this.config.enabled) return
    const active = this.tracker.getCurrent()
    if (!active) return

    const durationMs =
      typeof meta?.durationMs === 'number'
        ? meta.durationMs
        : meta?.duration !== undefined
          ? hrtimeToMs(meta.duration)
          : undefined

    active.cache.push({
      id: randomUUID(),
      driver,
      operation,
      key: String(key),
      durationMs,
      store: meta?.store ? String(meta.store) : undefined,
      timestamp: Date.now(),
    })
  }

  /**
   * Records a Drive / storage operation into the active request.
   */
  recordDrive(
    operation: DriveEntry['operation'],
    key: string,
    disk = 'fs',
    meta?: { sizeBytes?: number; durationMs?: number }
  ): void {
    if (!this.config.enabled) return
    const active = this.tracker.getCurrent()
    if (!active) return

    active.drive.push({
      id: randomUUID(),
      disk,
      operation,
      key: String(key),
      sizeBytes: meta?.sizeBytes,
      durationMs: meta?.durationMs,
      timestamp: Date.now(),
    })
  }

  /**
   * Records validation errors manually or from an exception.
   */
  recordValidationErrors(
    errors: ValidationErrorEntry[],
    source: 'exception' | 'flash' | 'manual' = 'manual'
  ): void {
    const active = this.tracker.getCurrent()
    if (!active || !Array.isArray(errors) || errors.length === 0) return
    active.validationErrors.push(...errors)
    active.validationSource = source
  }

  /**
   * Records an unhandled or caught exception on the active request.
   */
  recordException(err: unknown): void {
    const active = this.tracker.getCurrent()
    if (!active) return

    const errorObj = err as Record<string, any>

    // Capture VineJS / AdonisJS E_VALIDATION_ERROR messages
    if (
      errorObj &&
      (errorObj.code === 'E_VALIDATION_ERROR' || Array.isArray(errorObj.messages))
    ) {
      const msgs = Array.isArray(errorObj.messages) ? errorObj.messages : []
      const mapped: ValidationErrorEntry[] = msgs.map((m: any) => ({
        field: String(m?.field ?? 'general'),
        rule: m?.rule ? String(m.rule) : undefined,
        message: String(m?.message ?? m),
      }))
      if (mapped.length > 0) {
        active.validationErrors.push(...mapped)
        active.validationSource = 'exception'
      }
    }

    const exception: ExceptionData = {
      name: errorObj?.name ? String(errorObj.name) : 'Error',
      message: errorObj?.message ? String(errorObj.message) : String(err),
      status: typeof errorObj?.status === 'number' ? errorObj.status : undefined,
      code: errorObj?.code ? String(errorObj.code) : undefined,
      stack: errorObj?.stack ? String(errorObj.stack) : undefined,
    }
    active.exception = exception
    this.log('error', `${exception.name}: ${exception.message}`, {
      status: exception.status,
      code: exception.code,
    })
  }

  /**
   * Finalizes and stores a complete RequestProfile for the finished HTTP request.
   */
  finalizeRequest(
    ctx: HttpContext,
    active: ActiveRequestContext,
    router?: unknown,
    responseSize?: number
  ): RequestProfile {
    // Close any unclosed custom measures automatically
    for (const name of Array.from(active.activeMeasures.keys())) {
      this.stopMeasure(name)
    }

    const durationMs = this.tracker.elapsedMs(active)

    // Duplicate / N+1 query detection
    const counts = new Map<string, number>()
    if (this.config.detectDuplicateQueries) {
      for (const q of active.queries) {
        counts.set(q.normalizedSql, (counts.get(q.normalizedSql) ?? 0) + 1)
      }
    }

    let duplicateCount = 0
    let slowCount = 0
    let totalSqlMs = 0

    for (const q of active.queries) {
      totalSqlMs += q.durationMs
      if (q.isSlow) slowCount++
      const count = counts.get(q.normalizedSql) ?? 1
      if (count > 1) {
        q.isDuplicate = true
        q.duplicateCount = count
        duplicateCount++
      }
    }

    const mem = process.memoryUsage()
    const route = ctx.route as any
    const routePattern = route?.pattern ? String(route.pattern) : undefined
    const routeName = route?.name ? String(route.name) : undefined
    const controller = route?.handler ? formatHandler(route.handler) : undefined

    const rawHeaders = ctx.request.headers()
    const rawQuery = ctx.request.qs()
    const rawParams = ctx.request.params()
    const rawBody = safeBody(ctx)
    const rawResHeaders = ctx.response.getHeaders()
    const contentTypeHeader = ctx.response.getHeader('content-type')

    const session = collectSession(ctx, this.config)
    const flashValidationErrors = collectFlashValidationErrors(session.flashMessages)
    const validationErrors =
      active.validationErrors.length > 0 ? active.validationErrors : flashValidationErrors
    const validationSource =
      active.validationErrors.length > 0
        ? (active.validationSource ?? 'manual')
        : flashValidationErrors.length > 0
          ? 'flash'
          : 'none'

    const profile: RequestProfile = {
      id: active.id,
      timestamp: active.startTimestamp,
      method: ctx.request.method(),
      url: ctx.request.url(true),
      path: ctx.request.url(false),
      statusCode: ctx.response.getStatus(),
      durationMs,
      routePattern,
      routeName,
      controller,
      ip: ctx.request.ip(),
      contentType: contentTypeHeader ? String(contentTypeHeader) : undefined,
      responseSize,
      redirectedFrom: active.redirectedFrom,
      memory: {
        rss: mem.rss,
        heapUsed: mem.heapUsed,
        heapTotal: mem.heapTotal,
        external: mem.external,
      },
      request: {
        headers: maskSensitiveData(rawHeaders, this.config.maskKeys) as Record<string, unknown>,
        query: maskSensitiveData(rawQuery, this.config.maskKeys) as Record<string, unknown>,
        params: maskSensitiveData(rawParams, this.config.maskKeys) as Record<string, unknown>,
        body: maskSensitiveData(rawBody, this.config.maskKeys),
      },
      response: {
        headers: maskSensitiveData(rawResHeaders, this.config.maskKeys) as Record<string, unknown>,
      },
      sql: {
        queries: active.queries,
        totalDurationMs: Math.round(totalSqlMs * 100) / 100,
        duplicateCount,
        slowCount,
      },
      session,
      auth: collectAuth(ctx, this.config),
      logs: active.logs,
      timeline: active.timeline,
      events: active.events,
      routes: collectRoutes(router, routePattern),
      views: active.views,
      mails: active.mails,
      cache: active.cache,
      drive: active.drive,
      validation: {
        count: validationErrors.length,
        source: validationSource,
        errors: validationErrors,
      },
      exception: active.exception,
      app: {
        nodeVersion: process.version,
        env: process.env.NODE_ENV ?? 'development',
        platform: `${process.platform} (${process.arch})`,
        uptimeSec: Math.round(process.uptime()),
      },
    }

    this.storage.save(profile)

    if (this.streamListeners.size > 0) {
      const summary: RequestSummary = {
        id: profile.id,
        timestamp: profile.timestamp,
        method: profile.method,
        url: profile.url,
        path: profile.path,
        statusCode: profile.statusCode,
        durationMs: profile.durationMs,
        queryCount: profile.sql.queries.length,
        duplicateQueryCount: profile.sql.duplicateCount,
        logCount: profile.logs.length,
        viewCount: profile.views.length,
        mailCount: profile.mails.length,
        cacheCount: profile.cache.length,
        driveCount: profile.drive.length,
        validationErrorCount: profile.validation.count,
        hasException: Boolean(profile.exception),
        routePattern: profile.routePattern,
      }
      for (const listener of this.streamListeners) {
        try {
          listener(summary)
        } catch {
          // Ignore broken stream listeners
        }
      }
    }

    return profile
  }

  getProfile(id: string): RequestProfile | undefined {
    return this.storage.get(id)
  }

  listSummaries(): RequestSummary[] {
    return this.storage.listSummaries()
  }

  clear(): void {
    this.storage.clear()
  }
}

function safeBody(ctx: HttpContext): unknown {
  try {
    return ctx.request.body()
  } catch {
    return undefined
  }
}
