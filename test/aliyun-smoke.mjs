/** Run explicitly with node test/aliyun-smoke.mjs [region] after npm run build.
 * DSH_E2B_API_KEY must be an Alibaba Cloud Agent Sandbox key for this region.
 * This creates one billable sandbox. Normal unit tests never run this file.
 */
import { Context } from '@deepseek-ai/cordis'
import { randomUUID } from 'node:crypto'
import { SandboxRuntime, readConfig } from '../dist/index.js'

const region = process.argv[2] ?? 'cn-hangzhou'
const domain = region + '.sandbox.aliyuncs.com'
const value = input => ({ get: () => input })
const settings = readConfig({
  provider: value('aliyun'),
  apiUrl: value('https://api.' + domain),
  domain: value(domain),
  template: value('code-interpreter-v1'),
  timeoutMs: value(300_000),
  apiKeyRef: value('DSH_E2B_API_KEY'),
  customApiKeyRef: value('DSH_E2B_CUSTOM_API_KEY'),
})
const key = process.env.DSH_E2B_API_KEY?.trim()
if (!key) {
  console.error('请先在本机设置 DSH_E2B_API_KEY，再运行阿里云验收。')
  process.exit(2)
}

const ctx = new Context()
ctx.provide('credentials', { resolve: async ref => ref === settings.apiKeyRef ? { value: key } : undefined })
const runtime = new SandboxRuntime(ctx, () => settings)
const agent = { session: { id: 'aliyun-smoke' } }
const signal = AbortSignal.timeout(180_000)
let created
try {
  created = await runtime.create(agent, undefined, signal)
  console.log('Created', region, created.sandboxId)
  const result = await runtime.run(agent, 'echo hello', undefined, signal)
  if (result.exitCode !== 0 || result.stdout.trim() !== 'hello') {
    throw new Error('Unexpected sandbox command result')
  }
  console.log(result.stdout.trim())

  const path = '/tmp/dsh-e2b-smoke-' + randomUUID() + '.txt'
  const sandbox = await runtime.selected(agent, signal)
  await sandbox.files.write(path, 'e2b file round-trip')
  const file = await sandbox.files.read(path, { format: 'text', signal })
  if (file !== 'e2b file round-trip') throw new Error('Unexpected sandbox file result')
  console.log('File read/write passed')

  try {
    const paused = await runtime.pause(agent, signal)
    if (!paused) throw new Error('Sandbox did not enter the paused state')
    const resumed = await runtime.resume(agent, signal)
    if (resumed.sandboxId !== created.sandboxId || resumed.state !== 'running') {
      throw new Error('Unexpected sandbox resume result')
    }
    console.log('Pause and resume passed')
  } catch (error) {
    if (!/pauseSession is not enabled|not enabled for this function request/i.test(String(error))) throw error
    console.log('Pause and resume skipped. Alibaba Cloud has not enabled pauseSession for this account.')
  }
} finally {
  try {
    if (created) {
      const removed = await runtime.destroy(agent, AbortSignal.timeout(30_000))
      console.log(removed ? 'Destroyed' : 'Already absent', created.sandboxId)
    }
  } catch (error) {
    console.error('请在阿里云控制台检查沙箱是否已释放。', created.sandboxId)
    throw error
  } finally {
    runtime.dispose()
  }
}
