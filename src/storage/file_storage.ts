import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync, appendFileSync } from 'node:fs'
import { dirname } from 'node:path'
import type { DebugbarStorage, RequestProfile, RequestSummary } from '../types.js'
import { MemoryStorage } from './memory_storage.js'

/**
 * JSONL file-backed storage adapter that persists request profiles across dev server restarts.
 */
export class FileStorage implements DebugbarStorage {
  private memory: MemoryStorage
  private lineCount = 0

  constructor(
    private filePath: string,
    private maxRequests = 50
  ) {
    this.memory = new MemoryStorage(maxRequests)
    this.loadFromDisk()
  }

  setMaxRequests(max: number): void {
    this.maxRequests = Math.max(1, max)
    this.memory.setMaxRequests(this.maxRequests)
  }

  save(profile: RequestProfile): void {
    this.memory.save(profile)
    try {
      mkdirSync(dirname(this.filePath), { recursive: true })
      appendFileSync(this.filePath, `${JSON.stringify(profile)}\n`, 'utf8')
      this.lineCount++
      if (this.lineCount > this.maxRequests * 2) {
        this.compact()
      }
    } catch {
      // Never crash request if disk write fails
    }
  }

  get(id: string): RequestProfile | undefined {
    return this.memory.get(id)
  }

  latest(): RequestProfile | undefined {
    return this.memory.latest()
  }

  listSummaries(): RequestSummary[] {
    return this.memory.listSummaries()
  }

  clear(): void {
    this.memory.clear()
    this.lineCount = 0
    try {
      if (existsSync(this.filePath)) {
        rmSync(this.filePath, { force: true })
      }
    } catch {
      // Ignore cleanup errors
    }
  }

  size(): number {
    return this.memory.size()
  }

  private loadFromDisk(): void {
    try {
      if (!existsSync(this.filePath)) return
      const content = readFileSync(this.filePath, 'utf8')
      const lines = content.split('\n').filter((l) => l.trim().length > 0)
      this.lineCount = lines.length
      const recent = lines.slice(-this.maxRequests)
      for (const line of recent) {
        try {
          const parsed = JSON.parse(line) as RequestProfile
          if (parsed && parsed.id) {
            this.memory.save(parsed)
          }
        } catch {
          // Skip malformed lines
        }
      }
    } catch {
      // Ignore read errors
    }
  }

  private compact(): void {
    try {
      const summaries = this.memory.listSummaries().reverse()
      const lines: string[] = []
      for (const s of summaries) {
        const profile = this.memory.get(s.id)
        if (profile) lines.push(JSON.stringify(profile))
      }
      mkdirSync(dirname(this.filePath), { recursive: true })
      writeFileSync(this.filePath, lines.length ? `${lines.join('\n')}\n` : '', 'utf8')
      this.lineCount = lines.length
    } catch {
      // Ignore compaction errors
    }
  }
}
