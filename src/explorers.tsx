import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert, App, Breadcrumb, Button, Empty, Flex, Form, Input, InputNumber, Modal, Popconfirm,
  Segmented, Select, Space, Switch, Table, Tabs, Tag, Typography, Upload
} from 'antd';
import {
  AppstoreOutlined, ArrowLeftOutlined, BarsOutlined, CodeOutlined, CopyOutlined, DatabaseOutlined,
  DeleteOutlined, EditOutlined, FileMarkdownOutlined, FileTextOutlined, FolderAddOutlined,
  FolderOutlined, HomeOutlined, PictureOutlined, PlusOutlined, SearchOutlined, UploadOutlined
} from '@ant-design/icons';
import {
  BlockSchemaDef, CollectionSchema, HugoDataFile, HugoFile, HugoLayoutFile,
  HugoMediaItem, RawFileEntry, SchemaFieldDef, SiteSchemaBundle
} from './types';
import {
  extractDataSchemaComment, filterCollectionItems, formatBytes, inferDataSchema, isHugoConfigPath, normPath,
  serializeDataContent, slugify, stripSchemaMeta, validateFieldValue
} from './hugo';

const { Text, Title } = Typography;
const { TextArea } = Input;

interface ExplorerEntry {
  key: string;
  name: string;
  path: string;
  kind: 'folder' | 'page' | 'data' | 'media' | 'layout';
  meta: string;
  size: number;
  page?: HugoFile;
  data?: HugoDataFile;
  media?: HugoMediaItem;
  layout?: HugoLayoutFile;
}

