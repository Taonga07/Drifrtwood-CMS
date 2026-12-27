// Secure GitHub PAT management using Web Crypto API (SubtleCrypto).
// Never stores plaintext tokens in localStorage, never logs tokens, and never includes them in error messages.

const STORAGE_KEY = 'dw.pat.enc'
const ACCOUNT_KEY = 'dw.account'
const PBKDF2_ITERS = 310_000

interface EncryptedBlob {
  v: 1
  ciphertext: string
  iv: string
  salt: string
}

interface StoredAccount {
  v: 1
  username: string
  salt: string
  hash: string
}

// Held strictly in JS memory — never persisted to localStorage or sessionStorage.
let memoryToken = ''
let memoryUser = ''
let memoryPass = ''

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

function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i]
  return diff === 0
}

async function deriveHash(password: string, salt: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  const enc = new TextEncoder()
  const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: PBKDF2_ITERS, hash: 'SHA-256' },
    base,
    256,
  )
  return new Uint8Array(bits)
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

function readAccount(): StoredAccount | null {
  try {
    const raw = localStorage.getItem(ACCOUNT_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (
      parsed &&
      parsed.v === 1 &&
      typeof parsed.username === 'string' &&
      typeof parsed.salt === 'string' &&
      typeof parsed.hash === 'string'
    ) {
      return parsed as StoredAccount
    }
    return null
  } catch {
    return null
  }
}

export function hasAccount(): boolean {
  return !!readAccount()
}

export function getStoredUsername(): string | null {
  return readAccount()?.username || null
}

export function getSessionUser(): string | null {
  return memoryUser || null
}

export function getSessionPassword(): string {
  return memoryPass
}

export async function createLocalAccount(username: string, password: string): Promise<string> {
  const cleanUser = username.trim()
  if (!cleanUser) throw new Error('Enter a username.')
  if (cleanUser.length > 64) throw new Error('Username must be 64 characters or fewer.')
  if (!password || password.length < 6) {
    throw new Error('Password must be at least 6 characters.')
  }
  const salt = new Uint8Array(new ArrayBuffer(16))
  crypto.getRandomValues(salt)
  const hash = await deriveHash(password, salt)
  const payload: StoredAccount = {
    v: 1,
    username: cleanUser,
    salt: toB64(salt),
    hash: toB64(hash),
  }
  localStorage.setItem(ACCOUNT_KEY, JSON.stringify(payload))
  memoryUser = cleanUser
  memoryPass = password
  return cleanUser
}

export async function verifyLocalAccount(username: string, password: string): Promise<{ username: string; unlockedGitHub: boolean }> {
  const stored = readAccount()
  if (!stored) throw new Error('No local account found. Create one first.')
  const cleanUser = username.trim()
  if (!cleanUser || !password) throw new Error('Enter your username and password.')
  const userMatches = cleanUser.toLowerCase() === stored.username.toLowerCase()
  const derived = await deriveHash(password, fromB64(stored.salt))
  const expected = fromB64(stored.hash)
  const passMatches = timingSafeEqual(derived, expected)
  if (!userMatches || !passMatches) {
    throw new Error('Incorrect username or password.')
  }
  memoryUser = stored.username
  memoryPass = password
  let unlockedGitHub = false
  if (hasStoredEncryptedToken()) {
    try {
      await unlockToken(password)
      unlockedGitHub = true
    } catch {
      // Encrypted token may have been saved with a different legacy passphrase.
    }
  }
  return { username: stored.username, unlockedGitHub }
}

export function lockUserSession() {
  memoryUser = ''
  memoryPass = ''
  lockToken()
}

export function resetLocalAccount() {
  memoryUser = ''
  memoryPass = ''
  clearToken()
  try {
    localStorage.removeItem(ACCOUNT_KEY)
  } catch {}
}

export function getToken(): string {
  return memoryToken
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
}

export async function rememberEncryptedToken(token: string, passphrase: string): Promise<void> {
  const clean = token.trim()
  if (!clean) throw new Error('Enter a personal access token.')
  if (!passphrase || passphrase.length < 6) {
    throw new Error('Passphrase must be at least 6 characters.')
  }
  const salt = new Uint8Array(new ArrayBuffer(16))
  crypto.getRandomValues(salt)
  const iv = new Uint8Array(new ArrayBuffer(12))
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
    throw new Error('Saved token data is corrupted. Please disconnect and reconnect GitHub.')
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

// Lock wipes the decrypted token from memory without removing the encrypted blob
export function lockToken() {
  memoryToken = ''
}

// Disconnect wipes both memory and any stored encrypted GitHub token
export function clearToken() {
  lockToken()
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {}
}
