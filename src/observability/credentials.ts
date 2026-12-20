import { credentialRef } from '@deepseek-ai/dsh-credentials'
import type { Context } from '@deepseek-ai/cordis'

export const aliyunManagementRefs = {
  accessKeyId: 'ali_e2b_management_access_key_id',
  accessKeySecret: 'ali_e2b_management_access_key_secret',
} as const

export async function aliyunManagementConfigured(ctx: Pick<Context, 'credentials'>): Promise<boolean> {
  const [accessKeyId, accessKeySecret] = await Promise.all([
    ctx.credentials.resolve(credentialRef(aliyunManagementRefs.accessKeyId)),
    ctx.credentials.resolve(credentialRef(aliyunManagementRefs.accessKeySecret)),
  ])
  return !!accessKeyId?.value && !!accessKeySecret?.value
}
