import { Context } from '@deepseek-ai/cordis'
import * as clientGateway from '@deepseek-ai/dsh-api-gateway/client'
import { TypertRegistry } from '@deepseek-ai/dsh-typert-registry'
import { expect, it, vi } from 'vitest'
import * as client from '../src/client/index.ts'
import type { PanelFace } from '../src/client/panel-details.tsx'

vi.mock('@deepseek-ai/dsh-client-ui-primitives/client', () => ({
  IconTerminalOutlineRegular: () => null,
}))
vi.mock('../src/client/panel-details.tsx', () => ({
  SandboxStatus: () => null,
  SandboxDetails: () => null,
}))
vi.mock('../src/client/settings-card.tsx', () => ({ E2bSettingsCard: () => null }))
vi.mock('../src/client/settings-controller.ts', () => ({
  E2bSettingsController: class {
    inject() { return {} }
    dispose() {}
  },
}))

interface SlotRegistration {
  readonly name: string
  readonly inject?: (sessionId: string) => PanelFace
}

it('admits panel, task and PTY Remote namespaces before injecting panel slots under real Cordis rules', async () => {
  const ctx = new Context()
  const registrations = new Map<string, SlotRegistration>()
  ctx.provide('connection', {
    interactions: 'none',
    rpc: {
      async call(_path: string, endpoint: string) {
        if (endpoint === 'e2bSandboxPanel/list') return { ok: true, value: { items: [] } }
        if (endpoint === 'e2bSandboxTasks/list') return { ok: true, value: { tasks: [], issues: [] } }
        if (endpoint === 'e2bSandboxPty/list') return { ok: true, value: [] }
        throw new Error('Unexpected endpoint ' + endpoint)
      },
      async *open() {},
    },
  } as never)
  ctx.provide('slots', {
    inject(_name: string, register: () => unknown) { return register() },
    register(options: SlotRegistration) {
      registrations.set(options.name, options)
      return () => { registrations.delete(options.name) }
    },
  } as never)
  ctx.provide('locale', {
    bind: () => (key: string) => key,
    getSnapshot: () => ({ active: 'zh-CN' }),
    register: () => () => {},
  } as never)
  ctx.provide('configForms', {
    get: () => ({}),
    whileServed: () => () => {},
  } as never)
  ctx.provide('sessionPanelActivities', { register: () => () => {} } as never)
  ctx.provide('remote.credentials', {} as never)
  const registry = ctx.plugin(TypertRegistry)
  await registry
  const gateway = ctx.plugin(clientGateway)
  await gateway
  const owner = ctx.plugin(client)
  try {
    await owner
    const contentName = 'conversation.session.panel.activity.item.content'
    await vi.waitFor(() => expect(registrations.has(contentName)).toBe(true))

    // The actual Remote services are mounted, but Cordis still rejects an undeclared dependency.
    const undeclared = ctx.plugin({
      inject: ['remote', 'remote.e2bSandboxPanel', 'remote.e2bSandboxTasks'],
      apply(scope: Context) {
        expect(() => scope.remote.e2bSandboxPty).toThrow('cannot get property "remote.e2bSandboxPty" without inject')
      },
    })
    await undeclared
    await undeclared.dispose()

    for (const name of ['conversation.session.panel.activity.item.status', contentName]) {
      const inject = registrations.get(name)?.inject
      expect(inject).toBeTypeOf('function')
      const face = inject!('session')
      expect(face.panelSessionId).toBe('session')
      expect(face.manage).toBeTypeOf('function')
      expect(face.create).toBeTypeOf('function')
      expect(face.connect).toBeTypeOf('function')
      expect(face.taskLocale()).toBe('zh')
      const signal = new AbortController().signal
      await expect(face.list('session', {}, signal)).resolves.toEqual({ ok: true, value: { items: [] } })
      await expect(face.taskRemote.list('session', 'sandbox', 'selection', signal))
        .resolves.toEqual({ ok: true, value: { tasks: [], issues: [] } })
      await expect(face.pty.list('session', signal)).resolves.toEqual({ ok: true, value: [] })
      expect(face.pty.watch).toBeTypeOf('function')
    }
  } finally {
    await owner.dispose()
    await gateway.dispose()
    await registry.dispose()
  }
})
