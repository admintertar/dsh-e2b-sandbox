/** Host-only read requests using published ACS3 and SLS v1 authentication. */
import { createHash, createHmac, randomUUID } from 'node:crypto'

export interface ManagementCredentials {
  readonly accessKeyId: string
  readonly accessKeySecret: string
}

const regions = new Set([
  'cn-shenzhen', 'cn-beijing', 'ap-northeast-1', 'cn-chengdu', 'cn-shanghai',
  'cn-hongkong', 'ap-southeast-1', 'cn-hangzhou', 'ap-southeast-8',
])

export function aliyunRegion(apiUrl: string, domain: string, provider?: string): string | undefined {
  if (provider !== 'aliyun') return undefined
  const region = domain.replace(/\.sandbox\.aliyuncs\.com$/, '')
  return regions.has(region) && domain === region + '.sandbox.aliyuncs.com'
    && apiUrl.replace(/\/$/, '') === 'https://api.' + domain ? region : undefined
}

function checkCredentials(credentials: ManagementCredentials, region: string): void {
  if (!regions.has(region) || !credentials.accessKeyId || !credentials.accessKeySecret) throw new Error('Invalid management configuration')
}

function encode(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, character => '%' + character.charCodeAt(0).toString(16).toUpperCase())
}

function queryString(params: Readonly<Record<string, string>>, escape: boolean): string {
  return Object.keys(params).sort().map(key => key + '=' + (escape ? encode(params[key]) : params[key])).join('&')
}

function hash(value: string): string {
  return createHash('sha256').update(value).digest('hex')
}

/** Fixed action and endpoint prevent callers from supplying an arbitrary management target. */
export async function sandboxReadRequest(
  action: 'GetResourceUsage' | 'GetMetricData',
  region: string, credentials: ManagementCredentials, params: Readonly<Record<string, string>>, signal: AbortSignal,
): Promise<Response> {
  signal.throwIfAborted()
  checkCredentials(credentials, region)
  const host = 'sandbox.' + region + '.aliyuncs.com'
  const path = '/pop/2026-08-20/' + (action === 'GetMetricData' ? 'metrics' : 'resource-usage')
  const query = queryString(params, true)
  const payload = hash('')
  const headers: Record<string, string> = {
    host, 'x-acs-action': action, 'x-acs-version': '2026-08-20',
    'x-acs-date': new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    'x-acs-signature-nonce': randomUUID(), 'x-acs-content-sha256': payload,
  }
  const names = Object.keys(headers).sort()
  const canonicalHeaders = names.map(name => name + ':' + headers[name].trim() + '\n').join('')
  const canonicalRequest = ['GET', path, query, canonicalHeaders, names.join(';'), payload].join('\n')
  const signature = createHmac('sha256', credentials.accessKeySecret)
    .update('ACS3-HMAC-SHA256\n' + hash(canonicalRequest)).digest('hex')
  headers.Authorization = 'ACS3-HMAC-SHA256 Credential=' + credentials.accessKeyId
    + ',SignedHeaders=' + names.join(';') + ',Signature=' + signature
  return fetch('https://' + host + path + '?' + query, { method: 'GET', headers, signal, redirect: 'error' })
}

export async function slsLogsRequest(
  region: string, project: string, logstore: string, credentials: ManagementCredentials,
  params: Readonly<Record<string, string>>, signal: AbortSignal,
): Promise<Response> {
  signal.throwIfAborted()
  checkCredentials(credentials, region)
  if (!/^[a-z][a-z0-9-]{1,61}[a-z0-9]$/.test(project)
    || !/^[a-zA-Z0-9_-]{1,128}$/.test(logstore)) throw new Error('Invalid SLS target')
  const path = '/logstores/' + logstore
  const date = new Date().toUTCString()
  const headers: Record<string, string> = {
    'x-log-apiversion': '0.6.0', 'x-log-bodyrawsize': '0', 'x-log-signaturemethod': 'hmac-sha256',
  }
  const canonicalHeaders = Object.keys(headers).sort().map(name => name + ':' + headers[name] + '\n').join('')
  const canonical = 'GET\n\n\n' + date + '\n' + canonicalHeaders + path + '?' + queryString(params, false)
  const signature = createHmac('sha256', credentials.accessKeySecret).update(canonical).digest('base64')
  headers.Date = date
  headers.Authorization = 'LOG ' + credentials.accessKeyId + ':' + signature
  return fetch('https://' + project + '.' + region + '.log.aliyuncs.com' + path + '?' + queryString(params, true), {
    method: 'GET', headers, signal, redirect: 'error',
  })
}
