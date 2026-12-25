import {
  HugoFile,
  HugoMediaItem,
  HugoDataFile,
  HugoLayoutFile,
  CommitRecord
} from '../types';
import { parseHugoFile } from './hugoParser';
import { parseDataFileContent, inferDataFormat, parseHugoConfigMeta } from './dataParser';
import { buildLayoutFile, classifyLayoutFile } from './fileSchemaParser';

const DB_NAME = 'driftwood_local_folders';
const HANDLE_STORE = 'handles';
const SNAPSHOT_STORE = 'snapshots';

const IMAGE_EXTS = ['.png', '.jpg', '.jpeg', '.svg', '.webp', '.gif', '.ico', '.avif'];
const DATA_EXTS = ['.yaml', '.yml', '.json', '.toml'];
const CONFIG_FILENAMES = [
  'hugo.toml',
  'hugo.yaml',
  'hugo.yml',
  'hugo.json',
  'config.toml',
  'config.yaml',
  'config.yml',
  'config.json'
];
const IGNORED_DIRS = new Set(['node_modules', '.git', 'public', 'resources', '.hugo_build.lock']);

function configPriority(relPath: string): number {
  const lower = relPath.toLowerCase();
  const idx = CONFIG_FILENAMES.indexOf(lower);
  if (idx !== -1) return idx;
  if (lower.startsWith('config/_default/hugo.')) return 20;
  if (lower.startsWith('config/_default/config.')) return 21;
  if (lower.startsWith('config/_default/')) return 30;
  return 99;
}

export interface LocalFolderScanResult {
  folderName: string;
  mode: 'handle' | 'snapshot';
  files: HugoFile[];
  dataFiles: HugoDataFile[];
  mediaItems: HugoMediaItem[];
  layoutFiles: HugoLayoutFile[];
  configRaw: string;
  configPath: string;
  detectedTheme: string;
  detectedHugoVersion: string;
  detectedTitle: string;
  detectedBaseUrl?: string;
  postCount: number;
  pageCount: number;
  handle?: FileSystemDirectoryHandle;
  snapshotEntries?: Record<string, string>; // text files + data URLs for images
}

function openFolderDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(HANDLE_STORE)) {
        db.createObjectStore(HANDLE_STORE);
      }
      if (!db.objectStoreNames.contains(SNAPSHOT_STORE)) {
        db.createObjectStore(SNAPSHOT_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open folder database'));
  });
}

async function idbPut(storeName: string, key: string, value: any): Promise<void> {
  const db = await openFolderDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const req = tx.objectStore(storeName).put(value, key);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
  db.close();
}

