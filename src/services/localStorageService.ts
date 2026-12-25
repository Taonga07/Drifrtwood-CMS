import { HugoFile, HugoMediaItem, HugoDataFile } from '../types';
import { parseHugoFile } from './hugoParser';
import { parseDataFileContent, inferDataFormat } from './dataParser';
import { INITIAL_HUGO_CONFIG, INITIAL_HUGO_FILES_RAW, INITIAL_DEMO_DATA_FILES_RAW, INITIAL_MEDIA_ITEMS } from './mockHugoSite';

const STORAGE_KEY_FILES = 'driftwood_local_files';
const STORAGE_KEY_DATA = 'driftwood_local_data';
const STORAGE_KEY_MEDIA = 'driftwood_local_media';
const STORAGE_KEY_CONFIG = 'driftwood_local_config';

export class LocalStorageService {
  constructor() {
    this.ensureInitialized();
  }

  private ensureInitialized(): void {
    if (typeof window === 'undefined') return;

    if (!localStorage.getItem(STORAGE_KEY_FILES)) {
      const initialParsed = INITIAL_HUGO_FILES_RAW.map((item, idx) =>
        parseHugoFile(item.raw, item.path, `local-sha-${idx + 1}`)
      );
      localStorage.setItem(STORAGE_KEY_FILES, JSON.stringify(initialParsed));
    }

    if (!localStorage.getItem(STORAGE_KEY_DATA)) {
      const initialData: HugoDataFile[] = INITIAL_DEMO_DATA_FILES_RAW.map((item, idx) => {
        const format = inferDataFormat(item.path);
        const res = parseDataFileContent(item.raw, format);
        return {
          path: item.path,
          name: item.path.split('/').pop() || item.path,
          format,
          parsed: res.parsed,
          raw: item.raw,
          sha: `local-data-sha-${idx + 1}`,
          size: item.raw.length,
          lastModified: new Date().toISOString()
        };
      });
      localStorage.setItem(STORAGE_KEY_DATA, JSON.stringify(initialData));
    }

    if (!localStorage.getItem(STORAGE_KEY_MEDIA)) {
      localStorage.setItem(STORAGE_KEY_MEDIA, JSON.stringify(INITIAL_MEDIA_ITEMS));
    }

    if (!localStorage.getItem(STORAGE_KEY_CONFIG)) {
      localStorage.setItem(
        STORAGE_KEY_CONFIG,
        JSON.stringify({ raw: INITIAL_HUGO_CONFIG.raw, path: INITIAL_HUGO_CONFIG.path })
      );
    }
  }

  // --- Content Files ---
  getFiles(): HugoFile[] {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_FILES);
      if (!raw) return [];
      return JSON.parse(raw);
    } catch {
      return [];
    }
  }

  saveFile(filePath: string, rawContent: string, commitMsg?: string): { sha: string; file: HugoFile } {
    const files = this.getFiles();
    const sha = 'loc-' + Math.random().toString(36).substring(2, 9);
    const parsed = parseHugoFile(rawContent, filePath, sha);

    const existingIdx = files.findIndex(f => f.path === filePath);
    if (existingIdx !== -1) {
      files[existingIdx] = parsed;
    } else {
      files.unshift(parsed);
    }

    localStorage.setItem(STORAGE_KEY_FILES, JSON.stringify(files));
    return { sha, file: parsed };
  }

  deleteFile(filePath: string, _commitMsg?: string): void {
    const files = this.getFiles().filter(f => f.path !== filePath);
    localStorage.setItem(STORAGE_KEY_FILES, JSON.stringify(files));
  }

  // --- Data Files ---
  getDataFiles(): HugoDataFile[] {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_DATA);
      if (!raw) return [];
      return JSON.parse(raw);
    } catch {
      return [];
    }
  }

  saveDataFile(filePath: string, rawContent: string, commitMsg?: string): HugoDataFile {
    const dataFiles = this.getDataFiles();
    const format = inferDataFormat(filePath);
    const { parsed } = parseDataFileContent(rawContent, format);
    const sha = 'data-loc-' + Math.random().toString(36).substring(2, 9);
    const name = filePath.split('/').pop() || filePath;

    const dataFile: HugoDataFile = {
      name,
      path: filePath,
      sha,
      size: rawContent.length,
      format,
      parsed,
      raw: rawContent,
      lastModified: new Date().toISOString()
    };

    const existingIdx = dataFiles.findIndex(f => f.path === filePath);
    if (existingIdx !== -1) {
      dataFiles[existingIdx] = dataFile;
    } else {
      dataFiles.unshift(dataFile);
    }

    localStorage.setItem(STORAGE_KEY_DATA, JSON.stringify(dataFiles));
    return dataFile;
  }

  deleteDataFile(filePath: string): void {
    const list = this.getDataFiles().filter(f => f.path !== filePath);
    localStorage.setItem(STORAGE_KEY_DATA, JSON.stringify(list));
  }

  // --- Media Items ---
  getMediaItems(): HugoMediaItem[] {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_MEDIA);
      if (!raw) return [];
      return JSON.parse(raw);
    } catch {
      return [];
    }
  }

  uploadMedia(filePath: string, base64Data: string, commitMsg?: string): HugoMediaItem {
    const media = this.getMediaItems();
    const sha = 'media-loc-' + Math.random().toString(36).substring(2, 9);
    const item: HugoMediaItem = {
      name: filePath.split('/').pop() || filePath,
      path: filePath,
      sha,
      size: Math.round(base64Data.length * 0.75),
      url: base64Data.startsWith('data:') ? base64Data : `data:image/png;base64,${base64Data}`
    };

    media.unshift(item);
    localStorage.setItem(STORAGE_KEY_MEDIA, JSON.stringify(media));
    return item;
  }

  deleteMedia(filePath: string): void {
    const media = this.getMediaItems().filter(m => m.path !== filePath);
    localStorage.setItem(STORAGE_KEY_MEDIA, JSON.stringify(media));
  }

  // --- Config ---
  getConfig(): { raw: string; path: string } {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_CONFIG);
      if (raw) return JSON.parse(raw);
    } catch {}
    return { raw: INITIAL_HUGO_CONFIG.raw, path: INITIAL_HUGO_CONFIG.path };
  }

  saveConfig(rawContent: string, filePath = 'hugo.yaml'): void {
    localStorage.setItem(STORAGE_KEY_CONFIG, JSON.stringify({ raw: rawContent, path: filePath }));
  }

  // Reset local storage
  resetAll(): void {
    localStorage.removeItem(STORAGE_KEY_FILES);
    localStorage.removeItem(STORAGE_KEY_DATA);
    localStorage.removeItem(STORAGE_KEY_MEDIA);
    localStorage.removeItem(STORAGE_KEY_CONFIG);
    this.ensureInitialized();
  }
}

export const localStorageService = new LocalStorageService();
