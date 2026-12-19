import { readFileSync, writeFileSync } from 'node:fs'

const source = readFileSync(new URL('../node_modules/@xterm/xterm/css/xterm.css', import.meta.url), 'utf8')
const scoped = source.replace(/(^|[\s,])\.xterm(?=[\s.#:[,]|$)/gmu, '$1.dsh-pty-terminal .xterm')
const target = new URL('../src/client/terminal-styles.ts', import.meta.url)
const output = `/** Generated from @xterm/xterm. Do not edit directly. */\nexport const terminalStyles = ${JSON.stringify(scoped)}\n`
writeFileSync(target, output)
