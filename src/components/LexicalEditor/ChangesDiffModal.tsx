import React, { useState, useEffect } from 'react';
import {
  App,
  Modal,
  Tabs,
  Button,
  Tag,
  Space,
  Popconfirm,
  Spin,
  Empty,
  Input,
  theme
} from 'antd';
import {
  DiffOutlined,
  HistoryOutlined,
  UndoOutlined,
  CheckCircleOutlined,
  CloudUploadOutlined,
  BranchesOutlined,
  UserOutlined,
  CloseOutlined,
  LinkOutlined
} from '@ant-design/icons';
import { HugoFile, CommitRecord } from '../../types';
import { GitHubService } from '../../services/github';
import { useUserSettings } from '../../context/UserSettingsContext';

interface ChangesDiffModalProps {
  open: boolean;
  onClose: () => void;
  file: HugoFile;
  currentRaw: string;
  initialRaw: string;
  branch: string;
  githubService: GitHubService;
  owner?: string;
  repo?: string;
  onDiscardLocalChanges: () => void;
  onRestoreCommitVersion: (restoredRaw: string, commitSha: string) => void;
  commitMessage?: string;
  onCommitMessageChange?: (msg: string) => void;
  onCommit?: () => Promise<void>;
  isSaving?: boolean;
  variant?: 'modal' | 'panel';
}

interface LineDiff {
  type: 'add' | 'del' | 'eq';
  text: string;
  oldLine?: number;
  newLine?: number;
}

function computeLineDiff(oldText: string, newText: string): LineDiff[] {
  const oldLines = oldText.split('\n');
  const newLines = newText.split('\n');
  const diffs: LineDiff[] = [];

  let oldIdx = 0;
  let newIdx = 0;

  while (oldIdx < oldLines.length || newIdx < newLines.length) {
    if (oldIdx < oldLines.length && newIdx < newLines.length) {
      if (oldLines[oldIdx] === newLines[newIdx]) {
        diffs.push({
          type: 'eq',
          text: oldLines[oldIdx],
          oldLine: oldIdx + 1,
          newLine: newIdx + 1
        });
        oldIdx++;
        newIdx++;
      } else {
        const nextMatchInNew = newLines.indexOf(oldLines[oldIdx], newIdx);
        const nextMatchInOld = oldLines.indexOf(newLines[newIdx], oldIdx);

        if (nextMatchInNew !== -1 && (nextMatchInOld === -1 || nextMatchInNew - newIdx <= nextMatchInOld - oldIdx)) {
          while (newIdx < nextMatchInNew) {
            diffs.push({
              type: 'add',
              text: newLines[newIdx],
              newLine: newIdx + 1
            });
            newIdx++;
          }
        } else if (nextMatchInOld !== -1) {
          while (oldIdx < nextMatchInOld) {
            diffs.push({
              type: 'del',
              text: oldLines[oldIdx],
              oldLine: oldIdx + 1
            });
            oldIdx++;
          }
        } else {
          diffs.push({
            type: 'del',
            text: oldLines[oldIdx],
            oldLine: oldIdx + 1
          });
          diffs.push({
            type: 'add',
            text: newLines[newIdx],
            newLine: newIdx + 1
          });
          oldIdx++;
          newIdx++;
        }
      }
    } else if (newIdx < newLines.length) {
      diffs.push({
        type: 'add',
        text: newLines[newIdx],
        newLine: newIdx + 1
      });
      newIdx++;
    } else if (oldIdx < oldLines.length) {
      diffs.push({
        type: 'del',
        text: oldLines[oldIdx],
        oldLine: oldIdx + 1
      });
      oldIdx++;
    }
  }

  return diffs;
}

