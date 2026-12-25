import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Layout, ConfigProvider, App as AntdApp, theme, Spin, Modal, Input } from 'antd';
import {
  HugoFile,
  HugoMediaItem,
  GitHubRepo,
  GitHubBranch,
  AuthState,
  HugoDataFile,
  ConnectedWebsite,
  SiteSchemaBundle,
  HugoLayoutFile,
  SidebarItemConfig,
  CommitFileChange,
  TemplateSchema
} from './types';
import { RawFileEntry, getEffectiveSidebarItems } from './utils/sidebarConfig';
import { GitHubService } from './services/github';
import { websiteService } from './services/websiteService';
import { DeviceCredentials, deviceCredentialsService } from './services/deviceCredentialsService';
import { localFolderService } from './services/localFolderService';
import { schemaService, createDefaultSchema } from './services/schemaService';
import { parseHugoConfigMeta } from './services/dataParser';
import { isHugoConfigPath } from './services/hugoConfigSchema';
import {
  buildLayoutFile,
  buildUnifiedDiff,
  computeLocalChanges,
  parseDataSchemaFromFileContent
} from './services/fileSchemaParser';
import {
  buildSnapshotMap,
  discardWorkspacePaths,
  resolveStorageMode,
  SnapshotMap,
  toDataFile,
  upsertByPath
} from './services/workspaceStorage';
import { serializeHugoFile, parseHugoFile } from './services/hugoParser';
import { localStorageService } from './services/localStorageService';
import { UserSettingsProvider, useUserSettings } from './context/UserSettingsContext';
import { AppHeader } from './components/Layout/AppHeader';
import { WorkspaceSider } from './components/Layout/WorkspaceSider';
import { WorkspaceView, WorkspaceTab } from './components/Workspace/WorkspaceView';
import { SchemaEditorTab } from './components/Schemas/SchemaEditor';
import { ConnectedWebsitesList } from './components/Websites/ConnectedWebsitesList';
import { CreateWebsiteModal } from './components/Websites/CreateWebsiteModal';
import { LexicalHugoEditor } from './components/LexicalEditor/LexicalHugoEditor';
import { EditorialDashboard } from './components/Dashboard/EditorialDashboard';
import { UserSettingsModal } from './components/Settings/UserSettingsModal';
import { LinkAccountsModal } from './components/AuthGateway/LinkAccountsModal';

const { Content } = Layout;

const ACCENT_HEX: Record<string, string> = {
  indigo: '#4f46e5',
  emerald: '#059669',
  amber: '#d97706',
  purple: '#7c3aed',
  rose: '#e11d48',
  blue: '#2563eb'
};

function makePlaceholderRepo(
  site: ConnectedWebsite,
  name: string,
  fullName: string,
  ownerLogin: string,
  branch: string,
  isPrivate: boolean
): GitHubRepo {
  return {
    id: site.id,
    name,
    full_name: fullName,
    owner: { login: ownerLogin, avatar_url: '' },
    private: isPrivate,
    default_branch: branch,
    description: site.description,
    html_url: site.liveUrl,
    updated_at: site.lastDeployedAt || new Date().toISOString()
  };
}

