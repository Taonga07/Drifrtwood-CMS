import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert, App, Avatar, Button, Checkbox, Empty, Flex, Form, Input, Modal, Popconfirm,
  Radio, Segmented, Select, Space, Spin, Switch, Table, Tabs, Tag, Typography
} from 'antd';
import {
  AppstoreOutlined, ArrowRightOutlined, BarsOutlined, BranchesOutlined, CheckCircleOutlined,
  CloudUploadOutlined, CodeOutlined, DashboardOutlined, DatabaseOutlined, DeleteOutlined,
  DownloadOutlined, ExportOutlined, FileTextOutlined, FolderOpenOutlined, FolderOutlined,
  GithubOutlined, HistoryOutlined, PlusOutlined, RollbackOutlined, SearchOutlined,
  SettingOutlined, SyncOutlined, ThunderboltOutlined, UploadOutlined, UserOutlined
} from '@ant-design/icons';
import {
  ACCENT_HEX, AccentColor, BlockSchemaDef, BlockSchemaDefinition, BodyFormat,
  CollectionSchema, CommitRecord, CommitTreeEntry, ConnectedWebsite, CreateWebsiteInput,
  DashboardMetricKey, DashboardWidgetSchema, DEFAULT_USER_SETTINGS, DeviceCredentials,
  GitHubBranch, GitHubRepo, HugoDataFile, HugoFile, HugoLayoutFile, LocalChangeItem,
  SchemaFieldDef, SchemaFieldType, SiteSchemaBundle, UserSettings
} from './types';
import {
  DRIFTWOOD_SCHEMA_PATH, blockSchemaRegistry, createExampleIndentedContainerSchema,
  createExampleNestedContainerSchema, formatBytes, inferDataSchema, inferShortcodeSchema,
  isValidRegexPattern, registerBlockSchema, unregisterBlockSchema, writeDataWithSchema, writeSchemaToLayout
} from './hugo';
import { GitHubClient } from './github';

const { Text, Title } = Typography;

/* ==================== WEBSITES HUB ==================== */

export function WebsitesHub(props: {
  websites: ConnectedWebsite[];
  hasGithubToken: boolean;
  repos: GitHubRepo[];
  onSelectSite: (site: ConnectedWebsite) => void;
  onDeleteSite: (siteId: string) => void;
  onCreateStarterSite: (input: CreateWebsiteInput) => Promise<void>;
  onConnectGithubRepo: (repoFullName: string, branch: string) => Promise<void>;
  onConnectLocalFolder: () => Promise<void>;
  onOpenSettings: () => void;
}) {
  const { message } = App.useApp();
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');
  const [createOpen, setCreateOpen] = useState(false);
  const [tab, setTab] = useState<'starter' | 'github' | 'folder'>('starter');
  const [siteName, setSiteName] = useState('');
  const [subdomain, setSubdomain] = useState('');
  const [themeName, setThemeName] = useState('PaperMod');
  const [seedTemplate, setSeedTemplate] = useState<'blog' | 'docs' | 'portfolio' | 'minimal'>('blog');
  const [pushNewToGithub, setPushNewToGithub] = useState(false);
  const [selectedRepo, setSelectedRepo] = useState<string | undefined>(undefined);
  const [selectedBranch, setSelectedBranch] = useState('main');
  const [busy, setBusy] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return props.websites.filter((w) => `${w.name} ${w.description} ${w.liveUrl}`.toLowerCase().includes(q));
  }, [props.websites, search]);

  const handleSubmit = async () => {
    setBusy(true);
    try {
      if (tab === 'folder') { await props.onConnectLocalFolder(); setCreateOpen(false); return; }
      if (tab === 'github') {
        if (!selectedRepo) { message.warning('Please select a repository.'); return; }
        await props.onConnectGithubRepo(selectedRepo, selectedBranch.trim() || 'main');
        setCreateOpen(false); return;
      }
      if (!siteName.trim()) { message.warning('Please enter a site name.'); return; }
      await props.onCreateStarterSite({
        name: siteName.trim(),
        subdomain: subdomain.trim() || siteName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-'),
        theme: themeName, seedTemplate,
        storageMode: pushNewToGithub && props.hasGithubToken ? 'github' : 'local'
      });
      setCreateOpen(false); setSiteName(''); setSubdomain('');
    } catch (err: any) {
      message.error(err?.message || 'Could not complete website setup');
    } finally { setBusy(false); }
  };

  const storageLabel = (m: string) => m === 'github' ? 'GitHub' : m === 'local_folder' ? 'Local Disk' : 'Browser VFS';

  return (
    <div className="dw-page-wrap">
      <Flex justify="space-between" align="center" wrap gap={12} style={{ marginBottom: 18 }}>
        <div>
          <Title level={3} style={{ margin: 0 }}>Connected Websites</Title>
          <Text type="secondary">Static Hugo workspaces auto-saved in your browser, linked to local folders, or synced with GitHub.</Text>
        </div>
        <Space wrap>
          <Input allowClear prefix={<SearchOutlined />} placeholder="Search sites…" value={search} onChange={(e) => setSearch(e.target.value)} style={{ width: 200 }} />
          <Segmented value={viewMode} onChange={(v) => setViewMode(v as 'grid' | 'table')} options={[{ value: 'grid', icon: <AppstoreOutlined /> }, { value: 'table', icon: <BarsOutlined /> }]} />
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreateOpen(true)}>Add website</Button>
        </Space>
      </Flex>

      {filtered.length === 0 ? (
        <div className="dw-surface-card" style={{ padding: 48, textAlign: 'center' }}>
          <Empty description={search ? 'No websites match your search.' : 'Connect a GitHub repository, open a local Hugo folder, or create a static starter site.'} image={Empty.PRESENTED_IMAGE_SIMPLE}>
            <Space wrap>
              {search && <Button onClick={() => setSearch('')}>Clear search</Button>}
              <Button icon={<FolderOpenOutlined />} onClick={props.onConnectLocalFolder}>Open local folder</Button>
              <Button type="primary" icon={<PlusOutlined />} onClick={() => { setTab('starter'); setCreateOpen(true); }}>Create starter site</Button>
            </Space>
          </Empty>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="dw-card-grid">
          {filtered.map((site) => (
            <div key={site.id} className="dw-surface-card" style={{ padding: 18, cursor: 'pointer', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 14 }} onClick={() => props.onSelectSite(site)}>
              <div>
                <Flex justify="space-between" align="start" gap={8}>
                  <Text strong style={{ fontSize: 16 }}>{site.name}</Text>
                  <Tag variant="filled">{storageLabel(site.storageMode)}</Tag>
                </Flex>
                <Text type="secondary" style={{ fontSize: 13, display: 'block', marginTop: 6 }}>{site.description || site.liveUrl}</Text>
              </div>
              <Flex justify="space-between" align="center" style={{ borderTop: '1px solid var(--border-hairline)', paddingTop: 10 }}>
                <Text type="secondary" className="dw-tabular" style={{ fontSize: 12 }}>{site.postCount + site.pageCount} pages · {site.dataFilesCount} data</Text>
                <Space size={6} onClick={(e) => e.stopPropagation()}>
                  <Popconfirm title={`Remove "${site.name}"?`} okButtonProps={{ danger: true }} onConfirm={() => props.onDeleteSite(site.id)}><Button size="small" type="text" danger icon={<DeleteOutlined />} /></Popconfirm>
                  <Button size="small" type="link" icon={<ArrowRightOutlined />} onClick={() => props.onSelectSite(site)}>Open</Button>
                </Space>
              </Flex>
            </div>
          ))}
        </div>
      ) : (
        <div className="dw-surface-card" style={{ overflow: 'hidden' }}>
          <Table rowKey="id" dataSource={filtered} pagination={false} scroll={{ x: 640 }} columns={[
            { title: 'Website', key: 'name', render: (_: unknown, s) => <a onClick={() => props.onSelectSite(s)}><Text strong>{s.name}</Text><br /><Text type="secondary" style={{ fontSize: 12 }}>{s.liveUrl}</Text></a> },
            { title: 'Storage', dataIndex: 'storageMode', render: (m: string) => <Tag variant="filled">{storageLabel(m)}</Tag> },
            { title: 'Content', key: 'cnt', render: (_: unknown, s) => <span className="dw-tabular">{s.postCount + s.pageCount} pages</span> },
            { title: 'Actions', key: 'act', width: 140, render: (_: unknown, s) => <Space><Button size="small" type="primary" onClick={() => props.onSelectSite(s)}>Open</Button><Popconfirm title="Remove workspace?" okButtonProps={{ danger: true }} onConfirm={() => props.onDeleteSite(s.id)}><Button size="small" danger icon={<DeleteOutlined />} /></Popconfirm></Space> }
          ]} />
        </div>
      )}

      <Modal title="Add or Connect Website" open={createOpen} onCancel={() => { setBusy(false); setCreateOpen(false); }} confirmLoading={busy} onOk={() => void handleSubmit()} okText={tab === 'folder' ? 'Pick folder' : tab === 'github' ? 'Connect repo' : 'Create site'}>
        <Tabs activeKey={tab} onChange={(k) => setTab(k as 'starter' | 'github' | 'folder')} items={[
          { key: 'starter', label: 'New Starter Site', children: (
            <Form layout="vertical">
              <Form.Item label="Site Name" required><Input value={siteName} onChange={(e) => setSiteName(e.target.value)} placeholder="Studio Journal" /></Form.Item>
              <Form.Item label="Slug / Subdomain"><Input value={subdomain} onChange={(e) => setSubdomain(e.target.value)} placeholder="studio-journal" /></Form.Item>
              <Form.Item label="Starter Template"><Select value={seedTemplate} onChange={setSeedTemplate} options={[{ value: 'blog', label: 'Editorial Blog + Hero Carousel' }, { value: 'docs', label: 'Documentation Hub' }, { value: 'portfolio', label: 'Visual Portfolio' }, { value: 'minimal', label: 'Minimal Blank Site' }]} /></Form.Item>
              <Form.Item label="Hugo Theme"><Input value={themeName} onChange={(e) => setThemeName(e.target.value)} /></Form.Item>
              {props.hasGithubToken && <Checkbox checked={pushNewToGithub} onChange={(e) => setPushNewToGithub(e.target.checked)}>Also create and push to a new GitHub repository</Checkbox>}
            </Form>
          ) },
          { key: 'github', label: 'Connect GitHub Repo', children: !props.hasGithubToken ? (
            <Alert type="info" showIcon title="Add a GitHub Personal Access Token first to browse your repositories." action={<Button size="small" onClick={() => { setCreateOpen(false); props.onOpenSettings(); }}>Add token</Button>} />
          ) : (
            <Form layout="vertical">
              <Form.Item label="Repository" required><Select showSearch placeholder="Select repository…" value={selectedRepo} onChange={(v) => { setSelectedRepo(v); const r = props.repos.find((x) => x.full_name === v); if (r) setSelectedBranch(r.default_branch); }} options={props.repos.map((r) => ({ value: r.full_name, label: r.full_name }))} /></Form.Item>
              <Form.Item label="Branch"><Input value={selectedBranch} onChange={(e) => setSelectedBranch(e.target.value)} /></Form.Item>
            </Form>
          ) },
          { key: 'folder', label: 'Local Computer Folder', children: <Alert type="info" showIcon title="Select your Hugo root folder containing hugo.toml, content/, data/, and layouts/. Files import directly into your auto-saved browser workspace." /> }
        ]} />
      </Modal>
    </div>
  );
}