async function idbGet<T>(storeName: string, key: string): Promise<T | null> {
  try {
    const db = await openFolderDb();
    const res = await new Promise<T | undefined>((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).get(key);
      req.onsuccess = () => resolve(req.result as T | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return res ?? null;
  } catch {
    return null;
  }
}

async function idbDelete(storeName: string, key: string): Promise<void> {
  try {
    const db = await openFolderDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const req = tx.objectStore(storeName).delete(key);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
    db.close();
  } catch {
    // Ignore cleanup errors
  }
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

function base64ToUint8Array(dataUrl: string): Uint8Array {
  const clean = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function parseConfigMeta(cfgText: string, cfgPath = 'hugo.toml'): { theme?: string; title?: string; baseURL?: string } {
  const meta = parseHugoConfigMeta(cfgText, cfgPath);
  if (meta.parsed) {
    return {
      theme: meta.theme,
      title: meta.title,
      baseURL: meta.baseURL
    };
  }
  const themeMatch = cfgText.match(/theme\s*[:=]\s*["']?([^"'\n\r]+)["']?/i);
  const titleMatch = cfgText.match(/title\s*[:=]\s*["']?([^"'\n\r]+)["']?/i);
  const baseUrlMatch = cfgText.match(/^\s*["']?baseURL["']?\s*[:=]\s*["']?([^"'\n\r#]+)["']?/im);
  return {
    theme: themeMatch?.[1]?.trim(),
    title: titleMatch?.[1]?.trim(),
    baseURL: baseUrlMatch?.[1]?.trim()
  };
}

function classifyPath(path: string): 'content' | 'layout' | 'data' | 'media' | 'config' | 'workflow' | 'ignore' {
  const lower = path.toLowerCase();
  const segments = path.split('/');
  if (segments.some((s) => IGNORED_DIRS.has(s))) return 'ignore';

  if (CONFIG_FILENAMES.includes(lower) || lower.startsWith('config/_default/')) {
    return 'config';
  }
  if (lower.startsWith('.github/workflows/') && (lower.endsWith('.yml') || lower.endsWith('.yaml'))) {
    return 'workflow';
  }
  if (classifyLayoutFile(path) !== null) {
    return 'layout';
  }
  if (
    lower.startsWith('content/') &&
    (lower.endsWith('.md') || lower.endsWith('.markdown') || lower.endsWith('.html'))
  ) {
    return 'content';
  }
  if (lower.startsWith('data/') && DATA_EXTS.some((ext) => lower.endsWith(ext))) {
    return 'data';
  }
  if (
    (lower.startsWith('static/') || lower.startsWith('assets/')) &&
    IMAGE_EXTS.some((ext) => lower.endsWith(ext))
  ) {
    return 'media';
  }
  return 'ignore';
}

function buildScanResult(
  folderName: string,
  mode: 'handle' | 'snapshot',
  collected: {
    files: HugoFile[];
    dataFiles: HugoDataFile[];
    mediaItems: HugoMediaItem[];
    layoutFiles: HugoLayoutFile[];
    configRaw: string;
    configPath: string;
    workflowText: string;
    handle?: FileSystemDirectoryHandle;
    snapshotEntries?: Record<string, string>;
  }
): LocalFolderScanResult {
  const meta = parseConfigMeta(collected.configRaw || '', collected.configPath || 'hugo.toml');
  const hugoVerMatch = collected.workflowText.match(/HUGO_VERSION\s*:\s*["']?([0-9.]+)["']?/i);
  const postCount = collected.files.filter((f) => f.type === 'post').length;
  const pageCount = collected.files.filter((f) => f.type === 'page').length;

  return {
    folderName,
    mode,
    files: collected.files,
    dataFiles: collected.dataFiles,
    mediaItems: collected.mediaItems,
    layoutFiles: collected.layoutFiles.sort((a, b) => a.path.localeCompare(b.path)),
    configRaw: collected.configRaw || `baseURL = "http://localhost:1313/"\nlanguageCode = "en-us"\ntitle = "${folderName}"\n`,
    configPath: collected.configPath || 'hugo.toml',
    detectedTheme: meta.theme || 'Custom',
    detectedHugoVersion: hugoVerMatch?.[1] ? `v${hugoVerMatch[1]} Extended` : 'v0.128.0 Extended',
    detectedTitle: meta.title || folderName,
    detectedBaseUrl: meta.baseURL,
    postCount,
    pageCount,
    handle: collected.handle,
    snapshotEntries: collected.snapshotEntries
  };
}

class LocalFolderService {
  private activeHandles = new Map<string, FileSystemDirectoryHandle>();
  private activeSnapshots = new Map<string, Record<string, string>>();

  isDirectoryPickerSupported(): boolean {
    if (typeof window === 'undefined') return false;
    return typeof (window as any).showDirectoryPicker === 'function';
  }

  async pickFolderWithHandle(): Promise<LocalFolderScanResult> {
    if (!this.isDirectoryPickerSupported()) {
      throw new Error('Your browser does not support direct folder access. Use folder import instead.');
    }

    const dirHandle: FileSystemDirectoryHandle = await (window as any).showDirectoryPicker({
      mode: 'readwrite'
    });

    return this.scanDirectoryHandle(dirHandle);
  }

  async scanDirectoryHandle(dirHandle: FileSystemDirectoryHandle): Promise<LocalFolderScanResult> {
    const files: HugoFile[] = [];
    const dataFiles: HugoDataFile[] = [];
    const mediaItems: HugoMediaItem[] = [];
    const layoutFiles: HugoLayoutFile[] = [];
    let configRaw = '';
    let configPath = 'hugo.toml';
    let workflowText = '';

    const walk = async (handle: FileSystemDirectoryHandle, prefix: string) => {
      for await (const [name, entry] of (handle as any).entries()) {
        if (IGNORED_DIRS.has(name)) continue;
        const relPath = prefix ? `${prefix}/${name}` : name;

        if (entry.kind === 'directory') {
          await walk(entry as FileSystemDirectoryHandle, relPath);
          continue;
        }

        const kind = classifyPath(relPath);
        if (kind === 'ignore') continue;

        try {
          const file: File = await (entry as FileSystemFileHandle).getFile();
          if (kind === 'config') {
            if (!configRaw || configPriority(relPath) < configPriority(configPath)) {
              configRaw = await file.text();
              configPath = relPath;
            }
          } else if (kind === 'workflow') {
            workflowText += '\n' + (await file.text());
          } else if (kind === 'layout') {
            const raw = await file.text();
            layoutFiles.push(buildLayoutFile(relPath, raw, `fs-layout-${file.lastModified}`, file.size));
          } else if (kind === 'content') {
            const raw = await file.text();
            files.push(parseHugoFile(raw, relPath, `fs-${file.lastModified}-${file.size}`));
          } else if (kind === 'data') {
            const raw = await file.text();
            const format = inferDataFormat(relPath);
            const { parsed } = parseDataFileContent(raw, format);
            dataFiles.push({
              name,
              path: relPath,
              sha: `fs-data-${file.lastModified}`,
              size: file.size,
              format,
              parsed,
              raw,
              lastModified: new Date(file.lastModified).toISOString()
            });
          } else if (kind === 'media') {
            const url = file.size <= 2_000_000 ? await fileToDataUrl(file) : URL.createObjectURL(file);
            mediaItems.push({
              name,
              path: relPath,
              sha: `fs-media-${file.lastModified}`,
              size: file.size,
              url
            });
          }
        } catch (err) {
          console.warn(`Skipping unreadable local file ${relPath}:`, err);
        }
      }
    };

    await walk(dirHandle, '');

    return buildScanResult(dirHandle.name, 'handle', {
      files,
      dataFiles,
      mediaItems,
      layoutFiles,
      configRaw,
      configPath,
      workflowText,
      handle: dirHandle
    });
  }

  async scanFileList(fileList: FileList | File[]): Promise<LocalFolderScanResult> {
    const arr = Array.from(fileList);
    if (arr.length === 0) {
      throw new Error('Selected folder is empty.');
    }

    const firstRel = ((arr[0] as any).webkitRelativePath as string) || arr[0].name;
    const folderName = firstRel.includes('/') ? firstRel.split('/')[0] : 'local-hugo-site';

    const files: HugoFile[] = [];
    const dataFiles: HugoDataFile[] = [];
    const mediaItems: HugoMediaItem[] = [];
    const layoutFiles: HugoLayoutFile[] = [];
    const snapshotEntries: Record<string, string> = {};
    let configRaw = '';
    let configPath = 'hugo.toml';
    let workflowText = '';

    for (const file of arr) {
      const fullRel = ((file as any).webkitRelativePath as string) || file.name;
      const relPath = fullRel.startsWith(`${folderName}/`)
        ? fullRel.slice(folderName.length + 1)
        : fullRel;

      const kind = classifyPath(relPath);
      if (kind === 'ignore') continue;

      try {
        if (kind === 'config') {
          const text = await file.text();
          snapshotEntries[relPath] = text;
          if (!configRaw || configPriority(relPath) < configPriority(configPath)) {
            configRaw = text;
            configPath = relPath;
          }
        } else if (kind === 'workflow') {
          workflowText += '\n' + (await file.text());
        } else if (kind === 'layout') {
          const raw = await file.text();
          snapshotEntries[relPath] = raw;
          layoutFiles.push(buildLayoutFile(relPath, raw, `snap-layout-${file.lastModified}`, file.size));
        } else if (kind === 'content') {
          const raw = await file.text();
          snapshotEntries[relPath] = raw;
          files.push(parseHugoFile(raw, relPath, `snap-${file.lastModified}-${file.size}`));
        } else if (kind === 'data') {
          const raw = await file.text();
          snapshotEntries[relPath] = raw;
          const format = inferDataFormat(relPath);
          const { parsed } = parseDataFileContent(raw, format);
          dataFiles.push({
            name: file.name,
            path: relPath,
            sha: `snap-data-${file.lastModified}`,
            size: file.size,
            format,
            parsed,
            raw,
            lastModified: new Date(file.lastModified).toISOString()
          });
        } else if (kind === 'media' && file.size <= 1_500_000) {
          const dataUrl = await fileToDataUrl(file);
          snapshotEntries[relPath] = dataUrl;
          mediaItems.push({
            name: file.name,
            path: relPath,
            sha: `snap-media-${file.lastModified}`,
            size: file.size,
            url: dataUrl
          });
        }
      } catch (err) {
        console.warn(`Skipping file ${relPath}:`, err);
      }
    }

    return buildScanResult(folderName, 'snapshot', {
      files,
      dataFiles,
      mediaItems,
      layoutFiles,
      configRaw,
      configPath,
      workflowText,
      snapshotEntries
    });
  }

  async bindFolderToSite(siteId: string, scan: LocalFolderScanResult): Promise<void> {
    if (scan.mode === 'handle' && scan.handle) {
      this.activeHandles.set(siteId, scan.handle);
      await idbPut(HANDLE_STORE, siteId, scan.handle);
    } else if (scan.snapshotEntries) {
      this.activeSnapshots.set(siteId, scan.snapshotEntries);
      await idbPut(SNAPSHOT_STORE, siteId, scan.snapshotEntries);
    }
  }

  async unbindSite(siteId: string): Promise<void> {
    this.activeHandles.delete(siteId);
    this.activeSnapshots.delete(siteId);
    await idbDelete(HANDLE_STORE, siteId);
    await idbDelete(SNAPSHOT_STORE, siteId);
    if (typeof window !== 'undefined') {
      localStorage.removeItem(this.commitsKey(siteId));
    }
  }

  async loadSiteFolder(
    siteId: string,
    mode?: 'handle' | 'snapshot'
  ): Promise<LocalFolderScanResult | null> {
    if (mode !== 'snapshot') {
      let handle = this.activeHandles.get(siteId) || (await idbGet<FileSystemDirectoryHandle>(HANDLE_STORE, siteId));
      if (handle) {
        try {
          const perm = await (handle as any).queryPermission?.({ mode: 'readwrite' });
          if (perm !== 'granted' && (handle as any).requestPermission) {
            const requested = await (handle as any).requestPermission({ mode: 'readwrite' });
            if (requested !== 'granted') {
              throw new Error('Folder permission denied');
            }
          }
          this.activeHandles.set(siteId, handle);
          return await this.scanDirectoryHandle(handle);
        } catch (err) {
          console.warn('Could not re-open saved directory handle:', err);
          return null;
        }
      }
    }

    const snapshot =
      this.activeSnapshots.get(siteId) || (await idbGet<Record<string, string>>(SNAPSHOT_STORE, siteId));
    if (!snapshot) return null;
    this.activeSnapshots.set(siteId, snapshot);

    const files: HugoFile[] = [];
    const dataFiles: HugoDataFile[] = [];
    const mediaItems: HugoMediaItem[] = [];
    const layoutFiles: HugoLayoutFile[] = [];
    let configRaw = '';
    let configPath = 'hugo.toml';

    for (const [relPath, value] of Object.entries(snapshot)) {
      const kind = classifyPath(relPath);
      const name = relPath.split('/').pop() || relPath;
      if (kind === 'config') {
        if (!configRaw || configPriority(relPath) < configPriority(configPath)) {
          configRaw = value;
          configPath = relPath;
        }
      } else if (kind === 'layout') {
        layoutFiles.push(buildLayoutFile(relPath, value, `snap-layout-${value.length}`, value.length));
      } else if (kind === 'content') {
        files.push(parseHugoFile(value, relPath, `snap-${relPath.length}`));
      } else if (kind === 'data') {
        const format = inferDataFormat(relPath);
        const { parsed } = parseDataFileContent(value, format);
        dataFiles.push({
          name,
          path: relPath,
          sha: `snap-data-${relPath.length}`,
          size: value.length,
          format,
          parsed,
          raw: value,
          lastModified: new Date().toISOString()
        });
      } else if (kind === 'media') {
        mediaItems.push({
          name,
          path: relPath,
          sha: `snap-media-${relPath.length}`,
          size: Math.round(value.length * 0.75),
          url: value
        });
      }
    }

    return buildScanResult('local-folder', 'snapshot', {
      files,
      dataFiles,
      mediaItems,
      layoutFiles,
      configRaw,
      configPath,
      workflowText: '',
      snapshotEntries: snapshot
    });
  }

  private async ensureParentDir(
    root: FileSystemDirectoryHandle,
    relPath: string
  ): Promise<{ dir: FileSystemDirectoryHandle; fileName: string }> {
    const parts = relPath.split('/').filter(Boolean);
    const fileName = parts.pop()!;
    let current = root;
    for (const part of parts) {
      current = await current.getDirectoryHandle(part, { create: true });
    }
    return { dir: current, fileName };
  }

  async writeTextFile(siteId: string, relPath: string, content: string): Promise<'disk' | 'snapshot'> {
    const handle = this.activeHandles.get(siteId);
    if (handle) {
      const { dir, fileName } = await this.ensureParentDir(handle, relPath);
      const fileHandle = await dir.getFileHandle(fileName, { create: true });
      const writable = await (fileHandle as any).createWritable();
      await writable.write(content);
      await writable.close();
      return 'disk';
    }

    const snapshot = { ...(this.activeSnapshots.get(siteId) || {}) };
    snapshot[relPath] = content;
    this.activeSnapshots.set(siteId, snapshot);
    await idbPut(SNAPSHOT_STORE, siteId, snapshot);
    return 'snapshot';
  }

  async writeBinaryFile(siteId: string, relPath: string, dataUrl: string): Promise<'disk' | 'snapshot'> {
    const handle = this.activeHandles.get(siteId);
    if (handle) {
      const { dir, fileName } = await this.ensureParentDir(handle, relPath);
      const fileHandle = await dir.getFileHandle(fileName, { create: true });
      const writable = await (fileHandle as any).createWritable();
      await writable.write(base64ToUint8Array(dataUrl));
      await writable.close();
      return 'disk';
    }

    const snapshot = { ...(this.activeSnapshots.get(siteId) || {}) };
    snapshot[relPath] = dataUrl;
    this.activeSnapshots.set(siteId, snapshot);
    await idbPut(SNAPSHOT_STORE, siteId, snapshot);
    return 'snapshot';
  }

  async deleteEntry(siteId: string, relPath: string): Promise<void> {
    const handle = this.activeHandles.get(siteId);
    if (handle) {
      const parts = relPath.split('/').filter(Boolean);
      const fileName = parts.pop()!;
      let current = handle;
      for (const part of parts) {
        current = await current.getDirectoryHandle(part, { create: false });
      }
      await current.removeEntry(fileName);
      return;
    }

    const snapshot = { ...(this.activeSnapshots.get(siteId) || {}) };
    delete snapshot[relPath];
    this.activeSnapshots.set(siteId, snapshot);
    await idbPut(SNAPSHOT_STORE, siteId, snapshot);
  }

  async createDirectory(siteId: string, folderPath: string): Promise<void> {
    const handle = this.activeHandles.get(siteId);
    if (handle) {
      const parts = folderPath.split('/').filter(Boolean);
      let current = handle;
      for (const part of parts) {
        current = await current.getDirectoryHandle(part, { create: true });
      }
      return;
    }
    // Snapshot mode creates directories lazily on file save
  }

  private commitsKey(siteId: string): string {
    return `driftwood_local_commits_${siteId}`;
  }

  getCommitHistory(siteId: string): CommitRecord[] {
    if (typeof window === 'undefined') return [];
    try {
      const raw = localStorage.getItem(this.commitsKey(siteId));
      return raw ? (JSON.parse(raw) as CommitRecord[]) : [];
    } catch {
      return [];
    }
  }

  recordCommit(
    siteId: string,
    message: string,
    authorName: string,
    filePaths: string[],
    detailedFiles?: import('../types').CommitFileChange[],
    branch = 'local'
  ): CommitRecord {
    const entry: CommitRecord = {
      sha: Date.now().toString(36).slice(-4) + Math.random().toString(36).substring(2, 6),
      message,
      author: authorName || 'Local Author',
      date: new Date().toISOString(),
      branch,
      filesChanged: filePaths,
      ...(detailedFiles && detailedFiles.length > 0 ? { detailedFiles } : {})
    };
    const next = [entry, ...this.getCommitHistory(siteId)].slice(0, 50);
    if (typeof window !== 'undefined') {
      localStorage.setItem(this.commitsKey(siteId), JSON.stringify(next));
    }
    return entry;
  }

  hasActiveHandle(siteId: string): boolean {
    return this.activeHandles.has(siteId);
  }
}

export const localFolderService = new LocalFolderService();
