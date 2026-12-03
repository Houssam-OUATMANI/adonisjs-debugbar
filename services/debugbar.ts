import app from '@adonisjs/core/services/app'
import type { Debugbar } from '../src/debugbar.js'

let debugbar: Debugbar

await app.booted(async () => {
  debugbar = await app.container.make('debugbar')
})

export { debugbar as default }
