import React, { useEffect, useMemo, useState } from 'react';
import {
  App,
  Badge,
  Breadcrumb,
  Button,
  Dropdown,
  Empty,
  Flex,
  Form,
  Input,
  Modal,
  Popconfirm,
  Popover,
  Segmented,
  Select,
  Space,
  Switch,
  Tag,
  Tooltip,
  Typography,
  Upload,
  theme
} from 'antd';
import type { MenuProps } from 'antd';
import {
  AppstoreOutlined,
  ArrowLeftOutlined,
  BarsOutlined,
  CloudUploadOutlined,
  CodeOutlined,
  CopyOutlined,
  DatabaseOutlined,
  DeleteOutlined,
  DownloadOutlined,
  DragOutlined,
  EditOutlined,
  EyeOutlined,
  FileAddOutlined,
  FileMarkdownOutlined,
  FileTextOutlined,
  FilterOutlined,
  FolderAddOutlined,
  FolderOpenOutlined,
  FolderOutlined,
  GlobalOutlined,
  HomeOutlined,
  InboxOutlined,
  LinkOutlined,
  MoreOutlined,
  PictureOutlined,
  PlusOutlined,
  ReloadOutlined,
  SaveOutlined,
  SearchOutlined,
  ZoomInOutlined,
  ZoomOutOutlined
} from '@ant-design/icons';
import {
  FrontmatterFilterOperator,
  FrontmatterFilterRule,
  HugoDataFile,
  HugoFile,
  HugoLayoutFile,
  HugoMediaItem,
  SidebarItemConfig,
  SiteSchemaBundle,
  TemplateSchema
} from '../../types';
import {
  compileSafeRegex,
  countHiddenFilters,
  downloadMediaAsset,
  downloadTextFile,
  isValidRegexPattern,
  matchesSingleFilterRule
} from '../../utils/validation';
import { normalizePath as normPath, getParentDir, formatBytes } from '../../utils/path';

const { Text } = Typography;
const { Dragger } = Upload;

export type FinderScope = 'all' | 'pages' | 'media' | 'data';
export type FinderViewMode = 'list' | 'grid';

export interface UnifiedFinderItem {
  id: string;
  name: string;
  path: string;
  parentDir: string;
  kind: 'page' | 'media' | 'data' | 'layout' | 'config' | 'folder';
  size?: number;
  lastModified?: string;
  folderCount?: number;
  pageItem?: HugoFile;
  mediaItem?: HugoMediaItem;
  dataItem?: HugoDataFile;
  layoutItem?: HugoLayoutFile;
  rawContent?: string;
  title?: string;
  previewUrl?: string;
  extension?: string;
  tags?: string[];
  isDraft?: boolean;
  date?: string;
  frontmatter?: Record<string, any>;
}

interface UnifiedItemFinderProps {
  scope?: FinderScope;
  files: HugoFile[];
  allFiles?: HugoFile[];
  mediaItems: HugoMediaItem[];
  allMediaItems?: HugoMediaItem[];
  dataFiles: HugoDataFile[];
  allDataFiles?: HugoDataFile[];
  layoutFiles?: HugoLayoutFile[];
  configRaw?: string;
  configPath?: string;
  activeSidebarItem?: SidebarItemConfig | null;
  currentBranch: string;
  repoName?: string;
  isDark?: boolean;
  onSelectFile: (file: HugoFile, mode?: 'visual' | 'raw') => void;
  onCreateFile: (
    path: string,
    archetype?: string,
    initialTitle?: string,
    templateSchema?: TemplateSchema
  ) => Promise<void>;
  onDeleteFile: (file: HugoFile) => Promise<void>;
  onDuplicateFile?: (file: HugoFile) => Promise<void>;
  onMediaUpload: (filename: string, base64: string, commitMsg: string) => Promise<void>;
  onDeleteMedia?: (item: HugoMediaItem) => Promise<void>;
  onResolveMediaUrl?: (item: HugoMediaItem) => Promise<string | null>;
  onSelectDataFile?: (file: HugoDataFile, mode?: 'visual' | 'raw') => void;
  onSaveDataFile?: (
    filePath: string,
    content: string,
    commitMsg: string,
    deploy: boolean,
    sha?: string
  ) => Promise<void>;
  onDeleteDataFile?: (filePath: string, sha: string, commitMsg: string) => Promise<void>;
  onSaveLayoutFile?: (filePath: string, rawContent: string, commitMsg: string) => Promise<void>;
  onDeleteLayoutFile?: (filePath: string) => Promise<void>;
  onSaveConfig?: (filePath: string, rawContent: string, commitMsg: string) => Promise<void>;
  onCreateFolder?: (folderPath: string) => Promise<void>;
  onRenameEntry?: (
    oldPath: string,
    newPath: string,
    kind: 'page' | 'media' | 'data' | 'layout' | 'config'
  ) => Promise<void>;
  onRenameFolder?: (oldPrefix: string, newPrefix: string) => Promise<void>;
  onDeleteFolder?: (folderPrefix: string) => Promise<void>;
  onRefresh?: () => void;
  schema?: SiteSchemaBundle;
  titleOverride?: string;
  pathPrefixOverride?: string;
  iconOverride?: React.ReactNode;
}

const OPERATOR_OPTIONS: { value: FrontmatterFilterOperator; label: string }[] = [
  { value: 'equals', label: 'equals' },
  { value: 'contains', label: 'contains' },
  { value: 'regex', label: 'matches regex' },
  { value: 'exists', label: 'exists' },
  { value: 'before', label: 'before date' },
  { value: 'after', label: 'after date' },
  { value: 'gt', label: '>' },
  { value: 'lt', label: '<' }
];

function formatShortDate(raw?: string): string {
  if (!raw) return '';
  return String(raw).slice(0, 10);
}

const CompactMediaThumb: React.FC<{
  src: string;
  alt: string;
  mediaItem?: HugoMediaItem;
  onResolveMediaUrl?: (item: HugoMediaItem) => Promise<string | null>;
  size?: number;
}> = ({ src, alt, mediaItem, onResolveMediaUrl, size = 28 }) => {
  const [activeSrc, setActiveSrc] = useState(src);
  const [tried, setTried] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setActiveSrc(src);
    setTried(false);
    setFailed(false);
  }, [src]);

  if (failed || !activeSrc) {
    return (
      <div
        style={{ width: size, height: size }}
        className="rounded flex items-center justify-center bg-slate-100 dark:bg-slate-800 text-slate-400 shrink-0"
      >
        <PictureOutlined style={{ fontSize: Math.max(12, size * 0.48) }} />
      </div>
    );
  }

  return (
    <img
      src={activeSrc}
      alt={alt}
      loading="lazy"
      style={{ width: size, height: size }}
      className="rounded object-cover shrink-0 bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700/70"
      onError={async () => {
        if (!tried && mediaItem && onResolveMediaUrl) {
          setTried(true);
          try {
            const resolved = await onResolveMediaUrl(mediaItem);
            if (resolved && resolved !== activeSrc) {
              setActiveSrc(resolved);
              return;
            }
          } catch {
            // fall through
          }
        }
        setFailed(true);
      }}
    />
  );
};

