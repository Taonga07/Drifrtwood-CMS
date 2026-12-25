import React from 'react';
import {
  BookOutlined,
  CalendarOutlined,
  CodeOutlined,
  DatabaseOutlined,
  FileMarkdownOutlined,
  FileTextOutlined,
  FolderOutlined,
  PictureOutlined,
  ShoppingOutlined,
  TableOutlined,
  TagOutlined,
  TeamOutlined
} from '@ant-design/icons';
import {
  ConfigSchema,
  HugoDataFile,
  HugoFile,
  HugoMediaItem,
  SidebarIconName,
  SidebarItemConfig
} from '../types';
import { compileSafeRegex, matchesSingleFilterRule } from './validation';

export interface RawFileEntry {
  path: string;
  name: string;
  kind: 'content' | 'data' | 'layout' | 'config';
  raw: string;
  size: number;
  sha?: string;
}

export const SIDEBAR_ICON_OPTIONS: { value: SidebarIconName; label: string }[] = [
  { value: 'file', label: 'Document' },
  { value: 'markdown', label: 'Markdown' },
  { value: 'picture', label: 'Image' },
  { value: 'database', label: 'Database' },
  { value: 'folder', label: 'Folder' },
  { value: 'book', label: 'Book / Docs' },
  { value: 'tag', label: 'Tag' },
  { value: 'team', label: 'People' },
  { value: 'table', label: 'Table' },
  { value: 'code', label: 'Code' },
  { value: 'shop', label: 'Products' },
  { value: 'calendar', label: 'Events' }
];

export function renderSidebarIcon(icon: SidebarIconName): React.ReactNode {
  switch (icon) {
    case 'markdown':
      return <FileMarkdownOutlined />;
    case 'picture':
      return <PictureOutlined />;
    case 'database':
      return <DatabaseOutlined />;
    case 'folder':
      return <FolderOutlined />;
    case 'book':
      return <BookOutlined />;
    case 'tag':
      return <TagOutlined />;
    case 'team':
      return <TeamOutlined />;
    case 'table':
      return <TableOutlined />;
    case 'code':
      return <CodeOutlined />;
    case 'shop':
      return <ShoppingOutlined />;
    case 'calendar':
      return <CalendarOutlined />;
    case 'file':
    default:
      return <FileTextOutlined />;
  }
}

export function createDefaultSidebarItems(
  contentPath = 'content',
  mediaPath = 'static/images',
  dataPath = 'data'
): SidebarItemConfig[] {
  const cleanContent = contentPath.replace(/\/+$/, '') || 'content';
  const blogPath = `${cleanContent}/blog`;
  return [
    {
      id: 'pages',
      label: 'Pages',
      icon: 'file',
      visible: true,
      kind: 'pages',
      pathPrefix: cleanContent,
      excludePaths: blogPath,
      extensions: '.md, .markdown',
      statusFilter: 'all',
      tagFilter: '',
      searchFilter: ''
    },
    {
      id: 'blog',
      label: 'Blog',
      icon: 'markdown',
      visible: true,
      kind: 'pages',
      pathPrefix: blogPath,
      excludePaths: '',
      extensions: '.md, .markdown',
      statusFilter: 'all',
      tagFilter: '',
      searchFilter: ''
    },
    {
      id: 'media',
      label: 'Media',
      icon: 'picture',
      visible: true,
      kind: 'media',
      pathPrefix: mediaPath,
      excludePaths: '',
      extensions: '',
      searchFilter: ''
    },
    {
      id: 'data',
      label: 'Data',
      icon: 'database',
      visible: true,
      kind: 'data',
      pathPrefix: dataPath,
      excludePaths: '',
      extensions: '',
      formatFilter: 'all',
      searchFilter: ''
    }
  ];
}

export function getEffectiveSidebarItems(config: ConfigSchema): SidebarItemConfig[] {
  if (Array.isArray(config.sidebarItems)) {
    return config.sidebarItems;
  }
  const defaults = createDefaultSidebarItems(
    config.contentPath || 'content',
    config.mediaPath || 'static/images',
    config.dataPath || 'data'
  );
  return defaults.map((item) => {
    if (item.id === 'pages') return { ...item, visible: config.enablePagesPage !== false };
    if (item.id === 'media') return { ...item, visible: config.enableMediaPage !== false };
    if (item.id === 'data') return { ...item, visible: config.enableDataPage !== false };
    return item;
  });
}

