export const aliyunManagementRefs = {
  accessKeyId: 'ali_e2b_management_access_key_id',
  accessKeySecret: 'ali_e2b_management_access_key_secret',
} as const

export function isManagementRef(ref: string): boolean {
  return Object.values(aliyunManagementRefs).some(name => name === ref)
}
