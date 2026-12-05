/**
 * Configuration options for the AdonisJS Debugbar package.
 */
export interface DebugbarConfig {
  /**
   * Enable or disable the debugbar. Defaults to true in development.
   */
  enabled: boolean

  /**
   * URL prefix for the debugbar internal API endpoints.
   * @default '/__debugbar'
   */
  routePrefix: string

  /**
   * Maximum number of request profiles kept in memory or file storage.
   * @default 50
   */
  maxRequests: number

  /**
   * Threshold in milliseconds above which an SQL query is flagged as slow.
   * @default 100
   */
  slowQueryThresholdMs: number

  /**
   * Detect duplicate/N+1 SQL queries within the same request.
   * @default true
   */
  detectDuplicateQueries: boolean

  /**
   * Keys whose values are masked in headers, body, session, auth, and logs.
   */
  maskKeys: string[]

  /**
   * Paths or patterns ignored by the debugbar middleware.
   */
  ignorePaths: (string | RegExp)[]

  /**
   * Capture application logs per request.
   * @default true
   */
  captureLogs: boolean

  /**
   * Capture Lucid SQL queries via `db:query` events.
   * @default true
   */
  captureSql: boolean

  /**
   * Capture AdonisJS emitter events.
   * @default true
   */
  captureEvents: boolean

  /**
   * Automatically inject the debugbar UI into HTML responses.
   * @default true
   */
  injectHtml: boolean

  /**
   * Storage driver: 'memory' (default) or 'file' (JSONL persistence across dev restarts).
   * @default 'memory'
   */
  storage?: 'memory' | 'file'

  /**
   * File path for JSONL storage when `storage` is 'file'.
   * @default 'tmp/debugbar/requests.jsonl'
   */
  storagePath?: string
}

export interface CacheEntry {
  id: string
  driver: 'cache' | 'redis'
  operation: 'hit' | 'miss' | 'set' | 'delete' | 'clear' | 'command'
  key: string
  durationMs?: number
  store?: string
  timestamp: number
}

export interface DriveEntry {
  id: string
  disk: string
  operation: 'get' | 'put' | 'delete' | 'exists' | 'copy' | 'move' | 'url'
  key: string
  sizeBytes?: number
  durationMs?: number
  timestamp: number
}

export interface SqlQueryEntry {
  id: string
  sql: string
  normalizedSql: string
  bindings: unknown[]
  durationMs: number
  connection: string
  method?: string
  model?: string
  caller?: string
  isSlow: boolean
  isDuplicate: boolean
  duplicateCount?: number
  timestamp: number
}

export type ViewKind = 'view' | 'layout' | 'component' | 'partial' | 'template'

export interface ViewEntry {
  id: string
  engine: 'edge' | 'inertia' | 'custom'
  kind: ViewKind
  template: string
  resolvedPath?: string
  durationMs: number
  data?: Record<string, unknown>
  timestamp: number
}

export interface MailEntry {
  id: string
  mailer?: string
  from?: string
  to: string[]
  subject: string
  html?: string
  text?: string
  status: 'sending' | 'sent'
  timestamp: number
}

export type LogLevel = 'debug' | 'info' | 'warn' | 'error' | 'fatal'

export interface LogEntry {
  id: string
  level: LogLevel
  message: string
  context?: Record<string, unknown>
  timestamp: number
}

export interface TimelineSpan {
  id: string
  name: string
  label: string
  category: 'request' | 'middleware' | 'sql' | 'view' | 'event' | 'custom'
  startOffsetMs: number
  durationMs: number
}

export interface EventEntry {
  id: string
  name: string
  payload?: unknown
  timestamp: number
  offsetMs: number
}

export interface RouteInfo {
  pattern: string
  name?: string
  methods: string[]
  handler: string
  middleware: string[]
  isCurrent?: boolean
}

export interface SessionData {
  available: boolean
  id?: string
  driver?: string
  values: Record<string, unknown>
  flashMessages: Record<string, unknown>
  cookies: Record<string, unknown>
}

export interface AuthData {
  available: boolean
  authenticated: boolean
  guard?: string
  user?: Record<string, unknown> | null
}

export interface ValidationErrorEntry {
  field: string
  rule?: string
  message: string
}

export interface ValidationData {
  count: number
  source: 'exception' | 'flash' | 'manual' | 'none'
  errors: ValidationErrorEntry[]
}

export interface ExceptionData {
  name: string
  message: string
  status?: number
  code?: string
  stack?: string
}

export interface MemorySnapshot {
  rss: number
  heapUsed: number
  heapTotal: number
  external: number
}

export interface RequestProfile {
  id: string
  timestamp: number
  method: string
  url: string
  path: string
  statusCode: number
  durationMs: number
  routePattern?: string
  routeName?: string
  controller?: string
  ip?: string
  contentType?: string
  responseSize?: number
  redirectedFrom?: {
    id: string
    method: string
    path: string
    statusCode: number
  }
  memory: MemorySnapshot
  request: {
    headers: Record<string, unknown>
    query: Record<string, unknown>
    params: Record<string, unknown>
    body: unknown
  }
  response: {
    headers: Record<string, unknown>
  }
  sql: {
    queries: SqlQueryEntry[]
    totalDurationMs: number
    duplicateCount: number
    slowCount: number
  }
  session: SessionData
  auth: AuthData
  logs: LogEntry[]
  timeline: TimelineSpan[]
  events: EventEntry[]
  routes: RouteInfo[]
  views: ViewEntry[]
  mails: MailEntry[]
  cache: CacheEntry[]
  drive: DriveEntry[]
  validation: ValidationData
  exception?: ExceptionData
  app: {
    nodeVersion: string
    adonisVersion?: string
    env: string
    platform: string
    uptimeSec: number
  }
}

export interface RequestSummary {
  id: string
  timestamp: number
  method: string
  url: string
  path: string
  statusCode: number
  durationMs: number
  queryCount: number
  duplicateQueryCount: number
  logCount: number
  viewCount: number
  mailCount: number
  cacheCount: number
  driveCount: number
  validationErrorCount: number
  hasException: boolean
  routePattern?: string
}

export interface ActiveMeasure {
  id: string
  name: string
  label: string
  category: TimelineSpan['category']
  startHrTime: bigint
}

export interface DebugbarStorage {
  setMaxRequests(max: number): void
  save(profile: RequestProfile): void
  get(id: string): RequestProfile | undefined
  latest(): RequestProfile | undefined
  listSummaries(): RequestSummary[]
  clear(): void
  size(): number
}
