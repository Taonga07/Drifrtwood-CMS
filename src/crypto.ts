// Secure GitHub PAT management using Web Crypto API (SubtleCrypto).
// Never stores plaintext tokens in localStorage, never logs tokens, and never includes them in error messages.

const STORAGE_KEY = 'dw.pat.enc'
const SESSION_KEY = 'dw.pat.mem'
const PBKDF2_ITERS = 310_000

interface EncryptedBlob {
  v: 1
  ciphertext: string
  iv: string
  salt: string
}

let memoryToken = ''

const toB64 = (buf: ArrayBuffer | Uint8Array): string => {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf)
  let s = ''
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i])
  return btoa(s)
}

const fromB64 = (b64: string): Uint8Array<ArrayBuffer> => {
  const bin = atob(b64)
  const buf = new ArrayBuffer(bin.length)
  const out = new Uint8Array(buf)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

async function deriveKey(passphrase: string, salt: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  const enc = new TextEncoder()
  const base = await crypto.subtle.importKey('raw', enc.encode(passphrase), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: PBKDF2_ITERS, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

export function getToken(): string {
  if (memoryToken) return memoryToken
  try {
    const s = sessionStorage.getItem(SESSION_KEY)
    if (s) {
      memoryToken = s
      return memoryToken
    }
  } catch {}
  return ''
}

export function hasStoredEncryptedToken(): boolean {
  try {
    return !!localStorage.getItem(STORAGE_KEY)
  } catch {
    return false
  }
}

export function setSessionToken(token: string) {
  memoryToken = token.trim()
  try {
    if (memoryToken) sessionStorage.setItem(SESSION_KEY, memoryToken)
    else sessionStorage.removeItem(SESSION_KEY)
  } catch {}
}

export async function rememberEncryptedToken(token: string, passphrase: string): Promise<void> {
  const clean = token.trim()
  if (!clean) throw new Error('Enter a personal access token.')
  if (!passphrase || passphrase.length < 6) {
    throw new Error('Passphrase must be at least 6 characters.')
  }
  const saltBuf = new ArrayBuffer(16)
  const salt = new Uint8Array(saltBuf)
  crypto.getRandomValues(salt)
  const ivBuf = new ArrayBuffer(12)
  const iv = new Uint8Array(ivBuf)
  crypto.getRandomValues(iv)
  const key = await deriveKey(passphrase, salt)
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    new TextEncoder().encode(clean),
  )
  const payload: EncryptedBlob = {
    v: 1,
    ciphertext: toB64(ciphertext),
    iv: toB64(iv),
    salt: toB64(salt),
  }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(payload))
  setSessionToken(clean)
}

export async function unlockToken(passphrase: string): Promise<string> {
  let raw: string | null = null
  try {
    raw = localStorage.getItem(STORAGE_KEY)
  } catch {}
  if (!raw) throw new Error('No saved encrypted token found.')
  let parsed: EncryptedBlob
  try {
    parsed = JSON.parse(raw)
  } catch {
    throw new Error('Saved token data is corrupted. Please sign out and sign in again.')
  }
  try {
    const key = await deriveKey(passphrase, fromB64(parsed.salt))
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: fromB64(parsed.iv) },
      key,
      fromB64(parsed.ciphertext),
    )
    const token = new TextDecoder().decode(plain)
    if (!token) throw new Error('empty')
    setSessionToken(token)
    return token
  } catch {
    throw new Error('Incorrect passphrase.')
  }
}

// Lock wipes the decrypted token from memory/session without removing the encrypted blob
export function lockToken() {
  memoryToken = ''
  try {
    sessionStorage.removeItem(SESSION_KEY)
  } catch {}
}

// Sign out wipes both memory/session and any stored encrypted blob
export function clearToken() {
  lockToken()
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {}
}
