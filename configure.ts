import type Configure from '@adonisjs/core/commands/configure'
import { stubsRoot } from './stubs/main.js'

export async function configure(command: Configure): Promise<void> {
  const codemods = await command.createCodemods()

  await codemods.makeUsingStub(stubsRoot, 'config/debugbar.stub', {})

  await codemods.updateRcFile((rcFile: { addProvider: (path: string) => void }) => {
    rcFile.addProvider('@browdacode/adonisjs-debugbar/debugbar_provider')
  })

  await codemods.registerMiddleware('router', [
    {
      path: '@browdacode/adonisjs-debugbar/debugbar_middleware',
    },
  ])
}
