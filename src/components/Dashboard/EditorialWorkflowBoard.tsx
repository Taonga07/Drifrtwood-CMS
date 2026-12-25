import React, { useEffect, useState } from 'react';
import {
  Button,
  Card,
  Checkbox,
  Col,
  Empty,
  Flex,
  Popconfirm,
  Row,
  Select,
  Space,
  Tag,
  Tooltip,
  Typography,
  theme
} from 'antd';
import {
  BranchesOutlined,
  CheckCircleOutlined,
  DeleteOutlined,
  EditOutlined,
  MergeCellsOutlined,
  PlusOutlined
} from '@ant-design/icons';
import {
  BranchComparisonResult,
  GitHubBranch,
  HugoFile
} from '../../types';
import { GitHubService } from '../../services/github';
import {
  EditorialStage,
  getEditorialStages,
  removeEditorialStage,
  setEditorialStage
} from '../../services/editorialWorkflowService';

const { Text } = Typography;

const COLUMNS: { key: EditorialStage; label: string; color: string }[] = [
  { key: 'draft', label: 'Drafts', color: 'default' },
  { key: 'in_review', label: 'In Review', color: 'processing' },
  { key: 'ready', label: 'Ready to Publish', color: 'success' }
];

interface EditorialWorkflowBoardProps {
  siteId?: string;
  isGitHub: boolean;
  owner: string;
  repoName: string;
  githubService: GitHubService;
  branches: GitHubBranch[];
  currentBranch: string;
  productionBranch: string;
  files: HugoFile[];
  commitVersion: number;
  onSwitchBranch: (branchName: string) => Promise<void> | void;
  onOpenNewBranch: () => void;
  onMergeToMain?: (headBranch: string, baseBranch: string, deleteAfterMerge?: boolean) => Promise<void>;
  onDeleteBranch?: (branchName: string) => Promise<void>;
  onSelectFile: (file: HugoFile) => void;
  onPublishDraftFile?: (file: HugoFile) => Promise<void>;
}

