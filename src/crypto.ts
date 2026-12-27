// Local multi-account auth & per-account GitHub PAT encryption using Web Crypto API (SubtleCrypto).
// Never stores plaintext passwords or tokens in localStorage, never logs secrets, and wipes session state on lock.

const LEGACY_PAT_KEY = 'dw.pat.enc'
const LEGACY_ACCOUNT_KEY = 'dw.account'
const ACCOUNTS_KEY = 'dw.accounts'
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
  pat?: EncryptedBlob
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

function normalizeUserKey(username: string): string {
  return username.trim().toLowerCase()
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

function isValidBlob(v: unknown): v is EncryptedBlob {
  return (
    !!v &&
    typeof v === 'object' &&
    (v as any).v === 1 &&
    typeof (v as any).ciphertext === 'string' &&
    typeof (v as any).iv === 'string' &&
    typeof (v as any).salt === 'string'
  )
}

function isValidAccount(v: unknown): v is StoredAccount {
  return (
    !!v &&
    typeof v === 'object' &&
    (v as any).v === 1 &&
    typeof (v as any).username === 'string' &&
    typeof (v as any).salt === 'string' &&
    typeof (v as any).hash === 'string' &&
    ((v as any).pat === undefined || isValidBlob((v as any).pat))
  )
}

function readAccounts(): Record<string, StoredAccount> {
  try {
    const raw = localStorage.getItem(ACCOUNTS_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const out: Record<string, StoredAccount> = {}
        for (const [k, v] of Object.entries(parsed)) {
          if (isValidAccount(v)) out[k] = v
        }
        return out
      }
    }
    // One-time seamless migration from legacy single-account storage.
    const legacyRaw = localStorage.getItem(LEGACY_ACCOUNT_KEY)
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw)
      if (isValidAccount(legacy)) {
        let pat: EncryptedBlob | undefined
        try {
          const patRaw = localStorage.getItem(LEGACY_PAT_KEY)
          if (patRaw) {
            const parsedPat = JSON.parse(patRaw)
            if (isValidBlob(parsedPat)) pat = parsedPat
          }
        } catch {}
        const key = normalizeUserKey(legacy.username)
        const migrated: Record<string, StoredAccount> = {
          [key]: { ...legacy, ...(pat ? { pat } : {}) },
        }
        localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(migrated))
        localStorage.removeItem(LEGACY_ACCOUNT_KEY)
        if (pat) localStorage.removeItem(LEGACY_PAT_KEY)
        return migrated
      }
    }
  } catch {}
  return {}
}

function writeAccounts(map: Record<string, StoredAccount>) {
  localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(map))
}

function readActiveBlob(): EncryptedBlob | null {
  if (memoryUser) {
    const acct = readAccounts()[normalizeUserKey(memoryUser)]
    return acct?.pat || null
  }
  try {
    const raw = localStorage.getItem(LEGACY_PAT_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    return isValidBlob(parsed) ? parsed : null
  } catch {
    return null
  }
}

export function listAccounts(): string[] {
  return Object.values(readAccounts())
    .map((a) => a.username)
    .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }))
}

export function hasAccount(): boolean {
  return listAccounts().length > 0
}

export function getStoredUsername(): string | null {
  return listAccounts()[0] || null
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
  const map = readAccounts()
  const key = normalizeUserKey(cleanUser)
  if (map[key]) {
    throw new Error(`Account "${cleanUser}" already exists. Sign in instead.`)
  }
  const salt = new Uint8Array(new ArrayBuffer(16))
  crypto.getRandomValues(salt)
  const hash = await deriveHash(password, salt)
  map[key] = {
    v: 1,
    username: cleanUser,
    salt: toB64(salt),
    hash: toB64(hash),
  }
  writeAccounts(map)
  memoryUser = cleanUser
  memoryPass = password
  memoryToken = ''
  return cleanUser
}

export async function verifyLocalAccount(
  username: string,
  password: string,
): Promise<{ username: string; unlockedGitHub: boolean }> {
  const cleanUser = username.trim()
  if (!cleanUser || !password) throw new Error('Enter your username and password.')
  const map = readAccounts()
  const stored = map[normalizeUserKey(cleanUser)]
  if (!stored) {
    throw new Error('Incorrect username or password.')
  }
  const derived = await deriveHash(password, fromB64(stored.salt))
  const expected = fromB64(stored.hash)
  if (!timingSafeEqual(derived, expected)) {
    throw new Error('Incorrect username or password.')
  }
  memoryUser = stored.username
  memoryPass = password
  memoryToken = ''
  let unlockedGitHub = false
  if (stored.pat) {
    try {
      await unlockToken(password)
      unlockedGitHub = true
    } catch {
      // Encrypted token may have been saved with a different legacy passphrase.
    }
  }
  return { username: stored.username, unlockedGitHub }
}

export async function deleteCurrentAccount(password: string): Promise<string> {
  if (!memoryUser) throw new Error('No active account session.')
  if (!password) throw new Error('Enter your password to confirm account deletion.')
  const map = readAccounts()
  const key = normalizeUserKey(memoryUser)
  const stored = map[key]
  if (!stored) throw new Error('Account not found.')
  const derived = await deriveHash(password, fromB64(stored.salt))
  const expected = fromB64(stored.hash)
  if (!timingSafeEqual(derived, expected)) {
    throw new Error('Incorrect password.')
  }
  const deletedUser = stored.username
  delete map[key]
  writeAccounts(map)
  memoryUser = ''
  memoryPass = ''
  memoryToken = ''
  return deletedUser
}

export function lockUserSession() {
  memoryUser = ''
  memoryPass = ''
  lockToken()
}

export function getToken(): string {
  return memoryToken
}

export function hasStoredEncryptedToken(): boolean {
  return !!readActiveBlob()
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
  if (memoryUser) {
    const map = readAccounts()
    const acctKey = normalizeUserKey(memoryUser)
    if (map[acctKey]) {
      map[acctKey].pat = payload
      writeAccounts(map)
    } else {
      localStorage.setItem(LEGACY_PAT_KEY, JSON.stringify(payload))
    }
  } else {
    localStorage.setItem(LEGACY_PAT_KEY, JSON.stringify(payload))
  }
  setSessionToken(clean)
}

export async function unlockToken(passphrase: string): Promise<string> {
  const parsed = readActiveBlob()
  if (!parsed) throw new Error('No saved encrypted token found.')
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

// Disconnect wipes both memory and the active account's stored encrypted GitHub token
export function clearToken() {
  lockToken()
  if (memoryUser) {
    const map = readAccounts()
    const acctKey = normalizeUserKey(memoryUser)
    if (map[acctKey] && map[acctKey].pat) {
      delete map[acctKey].pat
      writeAccounts(map)
    }
    return
  }
  try {
    localStorage.removeItem(LEGACY_PAT_KEY)
  } catch {}
}
