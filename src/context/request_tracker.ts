import { AsyncLocalStorage } from 'node:async_hooks'
import type {
  ActiveMeasure,
  CacheEntry,
  DriveEntry,
  EventEntry,
  ExceptionData,
  LogEntry,
  MailEntry,
  SqlQueryEntry,
  TimelineSpan,
  ValidationErrorEntry,
  ViewEntry,
} from '../types.js'

export interface ActiveRequestContext {
  id: string
  startHrTime: bigint
  startTimestamp: number
  queries: SqlQueryEntry[]
  logs: LogEntry[]
  timeline: TimelineSpan[]
  events: EventEntry[]
  views: ViewEntry[]
  mails: MailEntry[]
  cache: CacheEntry[]
  drive: DriveEntry[]
  activeMeasures: Map<string, ActiveMeasure>
  validationErrors: ValidationErrorEntry[]
  validationSource?: 'exception' | 'flash' | 'manual'
  redirectedFrom?: {
    id: string
    method: string
    path: string
    statusCode: number
  }
  exception?: ExceptionData
}

/**
 * Tracks per-request debugbar telemetry across async boundaries using AsyncLocalStorage.
 */
export class RequestTracker {
  private als = new AsyncLocalStorage<ActiveRequestContext>()

  run<T>(context: ActiveRequestContext, fn: () => Promise<T>): Promise<T> {
    return this.als.run(context, fn)
  }

  getCurrent(): ActiveRequestContext | undefined {
    return this.als.getStore()
  }

  elapsedMs(ctx?: ActiveRequestContext): number {
    const target = ctx ?? this.getCurrent()
    if (!target) return 0
    const diffNs = process.hrtime.bigint() - target.startHrTime
    return Math.round((Number(diffNs) / 1_000_000) * 100) / 100
  }
}
