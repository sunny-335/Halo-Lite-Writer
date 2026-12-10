const PBKDF2_ITERATIONS = 210_000
const KEY_LENGTH = 256
const encoder = new TextEncoder()
const decoder = new TextDecoder()

export interface EncryptedPayload {
  salt: string
  iv: string
  data: string
}

export function toBase64(bytes: Uint8Array): string {
  let binary = ''
  bytes.forEach((byte) => { binary += String.fromCharCode(byte) })
  return btoa(binary)
}

export function fromBase64(value: string): Uint8Array {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index)
  }
  return bytes
}

export function randomSalt(): string {
  return toBase64(crypto.getRandomValues(new Uint8Array(16)))
}

export async function deriveKey(password: string, salt: string): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: fromBase64(salt) as unknown as BufferSource, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: KEY_LENGTH },
    false,
    ['encrypt', 'decrypt'],
  )
}

export async function encryptText(text: string, key: CryptoKey): Promise<Omit<EncryptedPayload, 'salt'>> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv as unknown as BufferSource }, key, encoder.encode(text))
  return { iv: toBase64(iv), data: toBase64(new Uint8Array(cipher)) }
}

export async function decryptText(payload: Pick<EncryptedPayload, 'iv' | 'data'>, key: CryptoKey): Promise<string> {
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: fromBase64(payload.iv) as unknown as BufferSource },
    key,
    fromBase64(payload.data) as unknown as BufferSource,
  )
  return decoder.decode(plain)
}

export async function accountFingerprint(siteUrl: string, username: string, password: string): Promise<string> {
  const account = `${siteUrl}|${username.trim().toLocaleLowerCase()}`
  // 指纹就是服务器记录的查找键，必须和加密密钥一样抗暴力破解，
  // 否则数据库泄露后可以用它快速离线猜密码，再解密 PAT。
  const material = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: encoder.encode(`halo-lite-writer|pat-v1|${account}`),
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    material,
    256,
  )
  return Array.from(new Uint8Array(bits)).map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

export function maskToken(token: string): string {
  const value = token.trim()
  if (!value) return ''
  if (value.length <= 11) return `${value.slice(0, 3)}${'*'.repeat(8)}${value.slice(-2)}`
  return `${value.slice(0, 8)}${'*'.repeat(24)}${value.slice(-3)}`
}
