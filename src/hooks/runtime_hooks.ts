import { createRequire } from 'node:module'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { Debugbar } from '../debugbar.js'
import type { LogLevel, ViewKind } from '../types.js'

const LOGGER_HOOKED = Symbol.for('adonis-debugbar.loggerHooked')
const VIEW_HOOKED = Symbol.for('adonis-debugbar.viewHooked')
const EDGE_HOOKED = Symbol.for('adonis-debugbar.edgeHooked')
const LOADER_HOOKED = Symbol.for('adonis-debugbar.loaderHooked')
const COMPILER_HOOKED = Symbol.for('adonis-debugbar.compilerHooked')
const INERTIA_HOOKED = Symbol.for('adonis-debugbar.inertiaHooked')

const LOG_LEVEL_MAP: Record<string, LogLevel> = {
  trace: 'debug',
  debug: 'debug',
  info: 'info',
  warn: 'warn',
  error: 'error',
  fatal: 'fatal',
}

/**
 * Wraps an AdonisJS / Pino logger instance so logs emitted during an HTTP request
 * are automatically captured in the active debugbar request context.
 */
export function hookLogger(logger: any, debugbar: Debugbar): void {
  if (!logger || typeof logger !== 'object' || logger[LOGGER_HOOKED]) {
    return
  }
  logger[LOGGER_HOOKED] = true

  for (const method of Object.keys(LOG_LEVEL_MAP)) {
    const original = logger[method]
    if (typeof original !== 'function') continue

    logger[method] = function patchedLog(...args: unknown[]) {
      try {
        const level = LOG_LEVEL_MAP[method] ?? 'info'
        const { message, context } = parsePinoArgs(args)
        if (message) {
          debugbar.log(level, message, context)
        }
      } catch {
        // Never break host logging
      }
      return original.apply(this, args)
    }
  }
}

function parsePinoArgs(args: unknown[]): { message: string; context?: Record<string, unknown> } {
  if (args.length === 0) return { message: '' }

  const [first, second] = args
  if (typeof first === 'string') {
    return {
      message: first,
      context:
        second && typeof second === 'object' ? (second as Record<string, unknown>) : undefined,
    }
  }

  if (first && typeof first === 'object') {
    const obj = first as Record<string, unknown>
    const message = typeof second === 'string' ? second : String(obj.msg ?? obj.message ?? 'Log')
    return {
      message,
      context: obj,
    }
  }

  return { message: String(first) }
}

/**
 * Classifies an Edge template path into layout, component, partial, or template.
 * In AdonisJS 7 / Edge v6, `@layouts.*` are layouts and `@form`, `@field.root`,
 * `@!button`, `@link`, etc. resolve to components/templates.
 */
export function classifyEdgeTemplate(templatePath: string): ViewKind {
  const normalized = templatePath.replace(/\\/g, '/').toLowerCase()
  if (normalized.includes('layout')) return 'layout'
  if (normalized.includes('partial') || normalized.includes('include')) return 'partial'
  if (normalized.includes('component') || normalized.includes('template')) return 'component'
  return 'component'
}

/**
 * Wraps Edge's compiler (`asyncCompiler` / `compiler`) so cached layouts, components,
 * and partials are still captured on every request.
 */
function hookEdgeCompiler(compiler: any, debugbar: Debugbar): void {
  if (!compiler || typeof compiler !== 'object' || compiler[COMPILER_HOOKED]) {
    return
  }
  compiler[COMPILER_HOOKED] = true

  if (typeof compiler.compile === 'function') {
    const originalCompile = compiler.compile
    compiler.compile = function patchedCompile(templatePath: string) {
      const start = process.hrtime.bigint()
      const result = originalCompile.apply(this, arguments)
      try {
        const durationMs =
          Math.round((Number(process.hrtime.bigint() - start) / 1_000_000) * 100) / 100
        const name = String(templatePath)
        debugbar.recordView(name, undefined, durationMs, 'edge', classifyEdgeTemplate(name))
      } catch {
        // Ignore hook errors
      }
      return result
    }
  }
}

/**
 * Wraps Edge's loader.resolve so resolved disk paths are attached to views/components.
 */
function hookEdgeLoader(loader: any, debugbar: Debugbar): void {
  if (!loader || typeof loader !== 'object' || loader[LOADER_HOOKED]) {
    return
  }
  loader[LOADER_HOOKED] = true

  if (typeof loader.resolve === 'function') {
    const originalResolve = loader.resolve
    loader.resolve = function patchedResolve(templatePath: string) {
      const start = process.hrtime.bigint()
      const result = originalResolve.apply(this, arguments)
      try {
        const durationMs =
          Math.round((Number(process.hrtime.bigint() - start) / 1_000_000) * 100) / 100
        const rawPath = String(templatePath)
        const resolvedPath =
          result && typeof result === 'object' && result.templatePath
            ? String(result.templatePath)
            : rawPath
        debugbar.attachEdgeResolvedPath(rawPath, resolvedPath, durationMs)
      } catch {
        // Ignore hook errors
      }
      return result
    }
  }
}