export const UnifiedItemFinder: React.FC<UnifiedItemFinderProps> = ({
  scope = 'all',
  files,
  allFiles,
  mediaItems,
  allMediaItems,
  dataFiles,
  allDataFiles,
  layoutFiles = [],
  configRaw = '',
  configPath = 'hugo.toml',
  activeSidebarItem,
  currentBranch,
  isDark = false,
  onSelectFile,
  onCreateFile,
  onDeleteFile,
  onDuplicateFile,
  onMediaUpload,
  onDeleteMedia,
  onResolveMediaUrl,
  onSelectDataFile,
  onSaveDataFile,
  onDeleteDataFile,
  onSaveLayoutFile,
  onDeleteLayoutFile,
  onSaveConfig,
  onCreateFolder,
  onRenameEntry,
  onRenameFolder,
  onDeleteFolder,
  onRefresh,
  schema,
  titleOverride,
  pathPrefixOverride,
  iconOverride
}) => {
  const { message } = App.useApp();
  const { token } = theme.useToken();

  const defaultMediaPath = normPath(schema?.config.mediaPath || 'static/images');
  const defaultContentPath = normPath(schema?.config.contentPath || 'content');
  const defaultDataPath = normPath(schema?.config.dataPath || 'data');
  const normalizedPrefix = normPath(pathPrefixOverride || '');
  const hiddenFilterCount = useMemo(
    () => countHiddenFilters(activeSidebarItem),
    [activeSidebarItem]
  );

  // Bypass schema root folder & hidden filters to guarantee access to ALL files
  const [showAllFiles, setShowAllFiles] = useState(false);

  const effectiveBasePath = useMemo(() => {
    if (showAllFiles) return '';
    if (normalizedPrefix) return normalizedPrefix;
    if (scope === 'pages') return defaultContentPath;
    if (scope === 'media') return defaultMediaPath;
    if (scope === 'data') return defaultDataPath;
    return '';
  }, [showAllFiles, normalizedPrefix, scope, defaultContentPath, defaultMediaPath, defaultDataPath]);

  const [viewMode, setViewMode] = useState<FinderViewMode>('list');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchIsRegex, setSearchIsRegex] = useState(false);
  const [currentPath, setCurrentPath] = useState<string>(effectiveBasePath);
  const [filterRules, setFilterRules] = useState<FrontmatterFilterRule[]>([]);
  const [filterPopoverOpen, setFilterPopoverOpen] = useState(false);

  // Draft new filter row state
  const [draftExclude, setDraftExclude] = useState(false);
  const [draftField, setDraftField] = useState('draft');
  const [draftOp, setDraftOp] = useState<FrontmatterFilterOperator>('equals');
  const [draftValue, setDraftValue] = useState('true');

  // Modals
  const [newFileModalOpen, setNewFileModalOpen] = useState(false);
  const [newFolderModalOpen, setNewFolderModalOpen] = useState(false);
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [inspectMediaItem, setInspectMediaItem] = useState<HugoMediaItem | null>(null);
  const [inspectZoom, setInspectZoom] = useState(1);
  const [uploadPendingFile, setUploadPendingFile] = useState<{ name: string; base64: string } | null>(null);
  const [uploadCommitMsg, setUploadCommitMsg] = useState('assets: upload new image asset');
  const [isUploading, setIsUploading] = useState(false);

  // Rename / Move modal
  const [renameTarget, setRenameTarget] = useState<{
    kind: 'file' | 'folder';
    itemKind?: 'page' | 'media' | 'data' | 'layout' | 'config';
    path: string;
    name: string;
    mode: 'rename' | 'move';
  } | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [renaming, setRenaming] = useState(false);

  // Inline raw modal for layout / config / data files
  const [rawModalItem, setRawModalItem] = useState<UnifiedFinderItem | null>(null);
  const [rawModalText, setRawModalText] = useState('');
  const [savingRawModal, setSavingRawModal] = useState(false);

  const [newFileForm] = Form.useForm();
  const [newFolderForm] = Form.useForm();

  useEffect(() => {
    setShowAllFiles(false);
    setCurrentPath(
      normalizedPrefix ||
        (scope === 'pages'
          ? defaultContentPath
          : scope === 'media'
          ? defaultMediaPath
          : scope === 'data'
          ? defaultDataPath
          : '')
    );
    setSearchQuery('');
    setFilterRules([]);
  }, [scope, normalizedPrefix, titleOverride, defaultContentPath, defaultMediaPath, defaultDataPath]);

  const handleToggleShowAll = (next: boolean) => {
    setShowAllFiles(next);
    if (next) {
      setCurrentPath('');
    } else {
      setCurrentPath(
        normalizedPrefix ||
          (scope === 'pages'
            ? defaultContentPath
            : scope === 'media'
            ? defaultMediaPath
            : scope === 'data'
            ? defaultDataPath
            : '')
      );
    }
  };

  // Source lists respecting Show All Files toggle
  const sourceFiles = showAllFiles ? allFiles || files : files;
  const sourceMedia = showAllFiles ? allMediaItems || mediaItems : mediaItems;
  const sourceData = showAllFiles ? allDataFiles || dataFiles : dataFiles;
  const sourceLayouts = showAllFiles ? layoutFiles : [];

  // All virtual directories for Move modal dropdown
  const allDirectories = useMemo(() => {
    const dirSet = new Set<string>(['']);
    const pushParents = (p: string) => {
      const parts = normPath(p).split('/');
      parts.pop();
      let acc = '';
      for (const seg of parts) {
        acc = acc ? `${acc}/${seg}` : seg;
        dirSet.add(acc);
      }
    };
    if (defaultContentPath) dirSet.add(defaultContentPath);
    if (defaultMediaPath) dirSet.add(defaultMediaPath);
    if (defaultDataPath) dirSet.add(defaultDataPath);
    (allFiles || files).forEach((f) => pushParents(f.path));
    (allMediaItems || mediaItems).forEach((m) => pushParents(m.path));
    (allDataFiles || dataFiles).forEach((d) => pushParents(d.path));
    layoutFiles.forEach((l) => pushParents(l.path));
    return Array.from(dirSet).sort((a, b) => a.localeCompare(b));
  }, [allFiles, files, allMediaItems, mediaItems, allDataFiles, dataFiles, layoutFiles, defaultContentPath, defaultMediaPath, defaultDataPath]);

  // All frontmatter fields discovered across pages for filtering
  const availableFilterFields = useMemo(() => {
    const fmKeys = new Set<string>([
      'draft',
      'date',
      'created',
      'lastmod',
      'title',
      'author',
      'tags',
      'categories',
      'layout',
      'type',
      'slug',
      'weight',
      'description'
    ]);
    (allFiles || files).forEach((f) => {
      if (f.frontmatter && typeof f.frontmatter === 'object') {
        Object.keys(f.frontmatter).forEach((k) => fmKeys.add(k));
      }
    });
    const metaFields = ['path', 'name', 'kind', 'extension', 'size'];
    return [
      {
        label: 'Frontmatter',
        options: Array.from(fmKeys)
          .sort()
          .map((k) => ({ label: k, value: k }))
      },
      {
        label: 'File info',
        options: metaFields.map((k) => ({ label: k, value: k }))
      }
    ];
  }, [allFiles, files]);

  // Transform items into unified list
  const allUnifiedItems = useMemo<UnifiedFinderItem[]>(() => {
    const items: UnifiedFinderItem[] = [];
    const includePages = showAllFiles || scope === 'all' || scope === 'pages';
    const includeMedia = showAllFiles || scope === 'all' || scope === 'media';
    const includeData = showAllFiles || scope === 'all' || scope === 'data';

    if (includePages) {
      sourceFiles.forEach((f) => {
        const clean = normPath(f.path);
        const name = clean.split('/').pop() || clean;
        items.push({
          id: `page:${clean}`,
          name,
          path: clean,
          parentDir: getParentDir(clean),
          kind: 'page',
          size: f.size,
          lastModified: f.lastModified,
          pageItem: f,
          rawContent: f.raw,
          title: f.frontmatter?.title || name,
          extension: name.split('.').pop()?.toLowerCase() || 'md',
          tags: Array.isArray(f.frontmatter?.tags) ? f.frontmatter.tags.map(String) : [],
          isDraft: Boolean(f.frontmatter?.draft),
          date: formatShortDate(f.frontmatter?.date || f.lastModified),
          frontmatter: f.frontmatter || {}
        });
      });
    }

    if (includeMedia) {
      sourceMedia.forEach((m) => {
        const clean = normPath(m.path);
        const name = clean.split('/').pop() || clean;
        items.push({
          id: `media:${clean}`,
          name,
          path: clean,
          parentDir: getParentDir(clean),
          kind: 'media',
          size: m.size,
          mediaItem: m,
          title: m.name,
          previewUrl: m.url,
          extension: name.split('.').pop()?.toLowerCase() || 'img'
        });
      });
    }

    if (includeData) {
      sourceData.forEach((d) => {
        const clean = normPath(d.path);
        const name = clean.split('/').pop() || clean;
        items.push({
          id: `data:${clean}`,
          name,
          path: clean,
          parentDir: getParentDir(clean),
          kind: 'data',
          size: d.size,
          lastModified: d.lastModified,
          dataItem: d,
          rawContent: d.raw,
          title: d.name,
          extension: d.format,
          date: formatShortDate(d.lastModified)
        });
      });
    }

    if (showAllFiles) {
      sourceLayouts.forEach((l) => {
        const clean = normPath(l.path);
        const name = clean.split('/').pop() || clean;
        items.push({
          id: `layout:${clean}`,
          name,
          path: clean,
          parentDir: getParentDir(clean),
          kind: 'layout',
          size: l.size,
          layoutItem: l,
          rawContent: l.raw,
          title: l.schema?.label || name,
          extension: name.split('.').pop()?.toLowerCase() || 'html'
        });
      });
      if (configPath) {
        const clean = normPath(configPath);
        const name = clean.split('/').pop() || clean;
        if (!items.some((i) => i.path.toLowerCase() === clean.toLowerCase())) {
          items.push({
            id: `config:${clean}`,
            name,
            path: clean,
            parentDir: getParentDir(clean),
            kind: 'config',
            size: configRaw.length,
            rawContent: configRaw,
            title: name,
            extension: name.split('.').pop()?.toLowerCase() || 'toml'
          });
        }
      }
    }

    return items;
  }, [showAllFiles, scope, sourceFiles, sourceMedia, sourceData, sourceLayouts, configPath, configRaw]);

  const searchRegexValid = useMemo(
    () => !searchIsRegex || isValidRegexPattern(searchQuery),
    [searchIsRegex, searchQuery]
  );

  // Apply search (plain or regex) + frontmatter multi-filters
  const filteredItems = useMemo(() => {
    const q = searchQuery.trim();
    const compiledSearch = q && searchIsRegex ? compileSafeRegex(q, 'i') : null;

    return allUnifiedItems.filter((item) => {
      if (q) {
        if (searchIsRegex) {
          if (compiledSearch) {
            const hay = `${item.path} ${item.title || ''} ${(item.tags || []).join(' ')}`;
            if (!compiledSearch.test(hay)) return false;
          }
        } else {
          const lower = q.toLowerCase();
          const match =
            item.name.toLowerCase().includes(lower) ||
            item.path.toLowerCase().includes(lower) ||
            (item.title || '').toLowerCase().includes(lower) ||
            (item.tags || []).some((t) => t.toLowerCase().includes(lower));
          if (!match) return false;
        }
      }

      if (filterRules.length > 0) {
        if (!filterRules.every((rule) => matchesSingleFilterRule(item, rule))) {
          return false;
        }
      }

      return true;
    });
  }, [allUnifiedItems, searchQuery, searchIsRegex, filterRules]);

  const isFlatMode = Boolean(searchQuery.trim() || filterRules.length > 0);

  // Combined list with folders RIGHT NEXT TO files!
  const entriesInView = useMemo<UnifiedFinderItem[]>(() => {
    if (isFlatMode) {
      return [...filteredItems].sort((a, b) => a.path.localeCompare(b.path));
    }

    const folderCounts = new Map<string, number>();
    const directFiles: UnifiedFinderItem[] = [];
    const cur = normPath(currentPath);

    for (const item of filteredItems) {
      const parent = normPath(item.parentDir);
      if (parent === cur) {
        directFiles.push(item);
        continue;
      }
      if (!cur) {
        if (parent) {
          const top = parent.split('/')[0];
          folderCounts.set(top, (folderCounts.get(top) || 0) + 1);
        }
      } else if (parent.startsWith(`${cur}/`)) {
        const rest = parent.slice(cur.length + 1);
        const nextSeg = rest.split('/')[0];
        if (nextSeg) {
          const full = `${cur}/${nextSeg}`;
          folderCounts.set(full, (folderCounts.get(full) || 0) + 1);
        }
      }
    }

    const folderEntries: UnifiedFinderItem[] = Array.from(folderCounts.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([fullPath, count]) => ({
        id: `folder:${fullPath}`,
        name: fullPath.split('/').pop() || fullPath,
        path: fullPath,
        parentDir: cur,
        kind: 'folder',
        folderCount: count,
        title: fullPath.split('/').pop() || fullPath
      }));

    directFiles.sort((a, b) => a.name.localeCompare(b.name));
    return [...folderEntries, ...directFiles];
  }, [filteredItems, isFlatMode, currentPath]);

  const breadcrumbs = useMemo(() => {
    if (!effectiveBasePath) {
      const list: { label: string; path: string }[] = [{ label: 'Root', path: '' }];
      if (!currentPath) return list;
      let acc = '';
      normPath(currentPath)
        .split('/')
        .filter(Boolean)
        .forEach((seg) => {
          acc = acc ? `${acc}/${seg}` : seg;
          list.push({ label: seg, path: acc });
        });
      return list;
    }

    const base = normPath(effectiveBasePath);
    const list: { label: string; path: string }[] = [{ label: base, path: base }];
    const cur = normPath(currentPath);
    if (cur && cur.startsWith(`${base}/`)) {
      let acc = base;
      cur
        .slice(base.length + 1)
        .split('/')
        .filter(Boolean)
        .forEach((seg) => {
          acc = `${acc}/${seg}`;
          list.push({ label: seg, path: acc });
        });
    }
    return list;
  }, [currentPath, effectiveBasePath]);

  const canGoUp = normPath(currentPath) !== normPath(effectiveBasePath) && Boolean(currentPath);

  const handleGoUp = () => {
    if (!canGoUp) return;
    const parent = getParentDir(currentPath);
    const base = normPath(effectiveBasePath);
    setCurrentPath(base && !parent.startsWith(base) ? base : parent);
  };

  // Actions
  const openGui = (item: UnifiedFinderItem) => {
    if (item.kind === 'folder') {
      setCurrentPath(item.path);
    } else if (item.kind === 'page' && item.pageItem) {
      onSelectFile(item.pageItem, 'visual');
    } else if (item.kind === 'media' && item.mediaItem) {
      setInspectZoom(1);
      setInspectMediaItem(item.mediaItem);
    } else if (item.kind === 'data' && item.dataItem && onSelectDataFile) {
      onSelectDataFile(item.dataItem, 'visual');
    } else if (item.kind === 'layout' || item.kind === 'config') {
      setRawModalItem(item);
      setRawModalText(item.rawContent || '');
    }
  };

  const openRaw = (item: UnifiedFinderItem) => {
    if (item.kind === 'page' && item.pageItem) {
      onSelectFile(item.pageItem, 'raw');
    } else if (item.kind === 'data' && item.dataItem && onSelectDataFile) {
      onSelectDataFile(item.dataItem, 'raw');
    } else if (item.rawContent !== undefined) {
      setRawModalItem(item);
      setRawModalText(item.rawContent);
    }
  };

  const handleDownload = async (item: UnifiedFinderItem) => {
    if (item.kind === 'media' && item.mediaItem) {
      await downloadMediaAsset(item.name, item.mediaItem.url);
      message.success(`Downloaded ${item.name}`);
      return;
    }
    const content = item.rawContent ?? item.pageItem?.raw ?? item.dataItem?.raw ?? '';
    const mime =
      item.extension === 'json'
        ? 'application/json'
        : item.extension === 'md'
        ? 'text/markdown'
        : item.extension === 'html'
        ? 'text/html'
        : 'text/plain;charset=utf-8';
    downloadTextFile(item.name, content, mime);
    message.success(`Downloaded ${item.name}`);
  };

  const handleDelete = async (item: UnifiedFinderItem) => {
    try {
      if (item.kind === 'folder' && onDeleteFolder) {
        await onDeleteFolder(item.path);
      } else if (item.kind === 'page' && item.pageItem) {
        await onDeleteFile(item.pageItem);
      } else if (item.kind === 'media' && item.mediaItem && onDeleteMedia) {
        await onDeleteMedia(item.mediaItem);
      } else if (item.kind === 'data' && item.dataItem && onDeleteDataFile) {
        await onDeleteDataFile(item.path, item.dataItem.sha, `delete(data): remove ${item.path}`);
      } else if (item.kind === 'layout' && onDeleteLayoutFile) {
        await onDeleteLayoutFile(item.path);
      }
    } catch (err: any) {
      message.error(`Delete failed: ${err?.message || 'Unknown error'}`);
    }
  };

  const openRenameModal = (item: UnifiedFinderItem, mode: 'rename' | 'move') => {
    if (item.kind === 'folder') {
      setRenameTarget({ kind: 'folder', path: item.path, name: item.name, mode });
      setRenameValue(mode === 'rename' ? item.name : getParentDir(item.path));
    } else if (item.kind !== 'config') {
      setRenameTarget({
        kind: 'file',
        itemKind: item.kind as any,
        path: item.path,
        name: item.name,
        mode
      });
      setRenameValue(mode === 'rename' ? item.name : item.parentDir);
    }
  };

  const handleConfirmRenameOrMove = async () => {
    if (!renameTarget) return;
    const raw = renameValue.trim();
    if (renameTarget.mode === 'rename' && !raw) {
      message.warning('Enter a new name.');
      return;
    }

    setRenaming(true);
    try {
      if (renameTarget.kind === 'folder') {
        const cleanVal = normPath(raw).replace(/^\/+|\/+$/g, '');
        const newPrefix =
          renameTarget.mode === 'rename'
            ? [getParentDir(renameTarget.path), cleanVal].filter(Boolean).join('/')
            : [cleanVal, renameTarget.name].filter(Boolean).join('/');
        if (!newPrefix || newPrefix === renameTarget.path) {
          setRenameTarget(null);
          return;
        }
        if (onRenameFolder) {
          await onRenameFolder(renameTarget.path, newPrefix);
          if (currentPath === renameTarget.path || currentPath.startsWith(`${renameTarget.path}/`)) {
            setCurrentPath(currentPath.replace(renameTarget.path, newPrefix));
          }
          message.success(
            renameTarget.mode === 'rename'
              ? `Renamed folder to ${newPrefix}`
              : `Moved folder to ${newPrefix}`
          );
        }
      } else if (renameTarget.itemKind && onRenameEntry) {
        const newPath =
          renameTarget.mode === 'rename'
            ? [getParentDir(renameTarget.path), raw.replace(/^\/+/, '')].filter(Boolean).join('/')
            : [normPath(raw), renameTarget.name].filter(Boolean).join('/');
        if (!newPath || newPath === renameTarget.path) {
          setRenameTarget(null);
          return;
        }
        await onRenameEntry(renameTarget.path, newPath, renameTarget.itemKind);
        message.success(
          renameTarget.mode === 'rename' ? `Renamed to ${newPath}` : `Moved to ${newPath}`
        );
      }
      setRenameTarget(null);
    } catch (err: any) {
      message.error(`Action failed: ${err?.message || 'Unknown error'}`);
    } finally {
      setRenaming(false);
    }
  };

  const handleSaveRawModal = async () => {
    if (!rawModalItem) return;
    setSavingRawModal(true);
    try {
      if (rawModalItem.kind === 'layout' && onSaveLayoutFile) {
        await onSaveLayoutFile(rawModalItem.path, rawModalText, `chore: update ${rawModalItem.path}`);
      } else if (rawModalItem.kind === 'config' && onSaveConfig) {
        await onSaveConfig(rawModalItem.path, rawModalText, `chore: update ${rawModalItem.path}`);
      } else if (rawModalItem.kind === 'data' && onSaveDataFile) {
        await onSaveDataFile(
          rawModalItem.path,
          rawModalText,
          `chore: update ${rawModalItem.path}`,
          false,
          rawModalItem.dataItem?.sha
        );
      }
      message.success(`Saved ${rawModalItem.path}`);
      setRawModalItem(null);
    } catch (err: any) {
      message.error(`Save failed: ${err?.message || 'Unknown error'}`);
    } finally {
      setSavingRawModal(false);
    }
  };

  const handleAddFilterRule = () => {
    if (!draftField.trim()) return;
    if (draftOp !== 'exists' && draftOp === 'regex' && !isValidRegexPattern(draftValue)) {
      message.warning('Invalid regex pattern.');
      return;
    }
    const rule: FrontmatterFilterRule = {
      id: `flt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      field: draftField.trim(),
      operator: draftOp,
      value: draftOp === 'exists' ? '' : draftValue,
      exclude: draftExclude
    };
    setFilterRules((prev) => [...prev, rule]);
    setFilterPopoverOpen(false);
  };

  const templateOptions = useMemo(() => {
    return (schema?.templates || []).map((t) => ({
      value: t.id,
      label: `${t.label || t.name} (${t.fields.length} field${t.fields.length === 1 ? '' : 's'})`
    }));
  }, [schema?.templates]);

  const handleCreateNewFileSubmit = async (values: any) => {
    try {
      const fileType = values.fileType;
      const rawName = String(values.fileName || '').trim();
      const folder = normPath(
        values.targetFolder ||
          currentPath ||
          (fileType === 'data'
            ? defaultDataPath
            : fileType === 'asset'
            ? defaultMediaPath
            : `${defaultContentPath}/posts`)
      );

      if (fileType === 'page' || fileType === 'post') {
        const cleanName = rawName.endsWith('.md') ? rawName : `${rawName}.md`;
        const fullPath = folder ? `${folder}/${cleanName}` : cleanName;
        const tpl = (schema?.templates || []).find((t) => t.id === values.templateSchemaId);
        await onCreateFile(fullPath, fileType, values.title || rawName.replace(/\.md$/, ''), tpl);
        message.success(`Created ${fullPath}`);
      } else if (fileType === 'data') {
        const format = values.dataFormat || 'yaml';
        const cleanName = rawName.includes('.') ? rawName : `${rawName}.${format}`;
        const fullPath = folder ? `${folder}/${cleanName}` : cleanName;
        const initialData = format === 'json' ? '[]\n' : '# Data collection\n';
        if (onSaveDataFile) {
          await onSaveDataFile(fullPath, initialData, `feat(data): create ${fullPath}`, true);
          message.success(`Created ${fullPath}`);
        }
      } else {
        const fullPath = folder ? `${folder}/${rawName}` : rawName;
        await onCreateFile(fullPath, 'other', rawName);
        message.success(`Created ${fullPath}`);
      }

      setNewFileModalOpen(false);
      newFileForm.resetFields();
    } catch (err: any) {
      message.error(`Failed to create file: ${err?.message || 'Unknown error'}`);
    }
  };

  const handleCreateFolderSubmit = async (values: any) => {
    try {
      const folderName = String(values.folderName || '')
        .trim()
        .replace(/[^a-zA-Z0-9._-]/g, '-')
        .toLowerCase();
      const parent = normPath(values.parentFolder || currentPath || defaultContentPath);
      const fullFolderPath = parent ? `${parent}/${folderName}` : folderName;
      if (onCreateFolder) {
        await onCreateFolder(fullFolderPath);
      } else if (fullFolderPath.startsWith('content')) {
        await onCreateFile(`${fullFolderPath}/_index.md`, 'page', folderName.replace(/-/g, ' '));
      }
      setNewFolderModalOpen(false);
      newFolderForm.resetFields();
      setCurrentPath(fullFolderPath);
      message.success(`Created folder ${fullFolderPath}`);
    } catch (err: any) {
      message.error(`Failed to create folder: ${err?.message || 'Unknown error'}`);
    }
  };

  const handleMediaFileChange = (info: any) => {
    const file = info.file.originFileObj || info.file;
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      setUploadPendingFile({ name: file.name, base64: e.target?.result as string });
      setUploadCommitMsg(`assets: upload ${file.name}`);
    };
    reader.readAsDataURL(file);
  };

  const handleConfirmMediaUpload = async () => {
    if (!uploadPendingFile) return;
    setIsUploading(true);
    try {
      const targetDir =
        currentPath && (currentPath.startsWith('static') || currentPath.startsWith('assets'))
          ? currentPath
          : defaultMediaPath;
      const cleanName = uploadPendingFile.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const cleanPath = `${normPath(targetDir)}/${cleanName}`;
      await onMediaUpload(cleanPath, uploadPendingFile.base64, uploadCommitMsg);
      setUploadModalOpen(false);
      setUploadPendingFile(null);
      message.success(`Uploaded ${cleanPath}`);
    } catch (err: any) {
      message.error(`Upload failed: ${err?.message || 'Unknown error'}`);
    } finally {
      setIsUploading(false);
    }
  };

  const buildMenuItems = (item: UnifiedFinderItem): MenuProps['items'] => {
    if (item.kind === 'folder') {
      return [
        {
          key: 'open',
          icon: <FolderOpenOutlined />,
          label: 'Open folder',
          onClick: () => setCurrentPath(item.path)
        },
        ...(onRenameFolder
          ? [
              {
                key: 'rename',
                icon: <EditOutlined />,
                label: 'Rename folder',
                onClick: () => openRenameModal(item, 'rename')
              },
              {
                key: 'move',
                icon: <DragOutlined />,
                label: 'Move folder',
                onClick: () => openRenameModal(item, 'move')
              }
            ]
          : []),
        ...(onDeleteFolder
          ? [
              { type: 'divider' as const },
              {
                key: 'delete',
                danger: true,
                icon: <DeleteOutlined />,
                label: `Delete folder (${item.folderCount || 0})`,
                onClick: () => {
                  Modal.confirm({
                    title: `Delete folder "${item.name}"?`,
                    content: `This will stage deletion of ${item.folderCount || 0} item(s) inside ${item.path}/.`,
                    okText: 'Delete folder',
                    okButtonProps: { danger: true },
                    onOk: () => handleDelete(item)
                  });
                }
              }
            ]
          : [])
      ];
    }

    const canRename = item.kind !== 'config' && Boolean(onRenameEntry);
    const canDelete =
      (item.kind === 'page' && Boolean(item.pageItem)) ||
      (item.kind === 'media' && Boolean(onDeleteMedia)) ||
      (item.kind === 'data' && Boolean(onDeleteDataFile)) ||
      (item.kind === 'layout' && Boolean(onDeleteLayoutFile));

    const items: MenuProps['items'] = [
      {
        key: 'gui',
        icon: item.kind === 'media' ? <EyeOutlined /> : <EditOutlined />,
        label: item.kind === 'media' ? 'Preview image' : 'Open in GUI editor',
        onClick: () => openGui(item)
      }
    ];

    if (item.kind === 'page' || item.kind === 'data' || item.kind === 'layout' || item.kind === 'config') {
      items.push({
        key: 'raw',
        icon: <CodeOutlined />,
        label: 'Open in Raw editor',
        onClick: () => openRaw(item)
      });
    }

    if (item.kind === 'media') {
      items.push(
        {
          key: 'copy-sc',
          icon: <CodeOutlined />,
          label: 'Copy figure shortcode',
          onClick: () => {
            navigator.clipboard.writeText(
              `{{< figure src="/${item.path.replace(/^static\//, '')}" title="${item.title}" >}}`
            );
            message.success('Copied shortcode');
          }
        },
        {
          key: 'copy-url',
          icon: <LinkOutlined />,
          label: 'Copy relative path',
          onClick: () => {
            navigator.clipboard.writeText(`/${item.path.replace(/^static\//, '')}`);
            message.success('Copied path');
          }
        }
      );
    }

    if (item.kind === 'page' && onDuplicateFile && item.pageItem) {
      items.push({
        key: 'dup',
        icon: <CopyOutlined />,
        label: 'Duplicate',
        onClick: () => onDuplicateFile(item.pageItem!)
      });
    }

    items.push({
      key: 'download',
      icon: <DownloadOutlined />,
      label: 'Download',
      onClick: () => handleDownload(item)
    });

    if (canRename) {
      items.push(
        { type: 'divider' },
        {
          key: 'rename',
          icon: <EditOutlined />,
          label: 'Rename',
          onClick: () => openRenameModal(item, 'rename')
        },
        {
          key: 'move',
          icon: <DragOutlined />,
          label: 'Move to folder…',
          onClick: () => openRenameModal(item, 'move')
        }
      );
    }

    if (canDelete) {
      items.push(
        { type: 'divider' },
        {
          key: 'delete',
          danger: true,
          icon: <DeleteOutlined />,
          label: 'Delete',
          onClick: () => {
            Modal.confirm({
              title: `Delete "${item.name}"?`,
              okText: 'Delete',
              okButtonProps: { danger: true },
              onOk: () => handleDelete(item)
            });
          }
        }
      );
    }

    return items;
  };

  const renderItemIcon = (item: UnifiedFinderItem, size = 16) => {
    if (item.kind === 'folder') {
      return <FolderOutlined style={{ fontSize: size, color: '#f59e0b' }} />;
    }
    if (item.kind === 'media' && item.previewUrl) {
      return (
        <CompactMediaThumb
          src={item.previewUrl}
          alt={item.name}
          mediaItem={item.mediaItem}
          onResolveMediaUrl={onResolveMediaUrl}
          size={size === 16 ? 26 : 36}
        />
      );
    }
    if (item.kind === 'page') {
      return <FileMarkdownOutlined style={{ fontSize: size, color: token.colorPrimary }} />;
    }
    if (item.kind === 'data') {
      return <DatabaseOutlined style={{ fontSize: size, color: '#d97706' }} />;
    }
    if (item.kind === 'layout') {
      return <CodeOutlined style={{ fontSize: size, color: '#06b6d4' }} />;
    }
    if (item.kind === 'config') {
      return <FileTextOutlined style={{ fontSize: size, color: '#8b5cf6' }} />;
    }
    return <FileTextOutlined style={{ fontSize: size, color: token.colorTextSecondary }} />;
  };

  const filterPopoverContent = (
    <div style={{ width: 310 }} className="space-y-2.5 p-0.5">
      <Flex justify="space-between" align="center">
        <Text strong style={{ fontSize: 12 }}>
          Add frontmatter / file filter
        </Text>
        <Segmented
          size="small"
          value={draftExclude ? 'exclude' : 'include'}
          onChange={(v) => setDraftExclude(v === 'exclude')}
          options={[
            { label: 'Include', value: 'include' },
            { label: 'Exclude', value: 'exclude' }
          ]}
        />
      </Flex>

      <Select
        size="small"
        showSearch
        className="w-full"
        value={draftField}
        onChange={(val) => {
          setDraftField(val);
          if (val === 'draft') {
            setDraftOp('equals');
            setDraftValue('true');
          } else if (val === 'date' || val === 'created' || val === 'lastmod') {
            setDraftOp('after');
            setDraftValue('2025-01-01');
          }
        }}
        options={availableFilterFields}
        placeholder="Field name"
      />

      <Select
        size="small"
        className="w-full"
        value={draftOp}
        onChange={(val) => setDraftOp(val)}
        options={OPERATOR_OPTIONS}
      />

      {draftOp !== 'exists' && (
        draftField === 'draft' && draftOp === 'equals' ? (
          <Select
            size="small"
            className="w-full"
            value={draftValue}
            onChange={setDraftValue}
            options={[
              { label: 'true (Drafts)', value: 'true' },
              { label: 'false (Published)', value: 'false' }
            ]}
          />
        ) : (
          <Input
            size="small"
            value={draftValue}
            status={draftOp === 'regex' && draftValue && !isValidRegexPattern(draftValue) ? 'error' : undefined}
            onChange={(e) => setDraftValue(e.target.value)}
            placeholder={
              draftOp === 'regex'
                ? 'e.g. ^release|2026'
                : draftOp === 'before' || draftOp === 'after'
                ? 'YYYY-MM-DD'
                : 'Value'
            }
            onPressEnter={handleAddFilterRule}
          />
        )
      )}

      <Flex justify="end" gap={6}>
        <Button size="small" onClick={() => setFilterPopoverOpen(false)}>
          Cancel
        </Button>
        <Button size="small" type="primary" icon={<PlusOutlined />} onClick={handleAddFilterRule}>
          Add filter
        </Button>
      </Flex>
    </div>
  );

  return (
    <div id="unified-item-finder" className="space-y-2.5">
      {/* Sleek Compact Toolbar */}
      <div
        className={`rounded-lg border px-3 py-2.5 transition-colors ${
          isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
        }`}
      >
        <Flex justify="space-between" align="center" gap={8} wrap>
          <Space size={8} wrap className="min-w-0">
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold">
              {iconOverride || <FolderOutlined />}
              <span>{showAllFiles ? 'All Files' : titleOverride || scope}</span>
            </span>
            <Text type="secondary" className="tabular-nums text-[11px] font-mono">
              {entriesInView.length} shown
            </Text>

            {/* Show All Files bypass toggle (unseen CMS schema filters never lock files away) */}
            {(hiddenFilterCount > 0 || normalizedPrefix) && (
              <Tooltip
                title={
                  showAllFiles
                    ? 'Showing all files across the entire site (schema root & hidden filters bypassed)'
                    : `Schema root: /${normalizedPrefix || ''}${
                        hiddenFilterCount > 0 ? ` · ${hiddenFilterCount} hidden filter(s) active` : ''
                      }. Click to browse all files.`
                }
              >
                <Button
                  size="small"
                  type={showAllFiles ? 'primary' : 'default'}
                  ghost={showAllFiles}
                  icon={<GlobalOutlined />}
                  onClick={() => handleToggleShowAll(!showAllFiles)}
                  className="text-[11px]"
                >
                  {showAllFiles ? 'All files' : hiddenFilterCount > 0 ? `All (${hiddenFilterCount} hidden)` : 'All files'}
                </Button>
              </Tooltip>
            )}
          </Space>

          <Space size={6} wrap>
            <Button
              size="small"
              type="primary"
              icon={<FileAddOutlined />}
              onClick={() => {
                newFileForm.setFieldsValue({
                  fileType: scope === 'media' ? 'asset' : scope === 'data' ? 'data' : 'post',
                  targetFolder: currentPath || (scope === 'data' ? defaultDataPath : scope === 'media' ? defaultMediaPath : `${defaultContentPath}/posts`),
                  dataFormat: 'yaml',
                  templateSchemaId: undefined
                });
                setNewFileModalOpen(true);
              }}
            >
              New
            </Button>
            <Button
              size="small"
              icon={<FolderAddOutlined />}
              onClick={() => {
                newFolderForm.setFieldsValue({ parentFolder: currentPath || defaultContentPath });
                setNewFolderModalOpen(true);
              }}
            >
              Folder
            </Button>
            <Tooltip title="Upload media">
              <Button size="small" icon={<CloudUploadOutlined />} onClick={() => setUploadModalOpen(true)} />
            </Tooltip>
            <Segmented
              size="small"
              value={viewMode}
              onChange={(v) => setViewMode(v as FinderViewMode)}
              options={[
                { value: 'list', icon: <BarsOutlined /> },
                { value: 'grid', icon: <AppstoreOutlined /> }
              ]}
            />
            {onRefresh && (
              <Tooltip title="Refresh">
                <Button size="small" icon={<ReloadOutlined />} onClick={onRefresh} />
              </Tooltip>
            )}
          </Space>
        </Flex>

        {/* Secondary Compact Bar: Breadcrumbs + Regex Search + Multi-Filter */}
        <Flex
          justify="space-between"
          align="center"
          gap={8}
          wrap
          className="mt-2 pt-2 border-t border-slate-100 dark:border-slate-800"
        >
          <div className="flex items-center gap-1 min-w-0 overflow-x-auto text-xs">
            {canGoUp && (
              <Button size="small" type="text" icon={<ArrowLeftOutlined />} onClick={handleGoUp} />
            )}
            <Breadcrumb
              items={breadcrumbs.map((b, idx) => ({
                title: (
                  <span
                    onClick={() => setCurrentPath(b.path)}
                    className={`cursor-pointer hover:text-blue-500 font-mono text-[11px] inline-flex items-center gap-1 ${
                      idx === breadcrumbs.length - 1 ? 'font-semibold' : 'text-slate-500'
                    }`}
                  >
                    {idx === 0 ? <HomeOutlined /> : null}
                    {b.label}
                  </span>
                )
              }))}
            />
          </div>

          <Space size={6} wrap className="w-full sm:w-auto justify-end">
            <Input
              size="small"
              allowClear
              prefix={<SearchOutlined className="text-slate-400" />}
              suffix={
                <Tooltip title={searchIsRegex ? 'Regex mode ON (click to disable)' : 'Enable Regex search'}>
                  <button
                    type="button"
                    onClick={() => setSearchIsRegex((v) => !v)}
                    className={`px-1 rounded text-[10px] font-mono border-0 cursor-pointer ${
                      searchIsRegex
                        ? 'bg-blue-500 text-white'
                        : 'bg-transparent text-slate-400 hover:text-slate-600'
                    }`}
                  >
                    .*
                  </button>
                </Tooltip>
              }
              status={!searchRegexValid ? 'error' : undefined}
              placeholder={searchIsRegex ? 'Regex e.g. ^content/.*\\.md$' : 'Filter name, path, tag…'}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full sm:w-56"
            />

            <Popover
              trigger="click"
              placement="bottomRight"
              open={filterPopoverOpen}
              onOpenChange={setFilterPopoverOpen}
              content={filterPopoverContent}
            >
              <Badge count={filterRules.length} size="small">
                <Button size="small" icon={<FilterOutlined />}>
                  Filter
                </Button>
              </Badge>
            </Popover>
          </Space>
        </Flex>

        {/* Active Filter Chips */}
        {filterRules.length > 0 && (
          <Flex gap={6} wrap align="center" className="mt-2 pt-1.5 border-t border-slate-100 dark:border-slate-800/70">
            {filterRules.map((rule) => (
              <Tag
                key={rule.id}
                closable
                color={rule.exclude ? 'red' : 'blue'}
                onClose={() => setFilterRules((prev) => prev.filter((r) => r.id !== rule.id))}
                className="m-0 font-mono text-[11px]"
              >
                {rule.exclude ? 'EXCLUDE ' : 'INCLUDE '}
                {rule.field} {rule.operator}
                {rule.operator !== 'exists' ? ` "${rule.value}"` : ''}
              </Tag>
            ))}
            <Button size="small" type="link" onClick={() => setFilterRules([])} className="p-0 h-auto text-[11px]">
              Clear all
            </Button>
          </Flex>
        )}
      </div>

      {/* File Browser Surface (Folders inline next to files!) */}
      {entriesInView.length === 0 ? (
        <div
          className={`py-10 px-4 text-center rounded-lg border border-dashed ${
            isDark ? 'border-slate-800 bg-slate-900/40' : 'border-slate-200 bg-white'
          }`}
        >
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description={
              <Text type="secondary" className="text-xs">
                {isFlatMode ? 'No items match your search or filters.' : 'This folder is empty.'}
              </Text>
            }
          />
        </div>
      ) : viewMode === 'list' ? (
        <div
          className={`rounded-lg border overflow-hidden ${
            isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
          }`}
        >
          {/* Compact Header Row */}
          <div className="hidden md:grid grid-cols-12 gap-2 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/80">
            <div className="col-span-5">Name</div>
            <div className="col-span-2">Status / Type</div>
            <div className="col-span-2">Date</div>
            <div className="col-span-1 text-right">Size</div>
            <div className="col-span-2 text-right">Actions</div>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {entriesInView.map((item) => {
              const isFolder = item.kind === 'folder';
              return (
                <div
                  key={item.id}
                  onClick={() => openGui(item)}
                  className={`grid grid-cols-12 gap-2 items-center px-3 py-1.5 cursor-pointer transition-colors group ${
                    isDark ? 'hover:bg-slate-800/70' : 'hover:bg-slate-50'
                  }`}
                >
                  {/* Name & Path */}
                  <div className="col-span-8 md:col-span-5 flex items-center gap-2.5 min-w-0">
                    {renderItemIcon(item, 16)}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className={`text-xs truncate ${
                            isFolder ? 'font-semibold' : 'font-medium'
                          }`}
                          title={item.title || item.name}
                        >
                          {item.name}
                        </span>
                        {item.kind === 'page' && item.title && item.title !== item.name && (
                          <span className="text-[11px] text-slate-400 truncate hidden lg:inline">
                            {item.title}
                          </span>
                        )}
                      </div>
                      {isFlatMode && (
                        <div className="text-[10px] font-mono text-slate-400 truncate">
                          {item.path}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Status / Type */}
                  <div className="hidden md:flex col-span-2 items-center gap-1 min-w-0">
                    {isFolder ? (
                      <Text type="secondary" className="text-[11px] tabular-nums">
                        {item.folderCount} item{item.folderCount === 1 ? '' : 's'}
                      </Text>
                    ) : item.kind === 'page' ? (
                      <Tag
                        variant="filled"
                        color={item.isDraft ? 'warning' : 'success'}
                        className="m-0 text-[10px] leading-4 px-1.5"
                      >
                        {item.isDraft ? 'Draft' : 'Published'}
                      </Tag>
                    ) : (
                      <Tag variant="filled" className="m-0 text-[10px] uppercase leading-4 px-1.5 font-mono">
                        {item.extension || item.kind}
                      </Tag>
                    )}
                    {item.tags && item.tags.length > 0 && (
                      <span className="text-[10px] text-slate-400 truncate">
                        #{item.tags[0]}
                      </span>
                    )}
                  </div>

                  {/* Date */}
                  <div className="hidden md:block col-span-2 text-[11px] font-mono text-slate-400 tabular-nums">
                    {item.date || '—'}
                  </div>

                  {/* Size */}
                  <div className="hidden md:block col-span-1 text-right text-[11px] font-mono text-slate-400 tabular-nums">
                    {isFolder ? '—' : formatBytes(item.size)}
                  </div>

                  {/* Actions */}
                  <div
                    className="col-span-4 md:col-span-2 flex items-center justify-end gap-0.5"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {!isFolder && (item.kind === 'page' || item.kind === 'data' || item.kind === 'layout') && (
                      <Tooltip title="Open in Raw editor">
                        <Button
                          size="small"
                          type="text"
                          icon={<CodeOutlined />}
                          onClick={() => openRaw(item)}
                          className="text-slate-400 hover:text-blue-500 h-6 w-6 min-w-0 p-0"
                        />
                      </Tooltip>
                    )}
                    {!isFolder && (
                      <Tooltip title="Download">
                        <Button
                          size="small"
                          type="text"
                          icon={<DownloadOutlined />}
                          onClick={() => handleDownload(item)}
                          className="text-slate-400 hover:text-blue-500 h-6 w-6 min-w-0 p-0 hidden sm:inline-flex"
                        />
                      </Tooltip>
                    )}
                    <Dropdown trigger={['click']} menu={{ items: buildMenuItems(item) }}>
                      <Button
                        size="small"
                        type="text"
                        icon={<MoreOutlined />}
                        className="text-slate-400 hover:text-slate-700 h-6 w-6 min-w-0 p-0"
                      />
                    </Dropdown>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* Compact Responsive Grid (NO big previews!) */
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2">
          {entriesInView.map((item) => {
            const isFolder = item.kind === 'folder';
            return (
              <div
                key={item.id}
                onClick={() => openGui(item)}
                className={`group rounded-lg border px-2.5 py-2 cursor-pointer transition-all flex flex-col gap-1.5 min-w-0 ${
                  isDark
                    ? 'bg-slate-900 border-slate-800 hover:border-blue-500/60'
                    : 'bg-white border-slate-200 hover:border-blue-400'
                }`}
              >
                <div className="flex items-start justify-between gap-1">
                  {renderItemIcon(item, 22)}
                  <div onClick={(e) => e.stopPropagation()}>
                    <Dropdown trigger={['click']} menu={{ items: buildMenuItems(item) }}>
                      <Button
                        size="small"
                        type="text"
                        icon={<MoreOutlined />}
                        className="h-5 w-5 min-w-0 p-0 text-slate-400"
                      />
                    </Dropdown>
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-medium truncate" title={item.name}>
                    {item.name}
                  </div>
                  <div className="flex items-center justify-between gap-1 mt-0.5 text-[10px] text-slate-400 font-mono">
                    {isFolder ? (
                      <span>{item.folderCount} items</span>
                    ) : item.kind === 'page' ? (
                      <span className={item.isDraft ? 'text-amber-500' : 'text-emerald-500'}>
                        {item.isDraft ? 'Draft' : 'Live'}
                      </span>
                    ) : (
                      <span className="uppercase">{item.extension}</span>
                    )}
                    {!isFolder && <span>{formatBytes(item.size)}</span>}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Rename / Move Modal */}
      <Modal
        open={Boolean(renameTarget)}
        title={
          renameTarget?.mode === 'move'
            ? `Move ${renameTarget.kind}: ${renameTarget.name}`
            : `Rename ${renameTarget?.kind || 'item'}`
        }
        onOk={handleConfirmRenameOrMove}
        onCancel={() => setRenameTarget(null)}
        confirmLoading={renaming}
        okText={renameTarget?.mode === 'move' ? 'Move' : 'Rename'}
        destroyOnHidden
      >
        <Form layout="vertical" size="small" className="pt-2">
          {renameTarget?.mode === 'rename' ? (
            <Form.Item label="New name">
              <Input
                value={renameValue}
                onChange={(e) => setRenameValue(e.target.value)}
                onPressEnter={handleConfirmRenameOrMove}
                className="font-mono"
                autoFocus
              />
            </Form.Item>
          ) : (
            <Form.Item
              label="Destination folder"
              extra="Pick an existing folder or type a new folder path (leave empty for root)."
            >
              <Select
                showSearch
                allowClear
                value={renameValue || undefined}
                onChange={(val) => setRenameValue(val || '')}
                onSearch={(val) => setRenameValue(val)}
                options={allDirectories.map((d) => ({
                  value: d,
                  label: d ? `/${d}` : '/ (Root)'
                }))}
                placeholder="Select or type folder path"
                className="w-full font-mono"
              />
            </Form.Item>
          )}
        </Form>
      </Modal>

      {/* Inline Raw Editor Modal for layouts/config/data */}
      <Modal
        open={Boolean(rawModalItem)}
        onCancel={() => setRawModalItem(null)}
        width={780}
        destroyOnHidden
        title={
          <Space size={8}>
            <CodeOutlined />
            <span>Raw editor</span>
            <Text code className="text-xs">
              {rawModalItem?.path}
            </Text>
          </Space>
        }
        footer={[
          <Button
            key="dl"
            icon={<DownloadOutlined />}
            onClick={() => rawModalItem && handleDownload(rawModalItem)}
          >
            Download
          </Button>,
          <Button key="cancel" onClick={() => setRawModalItem(null)}>
            Cancel
          </Button>,
          <Button
            key="save"
            type="primary"
            icon={<SaveOutlined />}
            loading={savingRawModal}
            onClick={handleSaveRawModal}
          >
            Save
          </Button>
        ]}
      >
        <textarea
          value={rawModalText}
          onChange={(e) => setRawModalText(e.target.value)}
          spellCheck={false}
          className="w-full h-[460px] p-3.5 rounded-md border border-slate-700 bg-slate-950 text-slate-100 font-mono text-xs leading-relaxed outline-none resize-y"
        />
      </Modal>

      {/* Create New File Modal (with optional Template schema!) */}
      <Modal
        title="Create New File"
        open={newFileModalOpen}
        onCancel={() => setNewFileModalOpen(false)}
        onOk={() => newFileForm.submit()}
        okText="Create"
        destroyOnHidden
      >
        <Form form={newFileForm} layout="vertical" size="small" onFinish={handleCreateNewFileSubmit} className="pt-2">
          <Form.Item name="fileType" label="File type" rules={[{ required: true }]}>
            <Segmented
              block
              options={[
                { label: 'Post', value: 'post' },
                { label: 'Page', value: 'page' },
                { label: 'Data', value: 'data' },
                { label: 'Other', value: 'asset' }
              ]}
            />
          </Form.Item>

          <Form.Item
            noStyle
            shouldUpdate={(prev, cur) => prev.fileType !== cur.fileType}
          >
            {({ getFieldValue }) => {
              const ft = getFieldValue('fileType');
              return (
                <>
                  {(ft === 'post' || ft === 'page') && templateOptions.length > 0 && (
                    <Form.Item name="templateSchemaId" label="Frontmatter template schema (optional)">
                      <Select
                        allowClear
                        options={templateOptions}
                        placeholder="Use default frontmatter"
                      />
                    </Form.Item>
                  )}
                  {(ft === 'post' || ft === 'page') && (
                    <Form.Item name="title" label="Title">
                      <Input placeholder="My new article" />
                    </Form.Item>
                  )}
                  {ft === 'data' && (
                    <Form.Item name="dataFormat" label="Data format">
                      <Select
                        options={[
                          { label: 'YAML (.yaml)', value: 'yaml' },
                          { label: 'JSON (.json)', value: 'json' },
                          { label: 'TOML (.toml)', value: 'toml' }
                        ]}
                      />
                    </Form.Item>
                  )}
                </>
              );
            }}
          </Form.Item>

          <Form.Item name="targetFolder" label="Folder">
            <Select
              showSearch
              allowClear
              options={allDirectories.map((d) => ({ value: d, label: d ? `/${d}` : '/ (Root)' }))}
              placeholder="content/posts"
            />
          </Form.Item>

          <Form.Item name="fileName" label="File name" rules={[{ required: true, message: 'Enter a filename' }]}>
            <Input placeholder="my-new-page.md" className="font-mono" />
          </Form.Item>
        </Form>
      </Modal>

      {/* Create Folder Modal */}
      <Modal
        title="Create New Folder"
        open={newFolderModalOpen}
        onCancel={() => setNewFolderModalOpen(false)}
        onOk={() => newFolderForm.submit()}
        okText="Create"
        destroyOnHidden
      >
        <Form form={newFolderForm} layout="vertical" size="small" onFinish={handleCreateFolderSubmit} className="pt-2">
          <Form.Item name="parentFolder" label="Parent folder">
            <Select
              showSearch
              allowClear
              options={allDirectories.map((d) => ({ value: d, label: d ? `/${d}` : '/ (Root)' }))}
            />
          </Form.Item>
          <Form.Item name="folderName" label="Folder name" rules={[{ required: true }]}>
            <Input placeholder="guides" className="font-mono" />
          </Form.Item>
        </Form>
      </Modal>

      {/* Upload Media Modal */}
      <Modal
        title="Upload Media"
        open={uploadModalOpen}
        onCancel={() => {
          setUploadModalOpen(false);
          setUploadPendingFile(null);
        }}
        onOk={handleConfirmMediaUpload}
        okText="Upload"
        confirmLoading={isUploading}
        okButtonProps={{ disabled: !uploadPendingFile }}
        destroyOnHidden
      >
        <div className="space-y-3 pt-2">
          <Dragger
            accept="image/*,.svg"
            maxCount={1}
            beforeUpload={() => false}
            onChange={handleMediaFileChange}
          >
            <p className="ant-upload-drag-icon">
              <InboxOutlined />
            </p>
            <p className="ant-upload-text text-sm">Click or drag image here</p>
          </Dragger>
          {uploadPendingFile && (
            <Input
              size="small"
              value={uploadCommitMsg}
              onChange={(e) => setUploadCommitMsg(e.target.value)}
              placeholder="Commit message"
            />
          )}
        </div>
      </Modal>

      {/* Media Preview Modal */}
      <Modal
        open={Boolean(inspectMediaItem)}
        onCancel={() => setInspectMediaItem(null)}
        width={720}
        destroyOnHidden
        title={inspectMediaItem?.name || 'Image preview'}
        footer={[
          <Button
            key="zoom-out"
            size="small"
            icon={<ZoomOutOutlined />}
            onClick={() => setInspectZoom((z) => Math.max(0.5, z - 0.25))}
          />,
          <Button
            key="zoom-in"
            size="small"
            icon={<ZoomInOutlined />}
            onClick={() => setInspectZoom((z) => Math.min(3, z + 0.25))}
          />,
          <Button
            key="dl"
            size="small"
            icon={<DownloadOutlined />}
            onClick={() =>
              inspectMediaItem && downloadMediaAsset(inspectMediaItem.name, inspectMediaItem.url)
            }
          >
            Download
          </Button>,
          <Popconfirm
            key="del"
            title="Delete this image?"
            onConfirm={async () => {
              if (inspectMediaItem && onDeleteMedia) {
                await onDeleteMedia(inspectMediaItem);
                setInspectMediaItem(null);
              }
            }}
          >
            <Button size="small" danger icon={<DeleteOutlined />}>
              Delete
            </Button>
          </Popconfirm>,
          <Button key="close" size="small" type="primary" onClick={() => setInspectMediaItem(null)}>
            Close
          </Button>
        ]}
      >
        {inspectMediaItem && (
          <div className="space-y-2">
            <div className="max-h-[420px] overflow-auto flex items-center justify-center rounded border border-slate-200 dark:border-slate-700 bg-slate-950/90 p-3">
              <img
                src={inspectMediaItem.url}
                alt={inspectMediaItem.name}
                style={{ transform: `scale(${inspectZoom})`, transformOrigin: 'center' }}
                className="max-h-[380px] object-contain transition-transform"
              />
            </div>
            <Text code className="text-[11px]">
              /{inspectMediaItem.path}
            </Text>
          </div>
        )}
      </Modal>
    </div>
  );
};
