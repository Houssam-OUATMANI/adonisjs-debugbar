import { cpSync, existsSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const rootDir = dirname(dirname(fileURLToPath(import.meta.url)))
const stubsSrc = join(rootDir, 'stubs')
const stubsDest = join(rootDir, 'build', 'stubs')

if (existsSync(stubsSrc)) {
  mkdirSync(stubsDest, { recursive: true })
  cpSync(stubsSrc, stubsDest, {
    recursive: true,
    filter: (src) => !src.endsWith('.ts'),
  })
}
