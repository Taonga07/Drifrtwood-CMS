import React, { useMemo, useState } from 'react';
import { Button, Card, Empty, Flex, Popconfirm, Space, Typography, theme } from 'antd';
import {
  CheckCircleOutlined,
  CloudUploadOutlined,
  DeleteOutlined,
  DiffOutlined,
  EditOutlined,
  RollbackOutlined
} from '@ant-design/icons';
import { LocalChangeItem } from '../../types';
import { ChangeFileTree } from './ChangeFileTree';

const { Text } = Typography;

interface LocalChangesPanelProps {
  localChanges: LocalChangeItem[];
  onOpenCommitModal: (paths: string[]) => void;
  onDiscardPaths?: (paths: string[]) => Promise<void>;
  onOpenFile: (path: string) => void;
  discarding: boolean;
}

export const LocalChangesPanel: React.FC<LocalChangesPanelProps> = ({
  localChanges,
  onOpenCommitModal,
  onDiscardPaths,
  onOpenFile,
  discarding
}) => {
  const { token } = theme.useToken();
  const [expandedPaths, setExpandedPaths] = useState<Record<string, boolean>>({});

  const allPaths = useMemo(() => localChanges.map((c) => c.path), [localChanges]);

  const totals = useMemo(
    () =>
      localChanges.reduce(
        (acc, c) => ({
          additions: acc.additions + c.additions,
          deletions: acc.deletions + c.deletions
        }),
        { additions: 0, deletions: 0 }
      ),
    [localChanges]
  );

  const toggleExpand = (path: string) => {
    setExpandedPaths((prev) => ({ ...prev, [path]: !prev[path] }));
  };

  return (
    <Card
      size="small"
      styles={{ body: { padding: 0 } }}
      title={
        <Flex align="center" gap={8}>
          {localChanges.length === 0 ? (
            <CheckCircleOutlined style={{ color: token.colorSuccess }} />
          ) : (
            <DiffOutlined style={{ color: token.colorWarning }} />
          )}
          <Text strong>Staged changes</Text>
          {localChanges.length > 0 && (
            <Text type="secondary" className="tabular-nums" style={{ fontSize: 12 }}>
              {localChanges.length} file{localChanges.length === 1 ? '' : 's'} ·{' '}
              <span style={{ color: token.colorSuccess }}>+{totals.additions}</span>{' '}
              <span style={{ color: token.colorError }}>-{totals.deletions}</span>
            </Text>
          )}
        </Flex>
      }
      extra={
        localChanges.length > 0 ? (
          <Space size="small" wrap>
            {onDiscardPaths && (
              <Popconfirm
                title={`Undo all ${localChanges.length} staged change(s)?`}
                description="All staged edits will revert to the last commit."
                okText="Undo all"
                okButtonProps={{ danger: true }}
                onConfirm={() => onDiscardPaths(allPaths)}
              >
                <Button
                  size="small"
                  danger
                  icon={<DeleteOutlined />}
                  loading={discarding}
                >
                  Undo all
                </Button>
              </Popconfirm>
            )}

            <Button
              size="small"
              type="primary"
              icon={<CloudUploadOutlined />}
              onClick={() => onOpenCommitModal(allPaths)}
            >
              Commit ({localChanges.length})
            </Button>
          </Space>
        ) : undefined
      }
    >
      {localChanges.length === 0 ? (
        <div style={{ padding: '28px 16px' }}>
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description="Clean working tree — no staged changes"
          />
        </div>
      ) : (
        <div style={{ maxHeight: 420, overflowY: 'auto' }}>
          <ChangeFileTree
            items={localChanges}
            expandedFilePaths={expandedPaths}
            onToggleFileExpand={toggleExpand}
            showStatus
            compactMaxWidth={320}
            renderFileActions={(item) => (
              <>
                {item.status !== 'deleted' && (
                  <Button
                    size="small"
                    type="text"
                    icon={<EditOutlined />}
                    onClick={() => onOpenFile(item.path)}
                    aria-label="Open file"
                  />
                )}
                {onDiscardPaths && (
                  <Popconfirm
                    title={`Undo staged changes to ${item.path}?`}
                    okText="Undo"
                    okButtonProps={{ danger: true }}
                    onConfirm={() => onDiscardPaths([item.path])}
                  >
                    <Button
                      size="small"
                      type="text"
                      danger
                      icon={<RollbackOutlined />}
                      aria-label="Undo file changes"
                    />
                  </Popconfirm>
                )}
              </>
            )}
          />
        </div>
      )}
    </Card>
  );
};
