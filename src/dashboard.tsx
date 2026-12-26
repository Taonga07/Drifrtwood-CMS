import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert, App, Avatar, Button, Checkbox, Empty, Flex, Form, Input, Modal, Popconfirm,
  Radio, Segmented, Select, Space, Spin, Table, Tabs, Tag, Typography
} from 'antd';
import {
  AppstoreOutlined, ArrowRightOutlined, BarsOutlined, BranchesOutlined, CheckCircleOutlined,
  CloudUploadOutlined, DeleteOutlined, ExportOutlined, FileTextOutlined, FolderOpenOutlined,
  HistoryOutlined, PlusOutlined, RollbackOutlined, SearchOutlined, SyncOutlined
} from '@ant-design/icons';
import {
  CommitRecord, CommitTreeEntry, ConnectedWebsite, CreateWebsiteInput, DashboardMetricKey,
  GitHubBranch, GitHubRepo, HugoDataFile, HugoFile, HugoLayoutFile, LocalChangeItem, SiteSchemaBundle
} from './types';
import { formatBytes } from './hugo';
import { GitHubClient } from './github';

const { Text, Title } = Typography;

/* ==================== WEBSITES HUB & CREATE / CONNECT MODAL ==================== */
export const WebsitesHub: React.FC<{
  websites: ConnectedWebsite[];
  hasGithubToken: boolean;
  repos: GitHubRepo[];
  onSelectSite: (site: ConnectedWebsite) => void;
  onDeleteSite: (siteId: string) => void;
  onCreateStarterSite: (input: CreateWebsiteInput) => Promise<void>;
  onConnectGithubRepo: (repoFullName: string, branch: string) => Promise<void>;
  onConnectLocalFolder: () => Promise<void>;
  onOpenSettings: () => void;
}> = ({ websites, hasGithubToken, repos, onSelectSite, onDeleteSite, onCreateStarterSite, onConnectGithubRepo, onConnectLocalFolder, onOpenSettings }) => {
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

  const filtered = useMemo(() => websites.filter((w) => `${w.name} ${w.description} ${w.liveUrl}`.toLowerCase().includes(search.trim().toLowerCase())), [websites, search]);

  const handleSubmitModal = async () => {
    setBusy(true);
    try {
      if (tab === 'folder') { await onConnectLocalFolder(); setCreateOpen(false); }
      else if (tab === 'github' && selectedRepo) { await onConnectGithubRepo(selectedRepo, selectedBranch || 'main'); setCreateOpen(false); }
      else if (tab === 'starter' && siteName.trim()) {
        await onCreateStarterSite({
          name: siteName.trim(),
          subdomain: subdomain.trim() || siteName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-'),
          theme: themeName, seedTemplate,
          storageMode: pushNewToGithub && hasGithubToken ? 'github' : 'local'
        });
        setCreateOpen(false); setSiteName(''); setSubdomain('');
      }
    } finally { setBusy(false); }
  };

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
              <Button icon={<FolderOpenOutlined />} onClick={onConnectLocalFolder}>Open local folder</Button>
              <Button type="primary" icon={<PlusOutlined />} onClick={() => { setTab('starter'); setCreateOpen(true); }}>Create starter site</Button>
            </Space>
          </Empty>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="dw-card-grid">
          {filtered.map((site) => (
            <div key={site.id} className="dw-surface-card" style={{ padding: 18, cursor: 'pointer', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 14 }} onClick={() => onSelectSite(site)}>
              <div>
                <Flex justify="space-between" align="start" gap={8}>
                  <Text strong style={{ fontSize: 16 }}>{site.name}</Text>
                  <Tag variant="filled">{site.storageMode === 'github' ? 'GitHub' : site.storageMode === 'local_folder' ? 'Local Disk' : 'Browser VFS'}</Tag>
                </Flex>
                <Text type="secondary" style={{ fontSize: 13, display: 'block', marginTop: 6 }}>{site.description || site.liveUrl}</Text>
              </div>
              <Flex justify="space-between" align="center" style={{ borderTop: '1px solid var(--border-hairline)', paddingTop: 10 }}>
                <Text type="secondary" className="dw-tabular" style={{ fontSize: 12 }}>{site.postCount + site.pageCount} pages · {site.dataFilesCount} data</Text>
                <Space size={6} onClick={(e) => e.stopPropagation()}>
                  <Popconfirm title={`Remove "${site.name}"?`} okButtonProps={{ danger: true }} onConfirm={() => onDeleteSite(site.id)}><Button size="small" type="text" danger icon={<DeleteOutlined />} /></Popconfirm>
                  <Button size="small" type="link" icon={<ArrowRightOutlined />} onClick={() => onSelectSite(site)}>Open</Button>
                </Space>
              </Flex>
            </div>
          ))}
        </div>
      ) : (
        <div className="dw-surface-card" style={{ overflow: 'hidden' }}>
          <Table rowKey="id" dataSource={filtered} pagination={false} scroll={{ x: 640 }} columns={[
            { title: 'Website', key: 'name', render: (_: any, s) => <a onClick={() => onSelectSite(s)}><Text strong>{s.name}</Text><br /><Text type="secondary" style={{ fontSize: 12 }}>{s.liveUrl}</Text></a> },
            { title: 'Storage', dataIndex: 'storageMode', render: (m: string) => <Tag variant="filled">{m === 'github' ? 'GitHub' : m === 'local_folder' ? 'Local Disk' : 'Browser VFS'}</Tag> },
            { title: 'Content', key: 'cnt', render: (_: any, s) => <span className="dw-tabular">{s.postCount + s.pageCount} pages</span> },
            {
              title: 'Actions', key: 'act', width: 140,
              render: (_: any, s) => <Space><Button size="small" type="primary" onClick={() => onSelectSite(s)}>Open</Button><Popconfirm title="Remove workspace?" okButtonProps={{ danger: true }} onConfirm={() => onDeleteSite(s.id)}><Button size="small" danger icon={<DeleteOutlined />} /></Popconfirm></Space>
            }
          ]} />
        </div>
      )}

      <Modal title="Add or Connect Website" open={createOpen} onCancel={() => { setBusy(false); setCreateOpen(false); }} confirmLoading={busy} onOk={handleSubmitModal} okText={tab === 'folder' ? 'Pick folder' : tab === 'github' ? 'Connect repo' : 'Create site'}>
        <Tabs activeKey={tab} onChange={(k) => setTab(k as any)} items={[
          {
            key: 'starter', label: 'New Starter Site',
            children: (
              <Form layout="vertical">
                <Form.Item label="Site Name" required><Input value={siteName} onChange={(e) => setSiteName(e.target.value)} placeholder="Studio Journal" /></Form.Item>
                <Form.Item label="Slug / Subdomain"><Input value={subdomain} onChange={(e) => setSubdomain(e.target.value)} placeholder="studio-journal" /></Form.Item>
                <Form.Item label="Starter Template"><Select value={seedTemplate} onChange={setSeedTemplate} options={[{ value: 'blog', label: 'Editorial Blog + Hero Carousel' }, { value: 'docs', label: 'Documentation Hub' }, { value: 'portfolio', label: 'Visual Portfolio' }, { value: 'minimal', label: 'Minimal Blank Site' }]} /></Form.Item>
                <Form.Item label="Hugo Theme"><Input value={themeName} onChange={(e) => setThemeName(e.target.value)} /></Form.Item>
                {hasGithubToken && <Checkbox checked={pushNewToGithub} onChange={(e) => setPushNewToGithub(e.target.checked)}>Also create and push to a new GitHub repository</Checkbox>}
              </Form>
            )
          },
          {
            key: 'github', label: 'Connect GitHub Repo',
            children: !hasGithubToken ? (
              <Alert type="info" showIcon title="Add a GitHub Personal Access Token first to browse your repositories." action={<Button size="small" onClick={() => { setCreateOpen(false); onOpenSettings(); }}>Add token</Button>} />
            ) : (
              <Form layout="vertical">
                <Form.Item label="Repository" required><Select showSearch placeholder="Select repository…" value={selectedRepo} onChange={(v) => { setSelectedRepo(v); const r = repos.find((x) => x.full_name === v); if (r) setSelectedBranch(r.default_branch); }} options={repos.map((r) => ({ value: r.full_name, label: r.full_name }))} /></Form.Item>
                <Form.Item label="Branch"><Input value={selectedBranch} onChange={(e) => setSelectedBranch(e.target.value)} /></Form.Item>
              </Form>
            )
          },
          { key: 'folder', label: 'Local Computer Folder', children: <Alert type="info" showIcon title="Select your Hugo root folder containing hugo.toml, content/, data/, and layouts/. Files import directly into your auto-saved browser workspace." /> }
        ]} />
      </Modal>
    </div>
  );
};

