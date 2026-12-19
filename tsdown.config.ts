import { defineConfig } from 'tsdown'
import { readFileSync } from 'node:fs'
import { remoteDecorators } from './decorators.ts'

const { name } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'))
const shared = {
  logLevel: 'warn' as const,
  dts: true,
  sourcemap: true,
  outExtensions: () => ({ js: '.js', dts: '.d.ts' }),
  deps: { neverBundle: [/^@deepseek-ai[/]/, /^react($|[/])/, 'e2b'] },
}

export default defineConfig([
  {
    ...shared,
    entry: { index: 'src/index.ts' },
    plugins: [remoteDecorators],
    format: 'esm',
    outputOptions: { comments: { jsdoc: false, legal: true } },
    // DSH links local folders without installing their dependencies. Only peers come from the Host.
    deps: {
      alwaysBundle: ['@deepseek-ai/schemastery', 'e2b'],
      neverBundle: [/^@deepseek-ai[/](?:cordis|dsh-)/],
      dts: { neverBundle: [/^@deepseek-ai[/]/, 'e2b'] },
    },
  },
  {
    ...shared,
    entry: { client: 'src/client/index.ts' },
    platform: 'browser',
    format: 'cjs',
    deps: { alwaysBundle: ['@xterm/xterm', '@xterm/addon-fit'], neverBundle: [/^@deepseek-ai[/]/, /^react($|[/])/] },
    // DSH evaluates a classic script and supplies React and its UI components via require.
    banner: { js: 'window.__ModuleLoader__.load({id:' + JSON.stringify(name) + ',factory: (require) => { const module = { exports: {} }; const exports = module.exports;' },
    footer: { js: 'return module.exports; }});' },
  },
])