function AppContent() {
  const { token } = theme.useToken();
  const { isDark } = useUserSettings();
  const { message } = AntdApp.useApp();

  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [settingsModalTab, setSettingsModalTab] = useState('repo');

  const [currentView, setCurrentView] = useState<'sites' | 'dashboard' | 'workspace'>('sites');
  const [workspaceTab, setWorkspaceTab] = useState<WorkspaceTab>('pages');
  const [activeSidebarItemId, setActiveSidebarItemId] = useState<string | null>(null);
  const [schemaInitialTab, setSchemaInitialTab] = useState<SchemaEditorTab | undefined>(undefined);
  const [siderCollapsed, setSiderCollapsed] = useState(false);
  const [activeWebsite, setActiveWebsite] = useState<ConnectedWebsite | null>(null);
  const [allWebsites, setAllWebsites] = useState<ConnectedWebsite[]>(() =>
    websiteService.getWebsites(false)
  );
  const [isCreateWebsiteModalOpen, setIsCreateWebsiteModalOpen] = useState(false);
  const [createWebsiteInitialTab, setCreateWebsiteInitialTab] = useState<
    'github_repo' | 'local_folder' | 'create_new' | undefined
  >(undefined);
  const [selectedFile, setSelectedFile] = useState<HugoFile | null>(null);
  const [selectedFileMode, setSelectedFileMode] = useState<'visual' | 'raw'>('visual');
  const [editorHeaderLeft, setEditorHeaderLeft] = useState<HTMLDivElement | null>(null);
  const [editorHeaderRight, setEditorHeaderRight] = useState<HTMLDivElement | null>(null);
  const [editingDataFile, setEditingDataFile] = useState<HugoDataFile | null>(null);
  const [dataEditorInitialMode, setDataEditorInitialMode] = useState<'visual' | 'raw'>('visual');
  const [siteSchema, setSiteSchema] = useState<SiteSchemaBundle>(() =>
    createDefaultSchema('hugo.toml')
  );
  const [linkAccountsOpen, setLinkAccountsOpen] = useState(false);

  const [deviceCredentials, setDeviceCredentials] = useState<DeviceCredentials | null>(null);
  const [checkingCredentials, setCheckingCredentials] = useState(true);
  const [auth, setAuth] = useState<AuthState>({
    isAuthenticated: false,
    mode: 'local',
    selectedBranch: 'main'
  });

  const [githubService, setGithubService] = useState<GitHubService>(
    () => new GitHubService('demo-token', true)
  );
  const [repos, setRepos] = useState<GitHubRepo[]>([]);
  const [branches, setBranches] = useState<GitHubBranch[]>([]);

  const [files, setFiles] = useState<HugoFile[]>([]);
  const [dataFiles, setDataFiles] = useState<HugoDataFile[]>([]);
  const [mediaItems, setMediaItems] = useState<HugoMediaItem[]>([]);
  const [layoutFiles, setLayoutFiles] = useState<HugoLayoutFile[]>([]);
  const [configRaw, setConfigRaw] = useState('');
  const [configPath, setConfigPath] = useState('hugo.toml');
  const [loading, setLoading] = useState(false);
  const [baselineMap, setBaselineMap] = useState<SnapshotMap>(() => new Map());
  const [commitVersion, setCommitVersion] = useState(0);

  const [isCreateBranchModalOpen, setIsCreateBranchModalOpen] = useState(false);
  const [newBranchInput, setNewBranchInput] = useState('');
  const [creatingBranch, setCreatingBranch] = useState(false);

  const openSettingsModal = (tab = 'credentials') => {
    setSettingsModalTab(tab);
    setSettingsModalOpen(true);
  };

  const currentMap = useMemo(
    () => buildSnapshotMap(files, dataFiles, configRaw, configPath, layoutFiles),
    [files, dataFiles, configRaw, configPath, layoutFiles]
  );

  const localChanges = useMemo(
    () => computeLocalChanges(baselineMap, currentMap),
    [baselineMap, currentMap]
  );

  const missingDataSchemaCount = useMemo(
    () =>
      dataFiles.filter((df) => {
        const meta = parseDataSchemaFromFileContent(df.raw, df.path);
        return !meta.hasSchema || Boolean(meta.schemaError);
      }).length,
    [dataFiles]
  );

  const missingSchemaCount = useMemo(() => {
    const missingShortcodes = layoutFiles.filter(
      (f) => f.kind === 'shortcode' && (!f.hasSchema || Boolean(f.schemaError))
    ).length;
    return missingShortcodes + missingDataSchemaCount;
  }, [layoutFiles, missingDataSchemaCount]);

  const allRawEntries = useMemo<RawFileEntry[]>(() => {
    const list: RawFileEntry[] = [];
    if (configPath) {
      list.push({
        path: configPath,
        name: configPath.split('/').pop() || configPath,
        kind: 'config',
        raw: configRaw || '',
        size: (configRaw || '').length,
        sha: 'hugo-config'
      });
    }
    for (const f of files) {
      list.push({
        path: f.path,
        name: f.name,
        kind: 'content',
        raw: f.raw,
        size: f.size,
        sha: f.sha
      });
    }
    for (const d of dataFiles) {
      list.push({
        path: d.path,
        name: d.name,
        kind: 'data',
        raw: d.raw,
        size: d.size,
        sha: d.sha
      });
    }
    for (const l of layoutFiles) {
      list.push({
        path: l.path,
        name: l.name,
        kind: 'layout',
        raw: l.raw,
        size: l.size,
        sha: l.sha
      });
    }
    return list;
  }, [configPath, configRaw, files, dataFiles, layoutFiles]);

  const sidebarItems = useMemo(
    () => getEffectiveSidebarItems(siteSchema.config),
    [siteSchema.config]
  );

  useEffect(() => {
    if (!activeWebsite?.id) return;
    setSiteSchema(schemaService.getSchema(activeWebsite.id, configPath));
  }, [activeWebsite?.id]);

  useEffect(() => {
    if (
      currentView === 'workspace' &&
      (workspaceTab === 'pages' || workspaceTab === 'media' || workspaceTab === 'data' || workspaceTab === 'raw')
    ) {
      const visibleMatch =
        (activeSidebarItemId &&
          sidebarItems.find((item) => item.id === activeSidebarItemId && item.visible !== false)) ||
        sidebarItems.find((item) => item.kind === workspaceTab && item.visible !== false);
      if (!visibleMatch) {
        setActiveSidebarItemId(null);
        setSchemaInitialTab('workspace');
        setWorkspaceTab('schemas');
      } else if (visibleMatch.id !== activeSidebarItemId) {
        setActiveSidebarItemId(visibleMatch.id);
      }
    }
  }, [currentView, workspaceTab, activeSidebarItemId, sidebarItems]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k' && activeWebsite) {
        e.preventDefault();
        setSelectedFile(null);
        const firstPages = sidebarItems.find((item) => item.visible !== false && item.kind === 'pages');
        if (firstPages) {
          setActiveSidebarItemId(firstPages.id);
          setWorkspaceTab('pages');
        } else {
          setActiveSidebarItemId(null);
          setSchemaInitialTab('workspace');
          setWorkspaceTab('schemas');
        }
        setCurrentView('workspace');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeWebsite, sidebarItems]);

  const handleSchemaChange = (next: SiteSchemaBundle) => {
    setSiteSchema(next);
    if (activeWebsite?.id) schemaService.saveSchema(activeWebsite.id, next);
  };

  const handleSchemaReset = () => {
    setSiteSchema(schemaService.resetSchema(activeWebsite?.id, configPath));
  };

  const getCommitAuthor = useCallback(
    (creds?: DeviceCredentials | null) => {
      const c = creds !== undefined ? creds : deviceCredentials;
      return {
        name: c?.commitAuthorName || c?.githubUser?.name || c?.githubUser?.login || 'Local Author',
        email: c?.commitAuthorEmail || c?.githubUser?.email || ''
      };
    },
    [deviceCredentials]
  );

  const syncWebsiteMetadata = useCallback(
    (
      siteId: string | undefined,
      meta: {
        configRaw?: string;
        files?: HugoFile[];
        dataFiles?: HugoDataFile[];
        mediaItems?: HugoMediaItem[];
      }
    ) => {
      if (!siteId) return;
      const updates: Partial<ConnectedWebsite> = {};
      if (meta.configRaw) {
        const parsed = parseHugoConfigMeta(meta.configRaw, configPath);
        const match = meta.configRaw.match(/^\s*["']?baseURL["']?\s*[:=]\s*["']?([^"'\n\r#]+)["']?/im);
        const baseUrl = parsed.baseURL || match?.[1]?.trim();
        if (baseUrl) {
          updates.liveUrl = baseUrl;
          updates.sslEnabled = baseUrl.startsWith('https://');
        }
      }
      if (meta.files) {
        updates.postCount = meta.files.filter((f) => f.type === 'post').length;
        updates.pageCount = meta.files.filter((f) => f.type === 'page').length;
      }
      if (meta.dataFiles) updates.dataFilesCount = meta.dataFiles.length;
      if (meta.mediaItems) updates.mediaCount = meta.mediaItems.length;
      if (Object.keys(updates).length === 0) return;

      try {
        const updated = websiteService.updateWebsite(siteId, updates);
        setActiveWebsite((prev) => (prev?.id === siteId ? updated : prev));
        setAllWebsites((prev) => prev.map((s) => (s.id === siteId ? updated : s)));
      } catch {
        // Ignore if site is not persisted
      }
    },
    [configPath]
  );

  const loadRepoData = useCallback(
    async (
      service: GitHubService,
      owner: string,
      repo: string,
      branch: string,
      siteId?: string
    ) => {
      setLoading(true);
      try {
        const [contentData, mediaData, dataFilesData, layoutData] = await Promise.all([
          service.fetchHugoContentFiles(owner, repo, branch),
          service.fetchMediaItems(owner, repo, branch),
          service.fetchDataFiles(owner, repo, branch),
          service.fetchHugoLayoutFiles(owner, repo, branch)
        ]);
        const nextConfigRaw = contentData.configRaw ?? '';
        const nextConfigPath = contentData.configPath || 'hugo.toml';

        setFiles(contentData.files);
        setDataFiles(dataFilesData);
        setLayoutFiles(layoutData);
        if (contentData.configRaw !== undefined) setConfigRaw(contentData.configRaw);
        if (contentData.configPath) setConfigPath(contentData.configPath);
        setMediaItems(mediaData);
        // Proactively hydrate .svg media via authenticated blob API so raw.githubusercontent.com
        // text/plain headers never break SVG previews.
        const svgItems = mediaData.filter((m) => m.path.toLowerCase().endsWith('.svg'));
        if (svgItems.length > 0) {
          void Promise.all(
            svgItems.map(async (m) => {
              const dataUrl = await service.fetchMediaDataUrl(owner, repo, m.sha, m.path);
              return dataUrl ? { sha: m.sha, path: m.path, url: dataUrl } : null;
            })
          ).then((resolved) => {
            const byKey = new Map(
              resolved.filter((r): r is { sha: string; path: string; url: string } => Boolean(r)).map((r) => [`${r.path}:${r.sha}`, r.url])
            );
            if (byKey.size === 0) return;
            setMediaItems((prev) =>
              prev.map((item) => {
                const nextUrl = byKey.get(`${item.path}:${item.sha}`);
                return nextUrl ? { ...item, url: nextUrl } : item;
              })
            );
          });
        }
        setBaselineMap(
          buildSnapshotMap(contentData.files, dataFilesData, nextConfigRaw, nextConfigPath, layoutData)
        );
        syncWebsiteMetadata(siteId, {
          configRaw: contentData.configRaw,
          files: contentData.files,
          dataFiles: dataFilesData,
          mediaItems: mediaData
        });
      } catch (err: any) {
        message.error(`Failed to load repository data: ${err.message}`);
      } finally {
        setLoading(false);
      }
    },
    [message, syncWebsiteMetadata]
  );

  const loadLocalFolderSite = async (
    site: ConnectedWebsite,
    author: { name: string; email?: string },
    isAutoBoot: boolean
  ): Promise<boolean> => {
    setLoading(true);
    try {
      let scan = await localFolderService.loadSiteFolder(site.id, site.localFolderMode);
      if (!scan) {
        if (isAutoBoot) {
          setCurrentView('sites');
          return false;
        }
        message.info('Please re-select the local folder on your computer to grant access.');
        scan = await localFolderService.pickFolderWithHandle();
        await localFolderService.bindFolderToSite(site.id, scan);
      }
      const nextLayouts = scan.layoutFiles || [];
      setFiles(scan.files);
      setDataFiles(scan.dataFiles);
      setMediaItems(scan.mediaItems);
      setLayoutFiles(nextLayouts);
      setConfigRaw(scan.configRaw);
      setConfigPath(scan.configPath);
      setBaselineMap(
        buildSnapshotMap(scan.files, scan.dataFiles, scan.configRaw, scan.configPath, nextLayouts)
      );
      syncWebsiteMetadata(site.id, scan);
      setBranches([{ name: 'local', commitSha: 'disk', isDefault: true }]);
      setAuth((prev) => ({
        ...prev,
        isAuthenticated: true,
        mode: 'local',
        commitAuthorName: author.name,
        commitAuthorEmail: author.email,
        selectedBranch: 'local',
        selectedRepo: makePlaceholderRepo(
          site,
          site.name,
          site.localFolderName || site.name,
          author.name,
          'local',
          true
        )
      }));
      return true;
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        message.error(`Could not open local folder: ${err.message || 'Unknown error'}`);
      }
      return false;
    } finally {
      setLoading(false);
    }
  };

  const handleSelectWebsite = async (
    site: ConnectedWebsite,
    navigateToDashboard = true,
    serviceOverride?: GitHubService,
    credsOverride?: DeviceCredentials | null,
    isAutoBoot = false
  ) => {
    const activeCreds = credsOverride !== undefined ? credsOverride : deviceCredentials;
    const author = getCommitAuthor(activeCreds);

    websiteService.setActiveWebsiteId(site.id);
    setActiveWebsite(site);
    setAllWebsites(websiteService.getWebsites(Boolean(activeCreds?.isDemo)));

    if (site.storageMode === 'local_folder') {
      const ok = await loadLocalFolderSite(site, author, isAutoBoot);
      if (!ok) return;
    } else if (site.storageMode === 'local' || !site.repository) {
      const localFiles = localStorageService.getFiles();
      const localData = localStorageService.getDataFiles();
      const localMedia = localStorageService.getMediaItems();
      const localCfg = localStorageService.getConfig();
      setFiles(localFiles);
      setDataFiles(localData);
      setMediaItems(localMedia);
      setLayoutFiles([]);
      setConfigRaw(localCfg.raw);
      setConfigPath(localCfg.path);
      setBaselineMap(buildSnapshotMap(localFiles, localData, localCfg.raw, localCfg.path, []));
      setBranches([{ name: 'local-main', commitSha: site.commitSha || 'head', isDefault: true }]);
      setAuth((prev) => ({
        ...prev,
        isAuthenticated: true,
        commitAuthorName: author.name,
        commitAuthorEmail: author.email,
        selectedBranch: 'local-main',
        selectedRepo: makePlaceholderRepo(site, site.name, site.name, author.name, 'local-main', true)
      }));
      setLoading(false);
    } else if (!activeCreds?.githubToken && !activeCreds?.isDemo) {
      const { owner, name, branch = 'main' } = site.repository;
      setFiles([]);
      setDataFiles([]);
      setMediaItems([]);
      setLayoutFiles([]);
      setBaselineMap(new Map());
      setBranches([{ name: branch, commitSha: site.commitSha || 'head', isDefault: true }]);
      setAuth((prev) => ({
        ...prev,
        isAuthenticated: false,
        selectedBranch: branch,
        selectedRepo: makePlaceholderRepo(site, name, `${owner}/${name}`, owner, branch, false)
      }));
      setLoading(false);
      if (navigateToDashboard) {
        message.info('Add your GitHub API key anytime to load and edit repository files.');
      }
    } else {
      const ownerService =
        serviceOverride ||
        new GitHubService(activeCreds?.githubToken || 'demo-token', Boolean(activeCreds?.isDemo), author);
      if (ownerService !== githubService) setGithubService(ownerService);

      const { owner, name, branch = 'main' } = site.repository;
      const branchList = await ownerService
        .getBranches(owner, name)
        .catch(() => [{ name: branch, commitSha: site.commitSha || 'head', isDefault: true }]);
      setBranches(branchList);
      await loadRepoData(ownerService, owner, name, branch, site.id);
      setAuth((prev) => ({
        ...prev,
        isAuthenticated: true,
        selectedBranch: branch,
        selectedRepo: makePlaceholderRepo(site, name, `${owner}/${name}`, owner, branch, false)
      }));
    }

    if (!navigateToDashboard) {
      setCurrentView('sites');
      return;
    }
    setCurrentView('dashboard');
    if (!isAutoBoot) message.success(`Editing "${site.name}"`);
  };

  useEffect(() => {
    const restoreSession = async () => {
      setCheckingCredentials(true);
      try {
        let saved = await deviceCredentialsService.loadCredentials();
        let restoredService: GitHubService | undefined;

        if (saved?.isDemo) {
          await deviceCredentialsService.clearCredentials();
          saved = null;
        }

        if (saved?.githubToken) {
          try {
            const service = new GitHubService(saved.githubToken, false, {
              name: saved.commitAuthorName || '',
              email: saved.commitAuthorEmail
            });
            const user = await service.getUser();
            const repoList = await service.getRepositories().catch(() => []);
            saved = {
              ...saved,
              githubUser: user,
              commitAuthorName: saved.commitAuthorName || user.name || user.login,
              commitAuthorEmail: saved.commitAuthorEmail || user.email || ''
            };
            await deviceCredentialsService.saveCredentials(saved);
            restoredService = service;
            setGithubService(service);
            setRepos(repoList);
            setAuth({
              isAuthenticated: true,
              mode: 'github_pat',
              token: saved.githubToken,
              user,
              commitAuthorName: saved.commitAuthorName,
              commitAuthorEmail: saved.commitAuthorEmail,
              selectedRepo: repoList[0],
              selectedBranch: repoList[0]?.default_branch || 'main'
            });
          } catch (err) {
            console.warn('Stored GitHub API key could not be verified:', err);
            saved = await deviceCredentialsService.unlinkGithub();
          }
        } else if (saved?.commitAuthorName) {
          setAuth((prev) => ({
            ...prev,
            mode: 'local',
            commitAuthorName: saved?.commitAuthorName,
            commitAuthorEmail: saved?.commitAuthorEmail
          }));
        }

        setDeviceCredentials(saved);
        const initialWebsites = websiteService.getWebsites(false);
        setAllWebsites(initialWebsites);
        if (initialWebsites.length === 1) {
          await handleSelectWebsite(initialWebsites[0], true, restoredService, saved, true);
        } else {
          setCurrentView('sites');
        }
      } finally {
        setCheckingCredentials(false);
      }
    };
    restoreSession();
  }, []);

  const handleCredentialsUpdated = async (updated: DeviceCredentials | null) => {
    setDeviceCredentials(updated);
    if (!updated) {
      setRepos([]);
      setGithubService(new GitHubService('demo-token', true));
      setAuth({ isAuthenticated: false, mode: 'local', selectedBranch: 'main' });
      setAllWebsites(websiteService.getWebsites(false));
      return;
    }

    const author = {
      name: updated.commitAuthorName || updated.githubUser?.name || updated.githubUser?.login || '',
      email: updated.commitAuthorEmail || updated.githubUser?.email || ''
    };

    if (!updated.githubToken) {
      setRepos([]);
      setGithubService(new GitHubService('demo-token', true, author));
      setAuth((prev) => ({
        ...prev,
        isAuthenticated: false,
        mode: 'local',
        token: undefined,
        user: undefined,
        commitAuthorName: author.name,
        commitAuthorEmail: author.email
      }));
      setAllWebsites(websiteService.getWebsites(false));
      return;
    }

    const newService = new GitHubService(updated.githubToken, updated.isDemo, author);
    setGithubService(newService);
    try {
      const user = updated.githubUser || (await newService.getUser());
      const repoList = await newService.getRepositories().catch(() => []);
      setRepos(repoList);
      setAuth((prev) => ({
        ...prev,
        isAuthenticated: true,
        token: updated.githubToken,
        mode: updated.isDemo ? 'demo' : 'github_pat',
        user,
        commitAuthorName: author.name || user.name || user.login,
        commitAuthorEmail: author.email || user.email || ''
      }));
    } catch {
      // Keep existing auth state if user fetch fails
    }
    setAllWebsites(websiteService.getWebsites(false));
  };

  const handleLogout = async () => {
    await deviceCredentialsService.clearCredentials();
    websiteService.clearAllWebsites();
    setDeviceCredentials(null);
    setActiveWebsite(null);
    setSelectedFile(null);
    setEditingDataFile(null);
    setRepos([]);
    setAllWebsites([]);
    setGithubService(new GitHubService('demo-token', true));
    setAuth({ isAuthenticated: false, mode: 'local', selectedBranch: 'main' });
    setCurrentView('sites');
    message.info('Cleared local device data.');
  };

  const handleRepoChange = async (repoFullName: string) => {
    const found = repos.find((r) => r.full_name === repoFullName);
    if (!found) return;
    const branch = found.default_branch || 'main';
    setAuth((prev) => ({ ...prev, selectedRepo: found, selectedBranch: branch }));
    setBranches(await githubService.getBranches(found.owner.login, found.name));
    await loadRepoData(githubService, found.owner.login, found.name, branch);
    message.success(`Switched to repository ${found.name}`);
  };

  const performBranchSwitch = async (branchName: string) => {
    if (!auth.selectedRepo) return;
    setAuth((prev) => ({ ...prev, selectedBranch: branchName }));
    await loadRepoData(
      githubService,
      auth.selectedRepo.owner.login,
      auth.selectedRepo.name,
      branchName
    );
    setCommitVersion((v) => v + 1);
    message.info(`Switched to branch "${branchName}"`);
  };

  const handleBranchChange = async (branchName: string, skipDirtyCheck = false) => {
    if (!auth.selectedRepo || branchName === auth.selectedBranch) return;
    if (!skipDirtyCheck && localChanges.length > 0) {
      Modal.confirm({
        title: `Switch to "${branchName}"?`,
        content: `You have ${localChanges.length} uncommitted staged change(s). Switching branches will discard them.`,
        okText: 'Discard & switch',
        okButtonProps: { danger: true },
        onOk: () => performBranchSwitch(branchName)
      });
      return;
    }
    await performBranchSwitch(branchName);
  };

  const refreshActiveRepo = async () => {
    if (!auth.selectedRepo || activeWebsite?.storageMode !== 'github') return;
    await loadRepoData(
      githubService,
      auth.selectedRepo.owner.login,
      auth.selectedRepo.name,
      auth.selectedBranch,
      activeWebsite.id
    );
    setCommitVersion((v) => v + 1);
  };

  const availableBranches = useMemo(() => {
    if (branches.some((b) => b.name === auth.selectedBranch)) return branches;
    return [
      { name: auth.selectedBranch, commitSha: 'head', isDefault: auth.selectedBranch === 'main' },
      ...branches
    ];
  }, [branches, auth.selectedBranch]);

  const handleCreateBranchDirect = async (branchName: string, baseBranch: string) => {
    const cleanName = branchName.trim().replace(/\s+/g, '-');
    if (!cleanName) return;
    if (auth.selectedRepo && activeWebsite?.storageMode === 'github') {
      await githubService.createBranch(
        auth.selectedRepo.owner.login,
        auth.selectedRepo.name,
        cleanName,
        baseBranch
      );
    }
    setBranches((prev) =>
      prev.some((b) => b.name === cleanName)
        ? prev
        : [{ name: cleanName, commitSha: 'head', isDefault: false }, ...prev]
    );
    await handleBranchChange(cleanName);
    message.success(`Created and switched to "${cleanName}"`);
  };

  const handleConfirmCreateBranch = async () => {
    const trimmed = newBranchInput.trim();
    if (!trimmed) return message.warning('Please enter a branch name');
    setCreatingBranch(true);
    try {
      await handleCreateBranchDirect(trimmed, auth.selectedBranch);
      setIsCreateBranchModalOpen(false);
      setNewBranchInput('');
    } catch (err: any) {
      message.error(`Failed to create branch: ${err.message || 'Unknown error'}`);
    } finally {
      setCreatingBranch(false);
    }
  };

  // File, Data, Config, Layout mutations stage locally without auto-committing
  const handleSaveFile = async (filePath: string, rawContent: string, _commitMsg?: string) => {
    const existing = files.find((f) => f.path === filePath);
    const sha = existing?.sha || `staged-${Date.now()}`;
    const parsed = parseHugoFile(rawContent, filePath, sha);
    setFiles((prev) => upsertByPath(prev, parsed));
    setSelectedFile((prev) => (prev?.path === filePath ? parsed : prev));
    message.success(`Staged "${filePath}"`);
  };

  const handleCreateFile = async (
    path: string,
    archetype = 'post',
    initialTitle?: string,
    templateSchema?: TemplateSchema
  ) => {
    const title = initialTitle || 'New Hugo Article';
    const matchedSchema =
      siteSchema.pages.find((p) => p.archetype === archetype) ||
      schemaService.findPageSchemaForPath(siteSchema, path);
    const frontmatter = schemaService.buildDefaultFrontmatter(
      matchedSchema,
      title,
      getCommitAuthor().name
    );
    if (templateSchema) {
      frontmatter.layout = templateSchema.name;
      for (const field of templateSchema.fields || []) {
        if (field.defaultValue !== undefined && field.defaultValue !== '') {
          frontmatter[field.key] = field.defaultValue;
        } else if (frontmatter[field.key] === undefined) {
          frontmatter[field.key] =
            field.type === 'boolean' ? false : field.type === 'list' ? [] : field.type === 'number' ? 0 : '';
        }
      }
    }
    const body =
      archetype === 'post'
        ? '## Introduction\n\nStart writing your new Hugo article.\n'
        : '## Page Overview\n\nWelcome to this page.\n';
    const raw = serializeHugoFile(frontmatter, body, 'yaml');
    const created = parseHugoFile(raw, path, `staged-${Date.now()}`);
    setFiles((prev) => upsertByPath(prev, created));
    setSelectedFileMode('visual');
    setSelectedFile(created);
    message.success(`Staged new file "${path}"`);
  };

  const handleDeleteFile = async (file: HugoFile) => {
    setFiles((prev) => prev.filter((f) => f.path !== file.path));
    if (selectedFile?.path === file.path) setSelectedFile(null);
    message.success(`Staged deletion of "${file.path}"`);
  };

  const handleDuplicateFile = async (file: HugoFile) => {
    const ext = file.path.endsWith('.md') ? '.md' : '';
    const newPath = `${file.path.replace(/\.md$/, '')}-copy${ext}`;
    const raw = serializeHugoFile(
      { ...file.frontmatter, title: `${file.frontmatter.title || 'Copy'} (Copy)`, draft: true },
      file.content,
      file.format
    );
    const created = parseHugoFile(raw, newPath, `staged-${Date.now()}`);
    setFiles((prev) => upsertByPath(prev, created));
    message.success(`Staged copy at "${newPath}"`);
  };

  const handleMediaUpload = async (filename: string, base64: string, commitMsg: string) => {
    const mode = resolveStorageMode(activeWebsite, auth.selectedRepo);
    const author = getCommitAuthor();

    if (mode === 'local_folder' && activeWebsite) {
      const dataUrl = base64.startsWith('data:') ? base64 : `data:image/png;base64,${base64}`;
      await localFolderService.writeBinaryFile(activeWebsite.id, filename, dataUrl);
      localFolderService.recordCommit(activeWebsite.id, commitMsg || `Upload ${filename}`, author.name, [filename]);
      setMediaItems((prev) => [
        {
          name: filename.split('/').pop() || filename,
          path: filename,
          sha: `fs-media-${Date.now()}`,
          size: Math.round(dataUrl.length * 0.75),
          url: dataUrl
        },
        ...prev
      ]);
      message.success('Asset saved to folder');
      return;
    }

    if (mode === 'local' || !auth.selectedRepo) {
      const item = localStorageService.uploadMedia(filename, base64, commitMsg);
      setMediaItems((prev) => [item, ...prev]);
      message.success('Asset saved');
      return;
    }

    githubService.setCommitAuthor(author);
    const newMedia = await githubService.uploadMedia(
      auth.selectedRepo.owner.login,
      auth.selectedRepo.name,
      filename,
      base64,
      commitMsg,
      auth.selectedBranch
    );
    setMediaItems((prev) => [newMedia, ...prev]);
  };

  const handleDeleteMedia = async (item: HugoMediaItem) => {
    const mode = resolveStorageMode(activeWebsite, auth.selectedRepo);
    const author = getCommitAuthor();

    if (mode === 'local_folder' && activeWebsite) {
      await localFolderService.deleteEntry(activeWebsite.id, item.path);
      localFolderService.recordCommit(activeWebsite.id, `Delete ${item.path}`, author.name, [item.path]);
    } else if (mode === 'local' || !auth.selectedRepo) {
      localStorageService.deleteMedia(item.path);
    } else {
      githubService.setCommitAuthor(author);
      await githubService.deleteMedia(
        auth.selectedRepo.owner.login,
        auth.selectedRepo.name,
        item.path,
        item.sha,
        `delete(media): remove ${item.path}`,
        auth.selectedBranch
      );
    }
    setMediaItems((prev) => prev.filter((m) => m.path !== item.path));
    message.success(`Deleted ${item.name}`);
  };

  const handleCreateFolder = async (folderPath: string) => {
    const mode = resolveStorageMode(activeWebsite, auth.selectedRepo);
    if (mode === 'local_folder' && activeWebsite) {
      await localFolderService.createDirectory(activeWebsite.id, folderPath);
      message.success(`Created folder "${folderPath}"`);
      return;
    }
    if (mode === 'local' || !auth.selectedRepo) {
      message.info(`Folder "${folderPath}" ready`);
      return;
    }
    githubService.setCommitAuthor(getCommitAuthor());
    await githubService.createFolder(
      auth.selectedRepo.owner.login,
      auth.selectedRepo.name,
      folderPath,
      `feat: create directory ${folderPath}`,
      auth.selectedBranch
    );
    refreshActiveRepo();
  };

  const handleSaveDataFile = async (
    filePath: string,
    rawContent: string,
    _commitMsg?: string,
    _triggerDeploy = true,
    sha?: string
  ) => {
    const existing = dataFiles.find((d) => d.path === filePath);
    const nextSha = sha || existing?.sha || `staged-data-${Date.now()}`;
    setDataFiles((prev) => upsertByPath(prev, toDataFile(filePath, rawContent, nextSha)));
    message.success(`Staged "${filePath}"`);
  };

  const handleDeleteDataFile = async (filePath: string, _sha?: string, _commitMsg?: string) => {
    setDataFiles((prev) => prev.filter((f) => f.path !== filePath));
    message.success(`Staged deletion of "${filePath}"`);
  };

  const handleSaveConfig = async (path: string, content: string, _msg?: string) => {
    setConfigRaw(content);
    setConfigPath(path);
    syncWebsiteMetadata(activeWebsite?.id, { configRaw: content });
    message.success(`Staged "${path}"`);
  };

  const handleSaveLayoutFile = async (filePath: string, rawContent: string, _commitMsg?: string) => {
    const existing = layoutFiles.find((f) => f.path === filePath);
    const sha = existing?.sha || `staged-layout-${Date.now()}`;
    setLayoutFiles((prev) => upsertByPath(prev, buildLayoutFile(filePath, rawContent, sha), true));
    message.success(`Staged "${filePath}"`);
  };

  const handleSaveRawEntry = async (entry: RawFileEntry, nextRaw: string, commitMsg: string) => {
    if (entry.kind === 'config' || isHugoConfigPath(entry.path, configPath)) {
      await handleSaveConfig(entry.path, nextRaw, commitMsg);
      return;
    }
    if (entry.kind === 'layout') {
      await handleSaveLayoutFile(entry.path, nextRaw, commitMsg);
      return;
    }
    if (entry.kind === 'data') {
      await handleSaveDataFile(entry.path, nextRaw, commitMsg, false, entry.sha);
      return;
    }
    await handleSaveFile(entry.path, nextRaw, commitMsg);
  };

  const handleCreateRawEntry = async (filePath: string, initialRaw: string) => {
    const norm = filePath.replace(/^\/+/, '');
    const commitMsg = `feat: create ${norm}`;
    if (isHugoConfigPath(norm, configPath)) {
      await handleSaveConfig(norm, initialRaw, commitMsg);
      return;
    }
    const lower = norm.toLowerCase();
    if (lower.startsWith('layouts/') || lower.startsWith('archetypes/')) {
      await handleSaveLayoutFile(norm, initialRaw, commitMsg);
      return;
    }
    if (lower.startsWith('data/')) {
      await handleSaveDataFile(norm, initialRaw, commitMsg, false);
      return;
    }
    await handleSaveFile(norm, initialRaw, commitMsg);
  };

  const handleDeleteLayoutFile = async (filePath: string) => {
    setLayoutFiles((prev) => prev.filter((f) => f.path !== filePath));
    message.success(`Staged deletion of "${filePath}"`);
  };

  const handleDeleteRawEntry = async (entry: RawFileEntry) => {
    if (entry.kind === 'config') {
      message.warning('Hugo site config cannot be deleted directly.');
      return;
    }
    if (entry.kind === 'layout') {
      await handleDeleteLayoutFile(entry.path);
      return;
    }
    if (entry.kind === 'data') {
      await handleDeleteDataFile(entry.path, entry.sha, `delete: ${entry.path}`);
      return;
    }
    setFiles((prev) => prev.filter((f) => f.path !== entry.path));
    if (selectedFile?.path === entry.path) setSelectedFile(null);
    message.success(`Staged deletion of "${entry.path}"`);
  };

  const handleRenameEntry = async (
    oldPath: string,
    newPath: string,
    kind: 'page' | 'media' | 'data' | 'layout' | 'config' | 'content'
  ) => {
    const cleanOld = oldPath.replace(/^\/+/, '');
    const cleanNew = newPath.replace(/^\/+/, '');
    if (!cleanNew || cleanOld === cleanNew) return;

    if (kind === 'config' || isHugoConfigPath(cleanOld, configPath)) {
      setConfigPath(cleanNew);
      message.success(`Renamed config to "${cleanNew}"`);
      return;
    }

    if (kind === 'page' || kind === 'content') {
      const target = files.find((f) => f.path === cleanOld);
      if (!target) return;
      const moved = parseHugoFile(target.raw, cleanNew, `staged-${Date.now()}`);
      setFiles((prev) => upsertByPath(prev.filter((f) => f.path !== cleanOld), moved));
      if (selectedFile?.path === cleanOld) setSelectedFile(moved);
      message.success(`Moved "${cleanOld}" → "${cleanNew}"`);
      return;
    }

    if (kind === 'data') {
      const target = dataFiles.find((d) => d.path === cleanOld);
      if (!target) return;
      const moved = toDataFile(cleanNew, target.raw, `staged-data-${Date.now()}`);
      setDataFiles((prev) => upsertByPath(prev.filter((d) => d.path !== cleanOld), moved));
      if (editingDataFile?.path === cleanOld) setEditingDataFile(moved);
      message.success(`Moved "${cleanOld}" → "${cleanNew}"`);
      return;
    }

    if (kind === 'layout') {
      const target = layoutFiles.find((l) => l.path === cleanOld);
      if (!target) return;
      const moved = buildLayoutFile(cleanNew, target.raw, `staged-layout-${Date.now()}`);
      setLayoutFiles((prev) => upsertByPath(prev.filter((l) => l.path !== cleanOld), moved, true));
      message.success(`Moved "${cleanOld}" → "${cleanNew}"`);
      return;
    }

    if (kind === 'media') {
      setMediaItems((prev) =>
        prev.map((m) =>
          m.path === cleanOld
            ? { ...m, path: cleanNew, name: cleanNew.split('/').pop() || cleanNew }
            : m
        )
      );
      message.success(`Renamed "${cleanOld}" → "${cleanNew}"`);
    }
  };

  const handleRenameFolder = async (oldPrefix: string, newPrefix: string) => {
    const cleanOld = oldPrefix.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
    const cleanNew = newPrefix.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
    if (!cleanOld || !cleanNew || cleanOld === cleanNew) return;
    const oldStart = `${cleanOld}/`;

    const mapPath = (p: string) => (p.startsWith(oldStart) ? `${cleanNew}/${p.slice(oldStart.length)}` : p);

    setFiles((prev) =>
      prev.map((f) => (f.path.startsWith(oldStart) ? parseHugoFile(f.raw, mapPath(f.path), `staged-${Date.now()}`) : f))
    );
    setDataFiles((prev) =>
      prev.map((d) => (d.path.startsWith(oldStart) ? toDataFile(mapPath(d.path), d.raw, `staged-data-${Date.now()}`) : d))
    );
    setLayoutFiles((prev) =>
      prev.map((l) => (l.path.startsWith(oldStart) ? buildLayoutFile(mapPath(l.path), l.raw, `staged-layout-${Date.now()}`) : l))
    );
    setMediaItems((prev) =>
      prev.map((m) => {
        if (!m.path.startsWith(oldStart)) return m;
        const np = mapPath(m.path);
        return { ...m, path: np, name: np.split('/').pop() || np };
      })
    );
    if (selectedFile?.path.startsWith(oldStart)) {
      setSelectedFile(parseHugoFile(selectedFile.raw, mapPath(selectedFile.path), `staged-${Date.now()}`));
    }
    message.success(`Renamed folder "${cleanOld}" → "${cleanNew}"`);
  };

  const handleDeleteFolder = async (folderPrefix: string) => {
    const clean = folderPrefix.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
    if (!clean) return;
    const start = `${clean}/`;

    setFiles((prev) => prev.filter((f) => !f.path.startsWith(start)));
    setDataFiles((prev) => prev.filter((d) => !d.path.startsWith(start)));
    setLayoutFiles((prev) => prev.filter((l) => !l.path.startsWith(start)));
    setMediaItems((prev) => prev.filter((m) => !m.path.startsWith(start)));
    if (selectedFile?.path.startsWith(start)) setSelectedFile(null);
    if (editingDataFile?.path.startsWith(start)) setEditingDataFile(null);
    message.success(`Staged deletion of folder "${clean}"`);
  };

  const handleDiscardLocalChanges = async (paths: string[]) => {
    const result = discardWorkspacePaths(paths, baselineMap, currentMap, {
      files,
      dataFiles,
      layoutFiles,
      configRaw,
      configPath
    });
    setFiles(result.files);
    setDataFiles(result.dataFiles);
    setLayoutFiles(result.layoutFiles);
    if (result.configRaw !== configRaw) {
      setConfigRaw(result.configRaw);
      syncWebsiteMetadata(activeWebsite?.id, { configRaw: result.configRaw });
    }
    if (selectedFile && result.removedPaths.has(selectedFile.path)) setSelectedFile(null);
    else if (selectedFile && result.restoredFiles.has(selectedFile.path)) {
      setSelectedFile(result.restoredFiles.get(selectedFile.path) || null);
    }
  };

  const handleCommitLocalChanges = async (
    paths: string[],
    commitMsg: string,
    targetBranch: string,
    isNewBranch: boolean,
    overrides?: Map<string, { raw: string; kind: 'content' | 'data' | 'config' | 'layout' }>
  ) => {
    const mode = resolveStorageMode(activeWebsite, auth.selectedRepo);
    const author = getCommitAuthor();
    const updatedShas = new Map<string, string>();
    const committedEntries = new Map<
      string,
      { raw: string; kind: 'content' | 'data' | 'config' | 'layout'; sha?: string } | null
    >();

    // Helper to build detailed diffs for local commit history
    const buildLocalDetailedFiles = (): CommitFileChange[] =>
      paths.map((filePath) => {
        const curr = overrides?.get(filePath) || currentMap.get(filePath);
        const base = baselineMap.get(filePath);
        const prevRaw = base?.raw || '';
        const nextRaw = curr?.raw || '';
        const status: CommitFileChange['status'] =
          !base && curr ? 'added' : base && !curr ? 'deleted' : 'modified';
        const diff = buildUnifiedDiff(prevRaw, nextRaw);
        return {
          filename: filePath,
          status,
          additions: diff.additions,
          deletions: diff.deletions,
          patch: diff.patch
        };
      });

    if (mode === 'local_folder' && activeWebsite) {
      for (const filePath of paths) {
        const curr = overrides?.get(filePath) || currentMap.get(filePath);
        const base = baselineMap.get(filePath);
        if (curr) {
          await localFolderService.writeTextFile(activeWebsite.id, filePath, curr.raw);
          committedEntries.set(filePath, { ...curr, sha: `fs-${Date.now()}` });
        } else if (base) {
          await localFolderService.deleteEntry(activeWebsite.id, filePath);
          committedEntries.set(filePath, null);
        }
      }
      localFolderService.recordCommit(
        activeWebsite.id,
        commitMsg,
        author.name,
        paths,
        buildLocalDetailedFiles(),
        'local'
      );
      message.success(`Committed ${paths.length} file(s) to local folder`);
    } else if (mode === 'github' && auth.selectedRepo) {
      githubService.setCommitAuthor(author);
      const cleanTarget = targetBranch.trim().replace(/\s+/g, '-');

      // Create the new branch ref WITHOUT calling handleBranchChange (which would wipe staged files!)
      if (isNewBranch) {
        await githubService.createBranch(
          auth.selectedRepo.owner.login,
          auth.selectedRepo.name,
          cleanTarget,
          auth.selectedBranch
        );
        setBranches((prev) =>
          prev.some((b) => b.name === cleanTarget)
            ? prev
            : [{ name: cleanTarget, commitSha: 'head', isDefault: false }, ...prev]
        );
      }

      const batchChanges: Array<{ path: string; content?: string; delete?: boolean }> = [];
      for (const filePath of paths) {
        const curr = overrides?.get(filePath) || currentMap.get(filePath);
        const base = baselineMap.get(filePath);
        if (curr) {
          batchChanges.push({ path: filePath, content: curr.raw });
        } else if (base) {
          batchChanges.push({ path: filePath, delete: true });
        }
      }

      if (batchChanges.length > 0) {
        const result = await githubService.commitBatch(
          auth.selectedRepo.owner.login,
          auth.selectedRepo.name,
          cleanTarget,
          commitMsg,
          batchChanges
        );
        for (const ch of batchChanges) {
          if (ch.delete) {
            committedEntries.set(ch.path, null);
          } else {
            const curr = overrides?.get(ch.path) || currentMap.get(ch.path);
            const newSha = result.fileShas[ch.path] || `gh-${result.commitSha.slice(0, 7)}`;
            updatedShas.set(ch.path, newSha);
            if (curr) committedEntries.set(ch.path, { ...curr, sha: newSha });
          }
        }
      }

      // Now update selected branch cleanly after commit succeeds
      if (cleanTarget !== auth.selectedBranch) {
        setAuth((prev) => ({ ...prev, selectedBranch: cleanTarget }));
      }
      message.success(`Committed ${batchChanges.length} file(s) to ${cleanTarget}`);
    } else {
      for (const filePath of paths) {
        const curr = overrides?.get(filePath) || currentMap.get(filePath);
        const base = baselineMap.get(filePath);
        if (curr) {
          if (curr.kind === 'content') localStorageService.saveFile(filePath, curr.raw, commitMsg);
          else if (curr.kind === 'data') localStorageService.saveDataFile(filePath, curr.raw, commitMsg);
          else if (curr.kind === 'config') localStorageService.saveConfig(curr.raw, filePath);
          committedEntries.set(filePath, { ...curr, sha: `local-${Date.now()}` });
        } else if (base) {
          if (base.kind === 'content') localStorageService.deleteFile(filePath);
          else if (base.kind === 'data') localStorageService.deleteDataFile(filePath);
          committedEntries.set(filePath, null);
        }
      }
      if (activeWebsite?.id) {
        localFolderService.recordCommit(
          activeWebsite.id,
          commitMsg,
          author.name,
          paths,
          buildLocalDetailedFiles(),
          auth.selectedBranch || 'local-main'
        );
      }
      message.success(`Committed ${paths.length} file(s) locally`);
    }

    if (updatedShas.size > 0 || overrides?.size) {
      setFiles((prev) =>
        prev.map((f) => {
          const override = overrides?.get(f.path);
          const nextSha = updatedShas.get(f.path) || f.sha;
          if (override) return parseHugoFile(override.raw, f.path, nextSha);
          if (updatedShas.has(f.path)) return { ...f, sha: nextSha };
          return f;
        })
      );
      setDataFiles((prev) =>
        prev.map((d) => (updatedShas.has(d.path) ? { ...d, sha: updatedShas.get(d.path)! } : d))
      );
      setLayoutFiles((prev) =>
        prev.map((l) => (updatedShas.has(l.path) ? { ...l, sha: updatedShas.get(l.path)! } : l))
      );
      if (selectedFile && (overrides?.has(selectedFile.path) || updatedShas.has(selectedFile.path))) {
        const nextRaw = overrides?.get(selectedFile.path)?.raw || selectedFile.raw;
        const nextSha = updatedShas.get(selectedFile.path) || selectedFile.sha;
        setSelectedFile(parseHugoFile(nextRaw, selectedFile.path, nextSha));
      }
    }

    setBaselineMap((prev) => {
      const next = new Map(prev);
      for (const filePath of paths) {
        if (!committedEntries.has(filePath)) continue;
        const entry = committedEntries.get(filePath);
        if (entry) next.set(filePath, entry);
        else next.delete(filePath);
      }
      return next;
    });

    setCommitVersion((v) => v + 1);
  };

  const handleCommitSingleFile = async (filePath: string, rawContent: string, commitMsg: string) => {
    const existing = files.find((f) => f.path === filePath);
    const parsed = parseHugoFile(rawContent, filePath, existing?.sha || `staged-${Date.now()}`);
    setFiles((prev) => upsertByPath(prev, parsed));
    setSelectedFile(parsed);
    const overrides = new Map<string, { raw: string; kind: 'content' | 'data' | 'config' | 'layout' }>();
    overrides.set(filePath, { raw: rawContent, kind: 'content' });
    await handleCommitLocalChanges([filePath], commitMsg, auth.selectedBranch, false, overrides);
  };

  const handleMergeToMain = async (
    headBranch: string,
    baseBranch: string,
    deleteAfterMerge = false
  ) => {
    if (!auth.selectedRepo || activeWebsite?.storageMode !== 'github') return;
    githubService.setCommitAuthor(getCommitAuthor());
    await githubService.mergeEditorialBranch(
      auth.selectedRepo.owner.login,
      auth.selectedRepo.name,
      headBranch,
      baseBranch
    );
    if (deleteAfterMerge && headBranch !== baseBranch) {
      try {
        await githubService.deleteBranch(
          auth.selectedRepo.owner.login,
          auth.selectedRepo.name,
          headBranch
        );
        setBranches((prev) => prev.filter((b) => b.name !== headBranch));
      } catch {
        // Merge succeeded even if branch deletion failed (e.g. protected branch)
      }
    }
    message.success(
      deleteAfterMerge
        ? `Published "${headBranch}" into "${baseBranch}" and deleted branch`
        : `Published "${headBranch}" into "${baseBranch}"`
    );
    setCommitVersion((v) => v + 1);
    if (auth.selectedBranch === headBranch || auth.selectedBranch === baseBranch) {
      await handleBranchChange(baseBranch, true);
    } else {
      await refreshActiveRepo();
    }
  };

  const handleDeleteBranch = async (branchName: string) => {
    if (!auth.selectedRepo || activeWebsite?.storageMode !== 'github') return;
    const prod = siteSchema.config.productionBranch || auth.selectedRepo.default_branch || 'main';
    if (branchName === prod) {
      message.warning(`Cannot delete production branch "${prod}".`);
      return;
    }
    await githubService.deleteBranch(
      auth.selectedRepo.owner.login,
      auth.selectedRepo.name,
      branchName
    );
    setBranches((prev) => prev.filter((b) => b.name !== branchName));
    if (auth.selectedBranch === branchName) {
      await handleBranchChange(prod, true);
    }
    message.success(`Deleted branch "${branchName}"`);
    setCommitVersion((v) => v + 1);
  };

  const handlePublishDraftFile = async (file: HugoFile) => {
    const nextFm = { ...file.frontmatter, draft: false };
    const nextRaw = serializeHugoFile(nextFm, file.content, file.format);
    await handleSaveFile(file.path, nextRaw, `publish: ${file.name}`);
  };

  const handleDashboardNavigate = (view: string) => {
    if (view === 'content' || view === 'pages' || view === 'media' || view === 'data') {
      const targetKind = view === 'content' ? 'pages' : view;
      const match = sidebarItems.find((item) => item.visible !== false && item.kind === targetKind);
      if (match) {
        setActiveSidebarItemId(match.id);
        setWorkspaceTab(match.kind);
      } else {
        setActiveSidebarItemId(null);
        setSchemaInitialTab('workspace');
        setWorkspaceTab('schemas');
      }
      setCurrentView('workspace');
    } else if (view === 'cms_config') {
      setActiveSidebarItemId(null);
      setSchemaInitialTab('workspace');
      setWorkspaceTab('schemas');
      setCurrentView('workspace');
    } else if (view === 'config' || view === 'schemas') {
      setActiveSidebarItemId(null);
      setSchemaInitialTab(undefined);
      setWorkspaceTab(view);
      setCurrentView('workspace');
    } else {
      setCurrentView(view as 'sites' | 'dashboard' | 'workspace');
    }
  };

  if (checkingCredentials) {
    return (
      <Layout
        style={{
          height: '100vh',
          width: '100vw',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 12,
          backgroundColor: token.colorBgLayout
        }}
      >
        <Spin size="large" />
        <span style={{ fontSize: 12, color: token.colorTextSecondary }}>
          Loading Driftwood workspace...
        </span>
      </Layout>
    );
  }

  const accountLabel =
    deviceCredentials?.commitAuthorName?.trim() || auth.user?.name || auth.user?.login || 'Account';
  const requiresSignIn = !checkingCredentials && !deviceCredentials?.commitAuthorName?.trim();

  return (
    <Layout style={{ height: '100vh', width: '100vw', overflow: 'hidden', backgroundColor: token.colorBgLayout }}>
      <AppHeader
        currentView={currentView}
        activeWebsite={activeWebsite}
        allWebsites={allWebsites}
        selectedRepo={auth.selectedRepo}
        selectedBranch={auth.selectedBranch}
        availableBranches={availableBranches}
        accountLabel={accountLabel}
        onGoHome={() => {
          setSelectedFile(null);
          setCurrentView('sites');
        }}
        onSelectWebsite={(site) => handleSelectWebsite(site)}
        onSwitchBranch={handleBranchChange}
        onOpenCreateBranch={() => {
          setNewBranchInput('');
          setIsCreateBranchModalOpen(true);
        }}
        onOpenSettings={openSettingsModal}
        onLogout={handleLogout}
        isEditing={Boolean(selectedFile)}
        onEditorLeftSlot={setEditorHeaderLeft}
        onEditorRightSlot={setEditorHeaderRight}
      />

      {selectedFile ? (
        <div style={{ flex: 1, minHeight: 0, width: '100%', overflow: 'hidden' }}>
          <LexicalHugoEditor
            file={selectedFile}
            initialEditorMode={selectedFileMode}
            branch={auth.selectedBranch}
            headerLeftTarget={editorHeaderLeft}
            headerRightTarget={editorHeaderRight}
            onSave={handleSaveFile}
            onClose={() => setSelectedFile(null)}
            onNavigateDashboard={() => {
              setSelectedFile(null);
              setCurrentView('dashboard');
            }}
            availableMedia={mediaItems}
            onResolveMediaUrl={async (item) => {
              if (!auth.selectedRepo || activeWebsite?.storageMode !== 'github' || !item.sha) {
                return null;
              }
              const dataUrl = await githubService.fetchMediaDataUrl(
                auth.selectedRepo.owner.login,
                auth.selectedRepo.name,
                item.sha,
                item.path
              );
              if (dataUrl) {
                setMediaItems((prev) =>
                  prev.map((m) => (m.path === item.path && m.sha === item.sha ? { ...m, url: dataUrl } : m))
                );
              }
              return dataUrl;
            }}
            onResolveMediaPath={async (rawSrc, currentFilePath) => {
              if (!auth.selectedRepo || activeWebsite?.storageMode !== 'github') {
                return null;
              }
              const clean = rawSrc.trim().replace(/^["']|["']$/g, '').replace(/\\/g, '/').replace(/^\.?\//, '');
              if (!clean) return null;
              const baseName = clean.split('/').pop() || clean;
              const dir = currentFilePath && currentFilePath.includes('/')
                ? currentFilePath.slice(0, currentFilePath.lastIndexOf('/'))
                : '';
              const candidates = [
                clean,
                `static/${clean}`,
                `assets/${clean}`,
                ...(dir ? [`${dir}/${clean}`, `${dir}/${baseName}`] : []),
                `static/images/${baseName}`,
                `assets/images/${baseName}`
              ];
              return githubService.fetchMediaDataUrlByPath(
                auth.selectedRepo.owner.login,
                auth.selectedRepo.name,
                auth.selectedBranch,
                candidates
              );
            }}
            onOpenMediaLibrary={() => {
              setSelectedFile(null);
              const firstMedia = sidebarItems.find((item) => item.visible !== false && item.kind === 'media');
              const firstPages = sidebarItems.find((item) => item.visible !== false && item.kind === 'pages');
              const target = firstMedia || firstPages;
              if (target) {
                setActiveSidebarItemId(target.id);
                setWorkspaceTab(target.kind);
              } else {
                setActiveSidebarItemId(null);
                setSchemaInitialTab('workspace');
                setWorkspaceTab('schemas');
              }
              setCurrentView('workspace');
            }}
            githubService={githubService}
            owner={auth.selectedRepo?.owner.login}
            repoName={auth.selectedRepo?.name}
            onSwitchBranch={handleBranchChange}
            schema={siteSchema}
            layoutFiles={layoutFiles}
            dataFiles={dataFiles}
          />
        </div>
      ) : (
        <Layout style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
            {currentView !== 'sites' && activeWebsite && (
              <WorkspaceSider
                isDark={isDark}
                currentView={currentView}
                workspaceTab={workspaceTab}
                activeSidebarItemId={activeSidebarItemId}
                collapsed={siderCollapsed}
                onCollapse={setSiderCollapsed}
                sidebarItems={sidebarItems}
                files={files}
                mediaItems={mediaItems}
                dataFiles={dataFiles}
                rawFiles={allRawEntries}
                counts={{
                  localChanges: localChanges.length,
                  missingSchemas: missingSchemaCount
                }}
                onSelectDashboard={() => {
                  setSelectedFile(null);
                  setActiveSidebarItemId(null);
                  setCurrentView('dashboard');
                }}
                onSelectSidebarItem={(item: SidebarItemConfig) => {
                  setSelectedFile(null);
                  setEditingDataFile(null);
                  setSchemaInitialTab(undefined);
                  setActiveSidebarItemId(item.id);
                  setWorkspaceTab(item.kind);
                  setCurrentView('workspace');
                }}
                onSelectTab={(tab) => {
                  setSelectedFile(null);
                  setEditingDataFile(null);
                  setSchemaInitialTab(undefined);
                  setActiveSidebarItemId(null);
                  setWorkspaceTab(tab);
                  setCurrentView('workspace');
                }}
              />
            )}

            <Content
              style={{
                flex: 1,
                overflowY: 'auto',
                padding: '20px 24px',
                backgroundColor: token.colorBgLayout
              }}
            >
              <div style={{ maxWidth: 1360, margin: '0 auto' }}>
                {loading && currentView !== 'sites' ? (
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: 380, gap: 12 }}>
                    <Spin size="large" />
                    <span style={{ fontSize: 12, color: token.colorTextSecondary }}>
                      Loading repository data...
                    </span>
                  </div>
                ) : (
                  <>
                    {currentView === 'sites' && (
                      <ConnectedWebsitesList
                        websites={allWebsites}
                        onWebsitesChanged={setAllWebsites}
                        onSelectSiteToEdit={(site) => handleSelectWebsite(site, true)}
                        onCreateNewSite={(tab) => {
                          setCreateWebsiteInitialTab(tab);
                          setIsCreateWebsiteModalOpen(true);
                        }}
                        onOpenCredentials={() => openSettingsModal('credentials')}
                        isDark={isDark}
                        activeSiteId={activeWebsite?.id}
                        deviceCredentials={deviceCredentials}
                        onCredentialsUpdated={handleCredentialsUpdated}
                      />
                    )}

                    {currentView === 'dashboard' && (
                      <EditorialDashboard
                        siteId={activeWebsite?.id}
                        files={files}
                        mediaCount={mediaItems.length}
                        dataCount={dataFiles.length}
                        layoutFiles={layoutFiles}
                        missingDataSchemas={missingDataSchemaCount}
                        localChanges={localChanges}
                        defaultBranch={auth.selectedRepo?.default_branch || 'main'}
                        productionBranch={siteSchema.config.productionBranch || auth.selectedRepo?.default_branch || 'main'}
                        repo={auth.selectedRepo}
                        branches={availableBranches}
                        currentBranch={auth.selectedBranch}
                        githubService={githubService}
                        authorName={getCommitAuthor().name}
                        onSelectFile={setSelectedFile}
                        onSwitchBranch={handleBranchChange}
                        onDeleteBranch={handleDeleteBranch}
                        onMergeToMain={handleMergeToMain}
                        onPublishDraftFile={handlePublishDraftFile}
                        onCommitLocalChanges={handleCommitLocalChanges}
                        onDiscardLocalChanges={handleDiscardLocalChanges}
                        onNavigateView={handleDashboardNavigate}
                        onRefresh={refreshActiveRepo}
                        commitVersion={commitVersion}
                        storageMode={activeWebsite?.storageMode || 'local'}
                      />
                    )}

                    {currentView === 'workspace' && (
                      <WorkspaceView
                        workspaceTab={workspaceTab}
                        activeSidebarItemId={activeSidebarItemId}
                        onTabChange={(tab) => {
                          setSchemaInitialTab(undefined);
                          setActiveSidebarItemId(null);
                          setWorkspaceTab(tab);
                        }}
                        onSelectSidebarItem={(item) => {
                          setSchemaInitialTab(undefined);
                          setActiveSidebarItemId(item.id);
                          setWorkspaceTab(item.kind);
                        }}
                        schemaInitialTab={schemaInitialTab}
                        onOpenSchemaTab={(tab) => {
                          setSchemaInitialTab(tab);
                          setActiveSidebarItemId(null);
                          setWorkspaceTab('schemas');
                        }}
                        files={files}
                        mediaItems={mediaItems}
                        dataFiles={dataFiles}
                        layoutFiles={layoutFiles}
                        rawFiles={allRawEntries}
                        editingDataFile={editingDataFile}
                        dataEditorInitialMode={dataEditorInitialMode}
                        onSetEditingDataFile={(df, mode) => {
                          setEditingDataFile(df);
                          setDataEditorInitialMode(mode || 'visual');
                        }}
                        configRaw={configRaw}
                        configPath={configPath}
                        currentBranch={auth.selectedBranch}
                        repoName={auth.selectedRepo?.name}
                        storageMode={activeWebsite?.storageMode || 'local'}
                        isDark={isDark}
                        loading={loading}
                        siteSchema={siteSchema}
                        onSelectFile={(file, mode) => {
                          setSelectedFileMode(mode || 'visual');
                          setSelectedFile(file);
                        }}
                        onCreateFile={handleCreateFile}
                        onDeleteFile={handleDeleteFile}
                        onDuplicateFile={handleDuplicateFile}
                        onMediaUpload={handleMediaUpload}
                        onDeleteMedia={handleDeleteMedia}
                        onResolveMediaUrl={async (item) => {
                          if (!auth.selectedRepo || activeWebsite?.storageMode !== 'github') return null;
                          const dataUrl = await githubService.fetchMediaDataUrl(
                            auth.selectedRepo.owner.login,
                            auth.selectedRepo.name,
                            item.sha,
                            item.path
                          );
                          if (dataUrl) {
                            setMediaItems((prev) =>
                              prev.map((m) => (m.path === item.path && m.sha === item.sha ? { ...m, url: dataUrl } : m))
                            );
                          }
                          return dataUrl;
                        }}
                        onSaveDataFile={handleSaveDataFile}
                        onDeleteDataFile={handleDeleteDataFile}
                        onCreateDataFile={(p, raw, msg, deploy) =>
                          handleSaveDataFile(p, raw, msg, deploy)
                        }
                        onCreateFolder={handleCreateFolder}
                        onSaveConfig={handleSaveConfig}
                        onConfigSchemaChange={handleSchemaChange}
                        onResetConfigSchema={handleSchemaReset}
                        onSaveLayoutFile={handleSaveLayoutFile}
                        onDeleteLayoutFile={handleDeleteLayoutFile}
                        onSaveRawEntry={handleSaveRawEntry}
                        onDeleteRawEntry={handleDeleteRawEntry}
                        onCreateRawEntry={handleCreateRawEntry}
                        onRenameEntry={handleRenameEntry}
                        onRenameFolder={handleRenameFolder}
                        onDeleteFolder={handleDeleteFolder}
                        onRefresh={refreshActiveRepo}
                      />
                    )}
                  </>
                )}
              </div>
            </Content>
          </Layout>
      )}

      <UserSettingsModal
        open={settingsModalOpen}
        onClose={() => setSettingsModalOpen(false)}
        defaultTab={settingsModalTab}
        deviceCredentials={deviceCredentials}
        onCredentialsUpdated={handleCredentialsUpdated}
      />

      <Modal
        title="New branch"
        open={isCreateBranchModalOpen}
        onOk={handleConfirmCreateBranch}
        onCancel={() => {
          setIsCreateBranchModalOpen(false);
          setNewBranchInput('');
        }}
        confirmLoading={creatingBranch}
        okText="Create & Switch"
        destroyOnHidden
      >
        <div className="py-2 space-y-3">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Create an editorial branch from{' '}
            <span className="font-mono font-medium text-slate-700 dark:text-slate-200">
              {auth.selectedBranch}
            </span>
            .
          </p>
          <Input
            placeholder="e.g. cms/autumn-update"
            value={newBranchInput}
            onChange={(e) => setNewBranchInput(e.target.value)}
            onPressEnter={handleConfirmCreateBranch}
            autoFocus
          />
        </div>
      </Modal>

      <CreateWebsiteModal
        open={isCreateWebsiteModalOpen}
        initialTab={createWebsiteInitialTab}
        onClose={() => setIsCreateWebsiteModalOpen(false)}
        onCreated={(newSite, editImmediately) => {
          setIsCreateWebsiteModalOpen(false);
          const updatedSites = websiteService.getWebsites(false);
          setAllWebsites(updatedSites);
          if (editImmediately || updatedSites.length === 1) handleSelectWebsite(newSite, true);
          else setCurrentView('sites');
        }}
        onOpenCredentials={() => openSettingsModal('credentials')}
        isDark={isDark}
        githubToken={deviceCredentials?.githubToken}
        githubUsername={deviceCredentials?.githubUser?.login}
        commitAuthorName={deviceCredentials?.commitAuthorName}
        commitAuthorEmail={deviceCredentials?.commitAuthorEmail}
        isDemo={deviceCredentials?.isDemo ?? !deviceCredentials?.githubToken}
      />

      <LinkAccountsModal
        open={requiresSignIn || linkAccountsOpen}
        required={requiresSignIn}
        onClose={() => {
          if (!requiresSignIn) setLinkAccountsOpen(false);
        }}
        deviceCredentials={deviceCredentials}
        onCredentialsUpdated={handleCredentialsUpdated}
        isDark={isDark}
      />
    </Layout>
  );
}

function AppThemedShell() {
  const { settings, isDark } = useUserSettings();
  const primaryColor = ACCENT_HEX[settings.accentColor] || ACCENT_HEX.blue;

  useEffect(() => {
    document.body.style.backgroundColor = isDark ? '#0b1120' : '#f5f7fa';
    document.body.style.color = isDark ? '#f1f5f9' : '#0f172a';
  }, [isDark]);

  return (
    <ConfigProvider
      theme={{
        algorithm: isDark ? theme.darkAlgorithm : theme.defaultAlgorithm,
        token: {
          colorPrimary: primaryColor,
          borderRadius: 8,
          fontFamily: "'Plus Jakarta Sans', 'Public Sans', system-ui, sans-serif",
          ...(isDark
            ? {
                colorBgLayout: '#0b1120',
                colorBgContainer: '#111827',
                colorBgElevated: '#1f2937',
                colorBorderSecondary: '#1f2937'
              }
            : {
                colorBgLayout: '#f5f7fa',
                colorBgContainer: '#ffffff',
                colorBorderSecondary: '#e5e7eb'
              })
        },
        components: {
          Layout: {
            headerHeight: 52,
            headerPadding: '0 16px'
          },
          Card: {
            headerFontSize: 14
          },
          Menu: {
            itemHeight: 36,
            itemMarginInline: 8,
            itemBorderRadius: 6
          }
        }
      }}
    >
      <AntdApp className="h-full w-full">
        <AppContent />
      </AntdApp>
    </ConfigProvider>
  );
}

export default function App() {
  return (
    <UserSettingsProvider>
      <AppThemedShell />
    </UserSettingsProvider>
  );
}
