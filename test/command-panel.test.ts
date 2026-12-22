import { isValidElement, type ReactNode } from 'react'
import { expect, it, vi } from 'vitest'
import { CommandOutput } from '../src/client/panel-details.tsx'
import { zh, type E2bSettingsKey } from '../src/client/locales.ts'
import type { CommandSnapshot } from '../src/commands/types.js'

vi.mock('@deepseek-ai/dsh-client-ui-primitives/client', () => ({
  Button: 'button', StateDot: 'span', IconPauseOutlineRegular: 'span', IconTerminalOutlineRegular: () => null,
}))

function text(node: ReactNode): string {
  if (Array.isArray(node)) return node.map(text).join(' ')
  if (isValidElement(node)) return text(node.props.children as ReactNode)
  return typeof node === 'string' || typeof node === 'number' ? String(node) : ''
}

const t = (key: E2bSettingsKey) => zh[key]

it('shows recent output, missing-history feedback and the actual non-zero exit code', () => {
  const frame: CommandSnapshot = {
    sessionId: 'session', sandboxId: 'sandbox', selectionId: 'selection', commandId: 'command', status: 'failed',
    startedAt: 100, endedAt: 200, exitCode: 7, firstSequence: 2, nextSequence: 4,
    chunks: [
      { sequence: 2, lastSequence: 2, stream: 'stdout', text: 'recent output' },
      { sequence: 3, lastSequence: 3, stream: 'stderr', text: 'tail error' },
    ], historyTruncated: true,
  }
  const output = text(CommandOutput({ frame, startedAt: 100, t }))

  expect(output).toContain('recent output')
  expect(output).toContain('tail error')
  expect(output).toContain(t('panel.outputTruncated'))
  expect(output).toContain(t('panel.outputMissing'))
  expect(output).toContain('7')
})

it('reopens on a complete latest snapshot without a missing-output warning', () => {
  const frame: CommandSnapshot = {
    sessionId: 'session', sandboxId: 'sandbox', selectionId: 'selection', commandId: 'command', status: 'done',
    startedAt: 100, endedAt: 200, exitCode: 0, firstSequence: 0, nextSequence: 2,
    chunks: [{ sequence: 0, lastSequence: 1, stream: 'stdout', text: 'final output' }], historyTruncated: false,
  }
  const output = text(CommandOutput({ frame, startedAt: 100, t }))

  expect(output).toContain('final output')
  expect(output).toContain('0')
  expect(output).not.toContain(t('panel.outputMissing'))
})
