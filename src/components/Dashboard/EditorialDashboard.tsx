import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  App,
  Badge,
  Button,
  Card,
  Flex,
  Form,
  Input,
  Modal,
  Popconfirm,
  Select,
  Space,
  Tabs,
  Tag,
  Typography,
  theme
} from 'antd';
import {
  BranchesOutlined,
  CloudUploadOutlined,
  MergeCellsOutlined,
  PlusOutlined,
  SyncOutlined
} from '@ant-design/icons';
import {
  HugoFile,
  HugoLayoutFile,
  LocalChangeItem,
  GitHubRepo,
  GitHubBranch,
  CommitRecord,
  BranchComparisonResult
} from '../../types';
import { GitHubService } from '../../services/github';
import { localFolderService } from '../../services/localFolderService';
import { slugifyBranchName } from '../../services/editorialWorkflowService';
import { DashboardStatsBar } from './DashboardStatsBar';
import { EditorialWorkflowBoard } from './EditorialWorkflowBoard';
import { LocalChangesPanel } from './LocalChangesPanel';
import { BranchDiffPanel } from './BranchDiffPanel';
import { CommitHistoryPanel } from './CommitHistoryPanel';

const { Title, Text } = Typography;

interface EditorialDashboardProps {
  siteId?: string;
  files: HugoFile[];
  mediaCount?: number;
  dataCount?: number;
  layoutFiles?: HugoLayoutFile[];
  missingDataSchemas?: number;
  localChanges?: LocalChangeItem[];
  defaultBranch?: string;
  productionBranch?: string;
  repo?: GitHubRepo;
  branches: GitHubBranch[];
  currentBranch: string;
  githubService: GitHubService;
  authorName?: string;
  onSelectFile: (file: HugoFile) => void;
  onSwitchBranch: (branchName: string) => Promise<void> | void;
  onCreateBranch: (branchName: string, baseBranch: string) => Promise<void>;
  onDeleteBranch?: (branchName: string) => Promise<void>;
  onMergeToMain?: (
    headBranch: string,
    baseBranch: string,
    deleteAfterMerge?: boolean
  ) => Promise<void>;
  onPublishDraftFile?: (file: HugoFile) => Promise<void>;
  onCommitLocalChanges?: (
    paths: string[],
    message: string,
    targetBranch: string,
    isNewBranch: boolean
  ) => Promise<void>;
  onDiscardLocalChanges?: (paths: string[]) => Promise<void>;
  onNavigateView: (view: string) => void;
  onRefresh?: () => Promise<void> | void;
  commitVersion?: number;
  storageMode?: 'local' | 'local_folder' | 'github';
}

