import { expect, it } from 'vitest'
import { Terminal } from '@xterm/xterm'

function write(terminal: Terminal, text: string): Promise<void> {
  return new Promise(resolve => terminal.write(text, resolve))
}

it('renders ANSI colour and control sequences split across byte frames', async () => {
  const terminal = new Terminal({ cols: 12, rows: 2 })
  await write(terminal, 'ab\u001b[3')
  await write(terminal, '1mred\u001b[0m\rX')
  const line = terminal.buffer.active.getLine(0)
  expect(line?.translateToString(true)).toBe('Xbred')
  expect(line?.getCell(2)?.getFgColor()).toBe(1)
  terminal.dispose()
})

it('interprets backspace and carriage return as terminal cursor controls', async () => {
  const terminal = new Terminal({ cols: 12, rows: 2 })
  await write(terminal, 'abcd\rX\bY')
  expect(terminal.buffer.active.getLine(0)?.translateToString(true)).toBe('Ybcd')
  terminal.dispose()
})
