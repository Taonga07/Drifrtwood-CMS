import React, { useMemo, useState } from 'react';
import {
  Button,
  Card,
  Checkbox,
  Divider,
  Empty,
  Flex,
  Input,
  Popconfirm,
  Spin,
  Typography,
  theme
} from 'antd';
import {
  EditOutlined,
  HistoryOutlined,
  RollbackOutlined,
  SearchOutlined
} from '@ant-design/icons';
import { CommitFileChange, CommitRecord } from '../../types';
import { formatShortDate } from './DiffPatchView';
import { ChangeFileTree, ChangeTreeItem } from './ChangeFileTree';

const { Text } = Typography;

interface CommitHistoryPanelProps {
  currentBranch: string;
  isGitHub: boolean;
  commits: CommitRecord[];
  loadingCommits: boolean;
  activeCommitSha: string;
  activeCommitDetails: CommitRecord | null;
  loadingDetails: boolean;
  selectedFilePaths: string[];
  expandedFiles: Record<string, boolean>;
  reverting: boolean;
  onSelectCommit: (sha: string) => void;
  onSelectedFilePathsChange: (paths: string[]) => void;
  onToggleFileExpand: (filename: string) => void;
  onRevertCommit: () => void;
  onRevertFiles: (paths: string[]) => void;
  onOpenFile: (path: string) => void;
}

