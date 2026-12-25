import {
  ConnectedWebsite,
  GitHubRepo,
  HugoDataFile,
  HugoFile,
  HugoLayoutFile,
  LocalChangeItem
} from '../types';
import { parseHugoFile } from './hugoParser';
import { inferDataFormat, parseDataFileContent } from './dataParser';
import { buildLayoutFile } from './fileSchemaParser';

export type SnapshotMap = Map<string, { raw: string; kind: LocalChangeItem['kind']; sha?: string }>;
export type EffectiveStorageMode = 'local_folder' | 'github' | 'local';

export interface WorkspaceStateSnapshot {
  files: HugoFile[];
  dataFiles: HugoDataFile[];
  layoutFiles: HugoLayoutFile[];
  configRaw: string;
  configPath: string;
}

export function resolveStorageMode(
  website: ConnectedWebsite | null,
  repo?: GitHubRepo
): EffectiveStorageMode {
  if (website?.storageMode === 'local_folder') return 'local_folder';
  if (website?.storageMode === 'github' && repo) return 'github';
  return 'local';
}

export function buildSnapshotMap(
  files: HugoFile[],
  dataFiles: HugoDataFile[],
  configRaw: string,
  configPath: string,
  layoutFiles: HugoLayoutFile[]
): SnapshotMap {
  const map: SnapshotMap = new Map();
  for (const f of files) map.set(f.path, { raw: f.raw, kind: 'content', sha: f.sha });
  for (const d of dataFiles) map.set(d.path, { raw: d.raw, kind: 'data', sha: d.sha });
  if (configPath && configRaw) map.set(configPath, { raw: configRaw, kind: 'config' });
  for (const l of layoutFiles) map.set(l.path, { raw: l.raw, kind: 'layout', sha: l.sha });
  return map;
}

export function toDataFile(path: string, raw: string, sha: string): HugoDataFile {
  const format = inferDataFormat(path);
  const { parsed } = parseDataFileContent(raw, format);
  return {
    name: path.split('/').pop() || path,
    path,
    sha,
    size: raw.length,
    format,
    parsed,
    raw,
    lastModified: new Date().toISOString()
  };
}

export function upsertByPath<T extends { path: string }>(
  list: T[],
  item: T,
  sort = false
): T[] {
  const exists = list.some((entry) => entry.path === item.path);
  const next = exists
    ? list.map((entry) => (entry.path === item.path ? item : entry))
    : [item, ...list];
  return sort ? next.sort((a, b) => a.path.localeCompare(b.path)) : next;
}

export function discardWorkspacePaths(
  paths: string[],
  baselineMap: SnapshotMap,
  currentMap: SnapshotMap,
  state: WorkspaceStateSnapshot
): {
  files: HugoFile[];
  dataFiles: HugoDataFile[];
  layoutFiles: HugoLayoutFile[];
  configRaw: string;
  removedPaths: Set<string>;
  restoredFiles: Map<string, HugoFile>;
} {
  let { files, dataFiles, layoutFiles, configRaw } = state;
  const removedPaths = new Set<string>();
  const restoredFiles = new Map<string, HugoFile>();

  for (const filePath of paths) {
    const base = baselineMap.get(filePath);
    const current = currentMap.get(filePath);

    // Added in staged state -> remove locally
    if (!base && current) {
      if (current.kind === 'content') {
        files = files.filter((f) => f.path !== filePath);
        removedPaths.add(filePath);
      } else if (current.kind === 'data') {
        dataFiles = dataFiles.filter((d) => d.path !== filePath);
      } else if (current.kind === 'layout') {
        layoutFiles = layoutFiles.filter((l) => l.path !== filePath);
      }
      continue;
    }

    if (!base) continue;

    // Modified or deleted in staged state -> restore baseline snapshot in memory
    const restoredSha =
      base.sha ||
      files.find((f) => f.path === filePath)?.sha ||
      dataFiles.find((d) => d.path === filePath)?.sha ||
      layoutFiles.find((l) => l.path === filePath)?.sha ||
      `restored-${Date.now()}`;

    if (base.kind === 'content') {
      const restored = parseHugoFile(base.raw, filePath, restoredSha);
      files = upsertByPath(files, restored);
      restoredFiles.set(filePath, restored);
    } else if (base.kind === 'data') {
      dataFiles = upsertByPath(dataFiles, toDataFile(filePath, base.raw, restoredSha));
    } else if (base.kind === 'config') {
      configRaw = base.raw;
    } else if (base.kind === 'layout') {
      layoutFiles = upsertByPath(layoutFiles, buildLayoutFile(filePath, base.raw, restoredSha), true);
    }
  }

  return { files, dataFiles, layoutFiles, configRaw, removedPaths, restoredFiles };
}
