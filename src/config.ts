import type { DebugbarConfig } from './types.js'

export const DEFAULT_MASK_KEYS = [
  'password',
  'password_confirmation',
  'current_password',
  'new_password',
  'token',
  'access_token',
  'refresh_token',
  'secret',
  'authorization',
  'cookie',
  'set-cookie',
  'api_key',
  'apikey',
  'x-api-key',
  'credit_card',
  'card_number',
  'cvv',
  'ssn',
  'app_key',
]

export const DEFAULT_IGNORE_PATHS: (string | RegExp)[] = [
  '/__debugbar',
  '/favicon.ico',
  '/robots.txt',
  '/@vite',
  '/__vite_ping',
  '/node_modules',
  /\.(css|js|mjs|map|png|jpg|jpeg|gif|svg|ico|woff2?|ttf|eot)$/i,
]

/**
 * Defines configuration for the AdonisJS Debugbar with safe defaults.
 */
export function defineConfig(config: Partial<DebugbarConfig> = {}): DebugbarConfig {
  return {
    enabled: config.enabled ?? process.env.NODE_ENV !== 'production',
    routePrefix: config.routePrefix ?? '/__debugbar',
    maxRequests: config.maxRequests ?? 50,
    slowQueryThresholdMs: config.slowQueryThresholdMs ?? 100,
    detectDuplicateQueries: config.detectDuplicateQueries ?? true,
    maskKeys: config.maskKeys ?? DEFAULT_MASK_KEYS,
    ignorePaths: config.ignorePaths ?? DEFAULT_IGNORE_PATHS,
    captureLogs: config.captureLogs ?? true,
    captureSql: config.captureSql ?? true,
    captureEvents: config.captureEvents ?? true,
    injectHtml: config.injectHtml ?? true,
    storage: config.storage ?? 'memory',
    storagePath: config.storagePath ?? 'tmp/debugbar/requests.jsonl',
  }
}