export const CommitHistoryPanel: React.FC<CommitHistoryPanelProps> = ({
  currentBranch,
  isGitHub,
  commits,
  loadingCommits,
  activeCommitSha,
  activeCommitDetails,
  loadingDetails,
  selectedFilePaths,
  expandedFiles,
  reverting,
  onSelectCommit,
  onSelectedFilePathsChange,
  onToggleFileExpand,
  onRevertCommit,
  onRevertFiles,
  onOpenFile
}) => {
  const { token } = theme.useToken();
  const [search, setSearch] = useState('');

  const filteredCommits = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return commits;
    return commits.filter(
      (c) =>
        c.message.toLowerCase().includes(q) ||
        c.sha.toLowerCase().includes(q) ||
        c.author.toLowerCase().includes(q)
    );
  }, [commits, search]);

  const activeFiles: CommitFileChange[] = useMemo(() => {
    if (!activeCommitDetails) return [];
    if (activeCommitDetails.detailedFiles?.length) return activeCommitDetails.detailedFiles;
    if (!activeCommitDetails.filesChanged?.length) return [];
    return activeCommitDetails.filesChanged.map((filename) => ({
      filename,
      status: 'modified',
      additions: 0,
      deletions: 0,
      patch: activeCommitDetails.patch
    }));
  }, [activeCommitDetails]);

  const treeItems = useMemo<ChangeTreeItem[]>(
    () =>
      activeFiles.map((f) => ({
        path: f.filename,
        status: f.status,
        additions: f.additions,
        deletions: f.deletions,
        patch: f.patch
      })),
    [activeFiles]
  );

  const allSelected = activeFiles.length > 0 && selectedFilePaths.length === activeFiles.length;
  const someSelected = selectedFilePaths.length > 0 && selectedFilePaths.length < activeFiles.length;

  return (
    <Card
      size="small"
      title={
        <Flex align="center" gap={8}>
          <HistoryOutlined style={{ color: token.colorTextTertiary }} />
          <Text strong>
            History on <Text code>{currentBranch}</Text>
          </Text>
        </Flex>
      }
      styles={{ body: { padding: 12 } }}
    >
      <Flex vertical gap={12}>
        <Input
          size="small"
          allowClear
          prefix={<SearchOutlined style={{ color: token.colorTextTertiary }} />}
          placeholder="Filter commits by message, author, or SHA…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />

        <div style={{ maxHeight: 240, overflowY: 'auto' }}>
          {loadingCommits ? (
            <Flex justify="center" style={{ padding: '32px 0' }}>
              <Spin size="small" />
            </Flex>
          ) : filteredCommits.length === 0 ? (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No commits yet" />
          ) : (
            <Flex vertical>
              {filteredCommits.map((commit, idx) => {
                const selected = commit.sha === activeCommitSha;
                const isLast = idx === filteredCommits.length - 1;
                return (
                  <div
                    key={commit.sha}
                    onClick={() => onSelectCommit(commit.sha)}
                    style={{
                      cursor: 'pointer',
                      padding: '8px 10px',
                      borderRadius: token.borderRadiusSM,
                      backgroundColor: selected ? token.controlItemBgActive : 'transparent',
                      borderBottom: isLast ? 'none' : `1px solid ${token.colorBorderSecondary}`
                    }}
                  >
                    <Flex vertical gap={2} style={{ width: '100%', minWidth: 0 }}>
                      <Text strong={selected} ellipsis style={{ fontSize: 13 }}>
                        {commit.message.split('\n')[0]}
                      </Text>
                      <Text type="secondary" className="tabular-nums" style={{ fontSize: 11 }}>
                        <span className="font-mono">{commit.sha.slice(0, 7)}</span> · {commit.author} ·{' '}
                        {formatShortDate(commit.date)}
                      </Text>
                    </Flex>
                  </div>
                );
              })}
            </Flex>
          )}
        </div>

        <Divider style={{ margin: '4px 0' }} />

        {!activeCommitDetails ? (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description="Select a commit to inspect or revert"
          />
        ) : loadingDetails ? (
          <Flex justify="center" style={{ padding: '24px 0' }}>
            <Spin size="small" />
          </Flex>
        ) : (
          <Flex vertical gap={8}>
            <Flex justify="space-between" align="flex-start" gap={8} wrap>
              <div style={{ minWidth: 0 }}>
                <Text strong style={{ fontSize: 13, display: 'block' }}>
                  {activeCommitDetails.message.split('\n')[0]}
                </Text>
                <Text type="secondary" className="tabular-nums" style={{ fontSize: 11 }}>
                  <span className="font-mono">{activeCommitDetails.sha.slice(0, 7)}</span> ·{' '}
                  {activeCommitDetails.author} · {formatShortDate(activeCommitDetails.date)}
                </Text>
              </div>
              {isGitHub && (
                <Popconfirm
                  title={`Revert commit ${activeCommitDetails.sha.slice(0, 7)}?`}
                  okText="Revert"
                  okButtonProps={{ danger: true }}
                  onConfirm={onRevertCommit}
                >
                  <Button size="small" danger icon={<RollbackOutlined />} loading={reverting}>
                    Revert commit
                  </Button>
                </Popconfirm>
              )}
            </Flex>

            {activeFiles.length > 0 && (
              <Flex
                justify="space-between"
                align="center"
                style={{
                  padding: '6px 10px',
                  borderRadius: token.borderRadiusSM,
                  backgroundColor: token.colorFillAlter
                }}
              >
                <Checkbox
                  checked={allSelected}
                  indeterminate={someSelected}
                  onChange={(e) =>
                    onSelectedFilePathsChange(
                      e.target.checked ? activeFiles.map((f) => f.filename) : []
                    )
                  }
                >
                  <Text type="secondary" className="tabular-nums" style={{ fontSize: 12 }}>
                    {selectedFilePaths.length}/{activeFiles.length} selected
                  </Text>
                </Checkbox>

                {isGitHub && selectedFilePaths.length > 0 && (
                  <Popconfirm
                    title={`Revert ${selectedFilePaths.length} selected file(s)?`}
                    okText="Revert"
                    okButtonProps={{ danger: true }}
                    onConfirm={() => onRevertFiles(selectedFilePaths)}
                  >
                    <Button size="small" danger type="link" style={{ padding: 0, height: 'auto' }}>
                      Revert selected
                    </Button>
                  </Popconfirm>
                )}
              </Flex>
            )}

            <div
              style={{
                maxHeight: 320,
                overflowY: 'auto',
                border: `1px solid ${token.colorBorderSecondary}`,
                borderRadius: token.borderRadiusSM
              }}
            >
              {activeFiles.length === 0 ? (
                <div style={{ padding: 16, textAlign: 'center' }}>
                  <Text type="secondary" style={{ fontSize: 12 }}>
                    No file changes listed for this commit.
                  </Text>
                </div>
              ) : (
                <ChangeFileTree
                  items={treeItems}
                  selectable
                  selectedPaths={selectedFilePaths}
                  onSelectedPathsChange={onSelectedFilePathsChange}
                  expandedFilePaths={expandedFiles}
                  onToggleFileExpand={onToggleFileExpand}
                  compactMaxWidth={210}
                  renderFileActions={(item) => (
                    <>
                      {item.path.endsWith('.md') && (
                        <Button
                          size="small"
                          type="text"
                          icon={<EditOutlined />}
                          onClick={() => onOpenFile(item.path)}
                          aria-label="Edit file"
                        />
                      )}
                      {isGitHub && (
                        <Popconfirm
                          title={`Revert ${item.path}?`}
                          okText="Revert"
                          okButtonProps={{ danger: true }}
                          onConfirm={() => onRevertFiles([item.path])}
                        >
                          <Button
                            size="small"
                            type="text"
                            danger
                            icon={<RollbackOutlined />}
                            aria-label="Revert file"
                          />
                        </Popconfirm>
                      )}
                    </>
                  )}
                />
              )}
            </div>
          </Flex>
        )}
      </Flex>
    </Card>
  );
};
