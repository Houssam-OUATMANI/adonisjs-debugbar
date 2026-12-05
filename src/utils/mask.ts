const MASK_VALUE = '********'

/**
 * Recursively masks sensitive keys, handles circular references, and caps depth/size
 * so debugbar payloads remain safe and serializable.
 */
export function maskSensitiveData(
  value: unknown,
  maskKeys: string[],
  maxDepth = 6,
  seen = new WeakSet<object>()
): unknown {
  if (value === null || value === undefined) {
    return value
  }

  if (typeof value === 'string') {
    return value.length > 2000 ? `${value.slice(0, 2000)}… (${value.length} chars)` : value
  }

  if (typeof value === 'number' || typeof value === 'boolean') {
    return value
  }

  if (typeof value === 'bigint') {
    return value.toString()
  }

  if (typeof value === 'function') {
    return `[Function ${value.name || 'anonymous'}]`
  }

  if (value instanceof Date) {
    return value.toISOString()
  }

  if (value instanceof RegExp) {
    return value.toString()
  }

  if (Buffer.isBuffer(value)) {
    return `[Buffer ${value.byteLength} bytes]`
  }

  if (value instanceof Error) {
    return {
      name: value.name,
      message: value.message,
      stack: value.stack,
    }
  }

  if (typeof value !== 'object') {
    return String(value)
  }

  if (seen.has(value)) {
    return '[Circular]'
  }

  if (maxDepth <= 0) {
    return Array.isArray(value) ? `[Array(${value.length})]` : '[Object]'
  }

  seen.add(value)
  const normalizedMaskKeys = new Set(maskKeys.map((k) => k.toLowerCase()))

  if (Array.isArray(value)) {
    const slice = value.slice(0, 100)
    const result = slice.map((item) => maskSensitiveData(item, maskKeys, maxDepth - 1, seen))
    if (value.length > 100) {
      result.push(`… (${value.length - 100} more items)`)
    }
    return result
  }

  if (value instanceof Map) {
    const obj: Record<string, unknown> = {}
    for (const [k, v] of value.entries()) {
      const keyStr = String(k)
      obj[keyStr] = isSensitiveKey(keyStr, normalizedMaskKeys)
        ? MASK_VALUE
        : maskSensitiveData(v, maskKeys, maxDepth - 1, seen)
    }
    return obj
  }

  if (value instanceof Set) {
    return Array.from(value)
      .slice(0, 100)
      .map((item) => maskSensitiveData(item, maskKeys, maxDepth - 1, seen))
  }

  const out: Record<string, unknown> = {}
  const entries = Object.entries(value as Record<string, unknown>)
  for (const [key, val] of entries.slice(0, 150)) {
    if (isSensitiveKey(key, normalizedMaskKeys)) {
      out[key] = MASK_VALUE
    } else {
      out[key] = maskSensitiveData(val, maskKeys, maxDepth - 1, seen)
    }
  }
  if (entries.length > 150) {
    out['__truncated__'] = `${entries.length - 150} additional keys omitted`
  }

  return out
}

function isSensitiveKey(key: string, normalizedMaskKeys: Set<string>): boolean {
  const lower = key.toLowerCase()
  if (normalizedMaskKeys.has(lower)) {
    return true
  }
  for (const pattern of normalizedMaskKeys) {
    if (lower.includes(pattern)) {
      return true
    }
  }
  return false
}

/**
 * Normalizes an SQL query by collapsing whitespace and replacing literal values
 * so duplicate / N+1 queries can be grouped accurately.
 */
export function normalizeSql(sql: string): string {
  return sql
    .replace(/\s+/g, ' ')
    .replace(/'[^']*'/g, '?')
    .replace(/\b\d+\b/g, '?')
    .trim()
}

/**
 * Interpolates `?` or `$1, $2...` placeholders with bound parameters for copy-paste debugging.
 */
export function interpolateSql(sql: string, bindings: unknown[] = []): string {
  if (!bindings.length) return sql

  const formatVal = (v: unknown): string => {
    if (v === null || v === undefined) return 'NULL'
    if (typeof v === 'number' || typeof v === 'bigint') return String(v)
    if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE'
    if (v instanceof Date) return `'${v.toISOString()}'`
    if (typeof v === 'object') return `'${JSON.stringify(v).replace(/'/g, "''")}'`
    return `'${String(v).replace(/'/g, "''")}'`
  }

  // Handle PostgreSQL $1, $2... placeholders
  if (/\$\d+/.test(sql)) {
    return sql.replace(/\$(\d+)/g, (match, idxStr) => {
      const idx = Number(idxStr) - 1
      return idx >= 0 && idx < bindings.length ? formatVal(bindings[idx]) : match
    })
  }

  // Handle ? placeholders
  let i = 0
  return sql.replace(/\?/g, () => (i < bindings.length ? formatVal(bindings[i++]) : '?'))
}

/**
 * Converts Node hrtime tuples ([seconds, nanoseconds]) or numbers into milliseconds.
 */
export function hrtimeToMs(duration: unknown): number {
  if (typeof duration === 'number' && Number.isFinite(duration)) {
    return Math.round(duration * 100) / 100
  }
  if (Array.isArray(duration) && duration.length === 2) {
    const [sec, ns] = duration
    if (typeof sec === 'number' && typeof ns === 'number') {
      return Math.round((sec * 1000 + ns / 1_000_000) * 100) / 100
    }
  }
  return 0
}