function normalizePrefix(prefix: string): string {
  return (prefix || '').trim().replace(/^\/+|\/+$/g, '').toLowerCase();
}

function parseExtensions(extStr?: string): string[] {
  if (!extStr || !extStr.trim()) return [];
  return extStr
    .split(',')
    .map((s) => s.trim().toLowerCase().replace(/^\*\./, '.').replace(/^([^.])/, '.$1'))
    .filter(Boolean);
}

function parsePathList(raw?: string): string[] {
  if (!raw || !raw.trim()) return [];
  return raw
    .split(',')
    .map((s) => normalizePrefix(s))
    .filter(Boolean);
}

function matchesCommonFilters(filePath: string, item: SidebarItemConfig): boolean {
  const normPath = filePath.replace(/^\/+/, '').toLowerCase();
  const prefix = normalizePrefix(item.pathPrefix);
  if (prefix && !(normPath === prefix || normPath.startsWith(`${prefix}/`))) {
    return false;
  }

  const excludes = parsePathList(item.excludePaths);
  if (excludes.some((ex) => normPath === ex || normPath.startsWith(`${ex}/`))) {
    return false;
  }

  const exts = parseExtensions(item.extensions);
  if (exts.length > 0 && !exts.some((ext) => normPath.endsWith(ext))) {
    return false;
  }

  const search = (item.searchFilter || '').trim().toLowerCase();
  if (search && !normPath.includes(search)) {
    return false;
  }

  if (item.pathRegex && item.pathRegex.trim()) {
    const re = compileSafeRegex(item.pathRegex.trim(), 'i');
    if (re && !re.test(filePath)) {
      return false;
    }
  }

  return true;
}

export function filterPagesForSidebarItem(
  files: HugoFile[],
  item: SidebarItemConfig
): HugoFile[] {
  const tagWanted = (item.tagFilter || '').trim().toLowerCase();
  const fmRules = item.frontmatterFilters || [];
  return files.filter((file) => {
    if (!matchesCommonFilters(file.path, item)) return false;

    if (item.statusFilter === 'draft' && !file.frontmatter?.draft) return false;
    if (item.statusFilter === 'published' && file.frontmatter?.draft) return false;

    if (tagWanted) {
      const tags = Array.isArray(file.frontmatter?.tags)
        ? file.frontmatter.tags.map((t) => String(t).toLowerCase())
        : [];
      if (!tags.some((t) => t === tagWanted || t.includes(tagWanted))) return false;
    }

    if (fmRules.length > 0) {
      const candidate = {
        name: file.name,
        path: file.path,
        kind: 'page',
        extension: file.name.split('.').pop(),
        size: file.size,
        frontmatter: file.frontmatter,
        lastModified: file.lastModified
      };
      if (!fmRules.every((rule) => matchesSingleFilterRule(candidate, rule))) {
        return false;
      }
    }

    return true;
  });
}

export function filterMediaForSidebarItem(
  mediaItems: HugoMediaItem[],
  item: SidebarItemConfig
): HugoMediaItem[] {
  return mediaItems.filter((m) => matchesCommonFilters(m.path, item));
}

export function filterDataForSidebarItem(
  dataFiles: HugoDataFile[],
  item: SidebarItemConfig
): HugoDataFile[] {
  return dataFiles.filter((d) => {
    if (!matchesCommonFilters(d.path, item)) return false;
    if (item.formatFilter && item.formatFilter !== 'all' && d.format !== item.formatFilter) {
      return false;
    }
    return true;
  });
}

export function filterRawFilesForSidebarItem(
  rawFiles: RawFileEntry[],
  item: SidebarItemConfig
): RawFileEntry[] {
  return rawFiles.filter((entry) => matchesCommonFilters(entry.path, item));
}

export function countItemsForSidebarEntry(
  item: SidebarItemConfig,
  files: HugoFile[],
  mediaItems: HugoMediaItem[],
  dataFiles: HugoDataFile[],
  rawFiles: RawFileEntry[] = []
): number {
  if (item.kind === 'media') return filterMediaForSidebarItem(mediaItems, item).length;
  if (item.kind === 'data') return filterDataForSidebarItem(dataFiles, item).length;
  if (item.kind === 'raw') return filterRawFilesForSidebarItem(rawFiles, item).length;
  return filterPagesForSidebarItem(files, item).length;
}
