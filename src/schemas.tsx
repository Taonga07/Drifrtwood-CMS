import React, { useMemo, useRef, useState } from 'react';
import {
  Alert, App, Button, Empty, Flex, Form, Input, Modal, Popconfirm,
  Select, Space, Switch, Table, Tabs, Tag, Typography
} from 'antd';
import {
  AppstoreOutlined, CodeOutlined, DashboardOutlined, DatabaseOutlined, DeleteOutlined,
  DownloadOutlined, FolderOutlined, GithubOutlined, PlusOutlined, RollbackOutlined,
  SettingOutlined, ThunderboltOutlined, UploadOutlined, UserOutlined
} from '@ant-design/icons';
import {
  ACCENT_HEX, AccentColor, BlockSchemaDef, CollectionSchema, DashboardMetricKey,
  DashboardWidgetSchema, DEFAULT_USER_SETTINGS, DeviceCredentials, HugoDataFile,
  HugoLayoutFile, SchemaFieldDef, SchemaFieldType, SiteSchemaBundle, UserSettings
} from './types';
import {
  DRIFTWOOD_SCHEMA_PATH, inferDataSchema, inferShortcodeSchema, writeDataWithSchema, writeSchemaToLayout
} from './hugo';
import { GitHubClient } from './github';

const { Text, Title } = Typography;

/* ==================== REUSABLE SCHEMA FIELD LIST BUILDER ==================== */
const FieldListEditor: React.FC<{ fields: SchemaFieldDef[]; onChange: (next: SchemaFieldDef[]) => void }> = ({ fields, onChange }) => {
  const updateAt = (idx: number, patch: Partial<SchemaFieldDef>) => onChange(fields.map((f, i) => (i === idx ? { ...f, ...patch } : f)));
  return (
    <Space orientation="vertical" style={{ width: '100%' }} size={8}>
      <Flex justify="space-between" align="center">
        <Text strong style={{ fontSize: 13 }}>Schema Fields ({fields.length})</Text>
        <Button size="small" type="dashed" icon={<PlusOutlined />} onClick={() => onChange([...fields, { key: `field_${fields.length + 1}`, label: 'New Field', type: 'string' }])}>Add field</Button>
      </Flex>
      {fields.length === 0 ? <Empty description="No schema fields defined yet." image={Empty.PRESENTED_IMAGE_SIMPLE} /> : fields.map((f, idx) => (
        <div key={`${idx}-${f.key}`} style={{ padding: 10, borderRadius: 8, border: '1px solid var(--border-hairline)', background: 'var(--bg-subdued)' }}>
          <Flex wrap gap={8} align="center">
            <Space.Compact size="small" style={{ width: 155 }}><Space.Addon>Key</Space.Addon><Input value={f.key} onChange={(e) => updateAt(idx, { key: e.target.value })} /></Space.Compact>
            <Space.Compact size="small" style={{ width: 165 }}><Space.Addon>Label</Space.Addon><Input value={f.label} onChange={(e) => updateAt(idx, { label: e.target.value })} /></Space.Compact>
            <Select size="small" style={{ width: 110 }} value={f.type} onChange={(v: SchemaFieldType) => updateAt(idx, { type: v })} options={['string', 'text', 'boolean', 'number', 'date', 'url', 'list', 'select', 'media'].map((t) => ({ value: t, label: t }))} />
            <Input size="small" style={{ width: 115 }} placeholder="Tab / section" value={f.section || ''} onChange={(e) => updateAt(idx, { section: e.target.value })} />
            <Space size={4}><Text style={{ fontSize: 12 }}>Req</Text><Switch size="small" checked={Boolean(f.required)} onChange={(c) => updateAt(idx, { required: c })} /></Space>
            <Button size="small" danger type="text" icon={<DeleteOutlined />} onClick={() => onChange(fields.filter((_, i) => i !== idx))} />
          </Flex>
          {f.type === 'select' && <Select size="small" mode="tags" style={{ width: '100%', marginTop: 6 }} placeholder="Dropdown options (press Enter)" value={f.options || []} onChange={(opts) => updateAt(idx, { options: opts })} />}
        </div>
      ))}
    </Space>
  );
};

