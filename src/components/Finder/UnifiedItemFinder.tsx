import React, { useState, useMemo, useEffect } from 'react';
import {
  Card,
  Button,
  Input,
  Select,
  Tag,
  Space,
  Badge,
  Modal,
  Form,
  Dropdown,
  Tooltip,
  Typography,
  Popconfirm,
  Breadcrumb,
  Upload,
  Segmented,
  Empty,
  message,
  Tabs,
  Switch,
  Divider,
  Row,
  Col
} from 'antd';
import {
  FolderOutlined,
  FolderAddOutlined,
  FileAddOutlined,
  CloudUploadOutlined,
  SearchOutlined,
  AppstoreOutlined,
  BarsOutlined,
  EyeOutlined,
  CopyOutlined,
  DeleteOutlined,
  EditOutlined,
  FileMarkdownOutlined,
  PictureOutlined,
  DatabaseOutlined,
  CodeOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  LinkOutlined,
  ZoomInOutlined,
  ZoomOutOutlined,
  ReloadOutlined,
  FileTextOutlined,
  InboxOutlined,
  HomeOutlined,
  ArrowLeftOutlined,
  DownloadOutlined,
  BranchesOutlined
} from '@ant-design/icons';
import { HugoFile, HugoMediaItem, HugoDataFile, SiteSchemaBundle } from '../../types';
import { serializeHugoFile, parseHugoFile, calculateHugoReadingStats } from '../../services/hugoParser';
import { inferDataFormat, serializeDataFileContent } from '../../services/dataParser';

const { Text, Paragraph, Title } = Typography;
const { Dragger } = Upload;

export type FinderScope = 'all' | 'pages' | 'media' | 'data';
export type FinderViewMode = 'big-grid' | 'grid' | 'table';

export interface UnifiedFinderItem {
  id: string;
  name: string;
  path: string;
  parentDir: string;
  kind: 'page' | 'media' | 'data' | 'folder';
  size?: number;
  lastModified?: string;
  // Item specific data
  pageItem?: HugoFile;
  mediaItem?: HugoMediaItem;
  dataItem?: HugoDataFile;
  // Display properties
  title?: string;
  previewUrl?: string;
  extension?: string;
  tags?: string[];
  isDraft?: boolean;
}

interface UnifiedItemFinderProps {
  scope?: FinderScope;
  files: HugoFile[];
  mediaItems: HugoMediaItem[];
  dataFiles: HugoDataFile[];
  currentBranch: string;
  repoName?: string;
  isDark?: boolean;
  onSelectFile: (file: HugoFile) => void;
  onCreateFile: (path: string, archetype?: string, initialTitle?: string) => Promise<void>;
  onDeleteFile: (file: HugoFile) => Promise<void>;
  onDuplicateFile?: (file: HugoFile) => Promise<void>;
  onMediaUpload: (filename: string, base64: string, commitMsg: string) => Promise<void>;
  onDeleteMedia?: (item: HugoMediaItem) => Promise<void>;
  onResolveMediaUrl?: (item: HugoMediaItem) => Promise<string | null>;
  onSelectDataFile?: (file: HugoDataFile) => void;
  onSaveDataFile?: (filePath: string, content: string, commitMsg: string, deploy: boolean, sha?: string) => Promise<void>;
  onDeleteDataFile?: (filePath: string, sha: string, commitMsg: string) => Promise<void>;
  onCreateFolder?: (folderPath: string) => Promise<void>;
  onRefresh?: () => void;
  schema?: SiteSchemaBundle;
  titleOverride?: string;
  pathPrefixOverride?: string;
  iconOverride?: React.ReactNode;
}

const MediaPreviewImg: React.FC<{
  src: string;
  alt: string;
  mediaItem?: HugoMediaItem;
  onResolveMediaUrl?: (item: HugoMediaItem) => Promise<string | null>;
  className?: string;
  style?: React.CSSProperties;
  compact?: boolean;
}> = ({ src, alt, mediaItem, onResolveMediaUrl, className, style, compact = false }) => {
  const [activeSrc, setActiveSrc] = useState(src);
  const [triedFallback, setTriedFallback] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setActiveSrc(src);
    setTriedFallback(false);
    setFailed(false);
  }, [src]);

  const handleError = async () => {
    if (!triedFallback && mediaItem && onResolveMediaUrl) {
      setTriedFallback(true);
      try {
        const resolved = await onResolveMediaUrl(mediaItem);
        if (resolved && resolved !== activeSrc) {
          setActiveSrc(resolved);
          return;
        }
      } catch {
        // Fall through to unavailable state
      }
    }
    setFailed(true);
  };

  if (failed || !activeSrc) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center gap-1 text-slate-400 p-2">
        <PictureOutlined className={compact ? 'text-base' : 'text-2xl'} />
        {!compact && <span className="text-[11px] text-center">Preview unavailable</span>}
      </div>
    );
  }

  return (
    <img
      src={activeSrc}
      alt={alt}
      className={className}
      style={style}
      loading="lazy"
      onError={handleError}
    />
  );
};

