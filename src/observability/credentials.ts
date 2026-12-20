import { credentialRef } from '@deepseek-ai/dsh-credentials'
import type { Context } from '@deepseek-ai/cordis'
import { aliyunManagementRefs } from './refs.js'
import type { ManagementCredentials } from './aliyun-request.js'

export { aliyunManagementRefs }

export async function resolveManagementCredentials(ctx: Pick<Context, 'credentials'>): Promise<ManagementCredentials | undefined> {
  const [accessKeyId, accessKeySecret] = await Promise.all([
    ctx.credentials.resolve(credentialRef(aliyunManagementRefs.accessKeyId)),
    ctx.credentials.resolve(credentialRef(aliyunManagementRefs.accessKeySecret)),
  ])
  if (!accessKeyId?.value || !accessKeySecret?.value) return undefined
  return { accessKeyId: accessKeyId.value, accessKeySecret: accessKeySecret.value }
}