/* ==================== MATTRBLD-STYLE UNIFIED SCHEMA STUDIO ==================== */
export const SchemaStudio: React.FC<{
  siteSchema: SiteSchemaBundle;
  dataFiles: HugoDataFile[];
  layoutFiles: HugoLayoutFile[];
  onSaveSiteSchema: (next: SiteSchemaBundle) => void;
  onSaveLayoutFile: (path: string, nextRaw: string) => void;
  onSaveDataFile: (path: string, nextRaw: string) => void;
  onResetSchema: () => void;
}> = ({ siteSchema, dataFiles, layoutFiles, onSaveSiteSchema, onSaveLayoutFile, onSaveDataFile, onResetSchema }) => {
  const { message } = App.useApp();
  const importRef = useRef<HTMLInputElement>(null);
  const [selectedLayoutPath, setSelectedLayoutPath] = useState<string>(layoutFiles[0]?.path || '');
  const [selectedDataPath, setSelectedDataPath] = useState<string>(dataFiles[0]?.path || '');
  const [selectedColId, setSelectedColId] = useState<string>(siteSchema.collections[0]?.id || 'pages');

  const activeCollection = siteSchema.collections.find((c) => c.id === selectedColId) || siteSchema.collections[0];
  const activeLayout = layoutFiles.find((l) => l.path === selectedLayoutPath) || layoutFiles[0];
  const activeData = dataFiles.find((d) => d.path === selectedDataPath) || dataFiles[0];

  const updateCollection = (id: string, patch: Partial<CollectionSchema>) =>
    onSaveSiteSchema({ ...siteSchema, collections: siteSchema.collections.map((c) => (c.id === id ? { ...c, ...patch } : c)) });
  const updateWidget = (id: string, patch: Partial<DashboardWidgetSchema>) =>
    onSaveSiteSchema({ ...siteSchema, dashboardWidgets: siteSchema.dashboardWidgets.map((w) => (w.id === id ? { ...w, ...patch } : w)) });

  const activeLayoutSchema: BlockSchemaDef = useMemo(() => {
    if (!activeLayout) return { label: '', params: [] };
    if (activeLayout.schema) return activeLayout.schema;
    return activeLayout.kind === 'shortcode'
      ? siteSchema.shortcodeSchemas?.[activeLayout.name] || inferShortcodeSchema(activeLayout)
      : siteSchema.templateSchemas?.[activeLayout.path] || { label: activeLayout.name, params: [] };
  }, [activeLayout, siteSchema]);

  const activeDataSchema: BlockSchemaDef = useMemo(
    () => activeData ? activeData.schema || siteSchema.dataSchemas?.[activeData.path] || inferDataSchema(activeData.parsed, activeData.path) : { label: '', mode: 'object', params: [] },
    [activeData, siteSchema]
  );

  return (
    <div className="dw-page-wrap">
      <Flex justify="space-between" align="center" wrap gap={12} style={{ marginBottom: 16 }}>
        <div>
          <Title level={3} style={{ margin: 0 }}>Schema Studio</Title>
          <Text type="secondary">Everything in Driftwood is driven by portable schemas stored in {DRIFTWOOD_SCHEMA_PATH} and your layout/data files.</Text>
        </div>
        <Space wrap>
          <input ref={importRef} type="file" accept=".json" style={{ display: 'none' }} onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            try { onSaveSiteSchema({ ...siteSchema, ...JSON.parse(await f.text()) }); message.success('Imported schemas'); }
            catch { message.error('Invalid JSON schema bundle'); }
          }} />
          <Button icon={<UploadOutlined />} onClick={() => importRef.current?.click()}>Import JSON</Button>
          <Button icon={<DownloadOutlined />} onClick={() => {
            const blob = new Blob([JSON.stringify(siteSchema, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = 'driftwood-schemas.json'; a.click(); URL.revokeObjectURL(url);
          }}>Export JSON</Button>
          <Popconfirm title="Reset workspace schemas to defaults?" onConfirm={onResetSchema}><Button icon={<RollbackOutlined />}>Reset</Button></Popconfirm>
        </Space>
      </Flex>

      <div className="dw-surface-card" style={{ padding: 18 }}>
        <Tabs items={[
          {
            key: 'dashboard', label: <Space><DashboardOutlined />Dashboard Schema</Space>,
            children: (
              <Space orientation="vertical" style={{ width: '100%' }} size={12}>
                <Flex justify="space-between" align="center" wrap gap={8}>
                  <Text type="secondary">Configure KPI metric cards and collection quick-launch cards shown on the Dashboard.</Text>
                  <Space>
                    <Button size="small" icon={<PlusOutlined />} onClick={() => onSaveSiteSchema({ ...siteSchema, dashboardWidgets: [...siteSchema.dashboardWidgets, { id: `w-${Date.now()}`, title: 'New Metric', kind: 'stat', metric: 'pages' }] })}>Add KPI Widget</Button>
                    <Button size="small" type="primary" icon={<PlusOutlined />} onClick={() => onSaveSiteSchema({ ...siteSchema, dashboardWidgets: [...siteSchema.dashboardWidgets, { id: `w-${Date.now()}`, title: siteSchema.collections[0]?.label || 'Collection', kind: 'collection_shortcut', collectionId: siteSchema.collections[0]?.id, description: 'Open explorer' }] })}>Add Shortcut</Button>
                  </Space>
                </Flex>
                <Table rowKey="id" dataSource={siteSchema.dashboardWidgets} pagination={false} columns={[
                  { title: 'Title', render: (_: any, w) => <Input size="small" value={w.title} onChange={(e) => updateWidget(w.id, { title: e.target.value })} /> },
                  { title: 'Kind', width: 165, render: (_: any, w) => <Select size="small" style={{ width: '100%' }} value={w.kind} onChange={(v) => updateWidget(w.id, { kind: v })} options={[{ value: 'stat', label: 'Metric Counter' }, { value: 'collection_shortcut', label: 'Collection Shortcut' }]} /> },
                  {
                    title: 'Source',
                    render: (_: any, w) => w.kind === 'stat'
                      ? <Select size="small" style={{ width: '100%' }} value={w.metric} onChange={(v: DashboardMetricKey) => updateWidget(w.id, { metric: v })} options={['pages', 'drafts', 'media', 'data', 'shortcodes', 'missingSchemas', 'localChanges'].map((m) => ({ value: m, label: m }))} />
                      : <Select size="small" style={{ width: '100%' }} value={w.collectionId} onChange={(v) => updateWidget(w.id, { collectionId: v })} options={siteSchema.collections.map((c) => ({ value: c.id, label: c.label }))} />
                  },
                  { title: '', width: 55, render: (_: any, w) => <Button size="small" danger type="text" icon={<DeleteOutlined />} onClick={() => onSaveSiteSchema({ ...siteSchema, dashboardWidgets: siteSchema.dashboardWidgets.filter((x) => x.id !== w.id) })} /> }
                ]} />
              </Space>
            )
          },
          {
            key: 'collections', label: <Space><FolderOutlined />Collections & Sidebar</Space>,
            children: (
              <div className="dw-two-col">
                <div>
                  <Flex justify="space-between" align="center" style={{ marginBottom: 10 }}>
                    <Text strong>Sidebar Collections</Text>
                    <Button size="small" type="primary" icon={<PlusOutlined />} onClick={() => {
                      const id = `col-${Date.now()}`;
                      onSaveSiteSchema({ ...siteSchema, collections: [...siteSchema.collections, { id, label: 'Docs', icon: 'book', visible: true, pathPrefix: 'content/docs', fields: [] }] });
                      setSelectedColId(id);
                    }}>New collection</Button>
                  </Flex>
                  <Space orientation="vertical" style={{ width: '100%' }} size={6}>
                    {siteSchema.collections.map((c) => (
                      <Flex key={c.id} justify="space-between" align="center" style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid var(--border-hairline)', background: activeCollection?.id === c.id ? 'var(--accent-soft)' : 'transparent', cursor: 'pointer' }} onClick={() => setSelectedColId(c.id)}>
                        <Space><Text strong>{c.label}</Text><Text type="secondary" className="dw-mono" style={{ fontSize: 11 }}>{c.pathPrefix}</Text></Space>
                        <Switch size="small" checked={c.visible} onClick={(_, e) => e.stopPropagation()} onChange={(v) => updateCollection(c.id, { visible: v })} />
                      </Flex>
                    ))}
                  </Space>
                </div>
                {activeCollection && (
                  <Form layout="vertical" size="small">
                    <Form.Item label="Label"><Input value={activeCollection.label} onChange={(e) => updateCollection(activeCollection.id, { label: e.target.value })} /></Form.Item>
                    <Form.Item label="Folder Path Prefix"><Input className="dw-mono" value={activeCollection.pathPrefix} onChange={(e) => updateCollection(activeCollection.id, { pathPrefix: e.target.value })} /></Form.Item>
                    <Form.Item label="Exclude Paths"><Input className="dw-mono" value={activeCollection.excludePaths || ''} onChange={(e) => updateCollection(activeCollection.id, { excludePaths: e.target.value })} /></Form.Item>
                    <Form.Item label="Allowed Extensions"><Input className="dw-mono" value={activeCollection.extensions || ''} onChange={(e) => updateCollection(activeCollection.id, { extensions: e.target.value })} placeholder=".md, .markdown" /></Form.Item>
                    <Form.Item label="Default Layout Template"><Input value={activeCollection.defaultLayout || ''} onChange={(e) => updateCollection(activeCollection.id, { defaultLayout: e.target.value })} /></Form.Item>
                    <FieldListEditor fields={activeCollection.fields || []} onChange={(fields) => updateCollection(activeCollection.id, { fields })} />
                  </Form>
                )}
              </div>
            )
          },
          {
            key: 'layouts', label: <Space><CodeOutlined />Layouts & Shortcodes</Space>,
            children: layoutFiles.length === 0 ? <Empty description="No layout or shortcode HTML files found in layouts/." image={Empty.PRESENTED_IMAGE_SIMPLE} /> : (
              <div className="dw-two-col">
                <Space orientation="vertical" style={{ width: '100%' }} size={6}>
                  {layoutFiles.map((l) => (
                    <Flex key={l.path} justify="space-between" align="center" style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid var(--border-hairline)', background: activeLayout?.path === l.path ? 'var(--accent-soft)' : 'transparent', cursor: 'pointer' }} onClick={() => setSelectedLayoutPath(l.path)}>
                      <Space><Text strong>{l.schema?.label || l.name}</Text><Text type="secondary" className="dw-mono" style={{ fontSize: 11 }}>{l.path}</Text></Space>
                      <Tag variant="filled" color={l.hasSchema ? 'success' : 'warning'}>{l.hasSchema ? l.kind : 'Needs schema'}</Tag>
                    </Flex>
                  ))}
                </Space>
                {activeLayout && (
                  <Form layout="vertical" size="small">
                    <Flex justify="space-between" align="center" style={{ marginBottom: 10 }}>
                      <Text strong>{activeLayout.path}</Text>
                      <Button size="small" icon={<ThunderboltOutlined />} onClick={() => { onSaveLayoutFile(activeLayout.path, writeSchemaToLayout(activeLayout.raw, inferShortcodeSchema(activeLayout))); message.success('Auto-inferred schema saved'); }}>Auto-infer & save</Button>
                    </Flex>
                    <Form.Item label="Display Label"><Input value={activeLayoutSchema.label || ''} onChange={(e) => onSaveLayoutFile(activeLayout.path, writeSchemaToLayout(activeLayout.raw, { ...activeLayoutSchema, label: e.target.value }))} /></Form.Item>
                    <Form.Item label="Self-closing (no inner body)"><Switch checked={activeLayoutSchema.selfClosing !== false} onChange={(c) => onSaveLayoutFile(activeLayout.path, writeSchemaToLayout(activeLayout.raw, { ...activeLayoutSchema, selfClosing: c }))} /></Form.Item>
                    <FieldListEditor fields={activeLayoutSchema.params || []} onChange={(params) => onSaveLayoutFile(activeLayout.path, writeSchemaToLayout(activeLayout.raw, { ...activeLayoutSchema, params }))} />
                  </Form>
                )}
              </div>
            )
          },
          {
            key: 'data', label: <Space><DatabaseOutlined />Data & hugo.toml Schemas</Space>,
            children: dataFiles.length === 0 ? <Empty description="No data files found." image={Empty.PRESENTED_IMAGE_SIMPLE} /> : (
              <div className="dw-two-col">
                <Space orientation="vertical" style={{ width: '100%' }} size={6}>
                  {dataFiles.map((d) => (
                    <Flex key={d.path} justify="space-between" align="center" style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid var(--border-hairline)', background: activeData?.path === d.path ? 'var(--accent-soft)' : 'transparent', cursor: 'pointer' }} onClick={() => setSelectedDataPath(d.path)}>
                      <Text strong className="dw-mono" style={{ fontSize: 12 }}>{d.path}</Text>
                      <Tag variant="filled" color={d.hasSchema ? 'success' : 'default'}>{d.hasSchema ? 'Schema ready' : 'Inferred'}</Tag>
                    </Flex>
                  ))}
                </Space>
                {activeData && (
                  <Form layout="vertical" size="small">
                    <Flex justify="space-between" align="center" style={{ marginBottom: 10 }}>
                      <Text strong>{activeData.path}</Text>
                      <Button size="small" icon={<ThunderboltOutlined />} onClick={() => { onSaveDataFile(activeData.path, writeDataWithSchema(activeData.raw, activeData.path, inferDataSchema(activeData.parsed, activeData.path))); message.success('Saved inferred data schema'); }}>Embed inferred schema</Button>
                    </Flex>
                    <Form.Item label="Form Mode"><Select value={activeDataSchema.mode || 'object'} onChange={(mode: 'list' | 'object') => onSaveDataFile(activeData.path, writeDataWithSchema(activeData.raw, activeData.path, { ...activeDataSchema, mode }))} options={[{ value: 'object', label: 'Grouped Object Form' }, { value: 'list', label: 'Repeatable Item Table' }]} /></Form.Item>
                    <FieldListEditor fields={activeDataSchema.params || []} onChange={(params) => onSaveDataFile(activeData.path, writeDataWithSchema(activeData.raw, activeData.path, { ...activeDataSchema, params }))} />
                  </Form>
                )}
              </div>
            )
          },
          {
            key: 'paths', label: <Space><AppstoreOutlined />Hugo Paths</Space>,
            children: (
              <Form layout="vertical" style={{ maxWidth: 500 }}>
                <Form.Item label="Content folder"><Input className="dw-mono" value={siteSchema.contentPath} onChange={(e) => onSaveSiteSchema({ ...siteSchema, contentPath: e.target.value })} /></Form.Item>
                <Form.Item label="Data folder"><Input className="dw-mono" value={siteSchema.dataPath} onChange={(e) => onSaveSiteSchema({ ...siteSchema, dataPath: e.target.value })} /></Form.Item>
                <Form.Item label="Media folder"><Input className="dw-mono" value={siteSchema.mediaPath} onChange={(e) => onSaveSiteSchema({ ...siteSchema, mediaPath: e.target.value })} /></Form.Item>
                <Form.Item label="Layouts folder"><Input className="dw-mono" value={siteSchema.layoutsPath} onChange={(e) => onSaveSiteSchema({ ...siteSchema, layoutsPath: e.target.value })} /></Form.Item>
              </Form>
            )
          }
        ]} />
      </div>
    </div>
  );
};

/* ==================== USER SETTINGS & ACCOUNT MODAL ==================== */
export const SettingsAndAccountModal: React.FC<{
  open: boolean; initialTab?: string; settings: UserSettings; credentials: DeviceCredentials | null;
  onClose: () => void; onUpdateSettings: (patch: Partial<UserSettings>) => void; onResetSettings: () => void;
  onSaveCredentials: (creds: DeviceCredentials | null) => Promise<void>; onClearDeviceData: () => Promise<void>;
}> = ({ open, initialTab = 'appearance', settings, credentials, onClose, onUpdateSettings, onResetSettings, onSaveCredentials, onClearDeviceData }) => {
  const { message } = App.useApp();
  const [tokenInput, setTokenInput] = useState(credentials?.githubToken || '');
  const [authorName, setAuthorName] = useState(credentials?.commitAuthorName || 'Alex Morgan');
  const [authorEmail, setAuthorEmail] = useState(credentials?.commitAuthorEmail || '');
  const [savingCreds, setSavingCreds] = useState(false);

  const handleSaveAccount = async () => {
    setSavingCreds(true);
    try {
      const cleanToken = tokenInput.trim();
      const ghUser = cleanToken ? await new GitHubClient(cleanToken).getUser() : undefined;
      await onSaveCredentials({
        githubToken: cleanToken || undefined,
        githubUser: ghUser,
        commitAuthorName: authorName.trim() || ghUser?.name || ghUser?.login || 'Author',
        commitAuthorEmail: authorEmail.trim() || ghUser?.email || ''
      });
      message.success('Saved account & GitHub credentials');
      onClose();
    } catch (err: any) { message.error(err?.message || 'Could not verify GitHub token'); }
    finally { setSavingCreds(false); }
  };

  return (
    <Modal title="Workspace Preferences" open={open} onCancel={onClose} footer={null} width={580}>
      <Tabs defaultActiveKey={initialTab} items={[
        {
          key: 'appearance', label: <Space><SettingOutlined />Appearance & Editor</Space>,
          children: (
            <Form layout="vertical">
              <Form.Item label="Theme Mode"><Select value={settings.themeMode} onChange={(v) => onUpdateSettings({ themeMode: v })} options={[{ value: 'light', label: 'Crisp Editorial Light' }, { value: 'dark', label: 'Slate Dark' }, { value: 'system', label: 'Match System' }]} /></Form.Item>
              <Form.Item label="Accent Color">
                <Flex wrap gap={8}>
                  {(Object.keys(ACCENT_HEX) as AccentColor[]).map((c) => (
                    <Button key={c} size="small" type={settings.accentColor === c ? 'primary' : 'default'} onClick={() => onUpdateSettings({ accentColor: c })}>
                      <span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: '50%', background: ACCENT_HEX[c], marginRight: 6 }} />{c}
                    </Button>
                  ))}
                </Flex>
              </Form.Item>
              <Form.Item label="Editor Sheet Width"><Select value={settings.editorWidth} onChange={(v) => onUpdateSettings({ editorWidth: v })} options={[{ value: 'narrow', label: 'Narrow (660px)' }, { value: 'standard', label: 'Standard (820px)' }, { value: 'full', label: 'Full Width' }]} /></Form.Item>
              <Flex justify="space-between" style={{ marginBottom: 10 }}><Text>Show word count stats</Text><Switch checked={settings.showReadingStats} onChange={(c) => onUpdateSettings({ showReadingStats: c })} /></Flex>
              <Flex justify="space-between" style={{ marginBottom: 16 }}><Text>Browser spellcheck</Text><Switch checked={settings.spellCheck} onChange={(c) => onUpdateSettings({ spellCheck: c })} /></Flex>
              <Button onClick={() => { onResetSettings(); message.info('Reset preferences'); }}>Reset defaults ({DEFAULT_USER_SETTINGS.themeMode})</Button>
            </Form>
          )
        },
        {
          key: 'account', label: <Space><GithubOutlined />GitHub & Author</Space>,
          children: (
            <Form layout="vertical">
              <Alert type="info" showIcon style={{ marginBottom: 14 }} title="Stored strictly in your browser via IndexedDB. Never sent to any third-party server." />
              <Form.Item label="Commit Author Name"><Input prefix={<UserOutlined />} value={authorName} onChange={(e) => setAuthorName(e.target.value)} /></Form.Item>
              <Form.Item label="Commit Author Email (optional)"><Input value={authorEmail} onChange={(e) => setAuthorEmail(e.target.value)} placeholder="you@example.com" /></Form.Item>
              <Form.Item label="GitHub Personal Access Token (optional)"><Input.Password value={tokenInput} onChange={(e) => setTokenInput(e.target.value)} placeholder="ghp_..." /></Form.Item>
              <Flex justify="space-between" wrap gap={8}>
                <Popconfirm title="Clear all saved credentials and browser workspaces?" okButtonProps={{ danger: true }} onConfirm={() => void onClearDeviceData()}><Button danger>Clear local device data</Button></Popconfirm>
                <Button type="primary" loading={savingCreds} onClick={() => void handleSaveAccount()}>Save & Verify</Button>
              </Flex>
            </Form>
          )
        }
      ]} />
    </Modal>
  );
};