/* ==================== SCHEMA-DRIVEN DASHBOARD & GIT SYNC ==================== */
export const EditorialDashboard: React.FC<{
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
}> = ({
  site, siteSchema, files, mediaCount, dataFiles, layoutFiles, localChanges, branches, currentBranch,
  githubClient, localCommits, onSwitchBranch, onRevertPaths, onPushSelected, onCreateBranchFromCommit, onNavigateCollection, onRefresh
}) => {
  const { message } = App.useApp();
  const [activeTab, setActiveTab] = useState<'changes' | 'commits'>('changes');
  const [checkedPaths, setCheckedPaths] = useState<string[]>([]);
  const [inspectedPath, setInspectedPath] = useState<string | null>(null);
  const [commitMsg, setCommitMsg] = useState('');
  const [branchTargetMode, setBranchTargetMode] = useState<'existing' | 'new'>('existing');
  const [targetBranch, setTargetBranch] = useState(currentBranch);
  const [newBranchName, setNewBranchName] = useState('');
  const [pushing, setPushing] = useState(false);

  const [commits, setCommits] = useState<CommitRecord[]>(localCommits);
  const [loadingCommits, setLoadingCommits] = useState(false);
  const [selectedCommit, setSelectedCommit] = useState<CommitRecord | null>(null);
  const [commitTree, setCommitTree] = useState<CommitTreeEntry[]>([]);
  const [loadingTree, setLoadingTree] = useState(false);
  const [treeSearch, setTreeSearch] = useState('');
  const [viewedFile, setViewedFile] = useState<{ path: string; content: string } | null>(null);
  const [branchModalOpen, setBranchModalOpen] = useState(false);
  const [branchFromShaName, setBranchFromShaName] = useState('');

  useEffect(() => { setTargetBranch(currentBranch); }, [currentBranch]);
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
    } finally { setLoadingTree(false); }
  };

  const loadCommits = async () => {
    if (site.storageMode !== 'github' || !site.repository || !githubClient) { setCommits(localCommits); return; }
    setLoadingCommits(true);
    try {
      const list = await githubClient.listCommits(site.repository.owner, site.repository.name, currentBranch);
      setCommits(list);
      if (list[0] && (!selectedCommit || !list.some((c) => c.sha === selectedCommit.sha))) void inspectCommit(list[0]);
    } finally { setLoadingCommits(false); }
  };

  useEffect(() => { if (activeTab === 'commits') void loadCommits(); }, [activeTab, currentBranch, site.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const openFileAtCommit = async (entry: CommitTreeEntry) => {
    if (!site.repository || !githubClient) return;
    try { setViewedFile({ path: entry.path, content: await githubClient.fetchBlobText(site.repository.owner, site.repository.name, entry.sha) }); }
    catch { message.warning('Binary or unreadable file at this commit.'); }
  };

  const metricValues: Record<DashboardMetricKey, number> = {
    pages: files.length,
    drafts: files.filter((f) => Boolean(f.frontmatter?.draft)).length,
    media: mediaCount,
    data: dataFiles.length,
    shortcodes: layoutFiles.filter((l) => l.kind === 'shortcode').length,
    missingSchemas: layoutFiles.filter((l) => l.kind === 'shortcode' && !l.hasSchema).length + dataFiles.filter((d) => !d.hasSchema).length,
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
          <Select style={{ minWidth: 160 }} value={currentBranch} onChange={(b) => void onSwitchBranch(b)} suffix={<BranchesOutlined />} options={branches.map((b) => ({ value: b.name, label: b.name }))} />
          <Button icon={<SyncOutlined />} onClick={() => void onRefresh()}>Sync</Button>
          {site.liveUrl && <Button type="link" icon={<ExportOutlined />} href={site.liveUrl} target="_blank">Open live site</Button>}
        </Space>
      </Flex>

      <div className="dw-kpi-grid" style={{ marginBottom: 18 }}>
        {(siteSchema.dashboardWidgets || []).map((w) =>
          w.kind === 'collection_shortcut' && w.collectionId ? (
            <div key={w.id} className="dw-surface-card" style={{ padding: '12px 14px', cursor: 'pointer' }} onClick={() => onNavigateCollection(w.collectionId!)}>
              <Text type="secondary" style={{ fontSize: 12 }}>{w.title}</Text>
              <Flex justify="space-between" align="center" style={{ marginTop: 4 }}><Text strong>{w.description || 'Open collection'}</Text><ArrowRightOutlined style={{ color: 'var(--accent)' }} /></Flex>
            </div>
          ) : (
            <div key={w.id} className="dw-surface-card" style={{ padding: '12px 14px' }}>
              <Text type="secondary" style={{ fontSize: 12 }}>{w.title}</Text>
              <div className="dw-tabular" style={{ fontSize: 22, fontWeight: 700, marginTop: 2 }}>{w.metric ? metricValues[w.metric] ?? 0 : 0}</div>
            </div>
          )
        )}
      </div>

      <Tabs activeKey={activeTab} onChange={(k) => setActiveTab(k as 'changes' | 'commits')} items={[
        {
          key: 'changes', label: `Local Changes (${localChanges.length})`,
          children: localChanges.length === 0 ? (
            <div className="dw-surface-card" style={{ padding: 40, textAlign: 'center' }}>
              <Empty description="Working tree matches branch head. Edit any page, data file, or schema to auto-save changes here." image={Empty.PRESENTED_IMAGE_SIMPLE} />
            </div>
          ) : (
            <div className="dw-two-col">
              <div className="dw-surface-card" style={{ padding: 16 }}>
                <Flex justify="space-between" align="center" style={{ marginBottom: 12 }}>
                  <Checkbox checked={checkedPaths.length === localChanges.length} indeterminate={checkedPaths.length > 0 && checkedPaths.length < localChanges.length} onChange={(e) => setCheckedPaths(e.target.checked ? localChanges.map((c) => c.path) : [])}>
                    <Text strong>Select all ({checkedPaths.length}/{localChanges.length})</Text>
                  </Checkbox>
                  <Popconfirm title={`Revert ${checkedPaths.length} selected file(s)?`} okButtonProps={{ danger: true }} disabled={checkedPaths.length === 0} onConfirm={() => { onRevertPaths(checkedPaths); message.info(`Reverted ${checkedPaths.length} file(s)`); }}>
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
                        <Popconfirm title="Revert this file?" okButtonProps={{ danger: true }} onConfirm={() => onRevertPaths([ch.path])}><Button size="small" type="text" danger icon={<RollbackOutlined />} /></Popconfirm>
                      </Space>
                    </Flex>
                  ))}
                </div>

                <Form layout="vertical" size="small" style={{ borderTop: '1px solid var(--border-hairline)', paddingTop: 12 }}>
                  <Form.Item label="Push Destination">
                    <Space orientation="vertical" style={{ width: '100%' }}>
                      <Radio.Group value={branchTargetMode} onChange={(e) => setBranchTargetMode(e.target.value)}><Radio value="existing">Existing branch</Radio><Radio value="new">New branch</Radio></Radio.Group>
                      {branchTargetMode === 'existing' ? (
                        <Select value={targetBranch} onChange={setTargetBranch} options={branches.map((b) => ({ value: b.name, label: b.name }))} />
                      ) : (
                        <Input prefix={<BranchesOutlined />} placeholder="feature/autumn-issue" value={newBranchName} onChange={(e) => setNewBranchName(e.target.value)} />
                      )}
                    </Space>
                  </Form.Item>
                  <Form.Item label="Commit Message"><Input value={commitMsg} onChange={(e) => setCommitMsg(e.target.value)} placeholder={`Update ${checkedPaths.length} file(s)`} /></Form.Item>
                  <Button type="primary" block loading={pushing} disabled={checkedPaths.length === 0 || (branchTargetMode === 'new' && !newBranchName.trim())} icon={<CloudUploadOutlined />} onClick={async () => {
                    setPushing(true);
                    try {
                      const dest = branchTargetMode === 'new' ? newBranchName.trim() : targetBranch;
                      await onPushSelected(checkedPaths, commitMsg.trim() || `Update ${checkedPaths.length} file(s)`, dest, branchTargetMode === 'new');
                      setCommitMsg(''); setNewBranchName(''); setBranchTargetMode('existing');
                    } finally { setPushing(false); }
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
          )
        },
        {
          key: 'commits', label: `Commit History (${commits.length})`,
          children: (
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
                      {
                        key: 'patches', label: `Changed (${selectedCommit.detailedFiles?.length || selectedCommit.filesChanged?.length || 0})`,
                        children: (
                          <div style={{ maxHeight: 370, overflowY: 'auto' }}>
                            {(selectedCommit.detailedFiles?.length ? selectedCommit.detailedFiles : (selectedCommit.filesChanged || []).map((fn) => ({ filename: fn, status: 'modified' as const, patch: undefined }))).map((df) => (
                              <div key={df.filename} style={{ marginBottom: 12 }}>
                                <Flex justify="space-between" style={{ marginBottom: 4 }}><Text className="dw-mono" style={{ fontSize: 12 }}>{df.filename}</Text><Tag variant="filled">{df.status}</Tag></Flex>
                                {df.patch && <div className="dw-diff-box" style={{ maxHeight: 150 }}>{df.patch.split('\n').map((l, i) => <div key={i} className={`dw-diff-line ${l.startsWith('+') ? 'add' : l.startsWith('-') ? 'del' : l.startsWith('@@') ? 'hunk' : ''}`}>{l}</div>)}</div>}
                              </div>
                            ))}
                          </div>
                        )
                      },
                      {
                        key: 'tree', label: `Files at ${selectedCommit.sha.slice(0, 7)} (${commitTree.length})`,
                        children: loadingTree ? <Flex justify="center" style={{ padding: 24 }}><Spin /></Flex> : viewedFile ? (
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
                        )
                      }
                    ]} />
                  </Space>
                )}
              </div>
            </div>
          )
        }
      ]} />

      <Modal title={`Create branch from ${selectedCommit?.sha.slice(0, 7) || ''}`} open={branchModalOpen} onCancel={() => setBranchModalOpen(false)} onOk={async () => {
        if (!selectedCommit || !branchFromShaName.trim()) return;
        await onCreateBranchFromCommit(branchFromShaName.trim(), selectedCommit.sha);
        setBranchModalOpen(false);
      }}>
        <Form layout="vertical"><Form.Item label="New Branch Name" required><Input prefix={<BranchesOutlined />} value={branchFromShaName} onChange={(e) => setBranchFromShaName(e.target.value)} placeholder="recovery-from-commit" /></Form.Item></Form>
      </Modal>
    </div>
  );
};