/* ==================== EDITORIAL DASHBOARD & GIT SYNC ==================== */

export function EditorialDashboard(props: {
  site: ConnectedWebsite;
  siteSchema: SiteSchemaBundle;
  files: HugoFile[];
  mediaCount: number;
  dataFiles: HugoDataFile[];
  layoutFiles: HugoLayoutFile[];
  localChanges: LocalChangeItem[];
  branches: GitHubBranch[];
  currentBranch: string;
  githubClient?: GitHubClient;
  localCommits: CommitRecord[];
  onSwitchBranch: (branch: string) => Promise<void>;
  onRevertPaths: (paths: string[]) => void;
  onPushSelected: (paths: string[], commitMsg: string, targetBranch: string, isNewBranch: boolean) => Promise<void>;
  onCreateBranchFromCommit: (branchName: string, sha: string) => Promise<void>;
  onNavigateCollection: (collectionId: string) => void;
  onRefresh: () => Promise<void>;
}) {
  const { site, siteSchema, localChanges, currentBranch, githubClient } = props;
  const { message } = App.useApp();
  const [activeTab, setActiveTab] = useState<'changes' | 'commits'>('changes');
  const [checkedPaths, setCheckedPaths] = useState<string[]>([]);
  const [inspectedPath, setInspectedPath] = useState<string | null>(null);
  const [commitMsg, setCommitMsg] = useState('');
  const [branchTargetMode, setBranchTargetMode] = useState<'existing' | 'new'>('existing');
  const [targetBranch, setTargetBranch] = useState(currentBranch);
  const [newBranchName, setNewBranchName] = useState('');
  const [pushing, setPushing] = useState(false);

  const [commits, setCommits] = useState<CommitRecord[]>(props.localCommits);
  const [loadingCommits, setLoadingCommits] = useState(false);
  const [selectedCommit, setSelectedCommit] = useState<CommitRecord | null>(null);
  const [commitTree, setCommitTree] = useState<CommitTreeEntry[]>([]);
  const [loadingTree, setLoadingTree] = useState(false);
  const [treeSearch, setTreeSearch] = useState('');
  const [viewedFile, setViewedFile] = useState<{ path: string; content: string } | null>(null);
  const [branchModalOpen, setBranchModalOpen] = useState(false);
  const [branchFromShaName, setBranchFromShaName] = useState('');
  const [creatingBranch, setCreatingBranch] = useState(false);

  useEffect(() => { setTargetBranch(currentBranch); }, [currentBranch]);
  useEffect(() => { if (site.storageMode !== 'github') setCommits(props.localCommits); }, [props.localCommits, site.storageMode]);
  useEffect(() => {
    const valid = new Set(localChanges.map((c) => c.path));
    setCheckedPaths((prev) => { const kept = prev.filter((p) => valid.has(p)); return kept.length > 0 ? kept : localChanges.map((c) => c.path); });
    if (!inspectedPath || !valid.has(inspectedPath)) setInspectedPath(localChanges[0]?.path || null);
  }, [localChanges, inspectedPath]);

  const inspectCommit = async (commit: CommitRecord) => {
    setSelectedCommit(commit); setViewedFile(null);
    if (site.storageMode !== 'github' || !site.repository || !githubClient) return;
    setLoadingTree(true);
    try {
      const [detail, tree] = await Promise.all([
        githubClient.getCommitDetail(site.repository.owner, site.repository.name, commit.sha, currentBranch),
        githubClient.fetchTreeAtCommit(site.repository.owner, site.repository.name, commit.sha)
      ]);
      setSelectedCommit(detail); setCommitTree(tree);
    } catch (err: any) { message.error(err?.message || 'Failed to inspect commit'); }
    finally { setLoadingTree(false); }
  };

  const loadCommits = async () => {
    if (site.storageMode !== 'github' || !site.repository || !githubClient) { setCommits(props.localCommits); return; }
    setLoadingCommits(true);
    try {
      const list = await githubClient.listCommits(site.repository.owner, site.repository.name, currentBranch);
      setCommits(list);
      if (list[0] && (!selectedCommit || !list.some((c) => c.sha === selectedCommit.sha))) void inspectCommit(list[0]);
    } catch (err: any) { message.error(err?.message || 'Failed to load commits'); }
    finally { setLoadingCommits(false); }
  };

  useEffect(() => { if (activeTab === 'commits') void loadCommits(); }, [activeTab, currentBranch, site.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const openFileAtCommit = async (entry: CommitTreeEntry) => {
    if (!site.repository || !githubClient) return;
    try { setViewedFile({ path: entry.path, content: await githubClient.fetchBlobText(site.repository.owner, site.repository.name, entry.sha) }); }
    catch { message.warning('Binary or unreadable file at this commit.'); }
  };

  const metrics: Record<DashboardMetricKey, number> = {
    pages: props.files.length,
    drafts: props.files.filter((f) => Boolean(f.frontmatter?.draft)).length,
    media: props.mediaCount,
    data: props.dataFiles.length,
    shortcodes: props.layoutFiles.filter((l) => l.kind === 'shortcode').length,
    missingSchemas: props.layoutFiles.filter((l) => l.kind === 'shortcode' && !l.hasSchema).length + props.dataFiles.filter((d) => !d.hasSchema).length,
    localChanges: localChanges.length
  };
  const inspectedChange = localChanges.find((c) => c.path === inspectedPath) || localChanges[0];
  const filteredTree = commitTree.filter((e) => e.path.toLowerCase().includes(treeSearch.trim().toLowerCase()));

  return (
    <div className="dw-page-wrap">
      <Flex justify="space-between" align="center" wrap gap={12} style={{ marginBottom: 16 }}>
        <div>
          <Flex align="center" gap={10}><Title level={3} style={{ margin: 0 }}>{site.name}</Title><Tag variant="filled" color="success" icon={<CheckCircleOutlined />}>Auto-saving locally</Tag></Flex>
          <Text type="secondary">Every edit saves automatically. Review diffs, revert files, choose what to push, or inspect any commit snapshot.</Text>
        </div>
        <Space wrap>
          <Select style={{ minWidth: 160 }} value={currentBranch} onChange={(b) => void props.onSwitchBranch(b)} suffix={<BranchesOutlined />} options={props.branches.map((b) => ({ value: b.name, label: b.name }))} />
          <Button icon={<SyncOutlined />} onClick={() => void props.onRefresh()}>Sync</Button>
          {site.liveUrl && <Button type="link" icon={<ExportOutlined />} href={site.liveUrl} target="_blank">Open live site</Button>}
        </Space>
      </Flex>

      <div className="dw-kpi-grid" style={{ marginBottom: 18 }}>
        {(siteSchema.dashboardWidgets || []).map((w) => w.kind === 'collection_shortcut' && w.collectionId ? (
          <div key={w.id} className="dw-surface-card" style={{ padding: '12px 14px', cursor: 'pointer' }} onClick={() => props.onNavigateCollection(w.collectionId!)}>
            <Text type="secondary" style={{ fontSize: 12 }}>{w.title}</Text>
            <Flex justify="space-between" align="center" style={{ marginTop: 4 }}><Text strong>{w.description || 'Open collection'}</Text><ArrowRightOutlined style={{ color: 'var(--accent)' }} /></Flex>
          </div>
        ) : (
          <div key={w.id} className="dw-surface-card" style={{ padding: '12px 14px' }}>
            <Text type="secondary" style={{ fontSize: 12 }}>{w.title}</Text>
            <div className="dw-tabular" style={{ fontSize: 22, fontWeight: 700, marginTop: 2 }}>{w.metric ? metrics[w.metric] ?? 0 : 0}</div>
          </div>
        ))}
      </div>

      <Tabs activeKey={activeTab} onChange={(k) => setActiveTab(k as 'changes' | 'commits')} items={[
        { key: 'changes', label: `Local Changes (${localChanges.length})`, children: localChanges.length === 0 ? (
          <div className="dw-surface-card" style={{ padding: 40, textAlign: 'center' }}><Empty description="Working tree matches branch head. Edit any page, data file, or schema to auto-save changes here." image={Empty.PRESENTED_IMAGE_SIMPLE} /></div>
        ) : (
          <div className="dw-two-col">
            <div className="dw-surface-card" style={{ padding: 16 }}>
              <Flex justify="space-between" align="center" style={{ marginBottom: 12 }}>
                <Checkbox checked={checkedPaths.length === localChanges.length} indeterminate={checkedPaths.length > 0 && checkedPaths.length < localChanges.length} onChange={(e) => setCheckedPaths(e.target.checked ? localChanges.map((c) => c.path) : [])}>
                  <Text strong>Select all ({checkedPaths.length}/{localChanges.length})</Text>
                </Checkbox>
                <Popconfirm title={`Revert ${checkedPaths.length} selected file(s)?`} okButtonProps={{ danger: true }} disabled={checkedPaths.length === 0} onConfirm={() => { props.onRevertPaths(checkedPaths); message.info(`Reverted ${checkedPaths.length} file(s)`); }}>
                  <Button size="small" danger icon={<RollbackOutlined />} disabled={checkedPaths.length === 0}>Revert selected</Button>
                </Popconfirm>
              </Flex>
              <div style={{ maxHeight: 320, overflowY: 'auto', marginBottom: 14 }}>
                {localChanges.map((ch) => (
                  <Flex key={ch.path} justify="space-between" align="center" style={{ padding: '7px 10px', borderRadius: 6, background: inspectedChange?.path === ch.path ? 'var(--accent-soft)' : 'transparent', cursor: 'pointer' }} onClick={() => setInspectedPath(ch.path)}>
                    <Space>
                      <Checkbox checked={checkedPaths.includes(ch.path)} onClick={(e) => e.stopPropagation()} onChange={(e) => setCheckedPaths((prev) => e.target.checked ? [...prev, ch.path] : prev.filter((p) => p !== ch.path))} />
                      <Text className="dw-mono" style={{ fontSize: 12 }}>{ch.path}</Text>
                    </Space>
                    <Space size={6} onClick={(e) => e.stopPropagation()}>
                      <Tag variant="filled" color={ch.status === 'added' ? 'success' : ch.status === 'deleted' ? 'error' : 'processing'}>{ch.status}</Tag>
                      <Popconfirm title="Revert this file?" okButtonProps={{ danger: true }} onConfirm={() => props.onRevertPaths([ch.path])}><Button size="small" type="text" danger icon={<RollbackOutlined />} /></Popconfirm>
                    </Space>
                  </Flex>
                ))}
              </div>
              <Form layout="vertical" size="small" style={{ borderTop: '1px solid var(--border-hairline)', paddingTop: 12 }}>
                <Form.Item label="Push Destination">
                  <Space orientation="vertical" style={{ width: '100%' }}>
                    <Radio.Group value={branchTargetMode} onChange={(e) => setBranchTargetMode(e.target.value)}><Radio value="existing">Existing branch</Radio><Radio value="new">New branch</Radio></Radio.Group>
                    {branchTargetMode === 'existing' ? <Select value={targetBranch} onChange={setTargetBranch} options={props.branches.map((b) => ({ value: b.name, label: b.name }))} /> : <Input prefix={<BranchesOutlined />} placeholder="feature/autumn-issue" value={newBranchName} onChange={(e) => setNewBranchName(e.target.value)} />}
                  </Space>
                </Form.Item>
                <Form.Item label="Commit Message"><Input value={commitMsg} onChange={(e) => setCommitMsg(e.target.value)} placeholder={`Update ${checkedPaths.length} file(s)`} /></Form.Item>
                <Button type="primary" block loading={pushing} disabled={checkedPaths.length === 0 || (branchTargetMode === 'new' && !newBranchName.trim())} icon={<CloudUploadOutlined />} onClick={async () => {
                  setPushing(true);
                  try {
                    await props.onPushSelected(checkedPaths, commitMsg.trim() || `Update ${checkedPaths.length} file(s)`, branchTargetMode === 'new' ? newBranchName.trim() : targetBranch, branchTargetMode === 'new');
                    setCommitMsg(''); setNewBranchName(''); setBranchTargetMode('existing');
                  } catch (err: any) { message.error(err?.message || 'Failed pushing selected files'); }
                  finally { setPushing(false); }
                }}>Push Selected ({checkedPaths.length})</Button>
              </Form>
            </div>
            <div className="dw-surface-card" style={{ padding: 16 }}>
              <Flex justify="space-between" align="center" style={{ marginBottom: 10 }}>
                <Text strong className="dw-mono">{inspectedChange?.path}</Text>
                {inspectedChange && <Text className="dw-tabular" style={{ fontSize: 12 }}>+{inspectedChange.additions} / -{inspectedChange.deletions}</Text>}
              </Flex>
              {inspectedChange && <div className="dw-diff-box">{inspectedChange.patch.split('\n').map((l, i) => <div key={i} className={`dw-diff-line ${l.startsWith('+') ? 'add' : l.startsWith('-') ? 'del' : l.startsWith('@@') ? 'hunk' : ''}`}>{l}</div>)}</div>}
            </div>
          </div>
        ) },
        { key: 'commits', label: `Commit History (${commits.length})`, children: (
          <div className="dw-two-col">
            <div className="dw-surface-card" style={{ padding: 16, maxHeight: 540, overflowY: 'auto' }}>
              <Flex justify="space-between" align="center" style={{ marginBottom: 12 }}>
                <Space><HistoryOutlined /><Text strong>Commits on {currentBranch}</Text></Space>
                <Button size="small" icon={<SyncOutlined />} onClick={() => void loadCommits()}>Refresh</Button>
              </Flex>
              {loadingCommits ? <Flex justify="center" style={{ padding: 32 }}><Spin /></Flex> : commits.length === 0 ? <Empty description="No commits recorded yet." image={Empty.PRESENTED_IMAGE_SIMPLE} /> : (
                <Space orientation="vertical" style={{ width: '100%' }} size={8}>
                  {commits.map((c) => (
                    <div key={c.sha} onClick={() => void inspectCommit(c)} style={{ padding: '10px 12px', borderRadius: 8, border: '1px solid var(--border-hairline)', background: selectedCommit?.sha === c.sha ? 'var(--accent-soft)' : 'var(--bg-surface)', cursor: 'pointer' }}>
                      <Flex justify="space-between" align="center" gap={8}><Text strong ellipsis style={{ maxWidth: 250 }}>{c.message.split('\n')[0]}</Text><Text className="dw-mono" type="secondary" style={{ fontSize: 11 }}>{c.sha.slice(0, 7)}</Text></Flex>
                      <Flex align="center" gap={6} style={{ marginTop: 4 }}>{c.avatarUrl && <Avatar size={16} src={c.avatarUrl} />}<Text type="secondary" style={{ fontSize: 12 }}>{c.author} · {new Date(c.date).toLocaleDateString()}</Text></Flex>
                    </div>
                  ))}
                </Space>
              )}
            </div>
            <div className="dw-surface-card" style={{ padding: 16 }}>
              {!selectedCommit ? <Empty description="Select a commit to inspect diffs, browse files at that snapshot, or branch from it." image={Empty.PRESENTED_IMAGE_SIMPLE} /> : (
                <Space orientation="vertical" style={{ width: '100%' }} size={12}>
                  <Flex justify="space-between" align="start" wrap gap={8}>
                    <div><Text strong>{selectedCommit.message}</Text><br /><Text type="secondary" className="dw-mono" style={{ fontSize: 12 }}>{selectedCommit.sha.slice(0, 7)} · {selectedCommit.author}</Text></div>
                    {site.storageMode === 'github' && <Button type="primary" size="small" icon={<BranchesOutlined />} onClick={() => { setBranchFromShaName(`branch-${selectedCommit.sha.slice(0, 7)}`); setBranchModalOpen(true); }}>New branch from commit</Button>}
                  </Flex>
                  <Tabs size="small" items={[
                    { key: 'patches', label: `Changed (${selectedCommit.detailedFiles?.length || selectedCommit.filesChanged?.length || 0})`, children: (
                      <div style={{ maxHeight: 370, overflowY: 'auto' }}>
                        {(selectedCommit.detailedFiles?.length ? selectedCommit.detailedFiles : (selectedCommit.filesChanged || []).map((fn) => ({ filename: fn, status: 'modified' as const, patch: undefined }))).map((df) => (
                          <div key={df.filename} style={{ marginBottom: 12 }}>
                            <Flex justify="space-between" style={{ marginBottom: 4 }}><Text className="dw-mono" style={{ fontSize: 12 }}>{df.filename}</Text><Tag variant="filled">{df.status}</Tag></Flex>
                            {df.patch && <div className="dw-diff-box" style={{ maxHeight: 150 }}>{df.patch.split('\n').map((l, i) => <div key={i} className={`dw-diff-line ${l.startsWith('+') ? 'add' : l.startsWith('-') ? 'del' : l.startsWith('@@') ? 'hunk' : ''}`}>{l}</div>)}</div>}
                          </div>
                        ))}
                      </div>
                    ) },
                    { key: 'tree', label: `Files at ${selectedCommit.sha.slice(0, 7)} (${commitTree.length})`, children: loadingTree ? <Flex justify="center" style={{ padding: 24 }}><Spin /></Flex> : viewedFile ? (
                      <div>
                        <Flex justify="space-between" align="center" style={{ marginBottom: 8 }}><Text strong className="dw-mono" style={{ fontSize: 12 }}>{viewedFile.path}</Text><Button size="small" onClick={() => setViewedFile(null)}>Back to tree</Button></Flex>
                        <pre className="dw-diff-box" style={{ padding: 12, margin: 0 }}>{viewedFile.content}</pre>
                      </div>
                    ) : (
                      <div>
                        <Input allowClear size="small" prefix={<SearchOutlined />} placeholder="Search files at commit…" value={treeSearch} onChange={(e) => setTreeSearch(e.target.value)} style={{ marginBottom: 8 }} />
                        <div style={{ maxHeight: 330, overflowY: 'auto' }}>
                          {filteredTree.map((entry) => (
                            <Flex key={entry.path} justify="space-between" align="center" style={{ padding: '5px 8px', borderRadius: 6, cursor: 'pointer' }} onClick={() => void openFileAtCommit(entry)}>
                              <Space size={6}><FileTextOutlined /><Text className="dw-mono" style={{ fontSize: 12 }}>{entry.path}</Text></Space>
                              <Text type="secondary" className="dw-tabular" style={{ fontSize: 11 }}>{formatBytes(entry.size || 0)}</Text>
                            </Flex>
                          ))}
                        </div>
                      </div>
                    ) }
                  ]} />
                </Space>
              )}
            </div>
          </div>
        ) }
      ]} />

      <Modal title={`Create branch from ${selectedCommit?.sha.slice(0, 7) || ''}`} open={branchModalOpen} confirmLoading={creatingBranch} onCancel={() => setBranchModalOpen(false)} onOk={async () => {
        if (!selectedCommit || !branchFromShaName.trim()) return;
        setCreatingBranch(true);
        try { await props.onCreateBranchFromCommit(branchFromShaName.trim(), selectedCommit.sha); setBranchModalOpen(false); }
        catch (err: any) { message.error(err?.message || 'Failed creating branch'); }
        finally { setCreatingBranch(false); }
      }}>
        <Form layout="vertical"><Form.Item label="New Branch Name" required><Input prefix={<BranchesOutlined />} value={branchFromShaName} onChange={(e) => setBranchFromShaName(e.target.value)} placeholder="recovery-from-commit" /></Form.Item></Form>
      </Modal>
    </div>
  );
}

/* ==================== SCHEMA STUDIO (WITH REGEX + ADT CONTAINERS) ==================== */

function FieldListEditor({ fields, onChange }: { fields: SchemaFieldDef[]; onChange: (next: SchemaFieldDef[]) => void }) {
  const updateAt = (idx: number, patch: Partial<SchemaFieldDef>) => onChange(fields.map((f, i) => (i === idx ? { ...f, ...patch } : f)));
  return (
    <Space orientation="vertical" style={{ width: '100%' }} size={8}>
      <Flex justify="space-between" align="center">
        <Text strong style={{ fontSize: 13 }}>Schema Fields ({fields.length})</Text>
        <Button size="small" type="dashed" icon={<PlusOutlined />} onClick={() => onChange([...fields, { key: `field_${fields.length + 1}`, label: 'New Field', type: 'string' }])}>Add field</Button>
      </Flex>
      {fields.length === 0 ? <Empty description="No schema fields defined yet." image={Empty.PRESENTED_IMAGE_SIMPLE} /> : fields.map((f, idx) => (
        <div key={idx} style={{ padding: 10, borderRadius: 8, border: '1px solid var(--border-hairline)', background: 'var(--bg-subdued)' }}>
          <Flex wrap gap={8} align="center">
            <Space.Compact size="small" style={{ width: 155 }}><Space.Addon>Key</Space.Addon><Input value={f.key} onChange={(e) => updateAt(idx, { key: e.target.value })} /></Space.Compact>
            <Space.Compact size="small" style={{ width: 165 }}><Space.Addon>Label</Space.Addon><Input value={f.label} onChange={(e) => updateAt(idx, { label: e.target.value })} /></Space.Compact>
            <Select size="small" style={{ width: 110 }} value={f.type} onChange={(v: SchemaFieldType) => updateAt(idx, { type: v })} options={['string', 'text', 'boolean', 'number', 'date', 'url', 'list', 'select', 'media'].map((t) => ({ value: t, label: t }))} />
            <Input size="small" style={{ width: 115 }} placeholder="Tab / section" value={f.section || ''} onChange={(e) => updateAt(idx, { section: e.target.value })} />
            <Space size={4}><Text style={{ fontSize: 12 }}>Req</Text><Switch size="small" checked={Boolean(f.required)} onChange={(c) => updateAt(idx, { required: c })} /></Space>
            <Button size="small" danger type="text" icon={<DeleteOutlined />} onClick={() => onChange(fields.filter((_, i) => i !== idx))} />
          </Flex>
          {f.type === 'select' && <Select size="small" mode="tags" style={{ width: '100%', marginTop: 6 }} placeholder="Dropdown options (press Enter)" value={f.options || []} onChange={(opts) => updateAt(idx, { options: opts })} />}
          <Flex wrap gap={8} align="center" style={{ marginTop: 6 }}>
            <Space.Compact size="small" style={{ width: 220 }}><Space.Addon>Regex</Space.Addon><Input className="dw-mono" placeholder="^[a-z0-9-]+$" value={f.pattern || ''} status={f.pattern && !isValidRegexPattern(f.pattern) ? 'error' : undefined} onChange={(e) => updateAt(idx, { pattern: e.target.value || undefined })} /></Space.Compact>
            <Space.Compact size="small" style={{ flex: 1, minWidth: 200 }}><Space.Addon>Error</Space.Addon><Input placeholder="Custom validation message" value={f.patternMessage || ''} onChange={(e) => updateAt(idx, { patternMessage: e.target.value || undefined })} /></Space.Compact>
          </Flex>
          {f.pattern && !isValidRegexPattern(f.pattern) && <div className="dw-field-error">Invalid regular expression syntax.</div>}
        </div>
      ))}
    </Space>
  );
}

export function SchemaStudio(props: {
  siteSchema: SiteSchemaBundle;
  dataFiles: HugoDataFile[];
  layoutFiles: HugoLayoutFile[];
  onSaveSiteSchema: (next: SiteSchemaBundle) => void;
  onSaveLayoutFile: (path: string, nextRaw: string) => void;
  onSaveDataFile: (path: string, nextRaw: string) => void;
  onResetSchema: () => void;
}) {
  const { siteSchema, dataFiles, layoutFiles } = props;
  const { message } = App.useApp();
  const importRef = useRef<HTMLInputElement>(null);
  const [selectedLayoutPath, setSelectedLayoutPath] = useState(layoutFiles[0]?.path || '');
  const [selectedDataPath, setSelectedDataPath] = useState(dataFiles[0]?.path || '');
  const [selectedColId, setSelectedColId] = useState(siteSchema.collections[0]?.id || 'pages');
  const [regVer, setRegVer] = useState(0);
  const [regOpen, setRegOpen] = useState(false);
  const [newType, setNewType] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newBodyKind, setNewBodyKind] = useState<BodyFormat['kind']>('nested-shortcodes');
  const [newChildName, setNewChildName] = useState('item');
  const [newPrefix, setNewPrefix] = useState('### ');
  const [newRegex, setNewRegex] = useState('^[^"\\n]{1,80}$');

  useEffect(() => blockSchemaRegistry.subscribe(() => setRegVer((v) => v + 1)), []);
  const registeredBlocks = useMemo(() => blockSchemaRegistry.listAll(), [regVer]); // eslint-disable-line react-hooks/exhaustive-deps
  const activeCol = siteSchema.collections.find((c) => c.id === selectedColId) || siteSchema.collections[0];
  const activeLayout = layoutFiles.find((l) => l.path === selectedLayoutPath) || layoutFiles[0];
  const activeData = dataFiles.find((d) => d.path === selectedDataPath) || dataFiles[0];

  const updateCol = (id: string, patch: Partial<CollectionSchema>) =>
    props.onSaveSiteSchema({ ...siteSchema, collections: siteSchema.collections.map((c) => (c.id === id ? { ...c, ...patch } : c)) });
  const updateWidget = (id: string, patch: Partial<DashboardWidgetSchema>) =>
    props.onSaveSiteSchema({ ...siteSchema, dashboardWidgets: siteSchema.dashboardWidgets.map((w) => (w.id === id ? { ...w, ...patch } : w)) });

  const activeLayoutSchema: BlockSchemaDef = useMemo(() => {
    if (!activeLayout) return { label: '', params: [] };
    if (activeLayout.schema) return activeLayout.schema;
    return activeLayout.kind === 'shortcode' ? siteSchema.shortcodeSchemas?.[activeLayout.name] || inferShortcodeSchema(activeLayout) : siteSchema.templateSchemas?.[activeLayout.path] || { label: activeLayout.name, params: [] };
  }, [activeLayout, siteSchema]);
  const activeDataSchema: BlockSchemaDef = useMemo(() => activeData ? activeData.schema || siteSchema.dataSchemas?.[activeData.path] || inferDataSchema(activeData.parsed, activeData.path) : { label: '', mode: 'object', params: [] }, [activeData, siteSchema]);

  const submitCustomBlock = () => {
    const cleanType = newType.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
    if (!cleanType) { message.error('Enter a valid block type identifier'); return; }
    if (newRegex && !isValidRegexPattern(newRegex)) { message.error('Invalid regex pattern for item title'); return; }
    const bodyFormat: BodyFormat =
      newBodyKind === 'nested-shortcodes' ? { kind: 'nested-shortcodes', childShortcode: newChildName.trim() || 'item', indent: '  ' }
        : newBodyKind === 'indented-sections' ? { kind: 'indented-sections', sectionPrefix: newPrefix || '### ', indent: '  ' }
          : { kind: 'plain', contentType: 'markdown' };
    registerBlockSchema({
      type: cleanType, shortcodeName: cleanType, label: newLabel.trim() || cleanType, icon: 'container', category: 'Custom',
      description: newDesc.trim() || `Custom ${newBodyKind} block`, selfClosing: false, delimiter: '<', bodyFormat,
      fields: [{ key: 'title', label: 'Heading', type: 'string' }],
      childFields: newBodyKind === 'plain' ? undefined : [{ key: 'title', label: 'Item title', type: 'string', validation: { required: true, ...(newRegex ? { pattern: newRegex, patternMessage: `Must match /${newRegex}/` } : {}) } }],
      defaults: { props: { title: newLabel.trim() || cleanType }, items: newBodyKind === 'plain' ? undefined : [{ id: 'item-1', fields: { title: 'First section' }, body: 'Write content here.' }], body: newBodyKind === 'plain' ? 'Write Markdown content here.' : undefined }
    });
    setRegOpen(false); setNewType(''); setNewLabel(''); setNewDesc('');
    message.success(`Registered "${cleanType}" — now available in the '/' menu!`);
  };

  return (
    <div className="dw-page-wrap">
      <Flex justify="space-between" align="center" wrap gap={12} style={{ marginBottom: 16 }}>
        <div>
          <Title level={3} style={{ margin: 0 }}>Schema Studio</Title>
          <Text type="secondary">Everything in Driftwood is driven by portable schemas stored in {DRIFTWOOD_SCHEMA_PATH} and your layout/data files.</Text>
        </div>
        <Space wrap>
          <input ref={importRef} type="file" accept=".json" style={{ display: 'none' }} onChange={async (e) => {
            const f = e.target.files?.[0]; e.target.value = ''; if (!f) return;
            try { props.onSaveSiteSchema({ ...siteSchema, ...JSON.parse(await f.text()) }); message.success('Imported schemas'); }
            catch { message.error('Invalid JSON schema bundle'); }
          }} />
          <Button icon={<UploadOutlined />} onClick={() => importRef.current?.click()}>Import JSON</Button>
          <Button icon={<DownloadOutlined />} onClick={() => {
            const url = URL.createObjectURL(new Blob([JSON.stringify(siteSchema, null, 2)], { type: 'application/json' }));
            const a = document.createElement('a'); a.href = url; a.download = 'driftwood-schemas.json'; a.click(); URL.revokeObjectURL(url);
          }}>Export JSON</Button>
          <Popconfirm title="Reset workspace schemas to defaults?" onConfirm={props.onResetSchema}><Button icon={<RollbackOutlined />}>Reset</Button></Popconfirm>
        </Space>
      </Flex>

      <div className="dw-surface-card" style={{ padding: 18 }}>
        <Tabs items={[
          { key: 'dashboard', label: <Space><DashboardOutlined />Dashboard Schema</Space>, children: (
            <Space orientation="vertical" style={{ width: '100%' }} size={12}>
              <Flex justify="space-between" align="center" wrap gap={8}>
                <Text type="secondary">Configure KPI metric cards and collection quick-launch cards shown on the Dashboard.</Text>
                <Space>
                  <Button size="small" icon={<PlusOutlined />} onClick={() => props.onSaveSiteSchema({ ...siteSchema, dashboardWidgets: [...siteSchema.dashboardWidgets, { id: `w-${Date.now()}`, title: 'New Metric', kind: 'stat', metric: 'pages' }] })}>Add KPI Widget</Button>
                  <Button size="small" type="primary" icon={<PlusOutlined />} onClick={() => props.onSaveSiteSchema({ ...siteSchema, dashboardWidgets: [...siteSchema.dashboardWidgets, { id: `w-${Date.now()}`, title: siteSchema.collections[0]?.label || 'Collection', kind: 'collection_shortcut', collectionId: siteSchema.collections[0]?.id, description: 'Open explorer' }] })}>Add Shortcut</Button>
                </Space>
              </Flex>
              <Table rowKey="id" dataSource={siteSchema.dashboardWidgets} pagination={false} columns={[
                { title: 'Title', render: (_: unknown, w) => <Input size="small" value={w.title} onChange={(e) => updateWidget(w.id, { title: e.target.value })} /> },
                { title: 'Kind', width: 165, render: (_: unknown, w) => <Select size="small" style={{ width: '100%' }} value={w.kind} onChange={(v) => updateWidget(w.id, { kind: v })} options={[{ value: 'stat', label: 'Metric Counter' }, { value: 'collection_shortcut', label: 'Collection Shortcut' }]} /> },
                { title: 'Source', render: (_: unknown, w) => w.kind === 'stat'
                  ? <Select size="small" style={{ width: '100%' }} value={w.metric} onChange={(v: DashboardMetricKey) => updateWidget(w.id, { metric: v })} options={['pages', 'drafts', 'media', 'data', 'shortcodes', 'missingSchemas', 'localChanges'].map((m) => ({ value: m, label: m }))} />
                  : <Select size="small" style={{ width: '100%' }} value={w.collectionId} onChange={(v) => updateWidget(w.id, { collectionId: v })} options={siteSchema.collections.map((c) => ({ value: c.id, label: c.label }))} /> },
                { title: '', width: 55, render: (_: unknown, w) => <Button size="small" danger type="text" icon={<DeleteOutlined />} onClick={() => props.onSaveSiteSchema({ ...siteSchema, dashboardWidgets: siteSchema.dashboardWidgets.filter((x) => x.id !== w.id) })} /> }
              ]} />
            </Space>
          ) },
          { key: 'collections', label: <Space><FolderOutlined />Collections & Sidebar</Space>, children: (
            <div className="dw-two-col">
              <div>
                <Flex justify="space-between" align="center" style={{ marginBottom: 10 }}>
                  <Text strong>Sidebar Collections</Text>
                  <Button size="small" type="primary" icon={<PlusOutlined />} onClick={() => {
                    const id = `col-${Date.now()}`;
                    props.onSaveSiteSchema({ ...siteSchema, collections: [...siteSchema.collections, { id, label: 'Docs', icon: 'book', visible: true, pathPrefix: 'content/docs', fields: [] }] });
                    setSelectedColId(id);
                  }}>New collection</Button>
                </Flex>
                <Space orientation="vertical" style={{ width: '100%' }} size={6}>
                  {siteSchema.collections.map((c) => (
                    <Flex key={c.id} justify="space-between" align="center" style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid var(--border-hairline)', background: activeCol?.id === c.id ? 'var(--accent-soft)' : 'transparent', cursor: 'pointer' }} onClick={() => setSelectedColId(c.id)}>
                      <Space><Text strong>{c.label}</Text><Text type="secondary" className="dw-mono" style={{ fontSize: 11 }}>{c.pathPrefix}</Text></Space>
                      <Switch size="small" checked={c.visible} onClick={(_, e) => e.stopPropagation()} onChange={(v) => updateCol(c.id, { visible: v })} />
                    </Flex>
                  ))}
                </Space>
              </div>
              {activeCol && (
                <Form layout="vertical" size="small">
                  <Form.Item label="Label"><Input value={activeCol.label} onChange={(e) => updateCol(activeCol.id, { label: e.target.value })} /></Form.Item>
                  <Form.Item label="Folder Path Prefix"><Input className="dw-mono" value={activeCol.pathPrefix} onChange={(e) => updateCol(activeCol.id, { pathPrefix: e.target.value })} /></Form.Item>
                  <Form.Item label="Exclude Paths"><Input className="dw-mono" value={activeCol.excludePaths || ''} onChange={(e) => updateCol(activeCol.id, { excludePaths: e.target.value })} /></Form.Item>
                  <Form.Item label="Allowed Extensions"><Input className="dw-mono" value={activeCol.extensions || ''} onChange={(e) => updateCol(activeCol.id, { extensions: e.target.value })} placeholder=".md, .markdown" /></Form.Item>
                  <Form.Item label="Default Layout Template"><Input value={activeCol.defaultLayout || ''} onChange={(e) => updateCol(activeCol.id, { defaultLayout: e.target.value })} /></Form.Item>
                  <FieldListEditor fields={activeCol.fields || []} onChange={(fields) => updateCol(activeCol.id, { fields })} />
                </Form>
              )}
            </div>
          ) },
          { key: 'layouts', label: <Space><CodeOutlined />Layouts & Shortcodes</Space>, children: layoutFiles.length === 0 ? <Empty description="No layout or shortcode HTML files found in layouts/." image={Empty.PRESENTED_IMAGE_SIMPLE} /> : (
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
                    <Button size="small" icon={<ThunderboltOutlined />} onClick={() => { props.onSaveLayoutFile(activeLayout.path, writeSchemaToLayout(activeLayout.raw, inferShortcodeSchema(activeLayout))); message.success('Auto-inferred schema saved'); }}>Auto-infer & save</Button>
                  </Flex>
                  <Form.Item label="Display Label"><Input value={activeLayoutSchema.label || ''} onChange={(e) => props.onSaveLayoutFile(activeLayout.path, writeSchemaToLayout(activeLayout.raw, { ...activeLayoutSchema, label: e.target.value }))} /></Form.Item>
                  <Form.Item label="Self-closing (no inner body)"><Switch checked={activeLayoutSchema.selfClosing !== false} onChange={(c) => props.onSaveLayoutFile(activeLayout.path, writeSchemaToLayout(activeLayout.raw, { ...activeLayoutSchema, selfClosing: c }))} /></Form.Item>
                  <FieldListEditor fields={activeLayoutSchema.params || []} onChange={(params) => props.onSaveLayoutFile(activeLayout.path, writeSchemaToLayout(activeLayout.raw, { ...activeLayoutSchema, params }))} />
                </Form>
              )}
            </div>
          ) },
          { key: 'data', label: <Space><DatabaseOutlined />Data & hugo.toml Schemas</Space>, children: dataFiles.length === 0 ? <Empty description="No data files found." image={Empty.PRESENTED_IMAGE_SIMPLE} /> : (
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
                    <Button size="small" icon={<ThunderboltOutlined />} onClick={() => { props.onSaveDataFile(activeData.path, writeDataWithSchema(activeData.raw, activeData.path, inferDataSchema(activeData.parsed, activeData.path))); message.success('Saved inferred data schema'); }}>Embed inferred schema</Button>
                  </Flex>
                  <Form.Item label="Form Mode"><Select value={activeDataSchema.mode || 'object'} onChange={(mode: 'list' | 'object') => props.onSaveDataFile(activeData.path, writeDataWithSchema(activeData.raw, activeData.path, { ...activeDataSchema, mode }))} options={[{ value: 'object', label: 'Grouped Object Form' }, { value: 'list', label: 'Repeatable Item Table' }]} /></Form.Item>
                  <FieldListEditor fields={activeDataSchema.params || []} onChange={(params) => props.onSaveDataFile(activeData.path, writeDataWithSchema(activeData.raw, activeData.path, { ...activeDataSchema, params }))} />
                </Form>
              )}
            </div>
          ) },
          { key: 'containers', label: <Space><AppstoreOutlined />Block Containers (ADT)</Space>, children: (
            <Space orientation="vertical" style={{ width: '100%' }} size={14}>
              <Flex justify="space-between" align="center" wrap gap={8}>
                <Text type="secondary">Schema-backed blocks registered with the editor&apos;s slash menu and recursive Hugo compiler.</Text>
                <Space wrap>
                  <Button size="small" onClick={() => { registerBlockSchema(createExampleNestedContainerSchema()); message.success('Registered Accordion (nested-shortcodes)'); }}>+ Example Nested (Accordion)</Button>
                  <Button size="small" onClick={() => { registerBlockSchema(createExampleIndentedContainerSchema()); message.success('Registered Timeline (indented-sections)'); }}>+ Example Indented (Timeline)</Button>
                  <Button size="small" type="primary" icon={<PlusOutlined />} onClick={() => setRegOpen(true)}>Register custom block</Button>
                </Space>
              </Flex>
              <Table rowKey="type" pagination={false} dataSource={[...registeredBlocks]} columns={[
                { title: 'Block', render: (_: unknown, s: BlockSchemaDefinition) => <div><Text strong>{s.label}</Text> <Text type="secondary" className="dw-mono" style={{ fontSize: 11 }}>{`{{< ${s.shortcodeName} >}}`}</Text><div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{s.description}</div></div> },
                { title: 'Body Format', width: 210, render: (_: unknown, s: BlockSchemaDefinition) => <div><span className="dw-mono" style={{ fontSize: 12, fontWeight: 500 }}>{s.bodyFormat.kind}</span><div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{s.bodyFormat.kind === 'nested-shortcodes' ? `child: {{< ${s.bodyFormat.childShortcode} >}}` : s.bodyFormat.kind === 'indented-sections' ? `prefix: "${s.bodyFormat.sectionPrefix}"` : s.bodyFormat.contentType}</div></div> },
                { title: 'Fields', width: 120, render: (_: unknown, s: BlockSchemaDefinition) => <span className="dw-tabular" style={{ fontSize: 12 }}>{s.fields.length} parent{s.childFields?.length ? ` · ${s.childFields.length} item` : ''}</span> },
                { title: 'Origin', width: 110, render: (_: unknown, s: BlockSchemaDefinition) => blockSchemaRegistry.isBuiltIn(s.type) ? <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Built-in</span> : <Flex align="center" gap={6}><span style={{ fontSize: 12, color: 'var(--accent)' }}>Custom</span><Button size="small" type="text" danger icon={<DeleteOutlined />} onClick={() => unregisterBlockSchema(s.type)} /></Flex> }
              ]} />
              <Modal title="Register Custom Container Block Schema" open={regOpen} onCancel={() => setRegOpen(false)} onOk={submitCustomBlock}>
                <Form layout="vertical" size="small">
                  <Form.Item label="Type / Shortcode name" required><Input className="dw-mono" placeholder="faq-group" value={newType} onChange={(e) => setNewType(e.target.value)} /></Form.Item>
                  <Form.Item label="Display Label"><Input placeholder="FAQ Group" value={newLabel} onChange={(e) => setNewLabel(e.target.value)} /></Form.Item>
                  <Form.Item label="Description"><Input placeholder="Short description shown in the slash menu" value={newDesc} onChange={(e) => setNewDesc(e.target.value)} /></Form.Item>
                  <Form.Item label="Body Format (ADT)"><Select value={newBodyKind} onChange={(v: BodyFormat['kind']) => setNewBodyKind(v)} options={[{ value: 'nested-shortcodes', label: 'nested-shortcodes' }, { value: 'indented-sections', label: 'indented-sections' }, { value: 'plain', label: 'plain' }]} /></Form.Item>
                  {newBodyKind === 'nested-shortcodes' && <Form.Item label="Child Shortcode Name"><Input className="dw-mono" value={newChildName} onChange={(e) => setNewChildName(e.target.value)} /></Form.Item>}
                  {newBodyKind === 'indented-sections' && <Form.Item label="Section Heading Prefix"><Input className="dw-mono" value={newPrefix} onChange={(e) => setNewPrefix(e.target.value)} /></Form.Item>}
                  {newBodyKind !== 'plain' && <Form.Item label="Item Title Regex Validation" validateStatus={newRegex && !isValidRegexPattern(newRegex) ? 'error' : undefined} help={newRegex && !isValidRegexPattern(newRegex) ? 'Invalid regex syntax' : undefined}><Input className="dw-mono" value={newRegex} onChange={(e) => setNewRegex(e.target.value)} /></Form.Item>}
                </Form>
              </Modal>
            </Space>
          ) },
          { key: 'paths', label: <Space><AppstoreOutlined />Hugo Paths</Space>, children: (
            <Form layout="vertical" style={{ maxWidth: 500 }}>
              <Form.Item label="Content folder"><Input className="dw-mono" value={siteSchema.contentPath} onChange={(e) => props.onSaveSiteSchema({ ...siteSchema, contentPath: e.target.value })} /></Form.Item>
              <Form.Item label="Data folder"><Input className="dw-mono" value={siteSchema.dataPath} onChange={(e) => props.onSaveSiteSchema({ ...siteSchema, dataPath: e.target.value })} /></Form.Item>
              <Form.Item label="Media folder"><Input className="dw-mono" value={siteSchema.mediaPath} onChange={(e) => props.onSaveSiteSchema({ ...siteSchema, mediaPath: e.target.value })} /></Form.Item>
              <Form.Item label="Layouts folder"><Input className="dw-mono" value={siteSchema.layoutsPath} onChange={(e) => props.onSaveSiteSchema({ ...siteSchema, layoutsPath: e.target.value })} /></Form.Item>
            </Form>
          ) }
        ]} />
      </div>
    </div>
  );
}

