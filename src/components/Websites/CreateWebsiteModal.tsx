import React, { useState, useEffect, useRef } from 'react';
import {
  Modal,
  Tabs,
  Input,
  Button,
  Spin,
  Alert,
  Empty,
  App
} from 'antd';
import {
  GithubOutlined,
  FolderOpenOutlined,
  CheckCircleOutlined,
  SearchOutlined,
  LockOutlined
} from '@ant-design/icons';
import { ConnectedWebsite, GitHubRepo } from '../../types';
import { websiteService } from '../../services/websiteService';
import { GitHubService } from '../../services/github';
import { localFolderService, LocalFolderScanResult } from '../../services/localFolderService';

const DEFAULT_HUGO_THEME = 'PaperMod';
const DEFAULT_HUGO_VERSION = 'v0.128.0 Extended';

interface CreateWebsiteModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (website: ConnectedWebsite, editImmediately: boolean) => void;
  onOpenCredentials?: () => void;
  initialTab?: 'github_repo' | 'local_folder' | 'create_new';
  isDark?: boolean;
  githubToken?: string;
  githubUsername?: string;
  commitAuthorName?: string;
  commitAuthorEmail?: string;
  isDemo?: boolean;
}

export const CreateWebsiteModal: React.FC<CreateWebsiteModalProps> = ({
  open,
  onClose,
  onCreated,
  onOpenCredentials,
  initialTab,
  isDark = false,
  githubToken,
  commitAuthorName,
  commitAuthorEmail,
  isDemo = false
}) => {
  const { message } = App.useApp();
  const folderInputRef = useRef<HTMLInputElement>(null);

  const hasGitHubKey = Boolean(githubToken && !isDemo);
  const [activeTab, setActiveTab] = useState<'github_repo' | 'local_folder'>(
    initialTab === 'local_folder' ? 'local_folder' : hasGitHubKey ? 'github_repo' : 'local_folder'
  );

  // --- GitHub Repo ---
  const [repos, setRepos] = useState<GitHubRepo[]>([]);
  const [reposLoading, setReposLoading] = useState(false);
  const [repoError, setRepoError] = useState<string | null>(null);
  const [repoSearch, setRepoSearch] = useState('');
  const [selectedRepo, setSelectedRepo] = useState<GitHubRepo | null>(null);
  const [repoBranch, setRepoBranch] = useState('main');
  const [manualRepoInput, setManualRepoInput] = useState('');
  const [manualBranch, setManualBranch] = useState('main');
  const [addingRepo, setAddingRepo] = useState(false);

  // --- Local Folder ---
  const [folderScan, setFolderScan] = useState<LocalFolderScanResult | null>(null);
  const [folderSiteName, setFolderSiteName] = useState('');
  const [folderLoading, setFolderLoading] = useState(false);
  const [folderError, setFolderError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;

    setActiveTab(
      initialTab === 'local_folder'
        ? 'local_folder'
        : hasGitHubKey
        ? 'github_repo'
        : 'local_folder'
    );
    setRepoError(null);
    setFolderError(null);
    setFolderScan(null);
    setFolderSiteName('');
    setSelectedRepo(null);
    setManualRepoInput('');
    setManualBranch('main');
    setRepoSearch('');

    if (hasGitHubKey && githubToken) {
      let cancelled = false;
      setReposLoading(true);
      const gh = new GitHubService(githubToken, false, {
        name: commitAuthorName || '',
        email: commitAuthorEmail
      });

      gh.getRepositories()
        .then((list) => {
          if (cancelled) return;
          setRepos(list);
          if (list.length > 0) {
            setSelectedRepo(list[0]);
            setRepoBranch(list[0].default_branch || 'main');
          }
        })
        .catch((err: any) => {
          if (!cancelled) {
            setRepoError(err.message || 'Could not load repositories.');
          }
        })
        .finally(() => {
          if (!cancelled) setReposLoading(false);
        });

      return () => {
        cancelled = true;
      };
    } else {
      setRepos([]);
    }
  }, [open, hasGitHubKey, githubToken, commitAuthorName, commitAuthorEmail, initialTab]);

  const filteredRepos = repos.filter((r) => {
    const q = repoSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      r.full_name.toLowerCase().includes(q) ||
      (r.description || '').toLowerCase().includes(q)
    );
  });

  const handleAddGitHubRepo = async () => {
    let owner = '';
    let name = '';
    let branch = repoBranch.trim() || 'main';
    let description = '';

    if (selectedRepo) {
      owner = selectedRepo.owner.login;
      name = selectedRepo.name;
      branch = repoBranch.trim() || selectedRepo.default_branch || 'main';
      description = selectedRepo.description || '';
    } else if (manualRepoInput.trim()) {
      const cleaned = manualRepoInput
        .trim()
        .replace(/^https?:\/\/github\.com\//i, '')
        .replace(/\.git$/i, '')
        .replace(/^\/+|\/+$/g, '');
      const parts = cleaned.split('/');
      if (parts.length !== 2 || !parts[0] || !parts[1]) {
        setRepoError('Use the format owner/repo.');
        return;
      }
      owner = parts[0];
      name = parts[1];
      branch = manualBranch.trim() || 'main';
    } else {
      setRepoError('Select a repository.');
      return;
    }

    setAddingRepo(true);
    setRepoError(null);
    try {
      let detectedTheme = DEFAULT_HUGO_THEME;
      let detectedVersion = DEFAULT_HUGO_VERSION;
      let detectedBaseUrl = '';
      let postCount = 0;
      let pageCount = 0;
      let dataFilesCount = 0;
      let mediaCount = 0;

      if (hasGitHubKey && githubToken) {
        const gh = new GitHubService(githubToken, false, {
          name: commitAuthorName || '',
          email: commitAuthorEmail
        });
        const info = await gh.detectHugoSiteInfo(owner, name, branch);
        if (info.baseURL) detectedBaseUrl = info.baseURL;
        if (info.theme) detectedTheme = info.theme;
        if (info.hugoVersion) detectedVersion = info.hugoVersion;
        if (typeof info.postCount === 'number') postCount = info.postCount;
        if (typeof info.pageCount === 'number') pageCount = info.pageCount;
        if (typeof info.dataFilesCount === 'number') dataFilesCount = info.dataFilesCount;
        if (typeof info.mediaCount === 'number') mediaCount = info.mediaCount;
      }

      const siteId = `site-gh-${owner}-${name}`
        .toLowerCase()
        .replace(/[^a-z0-9-]/g, '-');

      const site: ConnectedWebsite = {
        id: siteId,
        name,
        description,
        theme: detectedTheme,
        hugoVersion: detectedVersion,
        releaseVersion: 'v1.0.0',
        status: 'online',
        statusCode: 200,
        liveUrl: detectedBaseUrl,
        storageMode: 'github',
        deploymentTarget: 'github_pages',
        repository: {
          owner,
          name,
          full_name: `${owner}/${name}`,
          branch
        },
        lastDeployedAt: new Date().toISOString(),
        postCount,
        pageCount,
        dataFilesCount,
        mediaCount,
        sslEnabled: detectedBaseUrl.startsWith('https://'),
        subdomain: name.toLowerCase(),
        createdAt: new Date().toISOString()
      };

      websiteService.addOrUpdateWebsite(site);
      message.success(`Added "${owner}/${name}"`);
      onCreated(site, true);
    } catch (err: any) {
      setRepoError(err.message || 'Failed to add repository.');
    } finally {
      setAddingRepo(false);
    }
  };

  const handlePickNativeFolder = async () => {
    setFolderLoading(true);
    setFolderError(null);
    try {
      const scan = await localFolderService.pickFolderWithHandle();
      setFolderScan(scan);
      setFolderSiteName(scan.detectedTitle || scan.folderName);
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
      if (
        err?.name === 'SecurityError' ||
        String(err?.message || '').toLowerCase().includes('not support')
      ) {
        folderInputRef.current?.click();
      } else {
        setFolderError(err?.message || 'Could not open folder.');
      }
    } finally {
      setFolderLoading(false);
    }
  };

  const handleFallbackFolderSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    setFolderLoading(true);
    setFolderError(null);
    try {
      const scan = await localFolderService.scanFileList(fileList);
      setFolderScan(scan);
      setFolderSiteName(scan.detectedTitle || scan.folderName);
    } catch (err: any) {
      setFolderError(err?.message || 'Could not read folder.');
    } finally {
      setFolderLoading(false);
      e.target.value = '';
    }
  };

  const handleSaveLocalFolderSite = async () => {
    if (!folderScan) return;
    setFolderLoading(true);
    try {
      const slug =
        folderScan.folderName
          .toLowerCase()
          .replace(/[^a-z0-9-]/g, '-')
          .replace(/-+/g, '-')
          .replace(/^-|-$/g, '') || 'local-site';
      const siteId = `site-folder-${slug}-${Math.random().toString(36).substring(2, 6)}`;

      await localFolderService.bindFolderToSite(siteId, folderScan);

      const site: ConnectedWebsite = {
        id: siteId,
        name: folderSiteName.trim() || folderScan.folderName,
        description: '',
        theme: folderScan.detectedTheme,
        hugoVersion: folderScan.detectedHugoVersion,
        releaseVersion: 'local',
        status: 'online',
        statusCode: 200,
        latencyMs: 1,
        liveUrl: folderScan.detectedBaseUrl || '',
        storageMode: 'local_folder',
        deploymentTarget: 'local',
        localFolderName: folderScan.folderName,
        localFolderMode: folderScan.mode,
        lastDeployedAt: new Date().toISOString(),
        postCount: folderScan.postCount,
        pageCount: folderScan.pageCount,
        dataFilesCount: folderScan.dataFiles.length,
        mediaCount: folderScan.mediaItems.length,
        sslEnabled: Boolean(folderScan.detectedBaseUrl?.startsWith('https://')),
        subdomain: slug,
        createdAt: new Date().toISOString()
      };

      websiteService.addOrUpdateWebsite(site);
      message.success(`Added "${site.name}"`);
      onCreated(site, true);
    } catch (err: any) {
      setFolderError(err?.message || 'Failed to add folder.');
    } finally {
      setFolderLoading(false);
    }
  };

  const tabItems = [
    {
      key: 'github_repo',
      label: (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium">
          <GithubOutlined />
          <span>GitHub repo</span>
        </span>
      ),
      children: (
        <div className="space-y-3 pt-1">
          {repoError && (
            <Alert
              type="error"
              showIcon
              title={repoError}
              closable
              onClose={() => setRepoError(null)}
              className="text-xs"
            />
          )}

          {!hasGitHubKey ? (
            <div className="rounded-lg border border-dashed border-slate-200 dark:border-slate-700 p-5 text-center space-y-2.5">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Add a GitHub API key in Settings.
              </div>
              {onOpenCredentials && (
                <Button
                  size="small"
                  onClick={() => {
                    onClose();
                    onOpenCredentials();
                  }}
                  className="text-xs"
                >
                  Open Settings
                </Button>
              )}
            </div>
          ) : (
            <div className="space-y-2.5">
              <Input
                prefix={<SearchOutlined className="text-slate-400" />}
                placeholder="Filter repositories..."
                value={repoSearch}
                onChange={(e) => setRepoSearch(e.target.value)}
                allowClear
                className="text-xs"
              />

              {reposLoading ? (
                <div className="py-8 flex justify-center">
                  <Spin size="small" />
                </div>
              ) : filteredRepos.length === 0 ? (
                <Empty
                  image={Empty.PRESENTED_IMAGE_SIMPLE}
                  description={<span className="text-xs text-slate-400">No repositories</span>}
                />
              ) : (
                <div className="max-h-52 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-700 divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredRepos.map((repo) => {
                    const isSelected = selectedRepo?.full_name === repo.full_name;
                    return (
                      <button
                        key={repo.full_name}
                        type="button"
                        onClick={() => {
                          setSelectedRepo(repo);
                          setRepoBranch(repo.default_branch || 'main');
                          setManualRepoInput('');
                        }}
                        className={`w-full text-left px-3 py-2 flex items-center justify-between gap-2 border-none cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-blue-50 dark:bg-blue-950/40'
                            : 'bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-mono text-xs font-medium text-slate-900 dark:text-white truncate">
                            {repo.full_name}
                          </span>
                          {repo.private && (
                            <LockOutlined className="text-[10px] text-slate-400 shrink-0" />
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-[10px] font-mono text-slate-400">
                            {repo.default_branch || 'main'}
                          </span>
                          {isSelected && <CheckCircleOutlined className="text-blue-500 text-xs" />}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {selectedRepo ? (
                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-500 shrink-0">Branch</span>
                  <Input
                    size="small"
                    value={repoBranch}
                    onChange={(e) => setRepoBranch(e.target.value)}
                    placeholder="main"
                    className="font-mono text-xs max-w-[160px]"
                  />
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-2">
                  <Input
                    className="col-span-2 text-xs font-mono"
                    placeholder="owner/repository"
                    value={manualRepoInput}
                    onChange={(e) => setManualRepoInput(e.target.value)}
                  />
                  <Input
                    className="text-xs font-mono"
                    placeholder="main"
                    value={manualBranch}
                    onChange={(e) => setManualBranch(e.target.value)}
                  />
                </div>
              )}
            </div>
          )}

          {hasGitHubKey && (
            <div className="pt-3 flex items-center justify-end gap-2 border-t border-slate-100 dark:border-slate-800">
              <Button onClick={onClose} disabled={addingRepo} className="text-xs">
                Cancel
              </Button>
              <Button
                type="primary"
                onClick={handleAddGitHubRepo}
                loading={addingRepo}
                disabled={!selectedRepo && !manualRepoInput.trim()}
                className="bg-slate-900 hover:bg-slate-800 dark:bg-white dark:text-slate-900 border-none text-xs font-medium"
              >
                Add website
              </Button>
            </div>
          )}
        </div>
      )
    },
    {
      key: 'local_folder',
      label: (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium">
          <FolderOpenOutlined />
          <span>Local folder</span>
        </span>
      ),
      children: (
        <div className="space-y-3 pt-1">
          {folderError && (
            <Alert
              type="error"
              showIcon
              title={folderError}
              closable
              onClose={() => setFolderError(null)}
              className="text-xs"
            />
          )}

          <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/30 p-5 text-center space-y-2.5">
            <FolderOpenOutlined className="text-2xl text-blue-500" />
            {folderScan && (
              <div className="text-xs font-medium text-slate-800 dark:text-slate-100">
                {folderScan.folderName}
              </div>
            )}
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Button
                type="primary"
                size="small"
                icon={<FolderOpenOutlined />}
                loading={folderLoading}
                onClick={handlePickNativeFolder}
                className="bg-slate-900 hover:bg-slate-800 dark:bg-white dark:text-slate-900 border-none text-xs font-medium"
              >
                {folderScan ? 'Change folder' : 'Select folder'}
              </Button>
              {localFolderService.isDirectoryPickerSupported() && (
                <Button
                  size="small"
                  loading={folderLoading}
                  onClick={() => folderInputRef.current?.click()}
                  className="text-xs"
                >
                  Import copy
                </Button>
              )}
            </div>
          </div>

          {folderScan && (
            <div className="space-y-2">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Display name
                </label>
                <Input
                  value={folderSiteName}
                  onChange={(e) => setFolderSiteName(e.target.value)}
                  placeholder={folderScan.folderName}
                  className="text-xs"
                />
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                {folderScan.postCount} {folderScan.postCount === 1 ? 'post' : 'posts'} ·{' '}
                {folderScan.pageCount} {folderScan.pageCount === 1 ? 'page' : 'pages'} ·{' '}
                {folderScan.mediaItems.length} media · {folderScan.dataFiles.length} data
              </div>
            </div>
          )}

          <div className="pt-3 flex items-center justify-end gap-2 border-t border-slate-100 dark:border-slate-800">
            <Button onClick={onClose} disabled={folderLoading} className="text-xs">
              Cancel
            </Button>
            <Button
              type="primary"
              onClick={handleSaveLocalFolderSite}
              loading={folderLoading}
              disabled={!folderScan}
              className="bg-slate-900 hover:bg-slate-800 dark:bg-white dark:text-slate-900 border-none text-xs font-medium"
            >
              Add website
            </Button>
          </div>
        </div>
      )
    }
  ];

  return (
    <Modal
      open={open}
      onCancel={onClose}
      footer={null}
      width={480}
      title={<span className="text-base font-semibold">Add website</span>}
      className={isDark ? 'dark-modal' : ''}
      destroyOnHidden
    >
      <input
        ref={folderInputRef}
        type="file"
        className="hidden"
        multiple
        {...({ webkitdirectory: '', directory: '' } as any)}
        onChange={handleFallbackFolderSelected}
      />

      <Tabs
        activeKey={activeTab}
        onChange={(k) => setActiveTab(k as 'github_repo' | 'local_folder')}
        className="mt-1"
        items={tabItems}
      />
    </Modal>
  );
};
