import React, { StrictMode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  App as AntdApp, Avatar, Button, ConfigProvider, Dropdown, Flex, Input,
  Layout, Menu, Modal, Space, Spin, Tag, Tooltip, Typography, theme
} from 'antd';
import {
  BookOutlined, BranchesOutlined, CodeOutlined, DashboardOutlined, DatabaseOutlined,
  DownOutlined, ExportOutlined, FileMarkdownOutlined, FileTextOutlined, FolderOutlined,
  GlobalOutlined, MoonOutlined, PictureOutlined, PlusOutlined, SettingOutlined,
  SunOutlined, TagOutlined, UserOutlined
} from '@ant-design/icons';
import {
  ACCENT_HEX, CommitRecord, ConnectedWebsite, CreateWebsiteInput, DEFAULT_USER_SETTINGS,
  DeviceCredentials, GitHubBranch, GitHubRepo, HugoDataFile, HugoFile, HugoLayoutFile,
  HugoMediaItem, SidebarIconName, SiteSchemaBundle, UserSettings
} from './types';
import { DRIFTWOOD_SCHEMA_PATH, createDefaultSiteSchema, normPath, parseHugoFile, serializeHugoFile } from './hugo';
import {
  ZenfsWorkspace, computeLocalChanges, createStarterSiteFiles, deleteWorkspaceIdb, loadDirectoryHandle,
  loadWorkspaceIdb, pickLocalFolderAndScan, projectWorkspaceFromVolume, saveDirectoryHandle,
  saveWorkspaceIdb, scanDirectoryHandle, writePathsToDirectoryHandle
} from './vfs';
import { GitHubClient, registryService } from './github';
import { HugoPageEditor } from './editor';
import { DataFileEditorView, UnifiedExplorer } from './explorers';
import { EditorialDashboard, SchemaStudio, SettingsAndAccountModal, WebsitesHub } from './workspace';

const { Header, Sider, Content } = Layout;
const { Text } = Typography;
const SETTINGS_LS_KEY = 'driftwood_user_settings_v2';

function renderCollectionIcon(icon: SidebarIconName) {
  switch (icon) {
    case 'markdown': return <FileMarkdownOutlined />;
    case 'picture': return <PictureOutlined />;
    case 'database': return <DatabaseOutlined />;
    case 'folder': return <FolderOutlined />;
    case 'book': return <BookOutlined />;
    case 'tag': return <TagOutlined />;
    case 'code': return <CodeOutlined />;
    default: return <FileTextOutlined />;
  }
}