/* ==================== USER SETTINGS & ACCOUNT MODAL ==================== */

export function SettingsAndAccountModal(props: {
  open: boolean;
  initialTab?: string;
  settings: UserSettings;
  credentials: DeviceCredentials | null;
  onClose: () => void;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onResetSettings: () => void;
  onSaveCredentials: (creds: DeviceCredentials | null) => Promise<void>;
  onClearDeviceData: () => Promise<void>;
}) {
  const { open, initialTab = 'appearance', settings, credentials } = props;
  const { message } = App.useApp();
  const [activeTab, setActiveTab] = useState(initialTab);
  const [tokenInput, setTokenInput] = useState(credentials?.githubToken || '');
  const [authorName, setAuthorName] = useState(credentials?.commitAuthorName || 'Alex Morgan');
  const [authorEmail, setAuthorEmail] = useState(credentials?.commitAuthorEmail || '');
  const [savingCreds, setSavingCreds] = useState(false);

  useEffect(() => {
    if (!open) return;
    setActiveTab(initialTab);
    setTokenInput(credentials?.githubToken || '');
    setAuthorName(credentials?.commitAuthorName || 'Alex Morgan');
    setAuthorEmail(credentials?.commitAuthorEmail || '');
  }, [open, initialTab, credentials]);

  const handleSave = async () => {
    setSavingCreds(true);
    try {
      const cleanToken = tokenInput.trim();
      const ghUser = cleanToken ? await new GitHubClient(cleanToken).getUser() : undefined;
      await props.onSaveCredentials({
        githubToken: cleanToken || undefined, githubUser: ghUser,
        commitAuthorName: authorName.trim() || ghUser?.name || ghUser?.login || 'Author',
        commitAuthorEmail: authorEmail.trim() || ghUser?.email || ''
      });
      message.success('Saved account & GitHub credentials');
      props.onClose();
    } catch (err: any) { message.error(err?.message || 'Could not verify GitHub token'); }
    finally { setSavingCreds(false); }
  };

  return (
    <Modal title="Workspace Preferences" open={open} onCancel={props.onClose} footer={null} width={580}>
      <Tabs activeKey={activeTab} onChange={setActiveTab} items={[
        { key: 'appearance', label: <Space><SettingOutlined />Appearance & Editor</Space>, children: (
          <Form layout="vertical">
            <Form.Item label="Theme Mode"><Select value={settings.themeMode} onChange={(v) => props.onUpdateSettings({ themeMode: v })} options={[{ value: 'light', label: 'Crisp Editorial Light' }, { value: 'dark', label: 'Slate Dark' }, { value: 'system', label: 'Match System' }]} /></Form.Item>
            <Form.Item label="Accent Color">
              <Flex wrap gap={8}>
                {(Object.keys(ACCENT_HEX) as AccentColor[]).map((c) => (
                  <Button key={c} size="small" type={settings.accentColor === c ? 'primary' : 'default'} onClick={() => props.onUpdateSettings({ accentColor: c })}>
                    <span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: '50%', background: ACCENT_HEX[c], marginRight: 6 }} />{c}
                  </Button>
                ))}
              </Flex>
            </Form.Item>
            <Form.Item label="Editor Sheet Width"><Select value={settings.editorWidth} onChange={(v) => props.onUpdateSettings({ editorWidth: v })} options={[{ value: 'narrow', label: 'Narrow (660px)' }, { value: 'standard', label: 'Standard (820px)' }, { value: 'full', label: 'Full Width' }]} /></Form.Item>
            <Flex justify="space-between" style={{ marginBottom: 10 }}><Text>Show word count stats</Text><Switch checked={settings.showReadingStats} onChange={(c) => props.onUpdateSettings({ showReadingStats: c })} /></Flex>
            <Flex justify="space-between" style={{ marginBottom: 16 }}><Text>Browser spellcheck</Text><Switch checked={settings.spellCheck} onChange={(c) => props.onUpdateSettings({ spellCheck: c })} /></Flex>
            <Button onClick={() => { props.onResetSettings(); message.info('Reset preferences'); }}>Reset defaults ({DEFAULT_USER_SETTINGS.themeMode})</Button>
          </Form>
        ) },
        { key: 'account', label: <Space><GithubOutlined />GitHub & Author</Space>, children: (
          <Form layout="vertical">
            <Alert type="info" showIcon style={{ marginBottom: 14 }} title="Stored strictly in your browser via IndexedDB. Never sent to any third-party server." />
            <Form.Item label="Commit Author Name"><Input prefix={<UserOutlined />} value={authorName} onChange={(e) => setAuthorName(e.target.value)} /></Form.Item>
            <Form.Item label="Commit Author Email (optional)"><Input value={authorEmail} onChange={(e) => setAuthorEmail(e.target.value)} placeholder="you@example.com" /></Form.Item>
            <Form.Item label="GitHub Personal Access Token (optional)"><Input.Password value={tokenInput} onChange={(e) => setTokenInput(e.target.value)} placeholder="ghp_..." /></Form.Item>
            <Flex justify="space-between" wrap gap={8}>
              <Popconfirm title="Clear all saved credentials and browser workspaces?" okButtonProps={{ danger: true }} onConfirm={() => void props.onClearDeviceData()}><Button danger>Clear local device data</Button></Popconfirm>
              <Button type="primary" loading={savingCreds} onClick={() => void handleSave()}>Save & Verify</Button>
            </Flex>
          </Form>
        ) }
      ]} />
    </Modal>
  );
}
