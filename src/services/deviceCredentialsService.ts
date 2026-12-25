import { GitHubUser } from '../types';

export interface DeviceCredentials {
  githubToken?: string;
  githubAuthMethod?: 'github_pat' | 'demo' | 'none';
  githubUser?: GitHubUser;
  commitAuthorName?: string;
  commitAuthorEmail?: string;
  isDemo: boolean;
  savedAt: string;
}

const STORAGE_KEY = 'driftwood_device_credentials_v1';
const DB_NAME = 'driftwood_keystore';
const STORE_NAME = 'keys';
const KEY_ID = 'device_master_key';

interface EncryptedPayload {
  v: 1;
  alg: 'AES-GCM' | 'plain';
  iv?: string;
  data: string;
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function fromBase64(str: string): Uint8Array {
  const binary = atob(str);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function openKeyStore(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
  });
}

async function getOrCreateDeviceKey(): Promise<CryptoKey | null> {
  if (typeof window === 'undefined' || !window.crypto?.subtle) return null;

  try {
    const db = await openKeyStore();
    const existing = await new Promise<CryptoKey | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(KEY_ID);
      req.onsuccess = () => resolve(req.result as CryptoKey | undefined);
      req.onerror = () => reject(req.error);
    });

    if (existing) {
      db.close();
      return existing;
    }

    const created = await window.crypto.subtle.generateKey(
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const req = tx.objectStore(STORE_NAME).put(created, KEY_ID);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });

    db.close();
    return created;
  } catch {
    return null;
  }
}

async function encryptObject<T>(obj: T): Promise<string> {
  const json = JSON.stringify(obj);
  const key = await getOrCreateDeviceKey();

  if (key && window.crypto?.subtle) {
    const iv = window.crypto.getRandomValues(new Uint8Array(12));
    const encoded = new TextEncoder().encode(json);
    const cipherBuf = await window.crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      key,
      encoded
    );
    const payload: EncryptedPayload = {
      v: 1,
      alg: 'AES-GCM',
      iv: toBase64(iv),
      data: toBase64(new Uint8Array(cipherBuf))
    };
    return JSON.stringify(payload);
  }

  const payload: EncryptedPayload = {
    v: 1,
    alg: 'plain',
    data: btoa(unescape(encodeURIComponent(json)))
  };
  return JSON.stringify(payload);
}

async function decryptObject<T>(raw: string): Promise<T | null> {
  try {
    const payload = JSON.parse(raw) as EncryptedPayload;
    if (!payload || payload.v !== 1 || !payload.data) return null;

    if (payload.alg === 'AES-GCM' && payload.iv) {
      const key = await getOrCreateDeviceKey();
      if (!key || !window.crypto?.subtle) return null;
      const ivBytes = fromBase64(payload.iv);
      const cipherBytes = fromBase64(payload.data);
      const plainBuf = await window.crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: new Uint8Array(ivBytes) },
        key,
        new Uint8Array(cipherBytes)
      );
      const text = new TextDecoder().decode(plainBuf);
      return JSON.parse(text) as T;
    }

    if (payload.alg === 'plain') {
      const text = decodeURIComponent(escape(atob(payload.data)));
      return JSON.parse(text) as T;
    }

    return null;
  } catch {
    return null;
  }
}

class DeviceCredentialsService {
  private memoryCache: DeviceCredentials | null = null;

  async saveCredentials(creds: DeviceCredentials): Promise<DeviceCredentials> {
    const normalized: DeviceCredentials = {
      ...creds,
      savedAt: creds.savedAt || new Date().toISOString()
    };
    this.memoryCache = normalized;

    if (typeof window !== 'undefined') {
      const serialized = await encryptObject(normalized);
      localStorage.setItem(STORAGE_KEY, serialized);
    }

    return normalized;
  }

  async loadCredentials(): Promise<DeviceCredentials | null> {
    if (this.memoryCache) return this.memoryCache;
    if (typeof window === 'undefined') return null;

    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;

    const decrypted = await decryptObject<DeviceCredentials>(raw);
    if (decrypted) {
      this.memoryCache = decrypted;
    }
    return decrypted;
  }

  async updateGithubCredentials(params: {
    githubToken?: string;
    githubAuthMethod?: 'github_pat' | 'demo' | 'none';
    githubUser?: GitHubUser;
    commitAuthorName?: string;
    commitAuthorEmail?: string;
    isDemo?: boolean;
  }): Promise<DeviceCredentials> {
    const current = await this.loadCredentials();
    return this.saveCredentials({
      ...(current || { isDemo: false, savedAt: new Date().toISOString() }),
      githubToken: params.githubToken !== undefined ? params.githubToken : current?.githubToken,
      githubAuthMethod: params.githubAuthMethod !== undefined ? params.githubAuthMethod : current?.githubAuthMethod,
      githubUser: params.githubUser !== undefined ? params.githubUser : current?.githubUser,
      commitAuthorName:
        params.commitAuthorName !== undefined ? params.commitAuthorName : current?.commitAuthorName,
      commitAuthorEmail:
        params.commitAuthorEmail !== undefined ? params.commitAuthorEmail : current?.commitAuthorEmail,
      isDemo: params.isDemo !== undefined ? Boolean(params.isDemo) : Boolean(current?.isDemo),
      savedAt: new Date().toISOString()
    });
  }

  async updateCommitIdentity(params: {
    commitAuthorName: string;
    commitAuthorEmail?: string;
  }): Promise<DeviceCredentials> {
    const current = await this.loadCredentials();
    return this.saveCredentials({
      ...(current || { isDemo: false, githubAuthMethod: 'none', savedAt: new Date().toISOString() }),
      commitAuthorName: params.commitAuthorName.trim(),
      commitAuthorEmail: params.commitAuthorEmail?.trim() || '',
      savedAt: new Date().toISOString()
    });
  }

  async unlinkGithub(): Promise<DeviceCredentials | null> {
    const current = await this.loadCredentials();
    if (!current) return null;
    if (current.commitAuthorName) {
      return this.saveCredentials({
        commitAuthorName: current.commitAuthorName,
        commitAuthorEmail: current.commitAuthorEmail,
        githubToken: undefined,
        githubAuthMethod: 'none',
        githubUser: undefined,
        isDemo: false,
        savedAt: new Date().toISOString()
      });
    }
    await this.clearCredentials();
    return null;
  }

  async clearCredentials(): Promise<void> {
    this.memoryCache = null;
    if (typeof window !== 'undefined') {
      localStorage.removeItem(STORAGE_KEY);
    }
  }

  getCachedSync(): DeviceCredentials | null {
    return this.memoryCache;
  }

  maskToken(token?: string): string {
    if (!token) return 'Not set';
    if (token === 'demo-token') return 'Demo sandbox';
    if (token.length <= 10) return '••••••••';
    return `${token.slice(0, 6)}••••••${token.slice(-4)}`;
  }
}

export const deviceCredentialsService = new DeviceCredentialsService();