export const ChangesDiffModal: React.FC<ChangesDiffModalProps> = ({
  open,
  onClose,
  file,
  currentRaw,
  initialRaw,
  branch,
  githubService,
  owner = 'hugo-publisher',
  repo = 'my-hugo-site',
  onDiscardLocalChanges,
  onRestoreCommitVersion,
  commitMessage = '',
  onCommitMessageChange,
  onCommit,
  isSaving = false,
  variant = 'modal'
}) => {
  const { isDark } = useUserSettings();
  const { message } = App.useApp();
  const { token } = theme.useToken();
  const [activeTab, setActiveTab] = useState<'local' | 'github' | 'branch'>('local');
  const [commits, setCommits] = useState<CommitRecord[]>([]);
  const [selectedCommit, setSelectedCommit] = useState<CommitRecord | null>(null);
  const [loadingCommits, setLoadingCommits] = useState<boolean>(false);
  const [isRestoring, setIsRestoring] = useState<boolean>(false);

  const isLocallyModified = currentRaw !== initialRaw;
  const lineDiffs = computeLineDiff(initialRaw, currentRaw);

  const additionsCount = lineDiffs.filter((d) => d.type === 'add').length;
  const deletionsCount = lineDiffs.filter((d) => d.type === 'del').length;

  const branchPreviewUrl = `https://github.com/${owner}/${repo}/tree/${encodeURIComponent(branch)}`;

  useEffect(() => {
    if (open && activeTab === 'github') {
      loadCommits();
    }
  }, [open, activeTab, file.path, branch]);

  const loadCommits = async () => {
    setLoadingCommits(true);
    try {
      const records = await githubService.getCommitsForFile(owner, repo, file.path, branch);
      setCommits(records);
      if (records.length > 0 && !selectedCommit) {
        setSelectedCommit(records[0]);
      }
    } catch (e: any) {
      message.error(`Failed to load commit history: ${e.message}`);
    } finally {
      setLoadingCommits(false);
    }
  };

  const handleRevertCommit = async (commitSha: string) => {
    setIsRestoring(true);
    try {
      const res = await githubService.revertCommitToFile(owner, repo, commitSha, file.path, branch);
      message.success(`Reverted file to commit ${commitSha.slice(0, 7)}`);
      onRestoreCommitVersion(res.restoredContent, commitSha);
      if (variant === 'modal') onClose();
    } catch (e: any) {
      message.error(`Failed to revert commit: ${e.message}`);
    } finally {
      setIsRestoring(false);
    }
  };

  const tabItems = [
    {
      key: 'local',
      label: (
        <span className="flex items-center gap-1.5 text-xs">
          <DiffOutlined />
          <span>Changes</span>
          {isLocallyModified ? (
            <Tag variant="filled" color="orange" className="m-0 text-[10px]">
              +{additionsCount}/-{deletionsCount}
            </Tag>
          ) : (
            <Tag variant="filled" className="m-0 text-[10px]">Clean</Tag>
          )}
        </span>
      ),
      children: (
        <div className="space-y-3 py-1">
          {/* Local Change Summary & Discard */}
          <div
            className="p-3 rounded-lg space-y-2"
            style={{
              backgroundColor: token.colorFillAlter,
              border: `1px solid ${token.colorBorderSecondary}`
            }}
          >
            {isLocallyModified ? (
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <Tag variant="filled" color="orange" className="m-0 text-[11px] font-medium">
                    Unstaged
                  </Tag>
                  <span className="text-[11px] font-mono text-emerald-600">+{additionsCount}</span>
                  <span className="text-[11px] font-mono text-rose-600">-{deletionsCount}</span>
                </div>
                <Popconfirm
                  title="Discard unstaged changes?"
                  description="This reverts the editor and frontmatter back to the loaded version."
                  onConfirm={() => {
                    onDiscardLocalChanges();
                    message.info('Discarded local edits. Reverted to baseline.');
                  }}
                  okText="Discard"
                  cancelText="Cancel"
                  okButtonProps={{ danger: true }}
                >
                  <Button danger size="small" icon={<UndoOutlined />}>
                    Discard changes
                  </Button>
                </Popconfirm>
              </div>
            ) : (
              <div className="flex items-center gap-2 text-xs">
                <CheckCircleOutlined style={{ color: token.colorSuccess, fontSize: 14 }} />
                <span>
                  Working copy matches <code>{branch}</code>.
                </span>
              </div>
            )}
          </div>

          {/* Commit Message Box */}
          {onCommit && onCommitMessageChange && (
            <div
              className={`p-3 rounded-lg border space-y-2 ${
                isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
              }`}
            >
              <label
                className={`block text-xs font-medium ${
                  isDark ? 'text-slate-300' : 'text-slate-700'
                }`}
              >
                Commit message
              </label>
              <Input.TextArea
                rows={2}
                value={commitMessage}
                onChange={(e) => onCommitMessageChange(e.target.value)}
                placeholder={`Update ${file.name}`}
                className="text-xs"
              />
              <Button
                type="primary"
                block
                size="small"
                icon={<CloudUploadOutlined />}
                loading={isSaving}
                disabled={!commitMessage.trim()}
                onClick={onCommit}
              >
                Commit to {branch}
              </Button>
            </div>
          )}

          {/* Diff Viewer */}
          {isLocallyModified ? (
            <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden font-mono text-[11px] max-h-[380px] overflow-y-auto">
              <div
                className={`px-3 py-1.5 text-[10px] font-semibold border-b flex justify-between ${
                  isDark
                    ? 'bg-slate-800 text-slate-400 border-slate-700'
                    : 'bg-slate-100 text-slate-500 border-slate-200'
                }`}
              >
                <span>Diff</span>
                <span className="truncate ml-2">{file.name}</span>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-900">
                {lineDiffs.map((diff, index) => {
                  let bgClass = isDark ? 'bg-transparent text-slate-300' : 'bg-white text-slate-700';
                  let symbol = ' ';
                  let symbolColor = 'text-slate-400';

                  if (diff.type === 'add') {
                    bgClass = isDark ? 'bg-emerald-950/40 text-emerald-300' : 'bg-emerald-50 text-emerald-900';
                    symbol = '+';
                    symbolColor = 'text-emerald-600 font-bold';
                  } else if (diff.type === 'del') {
                    bgClass = isDark ? 'bg-rose-950/40 text-rose-300' : 'bg-rose-50 text-rose-900';
                    symbol = '-';
                    symbolColor = 'text-rose-600 font-bold';
                  }

                  return (
                    <div key={index} className={`flex items-start px-2 py-0.5 leading-5 font-mono ${bgClass}`}>
                      <span className="w-6 text-slate-400 select-none text-[10px] text-right pr-1.5 shrink-0">
                        {diff.oldLine || ''}
                      </span>
                      <span className="w-6 text-slate-400 select-none text-[10px] text-right pr-1.5 shrink-0">
                        {diff.newLine || ''}
                      </span>
                      <span className={`w-3 select-none shrink-0 ${symbolColor}`}>{symbol}</span>
                      <span className="flex-1 whitespace-pre-wrap break-all">{diff.text || ' '}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <Empty description="No local modifications yet." className="py-8" />
          )}
        </div>
      )
    },
    {
      key: 'github',
      label: (
        <span className="flex items-center gap-1.5 text-xs">
          <HistoryOutlined />
          <span>History</span>
        </span>
      ),
      children: (
        <div className="space-y-3 py-1">
          <div className="text-xs text-slate-500 flex items-center justify-between gap-2">
            <span className="truncate">
              Commits on <strong>{branch}</strong>
            </span>
            <Button size="small" icon={<HistoryOutlined />} onClick={loadCommits} loading={loadingCommits}>
              Refresh
            </Button>
          </div>

          {loadingCommits ? (
            <div className="flex justify-center py-10">
              <Spin description="Loading history..." />
            </div>
          ) : commits.length === 0 ? (
            <Empty description="No commit records found for this file." className="py-8" />
          ) : (
            <div className="space-y-3">
              <div
                className={`border rounded-lg overflow-hidden max-h-[220px] overflow-y-auto divide-y ${
                  isDark
                    ? 'border-slate-800 divide-slate-800'
                    : 'border-slate-200 divide-slate-100'
                }`}
              >
                {commits.map((c) => {
                  const isSelected = selectedCommit?.sha === c.sha;
                  return (
                    <div
                      key={c.sha}
                      onClick={() => setSelectedCommit(c)}
                      className={`p-2.5 cursor-pointer transition-colors text-xs ${
                        isSelected
                          ? isDark
                            ? 'bg-blue-950/60 border-l-4 border-blue-500'
                            : 'bg-blue-50/80 border-l-4 border-blue-600'
                          : isDark
                          ? 'hover:bg-slate-900'
                          : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-0.5">
                        <span className="font-mono text-blue-600 font-semibold">{c.sha.slice(0, 7)}</span>
                        <span className="text-[10px] text-slate-400">
                          {new Date(c.date).toLocaleDateString()}
                        </span>
                      </div>
                      <p className="font-medium line-clamp-2 mb-0.5 m-0">{c.message}</p>
                      <div className="flex items-center gap-1 text-[11px] text-slate-500">
                        <UserOutlined />
                        <span>{c.author}</span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {selectedCommit && (
                <div
                  className={`border rounded-lg p-3 space-y-2.5 ${
                    isDark ? 'border-slate-800 bg-slate-900' : 'border-slate-200 bg-slate-50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-blue-600">
                          {selectedCommit.sha.slice(0, 7)}
                        </span>
                        <Tag variant="filled" color="blue" className="m-0 text-[10px]">
                          {branch}
                        </Tag>
                      </div>
                      <div className="text-xs font-medium mt-1">{selectedCommit.message}</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        {selectedCommit.author} · {new Date(selectedCommit.date).toLocaleString()}
                      </div>
                    </div>
                  </div>

                  <Popconfirm
                    title="Revert to this commit?"
                    description={`Restore ${file.name} to commit ${selectedCommit.sha.slice(0, 7)} on ${branch}.`}
                    onConfirm={() => handleRevertCommit(selectedCommit.sha)}
                    okText="Revert"
                    cancelText="Cancel"
                    okButtonProps={{ type: 'primary', danger: true }}
                  >
                    <Button
                      type="primary"
                      danger
                      size="small"
                      block
                      icon={<UndoOutlined />}
                      loading={isRestoring}
                    >
                      Revert file to this commit
                    </Button>
                  </Popconfirm>

                  {selectedCommit.patch && (
                    <pre className="bg-slate-950 text-slate-200 p-2.5 rounded text-[11px] font-mono overflow-x-auto max-h-48 m-0 leading-relaxed">
                      {selectedCommit.patch}
                    </pre>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )
    },
    {
      key: 'branch',
      label: (
        <span className="flex items-center gap-1.5 text-xs">
          <BranchesOutlined />
          <span>Branch Preview</span>
        </span>
      ),
      children: (
        <div className="space-y-3 py-1">
          <div
            className={`p-3 rounded-lg border space-y-2 text-xs ${
              isDark ? 'bg-slate-900 border-slate-800' : 'bg-slate-50 border-slate-200'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500">Branch</span>
              <Tag variant="filled" color="blue" icon={<BranchesOutlined />} className="m-0 font-mono text-[11px]">
                {branch}
              </Tag>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500">File</span>
              <span className="font-mono text-[11px] truncate max-w-[200px]">{file.path}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500">Status</span>
              {isLocallyModified ? (
                <Tag variant="filled" color="orange" className="m-0 text-[10px]">
                  Uncommitted edits
                </Tag>
              ) : (
                <Tag variant="filled" color="success" className="m-0 text-[10px]">
                  Synced
                </Tag>
              )}
            </div>
          </div>

          <div
            className={`p-3 rounded-lg border space-y-2 text-xs ${
              isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
            }`}
          >
            <div className="text-[11px] font-medium text-slate-500">Repository branch URL</div>
            <div
              className={`font-mono text-[11px] p-2 rounded break-all ${
                isDark ? 'bg-slate-950 text-slate-300' : 'bg-slate-50 text-slate-700'
              }`}
            >
              {branchPreviewUrl}
            </div>
            <Space className="w-full" orientation="vertical" size="small">
              <Button
                block
                size="small"
                icon={<LinkOutlined />}
                href={branchPreviewUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                Open Branch on GitHub
              </Button>
            </Space>
          </div>
        </div>
      )
    }
  ];

  if (variant === 'panel') {
    if (!open) return null;
    return (
      <div className="flex flex-col h-full">
        <div
          className={`flex items-center justify-between px-4 py-3 border-b shrink-0 ${
            isDark ? 'border-slate-800 bg-slate-900' : 'border-slate-200 bg-slate-50'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <DiffOutlined className={isLocallyModified ? 'text-amber-500' : 'text-blue-600'} />
            <span className="font-semibold text-sm truncate">Changes & Branch</span>
            <Tag variant="filled" color="blue" className="m-0 font-mono text-[10px]">
              {branch}
            </Tag>
          </div>
          <Button type="text" size="small" icon={<CloseOutlined />} onClick={onClose} />
        </div>

        <div className="flex-1 overflow-y-auto px-3 pb-4">
          <Tabs
            size="small"
            activeKey={activeTab}
            onChange={(k) => setActiveTab(k as 'local' | 'github' | 'branch')}
            items={tabItems}
          />
        </div>
      </div>
    );
  }

  return (
    <Modal
      title={
        <div className="flex items-center justify-between pr-6">
          <Space>
            <DiffOutlined className="text-blue-600 text-lg" />
            <span className="font-bold">Inspect Changes & Revert</span>
            <span className="text-xs px-2 py-0.5 font-mono bg-slate-100 dark:bg-slate-800 rounded">
              {file.name}
            </span>
          </Space>
          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-400">Branch:</span>
            <Tag variant="filled" color="blue" className="font-mono m-0">
              {branch}
            </Tag>
          </div>
        </div>
      }
      open={open}
      onCancel={onClose}
      footer={null}
      width={900}
      forceRender
    >
      <Tabs
        activeKey={activeTab}
        onChange={(k) => setActiveTab(k as 'local' | 'github' | 'branch')}
        items={tabItems}
      />
    </Modal>
  );
};
