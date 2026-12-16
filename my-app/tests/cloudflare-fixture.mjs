import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'
import * as models from '../src/lib/cloudflare-models.mjs'

export function loadWorkersAI(fetch, token = 'fixture-key') {
  const source = readFileSync(new URL('../src/lib/cloudflare-ai.server.ts', import.meta.url), 'utf8')
  const exports = {}
  vm.runInNewContext(ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText, {
    exports, require: name => {
      if (name === './cloudflare-models.mjs') return models
      throw new Error(name)
    },
    fetch, AbortSignal, process: { env: { CLOUDFLARE_ACCOUNT_ID: 'a'.repeat(32), CLOUDFLARE_API_TOKEN: token } },
  })
  return exports
}
