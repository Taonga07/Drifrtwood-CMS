/** Shared path, formatting, and media-URL resolution helpers. */

export function normalizePath(p: string): string {
  return (p || '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
}

export function getParentDir(filePath: string): string {
  const parts = normalizePath(filePath).split('/');
  parts.pop();
  return parts.join('/');
}

export function formatBytes(bytes?: number): string {
  if (!bytes || bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

export function safeDecodeUri(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export interface MediaPathEntry {
  name: string;
  url: string;
  path: string;
}

export function findMatchingMedia<T extends MediaPathEntry>(
  rawSrc: string,
  availableMedia: T[]
): T | undefined {
  const cleaned = rawSrc.trim().replace(/^["']|["']$/g, '');
  if (!cleaned) return undefined;
  const normalized = safeDecodeUri(cleaned.split(/[?#]/)[0])
    .replace(/\\/g, '/')
    .replace(/^\.?\//, '')
    .toLowerCase();
  const stripped = normalized.replace(/^(static|assets|public)\//, '');
  const baseName = normalized.split('/').pop() || normalized;

  return (
    availableMedia.find((m) => m.path.replace(/\\/g, '/').toLowerCase() === normalized) ||
    availableMedia.find((m) => {
      const mp = m.path.replace(/\\/g, '/').toLowerCase().replace(/^(static|assets|public)\//, '');
      return mp === normalized || mp === stripped;
    }) ||
    availableMedia.find((m) => {
      const mp = m.path.replace(/\\/g, '/').toLowerCase();
      return mp.endsWith(`/${stripped}`) || mp.endsWith(`/${normalized}`);
    }) ||
    availableMedia.find((m) => m.name.toLowerCase() === baseName)
  );
}

export function resolveMediaSrc(rawSrc: string | undefined, availableMedia: MediaPathEntry[]): string {
  if (!rawSrc) return '';
  const cleaned = rawSrc.trim().replace(/^["']|["']$/g, '');
  if (!cleaned) return '';
  if (/^(https?:|data:|blob:|\/\/)/i.test(cleaned)) return cleaned;
  return findMatchingMedia(cleaned, availableMedia)?.url || cleaned;
}
