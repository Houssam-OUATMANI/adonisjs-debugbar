import type { DebugbarStorage, RequestProfile, RequestSummary } from '../types.js'

/**
 * Bounded in-memory ring buffer storing recent request profiles.
 */
export class MemoryStorage implements DebugbarStorage {
  private profiles = new Map<string, RequestProfile>()
  private order: string[] = []

  constructor(private maxRequests = 50) {}

  setMaxRequests(max: number): void {
    this.maxRequests = Math.max(1, max)
    this.trim()
  }

  save(profile: RequestProfile): void {
    if (this.profiles.has(profile.id)) {
      this.profiles.set(profile.id, profile)
      return
    }
    this.profiles.set(profile.id, profile)
    this.order.unshift(profile.id)
    this.trim()
  }

  get(id: string): RequestProfile | undefined {
    return this.profiles.get(id)
  }

  latest(): RequestProfile | undefined {
    const latestId = this.order[0]
    return latestId ? this.profiles.get(latestId) : undefined
  }

  listSummaries(): RequestSummary[] {
    const summaries: RequestSummary[] = []
    for (const id of this.order) {
      const p = this.profiles.get(id)
      if (!p) continue
      summaries.push({
        id: p.id,
        timestamp: p.timestamp,
        method: p.method,
        url: p.url,
        path: p.path,
        statusCode: p.statusCode,
        durationMs: p.durationMs,
        queryCount: p.sql.queries.length,
        duplicateQueryCount: p.sql.duplicateCount,
        logCount: p.logs.length,
        viewCount: p.views.length,
        mailCount: p.mails.length,
        cacheCount: p.cache.length,
        driveCount: p.drive.length,
        validationErrorCount: p.validation.count,
        hasException: Boolean(p.exception),
        routePattern: p.routePattern,
      })
    }
    return summaries
  }

  clear(): void {
    this.profiles.clear()
    this.order = []
  }

  size(): number {
    return this.profiles.size
  }

  private trim(): void {
    while (this.order.length > this.maxRequests) {
      const oldest = this.order.pop()
      if (oldest) {
        this.profiles.delete(oldest)
      }
    }
  }
}