export const EditorialWorkflowBoard: React.FC<EditorialWorkflowBoardProps> = ({
  siteId,
  isGitHub,
  owner,
  repoName,
  githubService,
  branches,
  currentBranch,
  productionBranch,
  files,
  commitVersion,
  onSwitchBranch,
  onOpenNewBranch,
  onMergeToMain,
  onDeleteBranch,
  onSelectFile,
  onPublishDraftFile
}) => {
  const { token } = theme.useToken();
  const [stages, setStages] = useState<Record<string, EditorialStage>>(() =>
    getEditorialStages(siteId)
  );
  const [branchStats, setBranchStats] = useState<Record<string, BranchComparisonResult>>({});
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [deleteAfterMerge, setDeleteAfterMerge] = useState(true);

  useEffect(() => {
    setStages(getEditorialStages(siteId));
  }, [siteId]);

  const editorialBranches = isGitHub
    ? branches.filter((b) => b.name !== productionBranch)
    : [];

  useEffect(() => {
    if (!isGitHub || !owner || !repoName || editorialBranches.length === 0) {
      setBranchStats({});
      return;
    }
    let cancelled = false;
    Promise.all(
      editorialBranches.map(async (b) => {
        try {
          const cmp = await githubService.compareBranches(owner, repoName, productionBranch, b.name);
          return [b.name, cmp] as const;
        } catch {
          return null;
        }
      })
    ).then((results) => {
      if (cancelled) return;
      const map: Record<string, BranchComparisonResult> = {};
      for (const r of results) {
        if (r) map[r[0]] = r[1];
      }
      setBranchStats(map);
    });
    return () => {
      cancelled = true;
    };
  }, [
    isGitHub,
    owner,
    repoName,
    productionBranch,
    editorialBranches.map((b) => b.name).join('|'),
    commitVersion
  ]);

  const updateStage = (itemKey: string, nextStage: EditorialStage) => {
    const next = setEditorialStage(siteId, itemKey, nextStage);
    setStages(next);
  };

  const draftFiles = !isGitHub ? files.filter((f) => f.frontmatter?.draft === true) : [];

  const handlePublishBranch = async (branchName: string) => {
    if (!onMergeToMain) return;
    setBusyKey(`merge:${branchName}`);
    try {
      await onMergeToMain(branchName, productionBranch, deleteAfterMerge);
      if (deleteAfterMerge) {
        setStages(removeEditorialStage(siteId, branchName));
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleDelete = async (branchName: string) => {
    if (!onDeleteBranch) return;
    setBusyKey(`del:${branchName}`);
    try {
      await onDeleteBranch(branchName);
      setStages(removeEditorialStage(siteId, branchName));
    } finally {
      setBusyKey(null);
    }
  };

  const handlePublishLocal = async (file: HugoFile) => {
    if (!onPublishDraftFile) return;
    setBusyKey(`pub:${file.path}`);
    try {
      await onPublishDraftFile(file);
      setStages(removeEditorialStage(siteId, file.path));
    } finally {
      setBusyKey(null);
    }
  };

  const stageSelectOptions = [
    { value: 'draft', label: 'Draft' },
    { value: 'in_review', label: 'In Review' },
    { value: 'ready', label: 'Ready' }
  ];

  return (
    <Card
      size="small"
      title={
        <Flex align="center" gap={8} wrap>
          <Text strong>Editorial Workflow</Text>
          <Text type="secondary" style={{ fontSize: 12 }}>
            {isGitHub
              ? `Merges into ${productionBranch}`
              : 'Local drafts ready to stage & publish'}
          </Text>
        </Flex>
      }
      extra={
        isGitHub ? (
          <Button size="small" type="primary" icon={<PlusOutlined />} onClick={onOpenNewBranch}>
            New draft
          </Button>
        ) : undefined
      }
    >
      <Row gutter={[12, 12]} align="stretch">
        {COLUMNS.map((col) => {
          const branchItems = editorialBranches.filter(
            (b) => (stages[b.name] || 'draft') === col.key
          );
          const fileItems = draftFiles.filter(
            (f) => (stages[f.path] || 'draft') === col.key
          );
          const count = isGitHub ? branchItems.length : fileItems.length;

          return (
            <Col xs={24} lg={8} key={col.key}>
              <div
                className="h-full rounded-md p-2.5 flex flex-col gap-2"
                style={{
                  backgroundColor: token.colorFillQuaternary,
                  border: `1px solid ${token.colorBorderSecondary}`
                }}
              >
                <Flex justify="space-between" align="center" className="px-0.5">
                  <Space size={6}>
                    <Tag color={col.color} variant="filled" style={{ margin: 0, fontWeight: 500 }}>
                      {col.label}
                    </Tag>
                  </Space>
                  <Text type="secondary" className="tabular-nums" style={{ fontSize: 12 }}>
                    {count}
                  </Text>
                </Flex>

                {count === 0 ? (
                  <div className="py-6">
                    <Empty
                      image={Empty.PRESENTED_IMAGE_SIMPLE}
                      description={
                        <Text type="secondary" style={{ fontSize: 11 }}>
                          {col.key === 'draft'
                            ? isGitHub
                              ? 'No draft branches'
                              : 'No local drafts'
                            : 'Nothing here'}
                        </Text>
                      }
                    />
                  </div>
                ) : isGitHub ? (
                  <Flex vertical gap={8}>
                    {branchItems.map((b) => {
                      const cmp = branchStats[b.name];
                      const isActive = b.name === currentBranch;
                      const stageVal = stages[b.name] || 'draft';

                      return (
                        <div
                          key={b.name}
                          className="rounded-md p-2.5"
                          style={{
                            backgroundColor: token.colorBgContainer,
                            border: `1px solid ${
                              isActive ? token.colorPrimary : token.colorBorderSecondary
                            }`
                          }}
                        >
                          <Flex vertical gap={6}>
                            <Flex justify="space-between" align="flex-start" gap={6}>
                              <Space size={4} className="min-w-0">
                                <BranchesOutlined
                                  style={{ color: isActive ? token.colorPrimary : token.colorTextTertiary }}
                                />
                                <Text
                                  strong
                                  ellipsis={{ tooltip: b.name }}
                                  className="font-mono"
                                  style={{ fontSize: 12 }}
                                >
                                  {b.name}
                                </Text>
                              </Space>
                              {isActive && (
                                <Tag color="blue" variant="filled" style={{ margin: 0, fontSize: 10 }}>
                                  Active
                                </Tag>
                              )}
                            </Flex>

                            <Text type="secondary" className="tabular-nums" style={{ fontSize: 11 }}>
                              {cmp
                                ? cmp.aheadBy > 0
                                  ? `${cmp.aheadBy} ahead · ${cmp.files.length} file${cmp.files.length === 1 ? '' : 's'}${cmp.behindBy > 0 ? ` · ${cmp.behindBy} behind` : ''}`
                                  : cmp.behindBy > 0
                                  ? `Up to date · ${cmp.behindBy} behind`
                                  : `Same as ${productionBranch}`
                                : 'Checking status…'}
                            </Text>

                            <Flex justify="space-between" align="center" gap={6} wrap>
                              <Select
                                size="small"
                                value={stageVal}
                                options={stageSelectOptions}
                                onChange={(val) => updateStage(b.name, val as EditorialStage)}
                                style={{ width: 96 }}
                              />

                              <Space size={2}>
                                {!isActive && (
                                  <Button size="small" onClick={() => onSwitchBranch(b.name)}>
                                    Open
                                  </Button>
                                )}
                                {onMergeToMain && (
                                  <Popconfirm
                                    title={`Publish "${b.name}" to "${productionBranch}"?`}
                                    description={
                                      <Checkbox
                                        checked={deleteAfterMerge}
                                        onChange={(e) => setDeleteAfterMerge(e.target.checked)}
                                      >
                                        Delete branch after merge
                                      </Checkbox>
                                    }
                                    okText="Publish"
                                    onConfirm={() => handlePublishBranch(b.name)}
                                  >
                                    <Button
                                      size="small"
                                      type={col.key === 'ready' ? 'primary' : 'default'}
                                      icon={<MergeCellsOutlined />}
                                      loading={busyKey === `merge:${b.name}`}
                                    >
                                      Publish
                                    </Button>
                                  </Popconfirm>
                                )}
                                {onDeleteBranch && (
                                  <Popconfirm
                                    title={`Delete branch "${b.name}"?`}
                                    description="Unmerged commits on this branch will be removed."
                                    okText="Delete"
                                    okButtonProps={{ danger: true }}
                                    onConfirm={() => handleDelete(b.name)}
                                  >
                                    <Tooltip title="Delete branch">
                                      <Button
                                        size="small"
                                        type="text"
                                        danger
                                        icon={<DeleteOutlined />}
                                        loading={busyKey === `del:${b.name}`}
                                      />
                                    </Tooltip>
                                  </Popconfirm>
                                )}
                              </Space>
                            </Flex>
                          </Flex>
                        </div>
                      );
                    })}
                  </Flex>
                ) : (
                  <Flex vertical gap={8}>
                    {fileItems.map((file) => {
                      const stageVal = stages[file.path] || 'draft';
                      return (
                        <div
                          key={file.path}
                          className="rounded-md p-2.5"
                          style={{
                            backgroundColor: token.colorBgContainer,
                            border: `1px solid ${token.colorBorderSecondary}`
                          }}
                        >
                          <Flex vertical gap={6}>
                            <div className="min-w-0">
                              <Text strong ellipsis style={{ fontSize: 12, display: 'block' }}>
                                {file.frontmatter.title || file.name}
                              </Text>
                              <Text
                                type="secondary"
                                ellipsis
                                className="font-mono"
                                style={{ fontSize: 11, display: 'block' }}
                              >
                                {file.path}
                              </Text>
                            </div>

                            <Flex justify="space-between" align="center" gap={6} wrap>
                              <Select
                                size="small"
                                value={stageVal}
                                options={stageSelectOptions}
                                onChange={(val) => updateStage(file.path, val as EditorialStage)}
                                style={{ width: 96 }}
                              />
                              <Space size={4}>
                                <Button
                                  size="small"
                                  icon={<EditOutlined />}
                                  onClick={() => onSelectFile(file)}
                                >
                                  Edit
                                </Button>
                                {onPublishDraftFile && (
                                  <Button
                                    size="small"
                                    type={col.key === 'ready' ? 'primary' : 'default'}
                                    icon={<CheckCircleOutlined />}
                                    loading={busyKey === `pub:${file.path}`}
                                    onClick={() => handlePublishLocal(file)}
                                  >
                                    Publish
                                  </Button>
                                )}
                              </Space>
                            </Flex>
                          </Flex>
                        </div>
                      );
                    })}
                  </Flex>
                )}
              </div>
            </Col>
          );
        })}
      </Row>
    </Card>
  );
};
