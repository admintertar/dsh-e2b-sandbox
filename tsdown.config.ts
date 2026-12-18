import { defineConfig } from 'tsdown'
import { readFileSync } from 'node:fs'

const { name } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'))
const shared = {
  logLevel: 'warn' as const,
  dts: true,
  sourcemap: true,
  outExtensions: () => ({ js: '.js', dts: '.d.ts' }),
  deps: { neverBundle: [/^@deepseek-ai[/]/, /^react($|[/])/, 'e2b'] },
}

export default defineConfig([
  { ...shared, entry: { index: 'src/index.ts' }, format: 'esm' },
  {
    ...shared,
    entry: { client: 'src/client/index.ts' },
    platform: 'browser',
    format: 'cjs',
    // DSH evaluates a classic script and supplies React and its UI components via require.
    banner: { js: 'window.__ModuleLoader__.load({id:' + JSON.stringify(name) + ',factory: (require) => { const module = { exports: {} }; const exports = module.exports;' },
    footer: { js: 'return module.exports; }});' },
  },
])