/**
 * Resolves the host AdonisJS application's `edge.js` singleton (from process.cwd())
 * so we never hook a duplicate copy of edge.js.
 */
export async function resolveHostEdge(): Promise<any | undefined> {
  const candidates = [join(process.cwd(), 'package.json'), import.meta.url]
  for (const base of candidates) {
    try {
      const req = createRequire(base)
      const resolved = req.resolve('edge.js')
      const mod = await import(pathToFileURL(resolved).href)
      if (mod?.default) return mod.default
    } catch {
      // Try next candidate
    }
  }
  return undefined
}

/**
 * Hooks the global Edge instance (`import edge from 'edge.js'`) so all layouts,
 * components, and partials are captured even when EdgeRenderer uses private fields.
 */
export function hookEdgeInstance(edgeInstance: any, debugbar: Debugbar): void {
  if (!edgeInstance || typeof edgeInstance !== 'object' || edgeInstance[EDGE_HOOKED]) {
    return
  }
  edgeInstance[EDGE_HOOKED] = true

  if (edgeInstance.loader) {
    hookEdgeLoader(edgeInstance.loader, debugbar)
  }
  if (edgeInstance.asyncCompiler) {
    hookEdgeCompiler(edgeInstance.asyncCompiler, debugbar)
  }
  if (edgeInstance.compiler) {
    hookEdgeCompiler(edgeInstance.compiler, debugbar)
  }
}

function sanitizeViewState(state?: Record<string, unknown>): Record<string, unknown> | undefined {
  if (!state || typeof state !== 'object') return undefined
  const clean: Record<string, unknown> = {}
  for (const [key, val] of Object.entries(state)) {
    if (typeof val === 'function') continue
    clean[key] = val
  }
  return Object.keys(clean).length > 0 ? clean : undefined
}

/**
 * Wraps `ctx.view` (EdgeRenderer) to capture rendered template names,
 * explicit template state, and render duration (without Edge global helpers noise).
 */
export function hookEdgeView(view: any, debugbar: Debugbar): void {
  if (!view || typeof view !== 'object') {
    return
  }

  // Also hook if a custom/mocked view exposes `.edge` or `.loader`
  if (view.edge) hookEdgeInstance(view.edge, debugbar)
  if (view.renderer?.edge) hookEdgeInstance(view.renderer.edge, debugbar)
  if (view.loader) hookEdgeLoader(view.loader, debugbar)

  if (view[VIEW_HOOKED]) {
    return
  }
  view[VIEW_HOOKED] = true

  if (typeof view.render === 'function') {
    const originalRender = view.render
    view.render = async function patchedRender(template: string, state?: Record<string, unknown>) {
      const start = process.hrtime.bigint()
      try {
        return await originalRender.apply(this, arguments)
      } finally {
        const durationMs = Math.round((Number(process.hrtime.bigint() - start) / 1_000_000) * 100) / 100
        debugbar.recordView(String(template), sanitizeViewState(state), durationMs, 'edge', 'view')
      }
    }
  }

  if (typeof view.renderSync === 'function') {
    const originalRenderSync = view.renderSync
    view.renderSync = function patchedRenderSync(template: string, state?: Record<string, unknown>) {
      const start = process.hrtime.bigint()
      try {
        return originalRenderSync.apply(this, arguments)
      } finally {
        const durationMs = Math.round((Number(process.hrtime.bigint() - start) / 1_000_000) * 100) / 100
        debugbar.recordView(String(template), sanitizeViewState(state), durationMs, 'edge', 'view')
      }
    }
  }
}

/**
 * Wraps `ctx.inertia` (if @adonisjs/inertia is installed) to capture rendered components & props.
 */
export function hookInertia(inertia: any, debugbar: Debugbar): void {
  if (!inertia || typeof inertia !== 'object' || inertia[INERTIA_HOOKED]) {
    return
  }
  inertia[INERTIA_HOOKED] = true

  if (typeof inertia.render === 'function') {
    const originalRender = inertia.render
    inertia.render = async function patchedInertiaRender(
      component: string,
      props?: Record<string, unknown>
    ) {
      const start = process.hrtime.bigint()
      try {
        return await originalRender.apply(this, arguments)
      } finally {
        const durationMs = Math.round((Number(process.hrtime.bigint() - start) / 1_000_000) * 100) / 100
        debugbar.recordView(String(component), props, durationMs, 'inertia')
      }
    }
  }
}

/**
 * Extracts the first application-level stack frame (ignoring node internals, node_modules, and adonis-debugbar).
 */
export function extractAppCaller(): string | undefined {
  const stack = new Error().stack
  if (!stack) return undefined

  const lines = stack.split('\n').slice(1)
  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (
      !line ||
      line.includes('node:internal') ||
      line.includes('node_modules') ||
      line.includes('adonis-debugbar') ||
      line.includes('adonisjs-debugbar') ||
      line.includes('src/debugbar.') ||
      line.includes('build/src/debugbar.')
    ) {
      continue
    }
    const match = line.match(/\((.+)\)$/) ?? line.match(/at\s+(.+)$/)
    if (match?.[1]) {
      return match[1].replace(/^file:\/\/\//, '')
    }
  }
  return undefined
}