export const UnifiedItemFinder: React.FC<UnifiedItemFinderProps> = ({
  scope = 'all',
  files,
  mediaItems,
  dataFiles,
  currentBranch,
  repoName,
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
  onCreateFolder,
  onRefresh,
  schema,
  titleOverride,
  pathPrefixOverride,
  iconOverride
}) => {
  const defaultMediaPath = (schema?.config.mediaPath || 'static/images').replace(/^\/+|\/+$/g, '');
  const defaultContentPath = (schema?.config.contentPath || 'content').replace(/^\/+|\/+$/g, '');
  const defaultDataPath = (schema?.config.dataPath || 'data').replace(/^\/+|\/+$/g, '');
  const mediaEnabled = schema?.config.enableMediaPage ?? true;
  const dataEnabled = schema?.config.enableDataPage ?? true;
  const normalizedPrefix = (pathPrefixOverride || '').replace(/^\/+|\/+$/g, '');
  const basePath = useMemo(() => {
    if (normalizedPrefix) return normalizedPrefix;
    if (scope === 'pages') return defaultContentPath;
    if (scope === 'media') return defaultMediaPath;
    if (scope === 'data') return defaultDataPath;
    return '';
  }, [normalizedPrefix, scope, defaultContentPath, defaultMediaPath, defaultDataPath]);
  // Local state
  const [activeScope, setActiveScope] = useState<FinderScope>(scope);
  const [viewMode, setViewMode] = useState<FinderViewMode>(scope === 'media' ? 'big-grid' : 'big-grid');
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPath, setCurrentPath] = useState<string>(basePath);
  const [selectedTag, setSelectedTag] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all'); // all, draft, published

  // Modals state
  const [newFileModalOpen, setNewFileModalOpen] = useState(false);
  const [newFolderModalOpen, setNewFolderModalOpen] = useState(false);
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [inspectMediaItem, setInspectMediaItem] = useState<HugoMediaItem | null>(null);
  const [inspectZoom, setInspectZoom] = useState<number>(1);
  const [uploadPendingFile, setUploadPendingFile] = useState<{ name: string; base64: string } | null>(null);
  const [uploadCommitMsg, setUploadCommitMsg] = useState('assets: upload new image asset');
  const [isUploading, setIsUploading] = useState(false);

  // Forms
  const [newFileForm] = Form.useForm();
  const [newFolderForm] = Form.useForm();

  // Keep activeScope synced if prop changes
  useEffect(() => {
    setActiveScope(scope);
    setCurrentPath(basePath);
    setSearchQuery('');
    if (scope === 'media') {
      setViewMode('big-grid');
    }
  }, [scope, basePath, titleOverride]);

  // Extract all distinct virtual directories
  const allDirectories = useMemo(() => {
    const dirSet = new Set<string>();
    // Default standard Hugo top-level directories
    dirSet.add(defaultContentPath);
    dirSet.add(`${defaultContentPath}/posts`);
    dirSet.add(`${defaultContentPath}/pages`);
    schema?.pages.forEach((p) => {
      if (p.folder) dirSet.add(p.folder.replace(/^\/+|\/+$/g, ''));
    });
    if (mediaEnabled) {
      dirSet.add(defaultMediaPath.split('/')[0] || 'static');
      dirSet.add(defaultMediaPath);
      dirSet.add('assets');
    }
    if (dataEnabled) {
      dirSet.add(defaultDataPath);
    }

    files.forEach(f => {
      const parts = f.path.split('/');
      if (parts.length > 1) {
        let acc = '';
        for (let i = 0; i < parts.length - 1; i++) {
          acc = acc ? `${acc}/${parts[i]}` : parts[i];
          dirSet.add(acc);
        }
      }
    });

    mediaItems.forEach(m => {
      const parts = m.path.split('/');
      if (parts.length > 1) {
        let acc = '';
        for (let i = 0; i < parts.length - 1; i++) {
          acc = acc ? `${acc}/${parts[i]}` : parts[i];
          dirSet.add(acc);
        }
      }
    });

    dataFiles.forEach(d => {
      const parts = d.path.split('/');
      if (parts.length > 1) {
        let acc = '';
        for (let i = 0; i < parts.length - 1; i++) {
          acc = acc ? `${acc}/${parts[i]}` : parts[i];
          dirSet.add(acc);
        }
      }
    });

    return Array.from(dirSet);
  }, [files, mediaItems, dataFiles]);

  // Transform all items into unified format
  const allUnifiedItems = useMemo<UnifiedFinderItem[]>(() => {
    const items: UnifiedFinderItem[] = [];

    // 1. Pages / Content
    files.forEach(f => {
      const pathParts = f.path.split('/');
      const parentDir = pathParts.length > 1 ? pathParts.slice(0, -1).join('/') : '';
      const name = pathParts[pathParts.length - 1];

      items.push({
        id: `page-${f.path}`,
        name,
        path: f.path,
        parentDir,
        kind: 'page',
        size: f.size,
        lastModified: f.lastModified,
        pageItem: f,
        title: f.frontmatter?.title || name,
        extension: name.split('.').pop() || 'md',
        tags: Array.isArray(f.frontmatter?.tags) ? f.frontmatter.tags : [],
        isDraft: Boolean(f.frontmatter?.draft),
        previewUrl: f.frontmatter?.image
      });
    });

    // 2. Media Items
    mediaItems.forEach(m => {
      const pathParts = m.path.split('/');
      const parentDir = pathParts.length > 1 ? pathParts.slice(0, -1).join('/') : '';
      const name = pathParts[pathParts.length - 1];
      const ext = name.split('.').pop()?.toLowerCase() || 'img';

      items.push({
        id: `media-${m.path}`,
        name,
        path: m.path,
        parentDir,
        kind: 'media',
        size: m.size,
        mediaItem: m,
        title: m.name,
        previewUrl: m.url,
        extension: ext
      });
    });

    // 3. Data Files
    dataFiles.forEach(d => {
      const pathParts = d.path.split('/');
      const parentDir = pathParts.length > 1 ? pathParts.slice(0, -1).join('/') : '';
      const name = pathParts[pathParts.length - 1];

      items.push({
        id: `data-${d.path}`,
        name,
        path: d.path,
        parentDir,
        kind: 'data',
        size: d.size,
        lastModified: d.lastModified,
        dataItem: d,
        title: d.name,
        extension: d.format
      });
    });

    return items;
  }, [files, mediaItems, dataFiles]);

  const scopedItems = useMemo(() => {
    return allUnifiedItems.filter((item) => {
      if (activeScope === 'pages' && item.kind !== 'page') return false;
      if (activeScope === 'media' && item.kind !== 'media') return false;
      if (activeScope === 'data' && item.kind !== 'data') return false;
      if (item.kind === 'page' && statusFilter !== 'all') {
        if (statusFilter === 'draft' && !item.isDraft) return false;
        if (statusFilter === 'published' && item.isDraft) return false;
      }
      if (selectedTag !== 'all' && item.tags && !item.tags.includes(selectedTag)) {
        return false;
      }
      return true;
    });
  }, [allUnifiedItems, activeScope, statusFilter, selectedTag]);

  // Current directory subfolders with recursive item counts, sorted alphabetically
  const currentSubfolders = useMemo<{ name: string; count: number }[]>(() => {
    if (searchQuery) return [];
    const folderCounts = new Map<string, number>();

    scopedItems.forEach((item) => {
      if (!item.parentDir) return;
      if (!currentPath) {
        const topLevel = item.parentDir.split('/')[0];
        if (topLevel) folderCounts.set(topLevel, (folderCounts.get(topLevel) || 0) + 1);
      } else if (item.parentDir.startsWith(`${currentPath}/`)) {
        const remainder = item.parentDir.slice(currentPath.length + 1);
        const nextSegment = remainder.split('/')[0];
        if (nextSegment) folderCounts.set(nextSegment, (folderCounts.get(nextSegment) || 0) + 1);
      }
    });

    return Array.from(folderCounts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [scopedItems, currentPath, searchQuery]);

  // Filtered items directly inside current folder (or recursive when searching)
  const visibleItems = useMemo(() => {
    const filtered = scopedItems.filter((item) => {
      if (searchQuery) {
        const query = searchQuery.toLowerCase();
        const matchesName = item.name.toLowerCase().includes(query);
        const matchesPath = item.path.toLowerCase().includes(query);
        const matchesTitle = item.title ? item.title.toLowerCase().includes(query) : false;
        const matchesTag = item.tags ? item.tags.some((t) => t.toLowerCase().includes(query)) : false;
        return matchesName || matchesPath || matchesTitle || matchesTag;
      }

      if (currentPath) {
        return item.parentDir === currentPath;
      }
      return item.parentDir === '';
    });

    return filtered.sort((a, b) => {
      if (searchQuery) {
        const pathCmp = a.path.localeCompare(b.path);
        if (pathCmp !== 0) return pathCmp;
      }
      return (a.title || a.name).localeCompare(b.title || b.name);
    });
  }, [scopedItems, searchQuery, currentPath]);

  // Distinct tags across pages
  const availableTags = useMemo(() => {
    const set = new Set<string>();
    files.forEach(f => {
      if (Array.isArray(f.frontmatter?.tags)) {
        f.frontmatter.tags.forEach(t => set.add(t));
      }
    });
    return Array.from(set);
  }, [files]);

  // Counts
  const counts = useMemo(() => {
    const pagesCount = files.length;
    const mediaCount = mediaItems.length;
    const dataCount = dataFiles.length;
    const allCount = pagesCount + mediaCount + dataCount;
    return { allCount, pagesCount, mediaCount, dataCount };
  }, [files.length, mediaItems.length, dataFiles.length]);

  // Helper to format bytes
  const formatBytes = (bytes?: number) => {
    if (!bytes || bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
  };

  // Copy helper
  const copyText = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    message.success(`Copied ${label} to clipboard!`);
  };

  // Handle Breadcrumb navigation (rooted at basePath for scoped views)
  const breadcrumbs = useMemo(() => {
    if (!basePath) {
      const list: { label: string; path: string }[] = [{ label: 'Root', path: '' }];
      if (!currentPath) return list;
      let accum = '';
      currentPath.split('/').forEach((seg) => {
        accum = accum ? `${accum}/${seg}` : seg;
        list.push({ label: seg, path: accum });
      });
      return list;
    }

    const list: { label: string; path: string }[] = [{ label: basePath, path: basePath }];
    if (currentPath && currentPath.startsWith(`${basePath}/`)) {
      const remainder = currentPath.slice(basePath.length + 1);
      let accum = basePath;
      remainder.split('/').forEach((seg) => {
        accum = `${accum}/${seg}`;
        list.push({ label: seg, path: accum });
      });
    }
    return list;
  }, [currentPath, basePath]);

  // Handler to navigate into a subfolder
  const handleEnterFolder = (subfolderName: string) => {
    const newPath = currentPath ? `${currentPath}/${subfolderName}` : subfolderName;
    setCurrentPath(newPath);
  };

  // Handler for New File creation
  const handleCreateNewFileSubmit = async (values: any) => {
    try {
      const fileType = values.fileType; // 'page' | 'post' | 'data' | 'asset'
      const rawName = values.fileName.trim();
      const folder =
        values.targetFolder ||
        (currentPath
          ? currentPath
          : fileType === 'data'
          ? defaultDataPath
          : fileType === 'asset' || fileType === 'media'
          ? defaultMediaPath
          : `${defaultContentPath}/posts`);
      
      if (fileType === 'page' || fileType === 'post') {
        const cleanName = rawName.endsWith('.md') ? rawName : `${rawName}.md`;
        const fullPath = `${folder.replace(/\/+$/, '')}/${cleanName}`;
        await onCreateFile(fullPath, fileType, values.title || rawName.replace(/\.md$/, ''));
        message.success(`Created Hugo document: ${fullPath}`);
      } else if (fileType === 'data') {
        const format = values.dataFormat || 'yaml';
        const cleanName = rawName.includes('.') ? rawName : `${rawName}.${format}`;
        const fullPath = `${folder.replace(/\/+$/, '')}/${cleanName}`;
        
        let initialData = '';
        if (values.dataTemplate === 'team') {
          initialData = format === 'json'
            ? JSON.stringify([{ id: 'new-member', name: 'New Member', role: 'Contributor' }], null, 2)
            : `- id: new-member\n  name: New Member\n  role: Contributor\n`;
        } else if (values.dataTemplate === 'features') {
          initialData = format === 'json'
            ? JSON.stringify([{ id: 'feature-1', title: 'Feature One', description: 'Description' }], null, 2)
            : `- id: feature-1\n  title: Feature One\n  description: Description\n`;
        } else if (values.dataTemplate === 'map') {
          initialData = format === 'json'
            ? JSON.stringify({ site_title: 'My Hugo Site', theme: 'custom' }, null, 2)
            : `site_title: My Hugo Site\ntheme: custom\n`;
        } else {
          initialData = format === 'json' ? '[]' : '# Data collection\n';
        }

        if (onSaveDataFile) {
          await onSaveDataFile(fullPath, initialData, `feat(data): create ${fullPath}`, true);
          message.success(`Created Hugo data file: ${fullPath}`);
        }
      } else {
        // Generic asset
        const fullPath = `${folder.replace(/\/+$/, '')}/${rawName}`;
        if (rawName.endsWith('.svg')) {
          const svgContent = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100">\n  <circle cx="50" cy="50" r="40" fill="#2563eb" />\n</svg>`;
          const base64 = `data:image/svg+xml;base64,${btoa(svgContent)}`;
          await onMediaUpload(fullPath, base64, `assets: create ${fullPath}`);
        } else {
          await onCreateFile(fullPath, 'other', rawName);
        }
        message.success(`Created asset: ${fullPath}`);
      }

      setNewFileModalOpen(false);
      newFileForm.resetFields();
      if (onRefresh) onRefresh();
    } catch (err: any) {
      message.error(`Failed to create file: ${err.message}`);
    }
  };

  // Handler for New Folder creation
  const handleCreateFolderSubmit = async (values: any) => {
    try {
      const folderName = values.folderName.trim().replace(/[^a-zA-Z0-9._-]/g, '-').toLowerCase();
      const parent = values.parentFolder || currentPath || 'content';
      const fullFolderPath = `${parent.replace(/\/+$/, '')}/${folderName}`;

      if (onCreateFolder) {
        await onCreateFolder(fullFolderPath);
      } else {
        // Create an empty markdown or .gitkeep in the folder
        const isContent = fullFolderPath.startsWith('content');
        if (isContent) {
          await onCreateFile(
            `${fullFolderPath}/_index.md`,
            'page',
            folderName.replace(/-/g, ' ')
          );
        } else {
          // Upload .gitkeep or placeholder
          await onMediaUpload(
            `${fullFolderPath}/.gitkeep`,
            'data:text/plain;base64,',
            `feat: create directory ${fullFolderPath}`
          );
        }
      }

      message.success(`Created directory: ${fullFolderPath}`);
      setNewFolderModalOpen(false);
      newFolderForm.resetFields();
      setCurrentPath(fullFolderPath);
      if (onRefresh) onRefresh();
    } catch (err: any) {
      message.error(`Failed to create folder: ${err.message}`);
    }
  };

  // Handle Media File Selection from Dragger
  const handleMediaFileChange = (info: any) => {
    const file = info.file.originFileObj || info.file;
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      const base64 = e.target?.result as string;
      setUploadPendingFile({
        name: file.name,
        base64
      });
      setUploadCommitMsg(`assets(images): upload ${file.name}`);
    };
    reader.readAsDataURL(file);
  };

  const handleConfirmMediaUpload = async () => {
    if (!uploadPendingFile) return;
    setIsUploading(true);
    try {
      const targetDir =
        currentPath && (currentPath.startsWith(defaultMediaPath.split('/')[0]) || currentPath.startsWith('static') || currentPath.startsWith('assets'))
          ? currentPath
          : defaultMediaPath;
      const cleanFileName = uploadPendingFile.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const cleanPath = `${targetDir.replace(/\/+$/, '')}/${cleanFileName}`;

      await onMediaUpload(cleanPath, uploadPendingFile.base64, uploadCommitMsg);
      setUploadModalOpen(false);
      setUploadPendingFile(null);
      message.success(`Committed and uploaded image to ${cleanPath}`);
      if (onRefresh) onRefresh();
    } catch (err: any) {
      message.error(`Upload failed: ${err.message}`);
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <div id="unified-item-finder" className="space-y-4">
      {/* Top Header & Universal Controls */}
      <div className={`p-4 rounded-xl border shadow-xs transition-colors ${
        isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
      }`}>
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          {/* Left: Current Section Title & View Mode Toggle */}
          <div className="flex items-center gap-3 flex-wrap">
            <div className="flex items-center gap-2">
              {iconOverride ? (
                <span className="text-sm text-blue-500 flex items-center">{iconOverride}</span>
              ) : activeScope === 'pages' ? (
                <FileMarkdownOutlined className="text-sm text-blue-500" />
              ) : activeScope === 'media' ? (
                <PictureOutlined className="text-sm text-emerald-500" />
              ) : activeScope === 'data' ? (
                <DatabaseOutlined className="text-sm text-amber-500" />
              ) : (
                <AppstoreOutlined className="text-sm text-slate-500" />
              )}
              <span className="text-sm font-semibold text-slate-900 dark:text-white capitalize">
                {titleOverride || (activeScope === 'all' ? 'All Items' : activeScope)}
              </span>
              <span className={`text-[11px] px-1.5 py-0.5 rounded font-mono ${isDark ? 'bg-slate-800 text-slate-400' : 'bg-slate-100 text-slate-600'}`}>
                {activeScope === 'pages'
                  ? counts.pagesCount
                  : activeScope === 'media'
                  ? counts.mediaCount
                  : activeScope === 'data'
                  ? counts.dataCount
                  : counts.allCount}
              </span>
            </div>

            {/* View Mode Toggle: Big Previews Grid, Compact Grid, Table List */}
            <div className="flex items-center border rounded-lg p-0.5 border-slate-200 dark:border-slate-800">
              <Tooltip title="Nice Big Previews (240px+ thumbnails)">
                <Button
                  size="small"
                  type={viewMode === 'big-grid' ? 'primary' : 'text'}
                  icon={<PictureOutlined />}
                  onClick={() => setViewMode('big-grid')}
                  className="text-xs font-medium"
                >
                  Big Previews
                </Button>
              </Tooltip>
              <Tooltip title="Compact Grid">
                <Button
                  size="small"
                  type={viewMode === 'grid' ? 'primary' : 'text'}
                  icon={<AppstoreOutlined />}
                  onClick={() => setViewMode('grid')}
                  className="text-xs"
                />
              </Tooltip>
              <Tooltip title="List / Details View">
                <Button
                  size="small"
                  type={viewMode === 'table' ? 'primary' : 'text'}
                  icon={<BarsOutlined />}
                  onClick={() => setViewMode('table')}
                  className="text-xs"
                />
              </Tooltip>
            </div>
          </div>

          {/* Right: Actions (New File, New Folder, Upload Media, Refresh) */}
          <div className="flex items-center gap-2 flex-wrap">
            <Button
              id="finder-new-file-btn"
              type="primary"
              icon={<FileAddOutlined />}
              onClick={() => {
                newFileForm.setFieldsValue({
                  fileType: activeScope === 'media' ? 'asset' : activeScope === 'data' ? 'data' : 'post',
                  targetFolder: currentPath || (activeScope === 'data' ? 'data' : activeScope === 'media' ? 'static/images' : 'content/posts'),
                  dataFormat: 'yaml',
                  dataTemplate: 'list',
                  archetype: 'post'
                });
                setNewFileModalOpen(true);
              }}
              className="bg-blue-600 hover:bg-blue-500 font-medium text-xs"
            >
              New File
            </Button>

            <Button
              id="finder-new-folder-btn"
              icon={<FolderAddOutlined />}
              onClick={() => {
                newFolderForm.setFieldsValue({
                  parentFolder: currentPath || (activeScope === 'data' ? 'data' : activeScope === 'media' ? 'static/images' : 'content/posts')
                });
                setNewFolderModalOpen(true);
              }}
              className="text-xs font-medium"
            >
              New Folder
            </Button>

            <Button
              id="finder-upload-media-btn"
              icon={<CloudUploadOutlined />}
              onClick={() => setUploadModalOpen(true)}
              className="text-xs font-medium"
            >
              Upload Media
            </Button>

            {onRefresh && (
              <Tooltip title="Refresh Repository Items">
                <Button
                  icon={<ReloadOutlined />}
                  onClick={onRefresh}
                  size="middle"
                  className="text-slate-500"
                />
              </Tooltip>
            )}
          </div>
        </div>

        {/* Secondary Bar: Breadcrumbs & Search & Filters */}
        <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col md:flex-row items-start md:items-center justify-between gap-3">
          {/* Breadcrumb Navigation */}
          <div className="flex items-center gap-1.5 overflow-x-auto max-w-full py-0.5 text-xs">
            {currentPath && currentPath !== basePath ? (
              <Button
                size="small"
                type="text"
                icon={<ArrowLeftOutlined />}
                onClick={() => {
                  const parts = currentPath.split('/');
                  parts.pop();
                  const nextPath = parts.join('/');
                  setCurrentPath(basePath && !nextPath.startsWith(basePath) ? basePath : nextPath);
                }}
                className="text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 mr-1"
              >
                Up
              </Button>
            ) : null}

            <Breadcrumb
              items={breadcrumbs.map((b, idx) => ({
                title: (
                  <span
                    onClick={() => setCurrentPath(b.path)}
                    className={`cursor-pointer hover:text-blue-600 transition-colors flex items-center gap-1 font-mono ${
                      idx === breadcrumbs.length - 1 ? 'font-bold text-slate-800 dark:text-slate-100' : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {idx === 0 ? <HomeOutlined className="text-[11px]" /> : <FolderOutlined className="text-[11px] text-amber-500" />}
                    {b.label}
                  </span>
                )
              }))}
            />

            {currentPath && (
              <Tag color="blue" className="font-mono text-[10px] ml-1">
                {visibleItems.length} items in /{currentPath}
              </Tag>
            )}
          </div>

          {/* Search & Tag Filter */}
          <div className="flex items-center gap-2 w-full md:w-auto">
            <Input
              placeholder={`Search ${activeScope === 'all' ? 'files, images, and data' : activeScope}...`}
              prefix={<SearchOutlined className="text-slate-400" />}
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              allowClear
              className="w-full md:w-64 text-xs"
            />

            {activeScope === 'pages' && (
              <Select
                value={statusFilter}
                onChange={setStatusFilter}
                size="middle"
                className="w-28 text-xs"
                options={[
                  { label: 'All Status', value: 'all' },
                  { label: 'Drafts', value: 'draft' },
                  { label: 'Published', value: 'published' }
                ]}
              />
            )}

            {availableTags.length > 0 && activeScope !== 'media' && (
              <Select
                value={selectedTag}
                onChange={setSelectedTag}
                size="middle"
                className="w-32 text-xs"
                options={[
                  { label: 'All Tags', value: 'all' },
                  ...availableTags.map(t => ({ label: `#${t}`, value: t }))
                ]}
              />
            )}
          </div>
        </div>
      </div>

      {/* Subfolder Browser Cards (when not searching) */}
      {!searchQuery && currentSubfolders.length > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider shrink-0 flex items-center gap-1">
            <FolderOutlined /> Folders:
          </span>
          {currentSubfolders.map(({ name: subfolder, count }) => (
            <div
              key={subfolder}
              onClick={() => handleEnterFolder(subfolder)}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border cursor-pointer select-none transition-all hover:scale-[1.02] shadow-2xs text-xs shrink-0 ${
                isDark
                  ? 'bg-slate-800/80 border-slate-700 hover:bg-slate-800 text-slate-200'
                  : 'bg-white border-slate-200 hover:border-blue-400 hover:bg-blue-50/40 text-slate-700'
              }`}
            >
              <FolderOutlined className="text-amber-500 text-sm" />
              <span className="font-mono font-medium">{subfolder}</span>
              <span className={`text-[10px] px-1.5 py-0.5 rounded font-mono ${
                isDark ? 'bg-slate-900 text-slate-400' : 'bg-slate-100 text-slate-500'
              }`}>
                {count}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Empty State */}
      {visibleItems.length === 0 && currentSubfolders.length === 0 && (
        <div className={`p-12 text-center rounded-xl border border-dashed ${
          isDark ? 'border-slate-800 bg-slate-900/40' : 'border-slate-200 bg-white'
        }`}>
          <Empty
            description={
              <div className="space-y-1">
                <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                  No items found in this directory
                </p>
                <p className="text-xs text-slate-400">
                  Create a new file, subfolder, or upload media assets to get started.
                </p>
              </div>
            }
          >
            <Space>
              <Button
                type="primary"
                icon={<FileAddOutlined />}
                size="small"
                onClick={() => setNewFileModalOpen(true)}
              >
                Create File
              </Button>
              <Button
                icon={<FolderAddOutlined />}
                size="small"
                onClick={() => setNewFolderModalOpen(true)}
              >
                Create Folder
              </Button>
              <Button
                icon={<CloudUploadOutlined />}
                size="small"
                onClick={() => setUploadModalOpen(true)}
              >
                Upload Image
              </Button>
            </Space>
          </Empty>
        </div>
      )}

      {/* MODE 1: NICE BIG PREVIEWS GRID (240px+ Cards for Images, Documents, and Data) */}
      {viewMode === 'big-grid' && visibleItems.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {visibleItems.map(item => {
            const isMedia = item.kind === 'media';
            const isPage = item.kind === 'page';
            const isData = item.kind === 'data';

            return (
              <div
                key={item.id}
                className={`group rounded-xl border overflow-hidden transition-all duration-200 flex flex-col justify-between shadow-2xs hover:shadow-md ${
                  isDark
                    ? 'bg-slate-900 border-slate-800 hover:border-blue-500/50'
                    : 'bg-white border-slate-200 hover:border-blue-400'
                }`}
              >
                {/* BIG PREVIEW AREA */}
                <div
                  onClick={() => {
                    if (isMedia && item.mediaItem) {
                      setInspectMediaItem(item.mediaItem);
                    } else if (isPage && item.pageItem) {
                      onSelectFile(item.pageItem);
                    } else if (isData && item.dataItem && onSelectDataFile) {
                      onSelectDataFile(item.dataItem);
                    }
                  }}
                  className={`relative w-full h-52 flex items-center justify-center cursor-pointer overflow-hidden select-none transition-all ${
                    isMedia
                      ? 'bg-slate-950/80'
                      : isDark ? 'bg-slate-800/40' : 'bg-slate-50'
                  }`}
                >
                  {isMedia && item.previewUrl ? (
                    <>
                      {/* Image Thumbnail */}
                      <MediaPreviewImg
                        src={item.previewUrl}
                        alt={item.name}
                        mediaItem={item.mediaItem}
                        onResolveMediaUrl={onResolveMediaUrl}
                        className="w-full h-full object-contain p-2 transition-transform duration-300 group-hover:scale-105"
                      />
                      {/* Floating Format & Dimension Badges */}
                      <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
                        <Tag color="cyan" className="font-mono text-[10px] uppercase font-bold border-none m-0 shadow-xs">
                          {item.extension}
                        </Tag>
                        {item.size ? (
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-black/60 text-white backdrop-blur-xs">
                            {formatBytes(item.size)}
                          </span>
                        ) : null}
                      </div>

                      {/* Hover Overlay with Quick Copy & Inspect */}
                      <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2 p-3">
                        <Tooltip title="Inspect Large Preview & Zoom">
                          <Button
                            shape="circle"
                            type="primary"
                            icon={<EyeOutlined />}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (item.mediaItem) setInspectMediaItem(item.mediaItem);
                            }}
                          />
                        </Tooltip>
                        <Tooltip title="Copy Hugo Shortcode">
                          <Button
                            shape="circle"
                            icon={<CodeOutlined />}
                            onClick={(e) => {
                              e.stopPropagation();
                              const shortcode = `{{< figure src="/${item.path.replace(/^static\//, '')}" title="${item.title}" >}}`;
                              copyText(shortcode, 'Hugo Shortcode');
                            }}
                          />
                        </Tooltip>
                        <Tooltip title="Copy Markdown Embed">
                          <Button
                            shape="circle"
                            icon={<CopyOutlined />}
                            onClick={(e) => {
                              e.stopPropagation();
                              const md = `![${item.title}](/${item.path.replace(/^static\//, '')})`;
                              copyText(md, 'Markdown Embed');
                            }}
                          />
                        </Tooltip>
                      </div>
                    </>
                  ) : isPage ? (
                    // Document Preview Card Top
                    <div className="w-full h-full p-4 flex flex-col justify-between">
                      <div className="flex items-center justify-between">
                        <Tag color={item.isDraft ? 'warning' : 'success'} className="text-[10px] font-medium border-none m-0">
                          {item.isDraft ? 'Draft' : 'Published'}
                        </Tag>
                        <span className="text-[10px] font-mono text-slate-400">
                          {item.pageItem?.format?.toUpperCase() || 'YAML'}
                        </span>
                      </div>
                      <div className="my-auto text-center px-2">
                        <FileMarkdownOutlined className="text-4xl text-blue-500 mb-2 opacity-80 group-hover:scale-110 transition-transform" />
                        <h4 className="text-xs font-semibold line-clamp-2 text-slate-800 dark:text-slate-100">
                          {item.title}
                        </h4>
                      </div>
                      <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono">
                        <span>{item.pageItem ? calculateHugoReadingStats(item.pageItem.content).readingTimeMinutes + 'm read' : ''}</span>
                        <span>{formatBytes(item.size)}</span>
                      </div>
                    </div>
                  ) : (
                    // Data File Preview Card Top
                    <div className="w-full h-full p-4 flex flex-col justify-between">
                      <div className="flex items-center justify-between">
                        <Tag color="orange" className="text-[10px] font-mono uppercase font-bold border-none m-0">
                          {item.extension}
                        </Tag>
                        <span className="text-[10px] font-mono text-slate-400">Hugo Data</span>
                      </div>
                      <div className="my-auto text-center px-2">
                        <DatabaseOutlined className="text-4xl text-amber-500 mb-2 opacity-80 group-hover:scale-110 transition-transform" />
                        <h4 className="text-xs font-semibold line-clamp-2 font-mono text-slate-800 dark:text-slate-100">
                          {item.name}
                        </h4>
                      </div>
                      <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono">
                        <span>data source</span>
                        <span>{formatBytes(item.size)}</span>
                      </div>
                    </div>
                  )}
                </div>

                {/* CARD FOOTER INFO & ACTIONS */}
                <div className="p-3 border-t border-slate-100 dark:border-slate-800/80 bg-white/50 dark:bg-slate-900/50">
                  <div className="flex items-start justify-between gap-1 mb-1.5">
                    <div className="min-w-0 flex-1">
                      <p
                        onClick={() => {
                          if (isMedia && item.mediaItem) setInspectMediaItem(item.mediaItem);
                          if (isPage && item.pageItem) onSelectFile(item.pageItem);
                          if (isData && item.dataItem && onSelectDataFile) onSelectDataFile(item.dataItem);
                        }}
                        className="text-xs font-semibold truncate cursor-pointer hover:text-blue-600 transition-colors"
                        title={item.title || item.name}
                      >
                        {item.title || item.name}
                      </p>
                      <p className="text-[11px] font-mono text-slate-400 truncate" title={item.path}>
                        {item.path}
                      </p>
                    </div>

                    {/* Actions Menu */}
                    <Dropdown
                      trigger={['click']}
                      menu={{
                        items: [
                          {
                            key: 'open',
                            label: isMedia ? 'View Full Image' : 'Open in Editor',
                            icon: isMedia ? <EyeOutlined /> : <EditOutlined />,
                            onClick: () => {
                              if (isMedia && item.mediaItem) setInspectMediaItem(item.mediaItem);
                              if (isPage && item.pageItem) onSelectFile(item.pageItem);
                              if (isData && item.dataItem && onSelectDataFile) onSelectDataFile(item.dataItem);
                            }
                          },
                          isMedia ? {
                            key: 'copy-shortcode',
                            label: 'Copy Shortcode',
                            icon: <CodeOutlined />,
                            onClick: () => {
                              const shortcode = `{{< figure src="/${item.path.replace(/^static\//, '')}" title="${item.title}" >}}`;
                              copyText(shortcode, 'Hugo Shortcode');
                            }
                          } : null,
                          isMedia ? {
                            key: 'copy-url',
                            label: 'Copy Relative Path',
                            icon: <LinkOutlined />,
                            onClick: () => copyText(`/${item.path.replace(/^static\//, '')}`, 'Asset Path')
                          } : null,
                          isPage && onDuplicateFile && item.pageItem ? {
                            key: 'duplicate',
                            label: 'Duplicate Document',
                            icon: <CopyOutlined />,
                            onClick: () => onDuplicateFile(item.pageItem!)
                          } : null,
                          {
                            type: 'divider'
                          },
                          {
                            key: 'delete',
                            danger: true,
                            label: 'Delete Item',
                            icon: <DeleteOutlined />,
                            onClick: async () => {
                              if (isPage && item.pageItem) {
                                await onDeleteFile(item.pageItem);
                              } else if (isMedia && item.mediaItem && onDeleteMedia) {
                                await onDeleteMedia(item.mediaItem);
                              } else if (isData && item.dataItem && onDeleteDataFile) {
                                await onDeleteDataFile(item.path, item.dataItem.sha, `delete(data): remove ${item.path}`);
                              }
                            }
                          }
                        ].filter(Boolean) as any
                      }}
                    >
                      <Button size="small" type="text" className="text-slate-400 hover:text-slate-600 px-1">
                        •••
                      </Button>
                    </Dropdown>
                  </div>

                  {/* Tags for pages */}
                  {item.tags && item.tags.length > 0 && (
                    <div className="flex items-center gap-1 flex-wrap mt-1">
                      {item.tags.slice(0, 3).map(tag => (
                        <span
                          key={tag}
                          onClick={() => setSelectedTag(tag)}
                          className="text-[9px] px-1 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 font-mono cursor-pointer hover:text-blue-600"
                        >
                          #{tag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* MODE 2: COMPACT GRID VIEW (160px) */}
      {viewMode === 'grid' && visibleItems.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
          {visibleItems.map(item => {
            const isMedia = item.kind === 'media';
            return (
              <div
                key={item.id}
                onClick={() => {
                  if (isMedia && item.mediaItem) setInspectMediaItem(item.mediaItem);
                  if (item.kind === 'page' && item.pageItem) onSelectFile(item.pageItem);
                  if (item.kind === 'data' && item.dataItem && onSelectDataFile) onSelectDataFile(item.dataItem);
                }}
                className={`p-3 rounded-xl border flex flex-col items-center text-center cursor-pointer transition-all hover:scale-102 select-none ${
                  isDark
                    ? 'bg-slate-900 border-slate-800 hover:border-blue-500'
                    : 'bg-white border-slate-200 hover:border-blue-400 hover:shadow-xs'
                }`}
              >
                <div className="w-16 h-16 mb-2 flex items-center justify-center rounded-lg bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  {isMedia && item.previewUrl ? (
                    <MediaPreviewImg
                      src={item.previewUrl}
                      alt={item.name}
                      mediaItem={item.mediaItem}
                      onResolveMediaUrl={onResolveMediaUrl}
                      className="w-full h-full object-cover"
                      compact
                    />
                  ) : item.kind === 'page' ? (
                    <FileMarkdownOutlined className="text-2xl text-blue-500" />
                  ) : (
                    <DatabaseOutlined className="text-2xl text-amber-500" />
                  )}
                </div>
                <span className="text-xs font-medium truncate w-full" title={item.name}>
                  {item.title || item.name}
                </span>
                <span className="text-[10px] font-mono text-slate-400 truncate w-full">
                  {item.extension?.toUpperCase()} • {formatBytes(item.size)}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {/* MODE 3: TABLE / LIST VIEW */}
      {viewMode === 'table' && visibleItems.length > 0 && (
        <div className={`rounded-xl border overflow-hidden shadow-2xs ${
          isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
        }`}>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className={`border-b ${isDark ? 'border-slate-800 bg-slate-800/40 text-slate-300' : 'border-slate-200 bg-slate-50 text-slate-600'}`}>
                  <th className="py-2.5 px-4 font-semibold">Item</th>
                  <th className="py-2.5 px-3 font-semibold">Type</th>
                  <th className="py-2.5 px-3 font-semibold">Path</th>
                  <th className="py-2.5 px-3 font-semibold">Size</th>
                  <th className="py-2.5 px-3 font-semibold">Status / Details</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {visibleItems.map(item => (
                  <tr
                    key={item.id}
                    className={`hover:bg-blue-50/30 dark:hover:bg-slate-800/60 transition-colors ${
                      isDark ? 'text-slate-200' : 'text-slate-800'
                    }`}
                  >
                    <td className="py-2.5 px-4 flex items-center gap-2.5">
                      {item.kind === 'media' && item.previewUrl ? (
                        <div
                          onClick={() => item.mediaItem && setInspectMediaItem(item.mediaItem)}
                          className="w-8 h-8 rounded border border-slate-200 dark:border-slate-700 bg-black/10 overflow-hidden shrink-0 cursor-pointer"
                        >
                          <MediaPreviewImg
                            src={item.previewUrl}
                            alt={item.name}
                            mediaItem={item.mediaItem}
                            onResolveMediaUrl={onResolveMediaUrl}
                            className="w-full h-full object-cover"
                            compact
                          />
                        </div>
                      ) : item.kind === 'page' ? (
                        <FileMarkdownOutlined className="text-base text-blue-500 shrink-0" />
                      ) : (
                        <DatabaseOutlined className="text-base text-amber-500 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <span
                          onClick={() => {
                            if (item.kind === 'media' && item.mediaItem) setInspectMediaItem(item.mediaItem);
                            if (item.kind === 'page' && item.pageItem) onSelectFile(item.pageItem);
                            if (item.kind === 'data' && item.dataItem && onSelectDataFile) onSelectDataFile(item.dataItem);
                          }}
                          className="font-medium hover:text-blue-600 cursor-pointer block truncate max-w-xs"
                        >
                          {item.title || item.name}
                        </span>
                      </div>
                    </td>
                    <td className="py-2.5 px-3">
                      <Tag color={item.kind === 'page' ? 'blue' : item.kind === 'media' ? 'emerald' : 'orange'} className="font-mono text-[10px] uppercase border-none m-0">
                        {item.extension}
                      </Tag>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-slate-400 truncate max-w-xs">
                      {item.path}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-400 text-[11px]">
                      {formatBytes(item.size)}
                    </td>
                    <td className="py-2.5 px-3">
                      {item.kind === 'page' ? (
                        <Tag color={item.isDraft ? 'warning' : 'success'} className="text-[10px] border-none m-0">
                          {item.isDraft ? 'Draft' : 'Published'}
                        </Tag>
                      ) : item.kind === 'media' ? (
                        <Button
                          size="small"
                          type="link"
                          className="p-0 text-xs text-blue-500"
                          onClick={() => {
                            const shortcode = `{{< figure src="/${item.path.replace(/^static\//, '')}" title="${item.title}" >}}`;
                            copyText(shortcode, 'Shortcode');
                          }}
                        >
                          Copy Shortcode
                        </Button>
                      ) : (
                        <span className="text-[11px] text-slate-400 font-mono">Hugo site.Data</span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <Space orientation="horizontal" size="small">
                        <Tooltip title="View / Edit">
                          <Button
                            size="small"
                            type="text"
                            icon={item.kind === 'media' ? <EyeOutlined /> : <EditOutlined />}
                            onClick={() => {
                              if (item.kind === 'media' && item.mediaItem) setInspectMediaItem(item.mediaItem);
                              if (item.kind === 'page' && item.pageItem) onSelectFile(item.pageItem);
                              if (item.kind === 'data' && item.dataItem && onSelectDataFile) onSelectDataFile(item.dataItem);
                            }}
                          />
                        </Tooltip>
                        <Popconfirm
                          title="Delete this file from repository?"
                          onConfirm={async () => {
                            if (item.kind === 'page' && item.pageItem) {
                              await onDeleteFile(item.pageItem);
                            } else if (item.kind === 'media' && item.mediaItem && onDeleteMedia) {
                              await onDeleteMedia(item.mediaItem);
                            } else if (item.kind === 'data' && item.dataItem && onDeleteDataFile) {
                              await onDeleteDataFile(item.path, item.dataItem.sha, `delete: remove ${item.path}`);
                            }
                          }}
                        >
                          <Button size="small" type="text" danger icon={<DeleteOutlined />} />
                        </Popconfirm>
                      </Space>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODAL 1: NEW FILE CREATOR (Pages, Data, Assets) */}
      <Modal
        title={
          <div className="flex items-center gap-2 text-sm font-semibold">
            <FileAddOutlined className="text-blue-600" />
            <span>Create New Hugo File</span>
          </div>
        }
        open={newFileModalOpen}
        onCancel={() => {
          setNewFileModalOpen(false);
          newFileForm.resetFields();
        }}
        onOk={() => newFileForm.submit()}
        okText="Create & Save"
        destroyOnHidden
      >
        <Form
          form={newFileForm}
          layout="vertical"
          onFinish={handleCreateNewFileSubmit}
          initialValues={{
            fileType: activeScope === 'media' && mediaEnabled ? 'asset' : activeScope === 'data' && dataEnabled ? 'data' : 'post',
            targetFolder:
              currentPath ||
              (activeScope === 'data'
                ? defaultDataPath
                : activeScope === 'media'
                ? defaultMediaPath
                : schema?.pages[0]?.folder || `${defaultContentPath}/posts`),
            archetype: schema?.pages[0]?.archetype || 'post',
            dataFormat: 'yaml',
            dataTemplate: 'list'
          }}
          className="pt-2"
        >
          <Form.Item name="fileType" label="File Kind" required>
            <Segmented
              block
              options={[
                { label: 'Hugo Page/Post (.md)', value: 'post', icon: <FileMarkdownOutlined /> },
                ...(dataEnabled
                  ? [{ label: 'Data File (.yaml/.json)', value: 'data', icon: <DatabaseOutlined /> }]
                  : []),
                ...(mediaEnabled
                  ? [{ label: 'Asset/SVG (.svg)', value: 'asset', icon: <PictureOutlined /> }]
                  : [])
              ]}
            />
          </Form.Item>

          <Form.Item
            noStyle
            shouldUpdate={(prev, curr) => prev.fileType !== curr.fileType}
          >
            {({ getFieldValue }) => {
              const fileType = getFieldValue('fileType');

              if (fileType === 'post' || fileType === 'page') {
                return (
                  <>
                    <Form.Item
                      name="title"
                      label="Document Title"
                      rules={[{ required: true, message: 'Please enter title' }]}
                    >
                      <Input
                        placeholder="e.g. Getting Started with Jamstack"
                        onChange={(e) => {
                          const val = e.target.value;
                          const slug = val.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
                          newFileForm.setFieldsValue({ fileName: slug ? `${slug}.md` : '' });
                        }}
                      />
                    </Form.Item>

                    <Row gutter={12}>
                      <Col span={14}>
                        <Form.Item
                          name="fileName"
                          label="File Name (.md)"
                          rules={[{ required: true, message: 'File name required' }]}
                        >
                          <Input placeholder="getting-started.md" addonAfter=".md" />
                        </Form.Item>
                      </Col>
                      <Col span={10}>
                        <Form.Item name="archetype" label="Schema / Archetype">
                          <Select
                            options={
                              schema && schema.pages.length > 0
                                ? schema.pages.map((p) => ({ label: p.name, value: p.archetype }))
                                : [
                                    { label: 'Post (Article)', value: 'post' },
                                    { label: 'Page (Static)', value: 'page' },
                                    { label: 'Doc (Reference)', value: 'doc' }
                                  ]
                            }
                            onChange={(arch) => {
                              const matched = schema?.pages.find((p) => p.archetype === arch);
                              if (matched?.folder) {
                                newFileForm.setFieldsValue({ targetFolder: matched.folder });
                              }
                            }}
                          />
                        </Form.Item>
                      </Col>
                    </Row>
                  </>
                );
              }

              if (fileType === 'data') {
                return (
                  <>
                    <Row gutter={12}>
                      <Col span={14}>
                        <Form.Item
                          name="fileName"
                          label="File Name"
                          rules={[{ required: true, message: 'File name required' }]}
                        >
                          <Input placeholder="team or pricing" />
                        </Form.Item>
                      </Col>
                      <Col span={10}>
                        <Form.Item name="dataFormat" label="Data Format">
                          <Select
                            options={[
                              { label: 'YAML (.yaml)', value: 'yaml' },
                              { label: 'JSON (.json)', value: 'json' },
                              { label: 'TOML (.toml)', value: 'toml' }
                            ]}
                          />
                        </Form.Item>
                      </Col>
                    </Row>

                    <Form.Item name="dataTemplate" label="Preset Structure">
                      <Select
                        options={[
                          { label: 'Array / List of Items', value: 'list' },
                          { label: 'Key-Value Map', value: 'map' },
                          { label: 'Team Directory Template', value: 'team' },
                          { label: 'Product Features Template', value: 'features' }
                        ]}
                      />
                    </Form.Item>
                  </>
                );
              }

              return (
                <Form.Item
                  name="fileName"
                  label="Asset File Name"
                  rules={[{ required: true, message: 'File name required' }]}
                >
                  <Input placeholder="icon-banner.svg or notice.txt" />
                </Form.Item>
              );
            }}
          </Form.Item>

          <Form.Item
            name="targetFolder"
            label="Target Directory"
            help="Folder inside repository to save file into"
          >
            <Input placeholder="content/posts, static/images, data..." />
          </Form.Item>
        </Form>
      </Modal>

      {/* MODAL 2: NEW FOLDER CREATOR */}
      <Modal
        title={
          <div className="flex items-center gap-2 text-sm font-semibold">
            <FolderAddOutlined className="text-amber-500" />
            <span>Create New Folder / Directory</span>
          </div>
        }
        open={newFolderModalOpen}
        onCancel={() => {
          setNewFolderModalOpen(false);
          newFolderForm.resetFields();
        }}
        onOk={() => newFolderForm.submit()}
        okText="Create Folder"
        destroyOnHidden
      >
        <Form
          form={newFolderForm}
          layout="vertical"
          onFinish={handleCreateFolderSubmit}
          className="pt-2"
        >
          <Form.Item
            name="folderName"
            label="Folder Name"
            rules={[{ required: true, message: 'Please enter folder name' }]}
            help="Alphanumeric slug, e.g. 'tutorials', 'illustrations', '2026'"
          >
            <Input placeholder="e.g. guides" autoFocus />
          </Form.Item>

          <Form.Item
            name="parentFolder"
            label="Parent Folder"
            help="Where this new directory will be created"
          >
            <Select
              showSearch
              options={[
                { label: '/ (Root Directory)', value: '' },
                ...allDirectories.map(d => ({ label: `/${d}`, value: d }))
              ]}
            />
          </Form.Item>
        </Form>
      </Modal>

      {/* MODAL 3: MEDIA UPLOADER (DRAG & DROP) */}
      <Modal
        title={
          <div className="flex items-center gap-2 text-sm font-semibold">
            <CloudUploadOutlined className="text-emerald-500" />
            <span>Upload Image or Asset</span>
          </div>
        }
        open={uploadModalOpen}
        onCancel={() => {
          setUploadModalOpen(false);
          setUploadPendingFile(null);
        }}
        onOk={handleConfirmMediaUpload}
        okText="Commit and Upload"
        confirmLoading={isUploading}
        okButtonProps={{ disabled: !uploadPendingFile }}
        destroyOnHidden
      >
        <div className="space-y-4 pt-2">
          <Dragger
            accept="image/*,.svg,.ico,.webp,.avif"
            multiple={false}
            showUploadList={false}
            customRequest={() => {}}
            onChange={handleMediaFileChange}
            className="p-4"
          >
            <p className="ant-upload-drag-icon">
              <InboxOutlined className="text-3xl text-emerald-500" />
            </p>
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Click or drag image to this area to upload
            </p>
            <p className="text-[11px] text-slate-400">
              Supports PNG, JPG, WebP, SVG, AVIF, GIF
            </p>
          </Dragger>

          {uploadPendingFile && (
            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 flex items-center gap-3">
              <img
                src={uploadPendingFile.base64}
                alt="preview"
                className="w-14 h-14 object-cover rounded border border-slate-200 dark:border-slate-700"
              />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold truncate">{uploadPendingFile.name}</p>
                <p className="text-[10px] text-slate-400 font-mono">
                  Target: {currentPath || defaultMediaPath}/{uploadPendingFile.name.replace(/[^a-zA-Z0-9._-]/g, '_')}
                </p>
              </div>
            </div>
          )}

          <div>
            <label className="text-xs font-medium text-slate-600 dark:text-slate-400 block mb-1">
              Commit Message:
            </label>
            <Input
              value={uploadCommitMsg}
              onChange={e => setUploadCommitMsg(e.target.value)}
              className="text-xs font-mono"
            />
          </div>
        </div>
      </Modal>

      {/* MODAL 4: NICE BIG IMAGE INSPECT / FULLSCREEN MODAL */}
      <Modal
        open={Boolean(inspectMediaItem)}
        onCancel={() => {
          setInspectMediaItem(null);
          setInspectZoom(1);
        }}
        footer={null}
        width={850}
        destroyOnHidden
        title={
          <div className="flex items-center justify-between pr-8">
            <div className="flex items-center gap-2">
              <PictureOutlined className="text-emerald-500" />
              <span className="font-semibold text-sm">{inspectMediaItem?.name}</span>
            </div>
            <span className="text-xs font-mono text-slate-400">
              {inspectMediaItem?.path}
            </span>
          </div>
        }
      >
        {inspectMediaItem && (
          <div className="space-y-4 pt-2">
            {/* BIG HIGH-RES IMAGE DISPLAY */}
            <div className="relative w-full h-96 rounded-xl bg-slate-950 flex items-center justify-center overflow-hidden border border-slate-800">
              <MediaPreviewImg
                src={inspectMediaItem.url}
                alt={inspectMediaItem.name}
                mediaItem={inspectMediaItem}
                onResolveMediaUrl={onResolveMediaUrl}
                style={{ transform: `scale(${inspectZoom})`, transition: 'transform 0.2s ease' }}
                className="max-h-full max-w-full object-contain p-2"
              />

              {/* Zoom Controls Overlay */}
              <div className="absolute bottom-3 right-3 flex items-center gap-1 bg-black/70 backdrop-blur-xs p-1 rounded-lg border border-white/10">
                <Button
                  size="small"
                  type="text"
                  icon={<ZoomOutOutlined />}
                  onClick={() => setInspectZoom(prev => Math.max(0.5, prev - 0.25))}
                  className="text-white hover:text-blue-400"
                />
                <span className="text-[11px] font-mono text-white px-1">
                  {Math.round(inspectZoom * 100)}%
                </span>
                <Button
                  size="small"
                  type="text"
                  icon={<ZoomInOutlined />}
                  onClick={() => setInspectZoom(prev => Math.min(3, prev + 0.25))}
                  className="text-white hover:text-blue-400"
                />
                <Button
                  size="small"
                  type="text"
                  onClick={() => setInspectZoom(1)}
                  className="text-[10px] text-white/80 hover:text-white px-1"
                >
                  Reset
                </Button>
              </div>
            </div>

            {/* QUICK EMBED & SHORTCODE GENERATOR */}
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60">
              <h4 className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-2">
                Hugo Jamstack Embed Snippets
              </h4>
              <Tabs
                defaultActiveKey="shortcode"
                size="small"
                items={[
                  {
                    key: 'shortcode',
                    label: 'Hugo Figure Shortcode',
                    children: (
                      <div className="flex items-center gap-2">
                        <Input
                          readOnly
                          value={`{{< figure src="/${inspectMediaItem.path.replace(/^static\//, '')}" title="${inspectMediaItem.name}" alt="${inspectMediaItem.name}" >}}`}
                          className="font-mono text-xs bg-white dark:bg-slate-950"
                        />
                        <Button
                          icon={<CopyOutlined />}
                          onClick={() => {
                            const sc = `{{< figure src="/${inspectMediaItem.path.replace(/^static\//, '')}" title="${inspectMediaItem.name}" alt="${inspectMediaItem.name}" >}}`;
                            copyText(sc, 'Hugo Shortcode');
                          }}
                        >
                          Copy
                        </Button>
                      </div>
                    )
                  },
                  {
                    key: 'markdown',
                    label: 'Markdown Syntax',
                    children: (
                      <div className="flex items-center gap-2">
                        <Input
                          readOnly
                          value={`![${inspectMediaItem.name}](/${inspectMediaItem.path.replace(/^static\//, '')})`}
                          className="font-mono text-xs bg-white dark:bg-slate-950"
                        />
                        <Button
                          icon={<CopyOutlined />}
                          onClick={() => {
                            const md = `![${inspectMediaItem.name}](/${inspectMediaItem.path.replace(/^static\//, '')})`;
                            copyText(md, 'Markdown Embed');
                          }}
                        >
                          Copy
                        </Button>
                      </div>
                    )
                  },
                  {
                    key: 'asset-pipeline',
                    label: 'Hugo Resource Pipeline',
                    children: (
                      <div className="flex items-center gap-2">
                        <Input
                          readOnly
                          value={`{{ with resources.Get "${inspectMediaItem.path.replace(/^(static|assets)\//, '')}" }}{{ .RelPermalink }}{{ end }}`}
                          className="font-mono text-xs bg-white dark:bg-slate-950"
                        />
                        <Button
                          icon={<CopyOutlined />}
                          onClick={() => {
                            const pipe = `{{ with resources.Get "${inspectMediaItem.path.replace(/^(static|assets)\//, '')}" }}{{ .RelPermalink }}{{ end }}`;
                            copyText(pipe, 'Asset Pipeline Snippet');
                          }}
                        >
                          Copy
                        </Button>
                      </div>
                    )
                  },
                  {
                    key: 'html',
                    label: 'HTML <img> Tag',
                    children: (
                      <div className="flex items-center gap-2">
                        <Input
                          readOnly
                          value={`<img src="/${inspectMediaItem.path.replace(/^static\//, '')}" alt="${inspectMediaItem.name}" loading="lazy" />`}
                          className="font-mono text-xs bg-white dark:bg-slate-950"
                        />
                        <Button
                          icon={<CopyOutlined />}
                          onClick={() => {
                            const tag = `<img src="/${inspectMediaItem.path.replace(/^static\//, '')}" alt="${inspectMediaItem.name}" loading="lazy" />`;
                            copyText(tag, 'HTML Tag');
                          }}
                        >
                          Copy
                        </Button>
                      </div>
                    )
                  }
                ]}
              />
            </div>

            {/* METADATA & ACTIONS */}
            <div className="flex items-center justify-between text-xs text-slate-500 pt-1">
              <div className="flex items-center gap-3">
                <span>Size: <strong className="text-slate-800 dark:text-slate-200">{formatBytes(inspectMediaItem.size)}</strong></span>
                <span>SHA: <code className="font-mono text-[10px]">{inspectMediaItem.sha?.slice(0, 7)}</code></span>
              </div>

              <div className="flex items-center gap-2">
                <a href={inspectMediaItem.url} target="_blank" rel="noopener noreferrer" download={inspectMediaItem.name}>
                  <Button size="small" icon={<DownloadOutlined />}>
                    Download
                  </Button>
                </a>
                {onDeleteMedia && (
                  <Popconfirm
                    title="Delete this image asset from repository?"
                    onConfirm={async () => {
                      await onDeleteMedia(inspectMediaItem);
                      setInspectMediaItem(null);
                    }}
                  >
                    <Button size="small" danger icon={<DeleteOutlined />}>
                      Delete Image
                    </Button>
                  </Popconfirm>
                )}
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
