import React, { useMemo, useState } from 'react';
import { Card, Empty, Flex, Spin, Typography, theme } from 'antd';
import { DiffOutlined } from '@ant-design/icons';
import { BranchComparisonResult } from '../../types';
import { ChangeFileTree, ChangeTreeItem } from './ChangeFileTree';

const { Text } = Typography;

interface BranchDiffPanelProps {
  currentBranch: string;
  baseBranch: string;
  comparison: BranchComparisonResult | null;
  loading: boolean;
}

export const BranchDiffPanel: React.FC<BranchDiffPanelProps> = ({
  currentBranch,
  baseBranch,
  comparison,
  loading
}) => {
  const { token } = theme.useToken();
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const files = comparison?.files || [];

  const treeItems = useMemo<ChangeTreeItem[]>(
    () =>
      files.map((f) => ({
        path: f.filename,
        status: f.status,
        additions: f.additions,
        deletions: f.deletions,
        patch: f.patch
      })),
    [files]
  );

  const toggle = (filename: string) => {
    setExpanded((prev) => ({ ...prev, [filename]: !prev[filename] }));
  };

  return (
    <Card
      size="small"
      styles={{ body: { padding: 0 } }}
      title={
        <Flex align="center" gap={8} wrap>
          <DiffOutlined style={{ color: token.colorTextTertiary }} />
          <Text strong>
            Diff vs <Text code>{baseBranch}</Text>
          </Text>
          {comparison && (
            <Text type="secondary" className="tabular-nums" style={{ fontSize: 12 }}>
              {comparison.aheadBy} ahead · {comparison.behindBy} behind · {files.length} files
            </Text>
          )}
        </Flex>
      }
      extra={loading ? <Spin size="small" /> : undefined}
    >
      {!loading && comparison && files.length === 0 ? (
        <div style={{ padding: '24px 16px' }}>
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description={
              <Text type="secondary">
                No differences between <Text code>{currentBranch}</Text> and <Text code>{baseBranch}</Text>
              </Text>
            }
          />
        </div>
      ) : (
        <div style={{ maxHeight: 380, overflowY: 'auto' }}>
          <ChangeFileTree
            items={treeItems}
            expandedFilePaths={expanded}
            onToggleFileExpand={toggle}
            showStatus
            compactMaxWidth={320}
          />
        </div>
      )}
    </Card>
  );
};