/* ==================== VISUAL SCHEMA-DRIVEN DATA & CONFIG EDITOR ==================== */
export const DataFileEditorView: React.FC<{
  dataFile: HugoDataFile;
  allMedia: HugoMediaItem[];
  onBack: () => void;
  onAutoSaveData: (path: string, nextRaw: string) => void;
  onDeleteDataFile?: (path: string) => void;
}> = ({ dataFile, allMedia, onBack, onAutoSaveData, onDeleteDataFile }) => {
  const { message } = App.useApp();
  const [mode, setMode] = useState<'visual' | 'raw'>('visual');
  const [rawText, setRawText] = useState(dataFile.raw);
  const [editingRowIdx, setEditingRowIdx] = useState<number | null>(null);
  useEffect(() => { setRawText(dataFile.raw); setEditingRowIdx(null); }, [dataFile.path]);

  const schema: BlockSchemaDef = useMemo(() => dataFile.schema || inferDataSchema(dataFile.parsed, dataFile.path), [dataFile]);
  const cleanData = useMemo(() => stripSchemaMeta(dataFile.parsed), [dataFile.parsed]);
  const isConfig = isHugoConfigPath(dataFile.path);
  const prefixKey = isConfig ? 'site' : dataFile.name.replace(/\.[^.]+$/, '');

  const persistParsed = (nextVal: any) => {
    let serialized = serializeDataContent(nextVal, dataFile.format);
    const schemaComment = dataFile.format !== 'json' ? extractDataSchemaComment(dataFile.raw) : null;
    if (schemaComment) serialized = schemaComment + serialized;
    else if (dataFile.format === 'json' && dataFile.parsed?._schema) {
      serialized = serializeDataContent({ _schema: dataFile.parsed._schema, ...(Array.isArray(nextVal) ? { items: nextVal } : nextVal) }, 'json');
    }
    setRawText(serialized);
    onAutoSaveData(dataFile.path, serialized);
  };

  const getByDot = (obj: any, path: string): any => path.split('.').reduce((acc, k) => (acc && typeof acc === 'object' ? acc[k] : undefined), obj);
  const setByDot = (obj: any, path: string, val: any): any => {
    const parts = path.split('.');
    const root = { ...(obj && typeof obj === 'object' ? obj : {}) };
    let cur: any = root;
    for (let i = 0; i < parts.length - 1; i++) { cur[parts[i]] = cur[parts[i]] && typeof cur[parts[i]] === 'object' ? { ...cur[parts[i]] } : {}; cur = cur[parts[i]]; }
    cur[parts[parts.length - 1]] = val;
    return root;
  };

  const renderFieldControl = (field: SchemaFieldDef, value: any, onChange: (next: any) => void) => {
    const err = validateFieldValue(field, value);
    return (
      <Form.Item
        key={field.key}
        label={
          <Flex justify="space-between" align="center" style={{ width: '100%' }}>
            <span>{field.label}</span>
            <Button size="small" type="text" icon={<CopyOutlined />} onClick={() => {
              const snip = `{{< data "${prefixKey}.${field.key}" >}}`;
              if (navigator.clipboard?.writeText) {
                navigator.clipboard.writeText(snip)
                  .then(() => message.success(`Copied ${snip}`))
                  .catch(() => message.warning('Clipboard access unavailable in this browser context'));
              } else {
                message.info(snip);
              }
            }} />
          </Flex>
        }
        validateStatus={err ? 'error' : undefined}
        help={err || field.description}
      >
        {field.type === 'boolean' ? <Switch checked={Boolean(value)} onChange={onChange} /> :
          field.type === 'number' ? <InputNumber style={{ width: '100%' }} value={value !== undefined && value !== '' && value !== null && !Number.isNaN(Number(value)) ? Number(value) : undefined} onChange={onChange} /> :
          field.type === 'text' ? <TextArea rows={3} value={value !== undefined ? String(value) : ''} onChange={(e) => onChange(e.target.value)} /> :
          field.type === 'select' ? <Select allowClear value={value} onChange={onChange} options={(field.options || []).map((o) => ({ label: o, value: o }))} /> :
          field.type === 'list' ? <Select mode="tags" value={Array.isArray(value) ? value : []} onChange={onChange} /> :
          field.type === 'media' ? <Select allowClear showSearch value={value} onChange={onChange} options={allMedia.map((m) => ({ value: '/' + m.path.replace(/^(static|assets)\//, ''), label: m.name }))} /> :
          <Input value={value !== undefined ? String(value) : ''} onChange={(e) => onChange(e.target.value)} />}
      </Form.Item>
    );
  };

  const listItems: any[] = Array.isArray(cleanData) ? cleanData : Array.isArray(cleanData?.items) ? cleanData.items : [];
  const isListMode = schema.mode === 'list' || Array.isArray(cleanData) || Array.isArray(cleanData?.items);
  const fields = schema.params || [];
  const sections = Array.from(new Set(fields.map((f) => f.section || 'General')));

  return (
    <div className="dw-page-wrap">
      <Flex justify="space-between" align="center" wrap gap={10} style={{ marginBottom: 16 }}>
        <Space>
          <Button icon={<ArrowLeftOutlined />} onClick={onBack}>Back</Button>
          <Title level={4} style={{ margin: 0 }}>{schema.label || dataFile.name}</Title>
          <Text type="secondary" className="dw-mono" style={{ fontSize: 12 }}>{dataFile.path}</Text>
          <Tag variant="filled" color="success">Auto-saved</Tag>
        </Space>
        <Space>
          <Segmented size="small" value={mode} onChange={(v) => setMode(v as 'visual' | 'raw')} options={[{ label: 'Schema Form', value: 'visual' }, { label: 'Raw Source', value: 'raw' }]} />
          {!isConfig && onDeleteDataFile && (
            <Popconfirm title="Delete data file?" okButtonProps={{ danger: true }} onConfirm={() => { onDeleteDataFile(dataFile.path); onBack(); }}>
              <Button danger icon={<DeleteOutlined />} />
            </Popconfirm>
          )}
        </Space>
      </Flex>

      {mode === 'raw' ? (
        <div className="dw-surface-card" style={{ padding: 16 }}>
          <TextArea className="dw-mono" value={rawText} spellCheck={false} autoSize={{ minRows: 18, maxRows: 42 }} onChange={(e) => { setRawText(e.target.value); onAutoSaveData(dataFile.path, e.target.value); }} />
        </div>
      ) : isListMode ? (
        <div className="dw-surface-card" style={{ padding: 16 }}>
          <Flex justify="space-between" align="center" style={{ marginBottom: 12 }}>
            <Text type="secondary">{schema.description || `${listItems.length} items`}</Text>
            <Button type="primary" size="small" icon={<PlusOutlined />} onClick={() => {
              const blank: Record<string, any> = {};
              fields.forEach((f) => { blank[f.key] = f.defaultValue ?? ''; });
              const nextList = [...listItems, blank];
              persistParsed(Array.isArray(cleanData) ? nextList : { ...cleanData, items: nextList });
              setEditingRowIdx(nextList.length - 1);
            }}>Add Item</Button>
          </Flex>
          <Table
            rowKey="__rowIdx" dataSource={listItems.map((r, i) => ({ ...(r && typeof r === 'object' ? r : { value: r }), __rowIdx: i }))} pagination={false} scroll={{ x: 540 }}
            columns={[
              ...fields.slice(0, 4).map((f) => ({ title: f.label, dataIndex: f.key, key: f.key, render: (val: any) => <Text ellipsis style={{ maxWidth: 220 }}>{val !== undefined ? String(val) : '—'}</Text> })),
              {
                title: 'Actions', key: 'actions', width: 110,
                render: (_: any, __: any, idx: number) => (
                  <Space size={4}>
                    <Button size="small" icon={<EditOutlined />} onClick={() => setEditingRowIdx(idx)} />
                    <Popconfirm title="Delete row?" onConfirm={() => { const nextList = listItems.filter((_, i) => i !== idx); persistParsed(Array.isArray(cleanData) ? nextList : { ...cleanData, items: nextList }); }}>
                      <Button size="small" danger icon={<DeleteOutlined />} />
                    </Popconfirm>
                  </Space>
                )
              }
            ]}
          />
          <Modal title={`Edit Item #${(editingRowIdx ?? 0) + 1}`} open={editingRowIdx !== null} onCancel={() => setEditingRowIdx(null)} footer={<Button type="primary" onClick={() => setEditingRowIdx(null)}>Done</Button>}>
            {editingRowIdx !== null && listItems[editingRowIdx] && (
              <Form layout="vertical">
                {fields.map((f) => renderFieldControl(f, listItems[editingRowIdx][f.key], (val) => {
                  const nextList = listItems.map((row, i) => (i === editingRowIdx ? { ...row, [f.key]: val } : row));
                  persistParsed(Array.isArray(cleanData) ? nextList : { ...cleanData, items: nextList });
                }))}
              </Form>
            )}
          </Modal>
        </div>
      ) : (
        <div className="dw-surface-card" style={{ padding: 20 }}>
          {schema.description && <Alert type="info" showIcon title={schema.description} style={{ marginBottom: 16 }} />}
          <Tabs items={sections.map((sec) => ({
            key: sec, label: sec,
            children: <Form layout="vertical" style={{ maxWidth: 680 }}>{fields.filter((f) => (f.section || 'General') === sec).map((f) => renderFieldControl(f, getByDot(cleanData, f.key), (val) => persistParsed(setByDot(cleanData, f.key, val))))}</Form>
          }))} />
        </div>
      )}
    </div>
  );
};

const MediaPreviewImage: React.FC<{
  media: HugoMediaItem;
  style: React.CSSProperties;
  onResolveMedia?: (item: HugoMediaItem) => Promise<string | null>;
}> = ({ media, style, onResolveMedia }) => {
  const [fallbackUrl, setFallbackUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFallbackUrl(null);
    setFailed(false);
  }, [media.path, media.url]);

  const src = fallbackUrl || media.url;
  if (!src || failed) {
    return (
      <Flex align="center" justify="center" style={{ ...style, background: 'var(--bg-subdued)', color: 'var(--text-muted)', borderRadius: 6 }}>
        <Space><PictureOutlined /><span>Preview unavailable</span></Space>
      </Flex>
    );
  }
  return (
    <img
      src={src}
      alt={media.name}
      referrerPolicy="no-referrer"
      style={style}
      onError={async () => {
        if (!fallbackUrl && onResolveMedia) {
          const dataUrl = await onResolveMedia(media);
          if (dataUrl) { setFallbackUrl(dataUrl); return; }
        }
        setFailed(true);
      }}
    />
  );
};

/* ==================== UNIFIED COLLECTION & FILE EXPLORER ==================== */
export const UnifiedExplorer: React.FC<{
  collection: CollectionSchema;
  files: HugoFile[];
  mediaItems: HugoMediaItem[];
  dataFiles: HugoDataFile[];
  layoutFiles: HugoLayoutFile[];
  allPaths?: string[];
  configRaw: string;
  configPath: string;
  siteSchema: SiteSchemaBundle;
  onOpenPage: (file: HugoFile) => void;
  onOpenData: (df: HugoDataFile) => void;
  onCreatePage: (path: string, title: string, layout?: string) => void;
  onSaveRawFile: (path: string, nextRaw: string) => void;
  onDeletePath: (path: string) => void;
  onRenamePath: (oldPath: string, newPath: string) => void;
  onDuplicateFile: (file: HugoFile) => void;
  onCreateFolder: (folderPath: string) => void;
  onUploadMedia: (filename: string, dataUrl: string) => Promise<void> | void;
  onDeleteMedia: (item: HugoMediaItem) => Promise<void> | void;
  onResolveMedia?: (item: HugoMediaItem) => Promise<string | null>;
}> = ({
  collection, files, mediaItems, dataFiles, layoutFiles, allPaths, configPath, siteSchema,
  onOpenPage, onOpenData, onCreatePage, onSaveRawFile, onDeletePath, onRenamePath, onDuplicateFile, onCreateFolder, onUploadMedia, onDeleteMedia, onResolveMedia
}) => {
  const { message } = App.useApp();
  const [currentDir, setCurrentDir] = useState(normPath(collection.pathPrefix));
  const [browseAll, setBrowseAll] = useState(false);
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  useEffect(() => {
    setCurrentDir(normPath(collection.pathPrefix));
    setBrowseAll(false);
    setSearch('');
  }, [collection.id, collection.pathPrefix]);

  const [newFileOpen, setNewFileOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newFilename, setNewFilename] = useState('');
  const [nameTouched, setNameTouched] = useState(false);
  const [newLayout, setNewLayout] = useState<string | undefined>(collection.defaultLayout);
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [rawModalEntry, setRawModalEntry] = useState<RawFileEntry | null>(null);
  const [rawDraft, setRawDraft] = useState('');
  const [previewMedia, setPreviewMedia] = useState<HugoMediaItem | null>(null);
  const [renameTarget, setRenameTarget] = useState<{ oldPath: string; value: string } | null>(null);

  const filtered = useMemo(
    () => browseAll ? { pages: files, media: mediaItems, data: dataFiles, layouts: layoutFiles } : filterCollectionItems(collection, files, mediaItems, dataFiles, layoutFiles, configPath),
    [browseAll, collection, files, mediaItems, dataFiles, layoutFiles, configPath]
  );

  const entries: ExplorerEntry[] = useMemo(() => {
    const folders = new Set<string>();
    const items: ExplorerEntry[] = [];
    const registerFolderFromPath = (path: string) => {
      const p = normPath(path);
      if (search.trim()) return;
      if (currentDir && !p.startsWith(`${currentDir}/`)) return;
      const rel = currentDir ? p.slice(currentDir.length + 1) : p;
      const slash = rel.indexOf('/');
      if (slash > 0) folders.add(currentDir ? `${currentDir}/${rel.slice(0, slash)}` : rel.slice(0, slash));
    };
    const addRel = (path: string, build: () => ExplorerEntry) => {
      const p = normPath(path);
      if (search.trim()) { if (p.toLowerCase().includes(search.trim().toLowerCase())) items.push(build()); return; }
      if (currentDir && !p.startsWith(`${currentDir}/`) && p !== currentDir) {
        if (currentDir === 'data' && isHugoConfigPath(p, configPath)) items.push(build());
        return;
      }
      const rel = currentDir ? p.slice(currentDir.length + 1) : p;
      const slash = rel.indexOf('/');
      if (slash > 0) folders.add(currentDir ? `${currentDir}/${rel.slice(0, slash)}` : rel.slice(0, slash));
      else items.push(build());
    };
    (allPaths || []).forEach((p) => { if (p.endsWith('/.gitkeep')) registerFolderFromPath(p); });
    filtered.pages.forEach((f) => addRel(f.path, () => ({ key: f.path, name: f.frontmatter.title || f.name, path: f.path, kind: 'page', meta: f.frontmatter.layout || (f.type === 'post' ? 'Post' : 'Page'), size: f.size, page: f })));
    filtered.data.forEach((d) => addRel(d.path, () => ({ key: d.path, name: d.schema?.label || d.name, path: d.path, kind: 'data', meta: d.format.toUpperCase(), size: d.size, data: d })));
    filtered.media.forEach((m) => addRel(m.path, () => ({ key: m.path, name: m.name, path: m.path, kind: 'media', meta: 'Image', size: m.size, media: m })));
    filtered.layouts.forEach((l) => addRel(l.path, () => ({ key: l.path, name: l.schema?.label || l.name, path: l.path, kind: 'layout', meta: l.kind, size: l.size, layout: l })));

    const folderRows: ExplorerEntry[] = Array.from(folders).sort().map((fp) => ({ key: `dir:${fp}`, name: fp.split('/').pop() || fp, path: fp, kind: 'folder', meta: 'Folder', size: 0 }));
    return [...folderRows, ...items];
  }, [filtered, allPaths, currentDir, search, configPath]);

  const openEntry = (entry: ExplorerEntry) => {
    if (entry.kind === 'folder') setCurrentDir(entry.path);
    else if (entry.page) onOpenPage(entry.page);
    else if (entry.data) onOpenData(entry.data);
    else if (entry.media) setPreviewMedia(entry.media);
    else if (entry.layout) {
      setRawModalEntry({ path: entry.path, name: entry.name, kind: 'layout', raw: entry.layout.raw, size: entry.layout.size });
      setRawDraft(entry.layout.raw);
    }
  };

  const crumbs = currentDir ? currentDir.split('/') : [];

  return (
    <div className="dw-page-wrap">
      <Flex justify="space-between" align="center" wrap gap={12} style={{ marginBottom: 14 }}>
        <div>
          <Title level={4} style={{ margin: 0 }}>{collection.label}</Title>
          <Breadcrumb style={{ marginTop: 4 }} items={[
            { title: <a onClick={() => setCurrentDir('')}><HomeOutlined /></a> },
            ...crumbs.map((seg, idx) => ({ title: <a onClick={() => setCurrentDir(crumbs.slice(0, idx + 1).join('/'))}>{seg}</a> }))
          ]} />
        </div>
        <Space wrap>
          <Input allowClear prefix={<SearchOutlined />} placeholder="Filter files…" value={search} onChange={(e) => setSearch(e.target.value)} style={{ width: 200 }} />
          <Button type={browseAll ? 'primary' : 'default'} onClick={() => { setBrowseAll((v) => !v); setCurrentDir(browseAll ? normPath(collection.pathPrefix) : ''); }}>
            {browseAll ? 'Showing all files' : 'Browse all files'}
          </Button>
          <Segmented value={viewMode} onChange={(v) => setViewMode(v as 'list' | 'grid')} options={[{ value: 'list', icon: <BarsOutlined /> }, { value: 'grid', icon: <AppstoreOutlined /> }]} />
          <Button icon={<FolderAddOutlined />} onClick={() => setNewFolderOpen(true)}>New folder</Button>
          <Upload showUploadList={false} beforeUpload={(file) => {
            const reader = new FileReader();
            reader.onload = async () => {
              try {
                await onUploadMedia(`${currentDir || siteSchema.mediaPath || 'static/images'}/${file.name}`, String(reader.result || ''));
                message.success(`Uploaded ${file.name}`);
              } catch (err: any) {
                message.error(err?.message || `Failed uploading ${file.name}`);
              }
            };
            reader.readAsDataURL(file);
            return false;
          }}>
            <Button icon={<UploadOutlined />}>Upload</Button>
          </Upload>
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setNewFileOpen(true)}>New file</Button>
        </Space>
      </Flex>

      {entries.length === 0 ? (
        <div className="dw-surface-card" style={{ padding: 40, textAlign: 'center' }}>
          <Empty description={search ? 'No files match your filter.' : 'No files found in this folder.'} image={Empty.PRESENTED_IMAGE_SIMPLE}>
            <Space wrap>
              {search && <Button onClick={() => setSearch('')}>Clear filter</Button>}
              {!browseAll && (files.length > 0 || dataFiles.length > 0 || mediaItems.length > 0) && (
                <Button onClick={() => { setBrowseAll(true); setCurrentDir(''); setSearch(''); }}>
                  Show all files ({files.length + dataFiles.length + mediaItems.length})
                </Button>
              )}
              <Button type="primary" icon={<PlusOutlined />} onClick={() => setNewFileOpen(true)}>Create first file</Button>
            </Space>
          </Empty>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="dw-card-grid">
          {entries.map((entry) => (
            <div key={entry.key} className="dw-surface-card" style={{ padding: 14, cursor: 'pointer' }} onClick={() => openEntry(entry)}>
              {entry.media && <MediaPreviewImage media={entry.media} onResolveMedia={onResolveMedia} style={{ width: '100%', height: 120, objectFit: 'cover', borderRadius: 6, marginBottom: 10 }} />}
              <Flex justify="space-between" align="center">
                <Space>
                  {entry.kind === 'folder' ? <FolderOutlined /> : entry.kind === 'data' ? <DatabaseOutlined /> : entry.kind === 'media' ? <PictureOutlined /> : <FileMarkdownOutlined />}
                  <Text strong ellipsis style={{ maxWidth: 160 }}>{entry.name}</Text>
                </Space>
                <Text type="secondary" style={{ fontSize: 12 }}>{entry.meta}</Text>
              </Flex>
              <Text type="secondary" className="dw-mono" ellipsis style={{ fontSize: 11, display: 'block', marginTop: 4 }}>{entry.path}</Text>
            </div>
          ))}
        </div>
      ) : (
        <div className="dw-surface-card" style={{ overflow: 'hidden' }}>
          <Table rowKey="key" dataSource={entries} pagination={false} scroll={{ x: 640 }} columns={[
            {
              title: 'Name', key: 'name',
              render: (_: any, entry) => (
                <a onClick={() => openEntry(entry)}>
                  <Space>
                    {entry.kind === 'folder' ? <FolderOutlined /> : entry.kind === 'data' ? <DatabaseOutlined /> : entry.kind === 'media' ? <PictureOutlined /> : entry.kind === 'layout' ? <CodeOutlined /> : <FileTextOutlined />}
                    <Text strong>{entry.name}</Text>
                    <Text type="secondary" className="dw-mono" style={{ fontSize: 11 }}>{entry.path}</Text>
                  </Space>
                </a>
              )
            },
            { title: 'Type / Status', dataIndex: 'meta', width: 140, render: (m: string) => <Tag variant="filled">{m}</Tag> },
            { title: 'Size', dataIndex: 'size', width: 100, render: (s: number, entry) => entry.kind === 'folder' ? '—' : <span className="dw-tabular">{formatBytes(s)}</span> },
            {
              title: 'Actions', key: 'act', width: 150,
              render: (_: any, entry) => entry.kind === 'folder' ? (
                <Popconfirm title={`Delete folder "${entry.name}"?`} okButtonProps={{ danger: true }} onConfirm={() => onDeletePath(entry.path)}>
                  <Button size="small" danger type="text" icon={<DeleteOutlined />} />
                </Popconfirm>
              ) : (
                <Space size={4}>
                  {entry.page && <Button size="small" type="text" icon={<CopyOutlined />} onClick={() => onDuplicateFile(entry.page!)} />}
                  <Button size="small" type="text" icon={<EditOutlined />} onClick={() => setRenameTarget({ oldPath: entry.path, value: entry.path })} />
                  <Popconfirm title={`Delete ${entry.name}?`} okButtonProps={{ danger: true }} onConfirm={() => entry.media ? onDeleteMedia(entry.media) : onDeletePath(entry.path)}>
                    <Button size="small" danger type="text" icon={<DeleteOutlined />} />
                  </Popconfirm>
                </Space>
              )
            }
          ]} />
        </div>
      )}

      <Modal title="Create New File" open={newFileOpen} onCancel={() => setNewFileOpen(false)} onOk={() => {
        const base = currentDir || normPath(collection.pathPrefix) || 'content';
        const isDataDir = base === 'data' || base.startsWith('data/');
        const rawSlug = (newFilename || slugify(newTitle) || 'untitled').trim();
        if (isDataDir) {
          const fname = /\.(ya?ml|json|toml)$/i.test(rawSlug) ? rawSlug : `${rawSlug}.yaml`;
          onSaveRawFile(`${base}/${fname}`, `# ${newTitle || fname}\ntitle: "${newTitle || 'New Data'}"\n`);
        } else {
          const fname = rawSlug.replace(/\.md$/i, '') + '.md';
          onCreatePage(`${base}/${fname}`, newTitle || 'New Page', newLayout);
        }
        setNewFileOpen(false); setNewTitle(''); setNewFilename(''); setNameTouched(false);
      }}>
        <Form layout="vertical">
          <Form.Item label="Title"><Input value={newTitle} onChange={(e) => { setNewTitle(e.target.value); if (!nameTouched) setNewFilename(slugify(e.target.value)); }} placeholder="Release Notes" /></Form.Item>
          <Form.Item label="File name">
            <Space.Compact style={{ width: '100%' }}>
              <Input value={newFilename} onChange={(e) => { setNameTouched(true); setNewFilename(e.target.value); }} placeholder="release-notes" />
              <Space.Addon>{(currentDir || normPath(collection.pathPrefix)).startsWith('data') ? '.yaml' : '.md'}</Space.Addon>
            </Space.Compact>
          </Form.Item>
          {!(currentDir || normPath(collection.pathPrefix)).startsWith('data') && (
            <Form.Item label="Page template (optional)">
              <Select allowClear value={newLayout} onChange={setNewLayout} options={[
                ...Object.entries(siteSchema.templateSchemas || {}).map(([p, s]) => ({ value: p.replace(/^layouts\//, '').replace(/\.html$/, ''), label: s.label || p })),
                ...layoutFiles.filter((l) => l.kind === 'template').map((l) => ({ value: l.name, label: l.schema?.label || l.name }))
              ]} />
            </Form.Item>
          )}
        </Form>
      </Modal>

      <Modal title="Create Folder" open={newFolderOpen} onCancel={() => setNewFolderOpen(false)} onOk={() => {
        if (!newFolderName.trim()) return;
        onCreateFolder(currentDir ? `${currentDir}/${normPath(newFolderName)}` : normPath(newFolderName));
        setNewFolderOpen(false); setNewFolderName('');
      }}>
        <Input value={newFolderName} onChange={(e) => setNewFolderName(e.target.value)} placeholder="folder-name" />
      </Modal>

      <Modal title="Rename / Move File" open={Boolean(renameTarget)} onCancel={() => setRenameTarget(null)} onOk={() => {
        if (renameTarget && renameTarget.value.trim() && renameTarget.value !== renameTarget.oldPath) {
          onRenamePath(renameTarget.oldPath, renameTarget.value.trim());
        }
        setRenameTarget(null);
      }}>
        <Input className="dw-mono" value={renameTarget?.value || ''} onChange={(e) => renameTarget && setRenameTarget({ ...renameTarget, value: e.target.value })} />
      </Modal>

      <Modal title={rawModalEntry?.path} open={Boolean(rawModalEntry)} onCancel={() => setRawModalEntry(null)} width={760} onOk={() => { if (rawModalEntry) onSaveRawFile(rawModalEntry.path, rawDraft); setRawModalEntry(null); }}>
        <TextArea className="dw-mono" rows={16} value={rawDraft} onChange={(e) => setRawDraft(e.target.value)} spellCheck={false} />
      </Modal>

      <Modal title={previewMedia?.name} open={Boolean(previewMedia)} onCancel={() => setPreviewMedia(null)} footer={null}>
        {previewMedia && <Space orientation="vertical" style={{ width: '100%' }}><MediaPreviewImage media={previewMedia} onResolveMedia={onResolveMedia} style={{ width: '100%', maxHeight: 360, objectFit: 'contain' }} /><Input readOnly className="dw-mono" value={`/${previewMedia.path.replace(/^(static|assets)\//, '')}`} /></Space>}
      </Modal>
    </div>
  );
};