export const EditorialDashboard: React.FC<EditorialDashboardProps> = ({
  siteId,
  files,
  mediaCount = 0,
  dataCount = 0,
  layoutFiles = [],
  missingDataSchemas = 0,
  localChanges = [],
  defaultBranch: propDefaultBranch,
  productionBranch,
  repo,
  branches: propBranches,
  currentBranch,
  githubService,
  authorName = 'Author',
  onSelectFile,
  onSwitchBranch,
  onCreateBranch,
  onDeleteBranch,
  onMergeToMain,
  onPublishDraftFile,
  onCommitLocalChanges,
  onDiscardLocalChanges,
  onNavigateView,
  onRefresh,
  commitVersion = 0,
  storageMode = 'local'
}) => {
  const { message } = App.useApp();
  const { token } = theme.useToken();

  const isGitHub = storageMode === 'github' && Boolean(repo);
  const owner = repo?.owner?.login || '';
  const repoName = repo?.name || '';

  const [activeTab, setActiveTab] = useState<'workflow' | 'changes' | 'history'>('workflow');
  const [branches, setBranches] = useState<GitHubBranch[]>(propBranches);
  const [compareBaseBranch, setCompareBaseBranch] = useState('');
  const [comparison, setComparison] = useState<BranchComparisonResult | null>(null);
  const [loadingCompare, setLoadingCompare] = useState(false);

  const [discarding, setDiscarding] = useState(false);
  const [merging, setMerging] = useState(false);

  const [commits, setCommits] = useState<CommitRecord[]>([]);
  const [loadingCommits, setLoadingCommits] = useState(false);
  const [activeCommitSha, setActiveCommitSha] = useState('');
  const [activeCommitDetails, setActiveCommitDetails] = useState<CommitRecord | null>(null);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [selectedFilePaths, setSelectedFilePaths] = useState<string[]>([]);
  const [expandedFiles, setExpandedFiles] = useState<Record<string, boolean>>({});
  const [reverting, setReverting] = useState(false);

  const [newBranchOpen, setNewBranchOpen] = useState(false);
  const [newBranchName, setNewBranchName] = useState('');
  const [newBranchBase, setNewBranchBase] = useState('');
  const [creatingBranch, setCreatingBranch] = useState(false);

  const [commitOpen, setCommitOpen] = useState(false);
  const [commitMessage, setCommitMessage] = useState('');
  const [commitTargetBranch, setCommitTargetBranch] = useState(currentBranch);
  const [commitNewBranch, setCommitNewBranch] = useState(false);
  const [commitNewBranchName, setCommitNewBranchName] = useState('');
  const [committing, setCommitting] = useState(false);

  const resolvedDefaultBranch = useMemo(
    () =>
      propDefaultBranch ||
      repo?.default_branch ||
      branches.find((b) => b.isDefault)?.name ||
      branches.find((b) => b.name === 'main')?.name ||
      branches.find((b) => b.name === 'master')?.name ||
      branches[0]?.name ||
      'main',
    [propDefaultBranch, repo?.default_branch, branches]
  );

  const effectiveProdBranch = useMemo(
    () => (productionBranch || resolvedDefaultBranch || 'main').trim(),
    [productionBranch, resolvedDefaultBranch]
  );
  const isOnProduction = currentBranch === effectiveProdBranch;

  const canMergeToMain =
    isGitHub && Boolean(onMergeToMain) && Boolean(effectiveProdBranch) && !isOnProduction;

  const branchOptions = useMemo(() => {
    const names = new Set(branches.map((b) => b.name));
    if (currentBranch) names.add(currentBranch);
    return Array.from(names).map((name) => ({ label: name, value: name }));
  }, [branches, currentBranch]);

  const stagedPaths = useMemo(() => localChanges.map((c) => c.path), [localChanges]);

  const workflowCount = isGitHub
    ? branches.filter((b) => b.name !== effectiveProdBranch).length
    : files.filter((f) => f.frontmatter?.draft === true).length;

  useEffect(() => setBranches(propBranches), [propBranches]);
  useEffect(() => setCommitTargetBranch(currentBranch), [currentBranch]);

  useEffect(() => {
    if (isOnProduction) {
      setCompareBaseBranch('');
      return;
    }
    if (effectiveProdBranch && effectiveProdBranch !== currentBranch) {
      setCompareBaseBranch(effectiveProdBranch);
      return;
    }
    const other = branches.find((b) => b.name !== currentBranch);
    setCompareBaseBranch(other?.name || '');
  }, [currentBranch, effectiveProdBranch, isOnProduction, branches]);

  const loadCommitDetails = useCallback(
    async (sha: string, listFallback?: CommitRecord[]) => {
      if (!sha) {
        setActiveCommitDetails(null);
        setSelectedFilePaths([]);
        return;
      }
      if (!isGitHub) {
        const found = (listFallback || commits).find((c) => c.sha === sha) || null;
        setActiveCommitDetails(found);
        const paths = found?.filesChanged || [];
        setSelectedFilePaths(paths);
        setExpandedFiles(Object.fromEntries(paths.map((p) => [p, true])));
        return;
      }
      setLoadingDetails(true);
      try {
        const details = await githubService.getCommitDetails(owner, repoName, sha);
        setActiveCommitDetails(details);
        const fileList = details.detailedFiles?.map((f) => f.filename) || details.filesChanged || [];
        setSelectedFilePaths(fileList);
        setExpandedFiles(Object.fromEntries(fileList.map((p, idx) => [p, idx < 2])));
      } catch (e: any) {
        message.error(`Could not load commit details: ${e.message || 'Unknown error'}`);
      } finally {
        setLoadingDetails(false);
      }
    },
    [isGitHub, githubService, owner, repoName, commits, message]
  );

  const loadCommits = useCallback(async () => {
    setLoadingCommits(true);
    try {
      let list: CommitRecord[] = [];
      if (isGitHub) {
        list = await githubService.getCommitsForBranch(owner, repoName, currentBranch);
      } else if (siteId) {
        list = localFolderService.getCommitHistory(siteId);
      }
      setCommits(list);
      if (list.length === 0) {
        setActiveCommitSha('');
        setActiveCommitDetails(null);
        setSelectedFilePaths([]);
        return;
      }
      setActiveCommitSha(list[0].sha);
      await loadCommitDetails(list[0].sha, list);
    } catch (e: any) {
      message.error(`Failed to load commits: ${e.message || 'Unknown error'}`);
    } finally {
      setLoadingCommits(false);
    }
  }, [isGitHub, githubService, owner, repoName, currentBranch, siteId, message]);

  const loadComparison = useCallback(async () => {
    if (!isGitHub || isOnProduction || !compareBaseBranch || compareBaseBranch === currentBranch) {
      setComparison(null);
      return;
    }
    setLoadingCompare(true);
    try {
      const res = await githubService.compareBranches(owner, repoName, compareBaseBranch, currentBranch);
      setComparison(res);
    } catch {
      setComparison(null);
    } finally {
      setLoadingCompare(false);
    }
  }, [isGitHub, isOnProduction, compareBaseBranch, currentBranch, githubService, owner, repoName]);

  useEffect(() => {
    loadCommits();
  }, [currentBranch, owner, repoName, storageMode, siteId, commitVersion]);

  useEffect(() => {
    loadComparison();
  }, [compareBaseBranch, currentBranch, owner, repoName, isGitHub, isOnProduction, commitVersion]);

  const handleRefreshAll = async () => {
    if (isGitHub) {
      const bList = await githubService.getBranches(owner, repoName).catch(() => null);
      if (bList) setBranches(bList);
    }
    await Promise.all([loadCommits(), loadComparison(), Promise.resolve(onRefresh?.())]);
  };

  const openNewBranchModal = () => {
    setNewBranchBase(effectiveProdBranch);
    setNewBranchName('cms/');
    setNewBranchOpen(true);
  };

  const handleCreateNewBranch = async () => {
    const clean = slugifyBranchName(newBranchName);
    if (!clean) return message.warning('Enter a branch name');
    setCreatingBranch(true);
    try {
      await onCreateBranch(clean, newBranchBase || effectiveProdBranch);
      setNewBranchOpen(false);
      setNewBranchName('');
    } catch (e: any) {
      message.error(`Failed to create branch: ${e.message || 'Unknown error'}`);
    } finally {
      setCreatingBranch(false);
    }
  };

  const handleMerge = async () => {
    if (!onMergeToMain) return;
    setMerging(true);
    try {
      await onMergeToMain(currentBranch, effectiveProdBranch, true);
    } catch (e: any) {
      message.error(`Merge failed: ${e.message || 'Unknown error'}`);
    } finally {
      setMerging(false);
    }
  };

  const handleDiscardPaths = async (paths: string[]) => {
    if (!onDiscardLocalChanges || paths.length === 0) return;
    setDiscarding(true);
    try {
      await onDiscardLocalChanges(paths);
      message.success(`Undid ${paths.length} staged change(s)`);
    } catch (e: any) {
      message.error(`Undo failed: ${e.message || 'Unknown error'}`);
    } finally {
      setDiscarding(false);
    }
  };

  const handleRevertFiles = async (paths: string[]) => {
    if (!activeCommitSha || paths.length === 0) return;
    if (!isGitHub) return message.info('File revert is available on GitHub repositories.');
    setReverting(true);
    try {
      const res = await githubService.revertCommitFiles(owner, repoName, activeCommitSha, paths, currentBranch);
      if (!res.success) {
        message.warning('No files could be reverted (commit may be initial commit).');
        return;
      }
      message.success(`Reverted ${res.revertedFiles.length} file(s)`);
      await handleRefreshAll();
    } catch (e: any) {
      message.error(`Revert failed: ${e.message || 'Unknown error'}`);
    } finally {
      setReverting(false);
    }
  };

  const handleRevertEntireCommit = async () => {
    if (!activeCommitSha) return;
    if (!isGitHub) return message.info('Commit revert is available on GitHub repositories.');
    setReverting(true);
    try {
      const res = await githubService.revertEntireCommit(owner, repoName, activeCommitSha, currentBranch);
      if (!res.success) {
        message.warning('Could not revert commit.');
        return;
      }
      message.success(`Reverted commit ${activeCommitSha.slice(0, 7)}`);
      await handleRefreshAll();
    } catch (e: any) {
      message.error(`Revert failed: ${e.message || 'Unknown error'}`);
    } finally {
      setReverting(false);
    }
  };

  const handleExecuteCommit = async () => {
    const msg = commitMessage.trim();
    if (!msg) return message.warning('Enter a commit message');
    const target = commitNewBranch ? slugifyBranchName(commitNewBranchName) : commitTargetBranch;
    if (!target) return message.warning('Enter a target branch name');
    if (stagedPaths.length === 0) return message.warning('No staged changes to commit');

    setCommitting(true);
    try {
      if (onCommitLocalChanges) {
        await onCommitLocalChanges(stagedPaths, msg, target, commitNewBranch);
      } else if (storageMode === 'local_folder' && siteId) {
        localFolderService.recordCommit(siteId, msg, authorName, stagedPaths);
        message.success('Recorded commit locally');
      } else {
        message.info('Changes are already saved locally.');
      }
      setCommitOpen(false);
      setCommitMessage('');
      setCommitNewBranch(false);
      setCommitNewBranchName('');
      await Promise.all([loadCommits(), loadComparison()]);
    } catch (e: any) {
      message.error(`Commit failed: ${e.message || 'Unknown error'}`);
    } finally {
      setCommitting(false);
    }
  };

  const openFileInEditor = (filePath: string) => {
    const match = files.find((f) => f.path === filePath);
    if (match) return onSelectFile(match);
    if (filePath.startsWith('layouts/') || filePath.startsWith('archetypes/')) {
      return onNavigateView('schemas');
    }
    if (filePath.startsWith('data/')) return onNavigateView('data');
    if (/(hugo|config)\.(toml|ya?ml|json)$/i.test(filePath)) return onNavigateView('config');
    message.info('File is not openable in the markdown editor.');
  };

  const openCommitModal = () => {
    setCommitTargetBranch(currentBranch);
    setCommitNewBranch(false);
    setCommitOpen(true);
  };

  return (
    <Flex vertical gap={16}>
      <Card size="small">
        <Flex justify="space-between" align="center" gap={12} wrap>
          <div>
            <Title level={4} style={{ margin: 0 }}>
              Editorial Dashboard
            </Title>
            <Space size={8} wrap style={{ marginTop: 2 }}>
              <Text type="secondary" style={{ fontSize: 12 }}>
                <BranchesOutlined style={{ marginRight: 4 }} />
                {currentBranch}
              </Text>
              {isOnProduction ? (
                <Tag variant="filled" color="green" style={{ margin: 0, fontSize: 11 }}>
                  Production
                </Tag>
              ) : (
                <Tag variant="filled" color="blue" style={{ margin: 0, fontSize: 11 }}>
                  Draft branch
                </Tag>
              )}
              {isGitHub && !isOnProduction && branchOptions.length > 1 && (
                <Space size={4}>
                  <Text type="secondary" style={{ fontSize: 12 }}>
                    · Base
                  </Text>
                  <Select
                    size="small"
                    allowClear
                    placeholder="Base branch"
                    value={compareBaseBranch || undefined}
                    onChange={(val) => setCompareBaseBranch(val || '')}
                    options={branchOptions.filter((b) => b.value !== currentBranch)}
                    style={{ minWidth: 120 }}
                  />
                </Space>
              )}
            </Space>
          </div>

          <Space size="small" wrap>
            {isGitHub && (
              <Button size="small" icon={<PlusOutlined />} onClick={openNewBranchModal}>
                New draft
              </Button>
            )}
            {canMergeToMain && (
              <Popconfirm
                title={`Publish "${currentBranch}" into "${effectiveProdBranch}"?`}
                okText="Publish"
                onConfirm={handleMerge}
              >
                <Button size="small" icon={<MergeCellsOutlined />} loading={merging}>
                  Publish to {effectiveProdBranch}
                </Button>
              </Popconfirm>
            )}
            <Button
              size="small"
              icon={<SyncOutlined spin={loadingCommits || loadingCompare} />}
              onClick={handleRefreshAll}
              aria-label="Refresh"
            />
            <Button
              type="primary"
              size="small"
              icon={<CloudUploadOutlined />}
              disabled={stagedPaths.length === 0}
              onClick={openCommitModal}
            >
              {stagedPaths.length > 0 ? `Commit (${stagedPaths.length})` : 'Commit'}
            </Button>
          </Space>
        </Flex>
      </Card>

      <DashboardStatsBar
        files={files}
        mediaCount={mediaCount}
        dataCount={dataCount}
        layoutFiles={layoutFiles}
        missingDataSchemas={missingDataSchemas}
        onNavigateView={onNavigateView}
      />

      <Tabs
        activeKey={activeTab}
        onChange={(k) => setActiveTab(k as 'workflow' | 'changes' | 'history')}
        items={[
          {
            key: 'workflow',
            label: (
              <Space size={6}>
                <span>Workflow</span>
                {workflowCount > 0 && (
                  <Badge count={workflowCount} size="small" color={token.colorPrimary} />
                )}
              </Space>
            ),
            children: (
              <EditorialWorkflowBoard
                siteId={siteId}
                isGitHub={isGitHub}
                owner={owner}
                repoName={repoName}
                githubService={githubService}
                branches={branches}
                currentBranch={currentBranch}
                productionBranch={effectiveProdBranch}
                files={files}
                commitVersion={commitVersion}
                onSwitchBranch={onSwitchBranch}
                onOpenNewBranch={openNewBranchModal}
                onMergeToMain={onMergeToMain}
                onDeleteBranch={onDeleteBranch}
                onSelectFile={onSelectFile}
                onPublishDraftFile={onPublishDraftFile}
              />
            )
          },
          {
            key: 'changes',
            label: (
              <Space size={6}>
                <span>Changes</span>
                {stagedPaths.length > 0 && (
                  <Badge count={stagedPaths.length} size="small" color={token.colorWarning} />
                )}
              </Space>
            ),
            children: (
              <Flex vertical gap={16}>
                <LocalChangesPanel
                  localChanges={localChanges}
                  onOpenCommitModal={openCommitModal}
                  onDiscardPaths={onDiscardLocalChanges ? handleDiscardPaths : undefined}
                  onOpenFile={openFileInEditor}
                  discarding={discarding}
                />
                {isGitHub && !isOnProduction && compareBaseBranch && compareBaseBranch !== currentBranch && (
                  <BranchDiffPanel
                    currentBranch={currentBranch}
                    baseBranch={compareBaseBranch}
                    comparison={comparison}
                    loading={loadingCompare}
                  />
                )}
              </Flex>
            )
          },
          {
            key: 'history',
            label: 'History',
            children: (
              <CommitHistoryPanel
                currentBranch={currentBranch}
                isGitHub={isGitHub}
                commits={commits}
                loadingCommits={loadingCommits}
                activeCommitSha={activeCommitSha}
                activeCommitDetails={activeCommitDetails}
                loadingDetails={loadingDetails}
                selectedFilePaths={selectedFilePaths}
                expandedFiles={expandedFiles}
                reverting={reverting}
                onSelectCommit={(sha) => {
                  setActiveCommitSha(sha);
                  loadCommitDetails(sha);
                }}
                onSelectedFilePathsChange={setSelectedFilePaths}
                onToggleFileExpand={(filename) =>
                  setExpandedFiles((prev) => ({ ...prev, [filename]: !prev[filename] }))
                }
                onRevertCommit={handleRevertEntireCommit}
                onRevertFiles={handleRevertFiles}
                onOpenFile={openFileInEditor}
              />
            )
          }
        ]}
      />

      <Modal
        title="New draft branch"
        open={newBranchOpen}
        onCancel={() => {
          setNewBranchOpen(false);
          setNewBranchName('');
        }}
        onOk={handleCreateNewBranch}
        confirmLoading={creatingBranch}
        okText="Create & switch"
        width={440}
        destroyOnHidden
      >
        <Form layout="vertical" style={{ paddingTop: 8 }}>
          <Form.Item label="Base branch">
            <Select
              value={newBranchBase || effectiveProdBranch}
              onChange={setNewBranchBase}
              options={branchOptions}
            />
          </Form.Item>
          <Form.Item label="Branch name">
            <Input
              autoFocus
              value={newBranchName}
              onChange={(e) => setNewBranchName(e.target.value)}
              onPressEnter={handleCreateNewBranch}
              placeholder="cms/new-article"
              className="font-mono"
            />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title="Commit changes"
        open={commitOpen}
        onCancel={() => setCommitOpen(false)}
        onOk={handleExecuteCommit}
        confirmLoading={committing}
        okText="Commit"
        width={540}
        destroyOnHidden
      >
        <Form layout="vertical" style={{ paddingTop: 8 }}>
          {isGitHub && (
            <Form.Item
              label={
                <Flex justify="space-between" align="center" style={{ width: '100%' }}>
                  <span>Target branch</span>
                  <Button
                    type="link"
                    size="small"
                    style={{ padding: 0, height: 'auto' }}
                    onClick={() => setCommitNewBranch((v) => !v)}
                  >
                    {commitNewBranch ? 'Use existing branch' : 'Create draft branch'}
                  </Button>
                </Flex>
              }
            >
              {commitNewBranch ? (
                <Input
                  value={commitNewBranchName}
                  onChange={(e) => setCommitNewBranchName(e.target.value)}
                  placeholder="cms/update"
                  className="font-mono"
                />
              ) : (
                <Select
                  value={commitTargetBranch}
                  onChange={setCommitTargetBranch}
                  options={branchOptions}
                  style={{ width: '100%' }}
                />
              )}
            </Form.Item>
          )}

          <Form.Item label="Message">
            <Input.TextArea
              rows={2}
              value={commitMessage}
              onChange={(e) => setCommitMessage(e.target.value)}
              placeholder="Update content"
            />
          </Form.Item>

          <Form.Item label={`Staged files (${localChanges.length})`}>
            <div
              style={{
                maxHeight: 200,
                overflowY: 'auto',
                border: `1px solid ${token.colorBorderSecondary}`,
                borderRadius: token.borderRadiusSM,
                padding: 8
              }}
            >
              {localChanges.map((change) => (
                <Flex
                  key={change.path}
                  justify="space-between"
                  align="center"
                  gap={8}
                  style={{ padding: '4px 0' }}
                >
                  <Text code style={{ fontSize: 12 }}>
                    {change.path}
                  </Text>
                  <Tag
                    color={
                      change.status === 'added'
                        ? 'success'
                        : change.status === 'deleted'
                        ? 'error'
                        : 'warning'
                    }
                    variant="filled"
                    style={{ margin: 0, fontSize: 10 }}
                  >
                    {change.status}
                  </Tag>
                </Flex>
              ))}
              {localChanges.length === 0 && (
                <Text type="secondary" style={{ display: 'block', textAlign: 'center', padding: 12 }}>
                  No staged changes
                </Text>
              )}
            </div>
          </Form.Item>
        </Form>
      </Modal>
    </Flex>
  );
};