function AppWorkspace() {
  const { message } = AntdApp.useApp();
  const memfsRef = useRef(new ZenfsWorkspace());

  const [settings, setSettings] = useState<UserSettings>(() => {
    try { const raw = localStorage.getItem(SETTINGS_LS_KEY); return raw ? { ...DEFAULT_USER_SETTINGS, ...JSON.parse(raw) } : DEFAULT_USER_SETTINGS; }
    catch { return DEFAULT_USER_SETTINGS; }
  });
  const [sysDark, setSysDark] = useState(() => typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches);

  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    if (!mq) return;
    const onChange = (e: MediaQueryListEvent) => setSysDark(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const isDark = settings.themeMode === 'dark' || (settings.themeMode === 'system' && sysDark);
  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    document.documentElement.style.colorScheme = isDark ? 'dark' : 'light';
  }, [isDark]);

  const updateSettings = (patch: Partial<UserSettings>) => setSettings((prev) => {
    const next = { ...prev, ...patch };
    localStorage.setItem(SETTINGS_LS_KEY, JSON.stringify(next));
    return next;
  });

  const [credentials, setCredentials] = useState<DeviceCredentials | null>(() => registryService.getCredentialsSync());
  const [githubClient, setGithubClient] = useState<GitHubClient | undefined>(undefined);
  const [repos, setRepos] = useState<GitHubRepo[]>([]);
  const [websites, setWebsites] = useState<ConnectedWebsite[]>(() => registryService.getWebsitesSync());
  const [activeSite, setActiveSite] = useState<ConnectedWebsite | null>(null);
  const [branches, setBranches] = useState<GitHubBranch[]>([{ name: 'main', commitSha: 'head', isDefault: true }]);
  const [currentBranch, setCurrentBranch] = useState('main');
  const [localCommits, setLocalCommits] = useState<CommitRecord[]>([]);

  const [view, setView] = useState<'sites' | 'dashboard' | 'collection' | 'schemas'>('sites');
  const [activeCollectionId, setActiveCollectionId] = useState('pages');
  const [editingPagePath, setEditingPagePath] = useState<string | null>(null);
  const [editingDataPath, setEditingDataPath] = useState<string | null>(null);
  const [siderCollapsed, setSiderCollapsed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState('appearance');
  const [createBranchOpen, setCreateBranchOpen] = useState(false);
  const [newBranchInput, setNewBranchInput] = useState('');
  const [creatingBranch, setCreatingBranch] = useState(false);

  const [files, setFiles] = useState<HugoFile[]>([]);
  const [dataFiles, setDataFiles] = useState<HugoDataFile[]>([]);
  const [layoutFiles, setLayoutFiles] = useState<HugoLayoutFile[]>([]);
  const [mediaItems, setMediaItems] = useState<HugoMediaItem[]>([]);
  const [configRaw, setConfigRaw] = useState('');
  const [configPath, setConfigPath] = useState('hugo.toml');
  const [siteSchema, setSiteSchema] = useState<SiteSchemaBundle>(() => createDefaultSiteSchema('hugo.toml'));
  const [baselineMap, setBaselineMap] = useState<Map<string, string>>(() => new Map());
  const [vfsRev, setVfsRev] = useState(0);

  const projectMemfs = useCallback((siteId?: string, nextBaseline?: Map<string, string>, mediaOverride?: HugoMediaItem[]) => {
    const projected = projectWorkspaceFromVolume(memfsRef.current);
    setFiles(projected.files); setDataFiles(projected.dataFiles); setLayoutFiles(projected.layoutFiles);
    setConfigRaw(projected.configRaw); setConfigPath(projected.configPath); setSiteSchema(projected.siteSchema);
    setVfsRev((r) => r + 1);
    const activeMedia = mediaOverride ?? mediaItems;
    if (siteId) {
      const baseRec: Record<string, string> = {};
      for (const [k, v] of (nextBaseline ?? baselineMap).entries()) baseRec[k] = v;
      void saveWorkspaceIdb(siteId, { working: memfsRef.current.toRecord(), baseline: baseRec, media: activeMedia, savedAt: new Date().toISOString() });
      setWebsites((prev) => {
        const nextList = prev.map((w) => w.id === siteId ? {
          ...w, postCount: projected.files.filter((f) => f.type === 'post').length, pageCount: projected.files.filter((f) => f.type === 'page').length,
          dataFilesCount: projected.dataFiles.length, mediaCount: activeMedia.length, lastSyncedAt: new Date().toISOString()
        } : w);
        void registryService.saveWebsites(nextList);
        return nextList;
      });
    }
  }, [baselineMap, mediaItems]);

  const currentMap = useMemo(() => memfsRef.current.toSnapshotMap(), [vfsRev]);
  const localChanges = useMemo(() => computeLocalChanges(baselineMap, currentMap, configPath), [baselineMap, currentMap, configPath]);

  const hydrateSvgMedia = async (items: HugoMediaItem[], site: ConnectedWebsite, client?: GitHubClient): Promise<HugoMediaItem[]> => {
    if (site.storageMode !== 'github' || !site.repository || !client) return items;
    const { owner, name } = site.repository;
    const targets = items.filter((m) => /\.svg$/i.test(m.path) && !m.url.startsWith('data:')).slice(0, 20);
    if (targets.length === 0) return items;
    const resolved = new Map<string, string>();
    await Promise.all(targets.map(async (m) => {
      const dataUrl = await client.fetchMediaDataUrl(owner, name, m.sha, m.path);
      if (dataUrl) resolved.set(m.path, dataUrl);
    }));
    return items.map((m) => (resolved.has(m.path) ? { ...m, url: resolved.get(m.path)! } : m));
  };

  const resolveMediaItem = useCallback(async (item: HugoMediaItem): Promise<string | null> => {
    if (item.url.startsWith('data:')) return item.url;
    if (activeSite?.storageMode !== 'github' || !activeSite.repository || !githubClient || !item.sha) return null;
    const dataUrl = await githubClient.fetchMediaDataUrl(activeSite.repository.owner, activeSite.repository.name, item.sha, item.path);
    if (!dataUrl) return null;
    setMediaItems((prev) => {
      const next = prev.map((m) => (m.path === item.path ? { ...m, url: dataUrl } : m));
      projectMemfs(activeSite.id, undefined, next);
      return next;
    });
    return dataUrl;
  }, [activeSite, githubClient, projectMemfs]);

  const openWebsite = async (site: ConnectedWebsite, clientOverride?: GitHubClient, forceSync = false) => {
    setLoading(true); setEditingPagePath(null); setEditingDataPath(null);
    registryService.setActiveSiteId(site.id); setActiveSite(site);
    try {
      const cached = await loadWorkspaceIdb(site.id);
      if (!forceSync && cached && Object.keys(cached.working).length > 0) {
        memfsRef.current.loadSnapshot(cached.working);
        const bMap = new Map(Object.entries(cached.baseline || cached.working));
        setBaselineMap(bMap); setMediaItems(cached.media || []); projectMemfs(undefined, bMap, cached.media || []);
      }
      if (site.storageMode === 'github' && site.repository) {
        const client = clientOverride || githubClient;
        const branch = site.repository.branch || 'main';
        setCurrentBranch(branch);
        if (client) {
          setBranches(await client.getBranches(site.repository.owner, site.repository.name, branch).catch(() => [{ name: branch, commitSha: 'head', isDefault: true }]));
          if (forceSync || !cached || Object.keys(cached.working).length === 0) {
            const snap = await client.fetchRepoIntoSnapshot(site.repository.owner, site.repository.name, branch);
            const nextMedia = await hydrateSvgMedia(snap.media, site, client);
            const newBaseline = new Map(Object.entries(snap.files));
            const nextWorking: Record<string, string> = { ...snap.files };
            if (forceSync) {
              const oldBase = baselineMap;
              const curSnap = memfsRef.current.toSnapshotMap();
              for (const [p, curVal] of curSnap.entries()) {
                if (oldBase.get(p) !== curVal) nextWorking[p] = curVal;
              }
              for (const p of oldBase.keys()) {
                if (!curSnap.has(p)) delete nextWorking[p];
              }
            }
            memfsRef.current.loadSnapshot(nextWorking);
            setBaselineMap(newBaseline); setMediaItems(nextMedia); projectMemfs(site.id, newBaseline, nextMedia);
            if (forceSync) message.success(`Synced "${site.name}" from GitHub (${branch})`);
          }
        }
      } else if (site.storageMode === 'local_folder') {
        setBranches([{ name: 'local-disk', commitSha: 'disk', isDefault: true }]); setCurrentBranch('local-disk');
        if (forceSync || !cached) {
          const handle = await loadDirectoryHandle(site.id);
          if (handle) {
            const scanned = await scanDirectoryHandle(handle);
            memfsRef.current.loadSnapshot(scanned.files);
            const bMap = new Map(Object.entries(scanned.files));
            setBaselineMap(bMap); setMediaItems(scanned.media); projectMemfs(site.id, bMap, scanned.media);
            if (forceSync) message.success(`Synced "${site.name}" from local folder`);
          } else if (forceSync) {
            message.info('Local folder permission is unavailable; keeping cached browser workspace.');
          }
        }
      } else {
        setBranches([{ name: 'main', commitSha: 'local', isDefault: true }]); setCurrentBranch('main');
        if (forceSync) message.info('Local browser workspace is already up to date.');
      }
      setView('dashboard');
    } catch (err: any) { message.error(err?.message || 'Failed loading workspace'); }
    finally { setLoading(false); }
  };

  useEffect(() => {
    const boot = async () => {
      const creds = await registryService.loadCredentials();
      setCredentials(creds);
      let client: GitHubClient | undefined;
      if (creds?.githubToken) {
        client = new GitHubClient(creds.githubToken, { name: creds.commitAuthorName, email: creds.commitAuthorEmail });
        setGithubClient(client);
        client.getRepositories().then(setRepos).catch(() => undefined);
      }
      const savedSites = registryService.getWebsitesSync();
      setWebsites(savedSites);
      const target = savedSites.find((s) => s.id === registryService.getActiveSiteId()) || (savedSites.length === 1 ? savedSites[0] : null);
      if (target) await openWebsite(target, client);
    };
    void boot();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const mutateMemfs = (fn: (vfs: ZenfsWorkspace) => void) => { fn(memfsRef.current); projectMemfs(activeSite?.id); };

  const handleRevertPaths = (paths: string[]) => {
    mutateMemfs((vfs) => {
      for (const p of paths) {
        const base = baselineMap.get(p);
        if (base === undefined) vfs.deleteFile(p); else vfs.writeFile(p, base);
      }
    });
    if (editingPagePath && paths.includes(editingPagePath) && !baselineMap.has(editingPagePath)) setEditingPagePath(null);
  };

  const handlePushSelected = async (paths: string[], commitMsg: string, targetBranch: string, isNewBranch: boolean) => {
    if (!activeSite) return;
    const snap = memfsRef.current.toSnapshotMap();
    const changes = paths.map((p) => ({ path: p, content: snap.has(p) ? snap.get(p)! : null }));

    if (activeSite.storageMode === 'github' && activeSite.repository && githubClient) {
      const { owner, name } = activeSite.repository;
      if (isNewBranch) { await githubClient.createBranch(owner, name, targetBranch, currentBranch); setBranches((prev) => [{ name: targetBranch, commitSha: 'head' }, ...prev]); }
      const newSha = await githubClient.pushSelectedFiles(owner, name, targetBranch, commitMsg, changes);
      message.success(`Pushed ${paths.length} file(s) to ${targetBranch} (${newSha.slice(0, 7)})`);
      if (targetBranch !== currentBranch) {
        setCurrentBranch(targetBranch);
        const updatedSite = { ...activeSite, repository: { ...activeSite.repository, branch: targetBranch } };
        setActiveSite(updatedSite);
        setWebsites((prev) => { const n = prev.map((w) => (w.id === updatedSite.id ? updatedSite : w)); void registryService.saveWebsites(n); return n; });
      }
    } else if (activeSite.storageMode === 'local_folder') {
      const handle = await loadDirectoryHandle(activeSite.id);
      if (handle) await writePathsToDirectoryHandle(handle, changes);
      message.success(`Synced ${paths.length} file(s) to local folder`);
    } else {
      setLocalCommits((prev) => [{ sha: Math.random().toString(16).slice(2, 10), message: commitMsg, author: credentials?.commitAuthorName || 'Author', date: new Date().toISOString(), branch: targetBranch, filesChanged: paths }, ...prev]);
      message.success(`Committed ${paths.length} file(s) locally`);
    }
    const nextBaseline = new Map(baselineMap);
    for (const p of paths) { if (snap.has(p)) nextBaseline.set(p, snap.get(p)!); else nextBaseline.delete(p); }
    setBaselineMap(nextBaseline);
    projectMemfs(activeSite.id, nextBaseline);
  };

  const handleSwitchBranch = async (branch: string) => {
    if (!activeSite || branch === currentBranch || activeSite.storageMode !== 'github' || !activeSite.repository || !githubClient) return;
    setLoading(true);
    try {
      const snap = await githubClient.fetchRepoIntoSnapshot(activeSite.repository.owner, activeSite.repository.name, branch);
      const nextMedia = await hydrateSvgMedia(snap.media, activeSite, githubClient);
      memfsRef.current.loadSnapshot(snap.files);
      const bMap = new Map(Object.entries(snap.files));
      setBaselineMap(bMap); setMediaItems(nextMedia); setCurrentBranch(branch); setEditingPagePath(null); setEditingDataPath(null);
      projectMemfs(activeSite.id, bMap, nextMedia);
      message.info(`Switched to branch "${branch}"`);
    } catch (err: any) {
      message.error(err?.message || `Failed switching to "${branch}"`);
    } finally { setLoading(false); }
  };

  const handleCreateBranchFromSha = async (branchName: string, sha: string) => {
    if (!activeSite?.repository || !githubClient) return;
    await githubClient.createBranchFromSha(activeSite.repository.owner, activeSite.repository.name, branchName, sha);
    setBranches((prev) => [{ name: branchName, commitSha: sha }, ...prev]);
    message.success(`Created branch "${branchName}" at ${sha.slice(0, 7)}`);
    await handleSwitchBranch(branchName);
  };

  const editingPage = editingPagePath ? files.find((f) => f.path === editingPagePath) : undefined;
  const editingData = editingDataPath ? dataFiles.find((d) => d.path === editingDataPath) : undefined;
  const activeCollection = siteSchema.collections.find((c) => c.id === activeCollectionId) || siteSchema.collections[0];
  const missingSchemaCount = layoutFiles.filter((l) => l.kind === 'shortcode' && !l.hasSchema).length + dataFiles.filter((d) => !d.hasSchema).length;

  return (
    <ConfigProvider theme={{
      algorithm: isDark ? theme.darkAlgorithm : theme.defaultAlgorithm,
      token: {
        colorPrimary: ACCENT_HEX[settings.accentColor] || ACCENT_HEX.indigo,
        colorBgBase: isDark ? '#0b1120' : '#faf9f7',
        colorBgContainer: isDark ? '#111827' : '#ffffff',
        borderRadius: 8,
        fontFamily: "'Plus Jakarta Sans', 'Public Sans', system-ui, sans-serif"
      }
    }}>
      <Layout className="dw-app-layout">
        <Header className="dw-header">
          <Flex align="center" gap={12} style={{ minWidth: 0 }}>
            <a onClick={() => { setEditingPagePath(null); setEditingDataPath(null); setView('sites'); }} style={{ fontWeight: 700, fontSize: 17, color: 'var(--text-primary)', whiteSpace: 'nowrap' }}>driftwood</a>
            {activeSite && (
              <Dropdown menu={{ items: [
                ...websites.map((w) => ({ key: w.id, label: w.name, icon: <GlobalOutlined />, onClick: () => void openWebsite(w) })),
                { type: 'divider' as const },
                ...(activeSite.liveUrl ? [{ key: 'live', label: <a href={activeSite.liveUrl} target="_blank" rel="noopener noreferrer">Open live website</a>, icon: <ExportOutlined /> }] : []),
                { key: 'all-sites', label: 'Manage all websites', onClick: () => setView('sites') }
              ] }}>
                <Button size="small" style={{ maxWidth: 190 }}><Space size={6}><Text ellipsis style={{ maxWidth: 130 }}>{activeSite.name}</Text><DownOutlined style={{ fontSize: 10 }} /></Space></Button>
              </Dropdown>
            )}
            {activeSite && (
              <Dropdown menu={{ items: [
                ...branches.map((b) => ({ key: b.name, label: b.name, icon: <BranchesOutlined />, onClick: () => void handleSwitchBranch(b.name) })),
                ...(activeSite.storageMode === 'github' ? [{ type: 'divider' as const }, { key: '__new', label: 'New branch from HEAD…', icon: <PlusOutlined />, onClick: () => setCreateBranchOpen(true) }] : [])
              ] }}>
                <Button size="small" icon={<BranchesOutlined />}><Text ellipsis style={{ maxWidth: 100 }}>{currentBranch}</Text></Button>
              </Dropdown>
            )}
          </Flex>
          <Space size={8}>
            <Tooltip title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}><Button size="small" icon={isDark ? <SunOutlined /> : <MoonOutlined />} onClick={() => updateSettings({ themeMode: isDark ? 'light' : 'dark' })} /></Tooltip>
            <Button size="small" icon={<SettingOutlined />} onClick={() => { setSettingsTab('appearance'); setSettingsOpen(true); }} />
            <Button size="small" onClick={() => { setSettingsTab('account'); setSettingsOpen(true); }}>
              <Space size={6}>{credentials?.githubUser?.avatar_url ? <Avatar size={18} src={credentials.githubUser.avatar_url} /> : <UserOutlined />}<span>{credentials?.commitAuthorName || 'Account'}</span></Space>
            </Button>
          </Space>
        </Header>

        <Layout>
          {activeSite && (
            <Sider width={220} collapsible collapsed={siderCollapsed} onCollapse={setSiderCollapsed} breakpoint="lg" className="dw-sider">
              <Menu
                mode="inline"
                selectedKeys={[view === 'dashboard' ? 'dashboard' : view === 'schemas' ? 'schemas' : view === 'collection' ? `col:${activeCollectionId}` : 'sites']}
                style={{ borderRight: 0, background: 'transparent', paddingTop: 8 }}
                items={[
                  { key: 'sites', icon: <GlobalOutlined />, label: 'Websites', onClick: () => { setEditingPagePath(null); setEditingDataPath(null); setView('sites'); } },
                  {
                    key: 'dashboard', icon: <DashboardOutlined />,
                    label: <Flex justify="space-between" align="center"><span>Dashboard</span>{localChanges.length > 0 && <Tag variant="filled" color="processing" style={{ marginInlineEnd: 0 }}>{localChanges.length}</Tag>}</Flex>,
                    onClick: () => { setEditingPagePath(null); setEditingDataPath(null); setView('dashboard'); }
                  },
                  { type: 'divider' as const },
                  ...siteSchema.collections.filter((c) => c.visible !== false).map((c) => ({
                    key: `col:${c.id}`, icon: renderCollectionIcon(c.icon), label: c.label,
                    onClick: () => { setEditingPagePath(null); setEditingDataPath(null); setActiveCollectionId(c.id); setView('collection'); }
                  })),
                  { type: 'divider' as const },
                  {
                    key: 'schemas', icon: <CodeOutlined />,
                    label: <Flex justify="space-between" align="center"><span>Schemas</span>{missingSchemaCount > 0 && <Tag variant="filled" color="warning" style={{ marginInlineEnd: 0 }}>{missingSchemaCount}</Tag>}</Flex>,
                    onClick: () => { setEditingPagePath(null); setEditingDataPath(null); setView('schemas'); }
                  }
                ]}
              />
            </Sider>
          )}

          <Content style={{ minHeight: 'calc(100vh - 56px)', background: 'var(--bg-canvas)' }}>
            {loading ? <Flex justify="center" align="center" style={{ height: 360 }}><Spin size="large" /></Flex> :
              editingPage ? (
                <HugoPageEditor
                  file={editingPage} dataFiles={dataFiles} layoutFiles={layoutFiles} mediaItems={mediaItems} configRaw={configRaw} configPath={configPath}
                  siteSchema={siteSchema} userSettings={settings} localChange={localChanges.find((c) => c.path === editingPage.path)}
                  onBack={() => setEditingPagePath(null)}
                  onAutoSaveFile={(path, nextRaw) => mutateMemfs((v) => v.writeFile(path, nextRaw))}
                  onRevertFile={(path) => handleRevertPaths([path])}
                  onPushSingleFile={(path, msg) => handlePushSelected([path], msg, currentBranch, false)}
                  onDeleteFile={(f) => { mutateMemfs((v) => v.deleteFile(f.path)); setEditingPagePath(null); }}
                  onResolveMedia={resolveMediaItem}
                />
              ) : editingData ? (
                <DataFileEditorView dataFile={editingData} allMedia={mediaItems} onBack={() => setEditingDataPath(null)} onAutoSaveData={(path, nextRaw) => mutateMemfs((v) => v.writeFile(path, nextRaw))} onDeleteDataFile={(path) => mutateMemfs((v) => v.deleteFile(path))} />
              ) : view === 'sites' || !activeSite ? (
                <WebsitesHub
                  websites={websites} hasGithubToken={Boolean(credentials?.githubToken)} repos={repos}
                  onSelectSite={(site) => void openWebsite(site)}
                  onDeleteSite={(id) => { const n = websites.filter((w) => w.id !== id); setWebsites(n); void registryService.saveWebsites(n); void deleteWorkspaceIdb(id); if (activeSite?.id === id) setActiveSite(null); }}
                  onCreateStarterSite={async (input: CreateWebsiteInput) => {
                    const generated = createStarterSiteFiles(input, credentials?.commitAuthorName || 'Author');
                    let nextSite = generated.site;
                    if (input.storageMode === 'github' && githubClient) {
                      const repo = await githubClient.createRepository(input.subdomain, input.description || '', true);
                      await githubClient.pushSelectedFiles(repo.owner.login, repo.name, repo.default_branch, 'Initial Driftwood Hugo site', Object.entries(generated.files).map(([path, content]) => ({ path, content })));
                      nextSite = { ...nextSite, storageMode: 'github', liveUrl: repo.html_url, repository: { owner: repo.owner.login, name: repo.name, full_name: repo.full_name, branch: repo.default_branch } };
                    }
                    const updated = [nextSite, ...websites]; setWebsites(updated); await registryService.saveWebsites(updated);
                    memfsRef.current.loadSnapshot(generated.files); const bMap = new Map(Object.entries(generated.files));
                    setBaselineMap(bMap); setMediaItems(generated.media); setActiveSite(nextSite); registryService.setActiveSiteId(nextSite.id);
                    projectMemfs(nextSite.id, bMap, generated.media); setView('dashboard'); message.success(`Created "${nextSite.name}"`);
                  }}
                  onConnectGithubRepo={async (fullName, branch) => {
                    const repo = repos.find((r) => r.full_name === fullName);
                    if (!repo) return;
                    const newSite: ConnectedWebsite = {
                      id: `gh-${repo.id}-${Date.now()}`, name: repo.name, description: repo.description || repo.full_name, theme: 'Hugo',
                      hugoVersion: 'v0.145.0 Extended', liveUrl: repo.html_url, storageMode: 'github',
                      repository: { owner: repo.owner.login, name: repo.name, full_name: repo.full_name, branch },
                      lastSyncedAt: new Date().toISOString(), postCount: 0, pageCount: 0, dataFilesCount: 0, mediaCount: 0, createdAt: new Date().toISOString()
                    };
                    const next = [newSite, ...websites]; setWebsites(next); await registryService.saveWebsites(next); await openWebsite(newSite);
                  }}
                  onConnectLocalFolder={async () => {
                    try {
                      const picked = await pickLocalFolderAndScan();
                      if (!picked) return;
                      const fileCount = Object.keys(picked.files).length;
                      if (fileCount === 0 && picked.media.length === 0) {
                        message.warning(`No readable Hugo or text files were found in "${picked.folderName}".`);
                        return;
                      }
                      const newSite: ConnectedWebsite = {
                        id: `fs-${Date.now()}`, name: picked.folderName, description: picked.handle ? 'Local folder Hugo workspace' : 'Imported local Hugo folder', theme: 'Local',
                        hugoVersion: 'Local', liveUrl: '', storageMode: picked.handle ? 'local_folder' : 'local', localFolderName: picked.folderName,
                        lastSyncedAt: new Date().toISOString(), postCount: 0, pageCount: 0, dataFilesCount: 0, mediaCount: picked.media.length, createdAt: new Date().toISOString()
                      };
                      if (picked.handle) await saveDirectoryHandle(newSite.id, picked.handle);
                      const next = [newSite, ...websites]; setWebsites(next); await registryService.saveWebsites(next);
                      memfsRef.current.loadSnapshot(picked.files); const bMap = new Map(Object.entries(picked.files));
                      setBaselineMap(bMap); setMediaItems(picked.media); setActiveSite(newSite); registryService.setActiveSiteId(newSite.id);
                      setBranches([{ name: picked.handle ? 'local-disk' : 'main', commitSha: 'local', isDefault: true }]);
                      setCurrentBranch(picked.handle ? 'local-disk' : 'main');
                      projectMemfs(newSite.id, bMap, picked.media); setView('dashboard');
                      message.success(`Opened "${picked.folderName}" (${fileCount} files, ${picked.media.length} media)`);
                    } catch (err: any) {
                      message.error(err?.message || 'Unable to open local folder');
                    }
                  }}
                  onOpenSettings={() => { setSettingsTab('account'); setSettingsOpen(true); }}
                />
              ) : view === 'dashboard' ? (
                <EditorialDashboard
                  site={activeSite} siteSchema={siteSchema} files={files} mediaCount={mediaItems.length} dataFiles={dataFiles} layoutFiles={layoutFiles}
                  localChanges={localChanges} branches={branches} currentBranch={currentBranch} githubClient={githubClient} localCommits={localCommits}
                  onSwitchBranch={handleSwitchBranch} onRevertPaths={handleRevertPaths} onPushSelected={handlePushSelected}
                  onCreateBranchFromCommit={handleCreateBranchFromSha} onNavigateCollection={(id) => { setActiveCollectionId(id); setView('collection'); }}
                  onRefresh={() => openWebsite(activeSite, undefined, true)}
                />
              ) : view === 'schemas' ? (
                <SchemaStudio
                  siteSchema={siteSchema} dataFiles={dataFiles} layoutFiles={layoutFiles}
                  onSaveSiteSchema={(next) => mutateMemfs((v) => v.writeFile(DRIFTWOOD_SCHEMA_PATH, JSON.stringify(next, null, 2) + '\n'))}
                  onSaveLayoutFile={(path, nextRaw) => mutateMemfs((v) => v.writeFile(path, nextRaw))}
                  onSaveDataFile={(path, nextRaw) => mutateMemfs((v) => v.writeFile(path, nextRaw))}
                  onResetSchema={() => mutateMemfs((v) => v.writeFile(DRIFTWOOD_SCHEMA_PATH, JSON.stringify(createDefaultSiteSchema(configPath), null, 2) + '\n'))}
                />
              ) : (
                <UnifiedExplorer
                  collection={activeCollection} files={files} mediaItems={mediaItems} dataFiles={dataFiles} layoutFiles={layoutFiles}
                  allPaths={Array.from(currentMap.keys())} configRaw={configRaw} configPath={configPath} siteSchema={siteSchema}
                  onOpenPage={(f) => setEditingPagePath(f.path)} onOpenData={(df) => setEditingDataPath(df.path)}
                  onCreatePage={(path, title, layout) => {
                    const fm: Record<string, any> = { title, date: new Date().toISOString().slice(0, 10), draft: false, ...(layout ? { layout } : {}) };
                    mutateMemfs((v) => v.writeFile(path, serializeHugoFile(fm, `## ${title}\n\nStart writing here.\n`, 'yaml')));
                    setEditingPagePath(normPath(path));
                  }}
                  onSaveRawFile={(path, nextRaw) => mutateMemfs((v) => v.writeFile(path, nextRaw))}
                  onDeletePath={(path) => mutateMemfs((v) => v.deleteFile(path))}
                  onRenamePath={(oldPath, newPath) => mutateMemfs((v) => v.renamePath(oldPath, newPath))}
                  onDuplicateFile={(f) => {
                    const copyPath = f.path.replace(/\.md$/i, '') + '-copy.md';
                    const parsed = parseHugoFile(f.raw, copyPath);
                    mutateMemfs((v) => v.writeFile(copyPath, serializeHugoFile({ ...parsed.frontmatter, title: `${parsed.frontmatter.title || f.name} (Copy)` }, parsed.content, parsed.format)));
                  }}
                  onCreateFolder={(dir) => {
                    const cleanDir = normPath(dir);
                    if (cleanDir) mutateMemfs((v) => v.writeFile(`${cleanDir}/.gitkeep`, ''));
                  }}
                  onUploadMedia={async (filename, dataUrl) => {
                    const cleanPath = normPath(filename);
                    const existing = mediaItems.find((m) => m.path === cleanPath);
                    let uploaded: HugoMediaItem = {
                      name: cleanPath.split('/').pop() || cleanPath,
                      path: cleanPath,
                      sha: existing?.sha || `local-${Date.now()}`,
                      size: Math.round(dataUrl.length * 0.75),
                      url: dataUrl
                    };
                    if (activeSite.storageMode === 'github' && activeSite.repository && githubClient) {
                      uploaded = await githubClient.uploadMedia(
                        activeSite.repository.owner,
                        activeSite.repository.name,
                        cleanPath,
                        dataUrl,
                        `Upload ${uploaded.name}`,
                        currentBranch,
                        existing?.sha
                      );
                    }
                    const nextMedia = [uploaded, ...mediaItems.filter((m) => m.path !== cleanPath)];
                    setMediaItems(nextMedia);
                    projectMemfs(activeSite.id, undefined, nextMedia);
                  }}
                  onDeleteMedia={async (item) => {
                    try {
                      if (activeSite.storageMode === 'github' && activeSite.repository && githubClient && !item.sha.startsWith('local-') && !item.sha.startsWith('fs-')) {
                        await githubClient.deleteMedia(activeSite.repository.owner, activeSite.repository.name, item.path, item.sha, `Delete ${item.name}`, currentBranch);
                      }
                      const nextMedia = mediaItems.filter((m) => m.path !== item.path);
                      setMediaItems(nextMedia);
                      projectMemfs(activeSite.id, undefined, nextMedia);
                    } catch (err: any) {
                      message.error(err?.message || `Failed deleting ${item.name}`);
                    }
                  }}
                  onResolveMedia={resolveMediaItem}
                />
              )}
          </Content>
        </Layout>

        <SettingsAndAccountModal
          open={settingsOpen} initialTab={settingsTab} settings={settings} credentials={credentials}
          onClose={() => setSettingsOpen(false)} onUpdateSettings={updateSettings}
          onResetSettings={() => { setSettings(DEFAULT_USER_SETTINGS); localStorage.setItem(SETTINGS_LS_KEY, JSON.stringify(DEFAULT_USER_SETTINGS)); }}
          onSaveCredentials={async (creds) => {
            await registryService.saveCredentials(creds); setCredentials(creds);
            if (creds?.githubToken) {
              const client = new GitHubClient(creds.githubToken, { name: creds.commitAuthorName, email: creds.commitAuthorEmail });
              setGithubClient(client); setRepos(await client.getRepositories().catch(() => []));
            } else { setGithubClient(undefined); setRepos([]); }
          }}
          onClearDeviceData={async () => {
            for (const w of websites) await deleteWorkspaceIdb(w.id);
            await registryService.saveCredentials(null); await registryService.saveWebsites([]); registryService.setActiveSiteId(null);
            setCredentials(null); setWebsites([]); setActiveSite(null); setSettingsOpen(false);
            message.info('Cleared local device data');
          }}
        />

        <Modal title="Create Branch" open={createBranchOpen} confirmLoading={creatingBranch} onCancel={() => setCreateBranchOpen(false)} onOk={async () => {
          if (!activeSite?.repository || !githubClient || !newBranchInput.trim()) return;
          setCreatingBranch(true);
          try {
            const cleanBranch = newBranchInput.trim().replace(/\s+/g, '-');
            await githubClient.createBranch(activeSite.repository.owner, activeSite.repository.name, cleanBranch, currentBranch);
            setBranches((prev) => [{ name: cleanBranch, commitSha: 'head' }, ...prev]);
            setCreateBranchOpen(false); setNewBranchInput('');
            await handleSwitchBranch(cleanBranch);
          } catch (err: any) {
            message.error(err?.message || 'Failed creating branch');
          } finally { setCreatingBranch(false); }
        }}>
          <Input prefix={<BranchesOutlined />} value={newBranchInput} onChange={(e) => setNewBranchInput(e.target.value)} placeholder="feature/new-docs" />
        </Modal>
      </Layout>
    </ConfigProvider>
  );
}

createRoot(document.getElementById('root')!).render(<StrictMode><AntdApp><AppWorkspace /></AntdApp></StrictMode>);
