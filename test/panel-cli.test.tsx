import type { ReactElement, ReactNode } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { SandboxCli } from '../src/client/panel-cli.js'
import { SandboxDetails } from '../src/client/panel-details.js'
import { zh, type E2bSettingsKey } from '../src/client/locales.ts'
import type { PanelSandbox } from '../src/panel-types.js'

// Exercise real component callbacks with a small hook store, without a DOM dependency.
const hooks = vi.hoisted(() => ({ values: [] as unknown[], cursor: 0 }))
vi.mock('react', async importOriginal => ({
  ...await importOriginal<typeof import('react')>(),
  useState(initial: unknown) {
    const index = hooks.cursor++
    if (!(index in hooks.values)) hooks.values[index] = initial
    return [hooks.values[index], (value: unknown) => { hooks.values[index] = value }]
  },
  useRef(initial: unknown) {
    const index = hooks.cursor++
    if (!(index in hooks.values)) hooks.values[index] = { current: initial }
    return hooks.values[index]
  },
  useEffect() {},
}))
vi.mock('@deepseek-ai/dsh-client-ui-primitives/client', () => ({ Button: 'button' }))

type Element = ReactElement<Record<string, unknown>>
const t = (key: E2bSettingsKey) => zh[key]
const sandbox: PanelSandbox = {
  sandboxId: 'sbx-full-0000000000999999', selectionId: 'selection-1', state: 'running', provider: 'aliyun',
  templateId: 'base', apiUrl: 'https://api.example.test', domain: 'example.test', endAt: '2099-01-01T00:00:00Z',
}

function elements(node: ReactNode): Element[] {
  if (Array.isArray(node)) return node.flatMap(elements)
  if (!node || typeof node !== 'object' || !('props' in node)) return []
  const element = node as Element
  return [element, ...elements(element.props.children as ReactNode)]
}

function contents(selected = sandbox) {
  hooks.cursor = 0
  const wrapper = SandboxCli({ sandbox: selected, t })
  const component = elements(wrapper).find(item => typeof item.type === 'function')!
  const render = component.type as (props: unknown) => ReactNode
  return elements(render(component.props))
}

function button(tree: Element[], name: string) {
  return tree.find(item => item.type === 'button' && item.props.children === name)!
}

function click(element: Element) {
  return (element.props.onClick as () => void)()
}

beforeEach(() => { hooks.values = []; hooks.cursor = 0 })
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

it('is mounted in the actual SandboxDetails content slot and uses the current snapshot', () => {
  const frame = { sessionId: 's1', version: 1, sandbox, activities: [] }
  const tree = elements(SandboxDetails({ panelSessionId: 's1', usePanel: () => frame, manage: vi.fn(), t } as never))
  expect(tree.find(item => item.type === SandboxCli)?.props.sandbox).toBe(sandbox)
  expect(elements(SandboxCli({ sandbox, t })).find(item => item.type === 'summary')?.props.children).toBe('本机命令行连接')
})

it('shows complete read-only text, a supported Shell selector and manual selection', () => {
  const tree = contents()
  const textarea = tree.find(item => item.type === 'textarea')!
  expect(textarea.props).toMatchObject({ readOnly: true, 'aria-label': '沙箱连接命令', spellCheck: false })
  expect(textarea.props.value).toContain(sandbox.sandboxId)
  expect(tree.filter(item => item.type === 'option').map(item => item.props.value)).toEqual(['sh', 'zsh'])
  const target = { focus: vi.fn(), select: vi.fn() }
  const ref = textarea.props.ref as { current: unknown }
  ref.current = target
  click(button(tree, '全选'))
  expect(target.focus).toHaveBeenCalledOnce()
  expect(target.select).toHaveBeenCalledOnce()
})

it('copies the entire text and reports success only after clipboard completion', async () => {
  const pending = Promise.withResolvers<void>()
  const writeText = vi.fn(() => pending.promise)
  vi.stubGlobal('navigator', { clipboard: { writeText } })
  const tree = contents()
  click(button(tree, '复制连接命令'))
  expect(button(contents(), '复制中…').props.disabled).toBe(true)
  expect(writeText).toHaveBeenCalledWith(tree.find(item => item.type === 'textarea')!.props.value)
  pending.resolve()
  await vi.waitFor(() => expect(contents().some(item => item.props.children === '已复制连接命令。')).toBe(true))
})

it.each(['missing', 'denied'])('keeps selectable complete text when clipboard is %s', async state => {
  const writeText = vi.fn().mockRejectedValue(new Error('private-error-detail'))
  vi.stubGlobal('navigator', state === 'missing' ? {} : { clipboard: { writeText } })
  const before = contents().find(item => item.type === 'textarea')!.props.value
  click(button(contents(), '复制连接命令'))
  await vi.waitFor(() => expect(contents().some(item => item.props.role === 'alert')).toBe(true))
  const tree = contents()
  expect(tree.find(item => item.type === 'textarea')!.props.value).toBe(before)
  expect(tree.find(item => item.props.role === 'alert')!.props.children).toBe(zh['cli.copyFailed'])
  expect(button(tree, '全选')).toBeDefined()
})

it.each([
  [{ state: 'paused' }, 'cli.paused'], [{ state: 'expired' }, 'cli.expired'],
  [{ state: 'unknown' }, 'cli.unknown'], [{ domain: undefined }, 'cli.missing'],
  [{ endAt: '2000-01-01T00:00:00Z' }, 'cli.deadline'],
] as const)('withholds text and disables copy for %o', (update, key) => {
  const tree = contents({ ...sandbox, ...update })
  expect(tree.some(item => item.type === 'textarea')).toBe(false)
  expect(button(tree, '复制连接命令').props.disabled).toBe(true)
  expect(tree.some(item => item.props.children === zh[key])).toBe(true)
})

it('rechecks expiry when copy is clicked before the next render', () => {
  const tree = contents()
  const writeText = vi.fn()
  vi.stubGlobal('navigator', { clipboard: { writeText } })
  vi.spyOn(Date, 'now').mockReturnValue(Date.parse(sandbox.endAt))
  click(button(tree, '复制连接命令'))
  expect(writeText).not.toHaveBeenCalled()
  expect(contents().some(item => item.type === 'textarea')).toBe(false)
})

it('resets feedback identity for target, endpoint, selection and state changes', () => {
  const identity = (selected: PanelSandbox) => elements(SandboxCli({ sandbox: selected, t }))
    .find(item => typeof item.type === 'function')!.key
  for (const update of [{ sandboxId: 'other' }, { selectionId: 'new' }, { apiUrl: 'https://new.test' },
    { domain: 'new.test' }, { state: 'paused' }]) {
    expect(identity({ ...sandbox, ...update })).not.toBe(identity(sandbox))
  }
})
