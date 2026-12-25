import React, { useMemo, useState } from 'react';
import { Button, Checkbox, Flex, Tag, Typography, theme } from 'antd';
import {
  DownOutlined,
  FolderOpenOutlined,
  FolderOutlined,
  RightOutlined
} from '@ant-design/icons';
import { DiffPatchView } from './DiffPatchView';

const { Text } = Typography;

export interface ChangeTreeItem {
  path: string;
  status?: 'added' | 'modified' | 'deleted' | 'renamed';
  additions: number;
  deletions: number;
  patch?: string;
}

interface TreeNode {
  kind: 'folder' | 'file';
  key: string;
  label: string;
  children: TreeNode[];
  item?: ChangeTreeItem;
  filePaths: string[];
  additions: number;
  deletions: number;
}

const STATUS_COLOR: Record<NonNullable<ChangeTreeItem['status']>, string> = {
  added: 'success',
  deleted: 'error',
  modified: 'warning',
  renamed: 'processing'
};

function buildTree(items: ChangeTreeItem[]): TreeNode[] {
  interface MutableNode {
    key: string;
    name: string;
    folders: Map<string, MutableNode>;
    files: ChangeTreeItem[];
  }

  const root: MutableNode = { key: '', name: '', folders: new Map(), files: [] };

  for (const item of items) {
    const parts = item.path.replace(/^\/+/, '').split('/').filter(Boolean);
    if (parts.length <= 1) {
      root.files.push(item);
      continue;
    }
    let curr = root;
    let prefix = '';
    for (let i = 0; i < parts.length - 1; i++) {
      const seg = parts[i];
      prefix = prefix ? `${prefix}/${seg}` : seg;
      let next = curr.folders.get(seg);
      if (!next) {
        next = { key: prefix, name: seg, folders: new Map(), files: [] };
        curr.folders.set(seg, next);
      }
      curr = next;
    }
    curr.files.push(item);
  }

  // Convert and compact single-child folder chains (e.g. content/posts/2026)
  const convert = (node: MutableNode, isRoot = false): TreeNode[] => {
    const result: TreeNode[] = [];

    const folderEntries = Array.from(node.folders.values()).sort((a, b) =>
      a.name.localeCompare(b.name)
    );

    for (const folder of folderEntries) {
      let current = folder;
      let label = folder.name;

      while (current.files.length === 0 && current.folders.size === 1) {
        const onlyChild = Array.from(current.folders.values())[0];
        label = `${label}/${onlyChild.name}`;
        current = onlyChild;
      }

      const children = convert(current);
      const filePaths = children.flatMap((c) => c.filePaths);
      const additions = children.reduce((sum, c) => sum + c.additions, 0);
      const deletions = children.reduce((sum, c) => sum + c.deletions, 0);

      result.push({
        kind: 'folder',
        key: `dir:${current.key}`,
        label,
        children,
        filePaths,
        additions,
        deletions
      });
    }

    const sortedFiles = [...node.files].sort((a, b) => a.path.localeCompare(b.path));
    for (const file of sortedFiles) {
      const fileName = file.path.split('/').pop() || file.path;
      result.push({
        kind: 'file',
        key: `file:${file.path}`,
        label: fileName,
        children: [],
        item: file,
        filePaths: [file.path],
        additions: file.additions,
        deletions: file.deletions
      });
    }

    return isRoot ? result : result;
  };

  return convert(root, true);
}

interface ChangeFileTreeProps {
  items: ChangeTreeItem[];
  selectable?: boolean;
  selectedPaths?: string[];
  onSelectedPathsChange?: (paths: string[]) => void;
  expandedFilePaths: Record<string, boolean>;
  onToggleFileExpand: (path: string) => void;
  showStatus?: boolean;
  compactMaxWidth?: number;
  renderFileActions?: (item: ChangeTreeItem) => React.ReactNode;
}

export const ChangeFileTree: React.FC<ChangeFileTreeProps> = ({
  items,
  selectable = false,
  selectedPaths = [],
  onSelectedPathsChange,
  expandedFilePaths,
  onToggleFileExpand,
  showStatus = false,
  compactMaxWidth = 280,
  renderFileActions
}) => {
  const { token } = theme.useToken();
  const [folderOverrides, setFolderOverrides] = useState<Record<string, boolean>>({});

  const tree = useMemo(() => buildTree(items), [items]);
  const selectedSet = useMemo(() => new Set(selectedPaths), [selectedPaths]);
  const defaultExpanded = items.length <= 4;

  const isFolderOpen = (key: string) =>
    folderOverrides[key] !== undefined ? folderOverrides[key] : defaultExpanded;

  const toggleFolder = (key: string) => {
    setFolderOverrides((prev) => ({
      ...prev,
      [key]: !isFolderOpen(key)
    }));
  };

  const togglePaths = (paths: string[], checked: boolean) => {
    if (!onSelectedPathsChange) return;
    const next = new Set(selectedPaths);
    for (const p of paths) {
      if (checked) next.add(p);
      else next.delete(p);
    }
    onSelectedPathsChange(Array.from(next));
  };

  const renderNode = (node: TreeNode, depth: number): React.ReactNode => {
    const indent = depth * 16;

    if (node.kind === 'folder') {
      const open = isFolderOpen(node.key);
      const selectedCount = node.filePaths.filter((p) => selectedSet.has(p)).length;
      const allChecked = node.filePaths.length > 0 && selectedCount === node.filePaths.length;
      const indeterminate = selectedCount > 0 && selectedCount < node.filePaths.length;

      return (
        <div key={node.key}>
          <Flex
            justify="space-between"
            align="center"
            gap={8}
            style={{
              padding: `6px 12px 6px ${12 + indent}px`,
              borderBottom: `1px solid ${token.colorBorderSecondary}`,
              backgroundColor: token.colorFillQuaternary
            }}
          >
            <Flex align="center" gap={6} style={{ minWidth: 0, flex: 1 }}>
              {selectable && (
                <Checkbox
                  checked={allChecked}
                  indeterminate={indeterminate}
                  onChange={(e) => togglePaths(node.filePaths, e.target.checked)}
                />
              )}
              <Button
                type="text"
                size="small"
                onClick={() => toggleFolder(node.key)}
                icon={open ? <DownOutlined style={{ fontSize: 10 }} /> : <RightOutlined style={{ fontSize: 10 }} />}
                style={{ minWidth: 0, paddingInline: 4, height: 24, display: 'inline-flex', alignItems: 'center' }}
              >
                <Flex align="center" gap={6} style={{ minWidth: 0 }}>
                  {open ? (
                    <FolderOpenOutlined style={{ fontSize: 13, color: token.colorPrimary }} />
                  ) : (
                    <FolderOutlined style={{ fontSize: 13, color: token.colorTextSecondary }} />
                  )}
                  <Text
                    strong
                    ellipsis
                    style={{
                      fontSize: 12,
                      fontFamily: "'JetBrains Mono', ui-monospace, monospace",
                      maxWidth: compactMaxWidth
                    }}
                  >
                    {node.label}/
                  </Text>
                </Flex>
              </Button>
              <Text type="secondary" className="tabular-nums" style={{ fontSize: 11, flexShrink: 0 }}>
                {node.filePaths.length}
              </Text>
            </Flex>

            {(node.additions > 0 || node.deletions > 0) && (
              <Text className="tabular-nums font-mono" style={{ fontSize: 11, flexShrink: 0 }}>
                <span style={{ color: token.colorSuccess }}>+{node.additions}</span>{' '}
                <span style={{ color: token.colorError }}>-{node.deletions}</span>
              </Text>
            )}
          </Flex>

          {open && node.children.map((child) => renderNode(child, depth + 1))}
        </div>
      );
    }

    const item = node.item!;
    const isExpanded = Boolean(expandedFilePaths[item.path]);

    return (
      <div
        key={node.key}
        style={{ borderBottom: `1px solid ${token.colorBorderSecondary}` }}
      >
        <Flex
          justify="space-between"
          align="center"
          gap={8}
          style={{ padding: `6px 12px 6px ${12 + indent}px` }}
        >
          <Flex align="center" gap={6} style={{ minWidth: 0, flex: 1 }}>
            {selectable && (
              <Checkbox
                checked={selectedSet.has(item.path)}
                onChange={(e) => togglePaths([item.path], e.target.checked)}
              />
            )}
            <Button
              type="text"
              size="small"
              icon={
                isExpanded ? (
                  <DownOutlined style={{ fontSize: 10 }} />
                ) : (
                  <RightOutlined style={{ fontSize: 10 }} />
                )
              }
              onClick={() => onToggleFileExpand(item.path)}
              style={{ minWidth: 0, paddingInline: 4, height: 24 }}
            >
              <Text
                code
                ellipsis
                title={item.path}
                style={{ fontSize: 12, maxWidth: compactMaxWidth }}
              >
                {node.label}
              </Text>
            </Button>
            {showStatus && item.status && (
              <Tag
                color={STATUS_COLOR[item.status]}
                variant="filled"
                style={{ margin: 0, fontSize: 10, flexShrink: 0 }}
              >
                {item.status}
              </Tag>
            )}
          </Flex>

          <Flex align="center" gap={4} style={{ flexShrink: 0 }}>
            {(item.additions > 0 || item.deletions > 0) && (
              <Text className="tabular-nums font-mono" style={{ fontSize: 11 }}>
                <span style={{ color: token.colorSuccess }}>+{item.additions}</span>{' '}
                <span style={{ color: token.colorError }}>-{item.deletions}</span>
              </Text>
            )}
            {renderFileActions?.(item)}
          </Flex>
        </Flex>
        {isExpanded && <DiffPatchView patch={item.patch} />}
      </div>
    );
  };

  return <div>{tree.map((node) => renderNode(node, 0))}</div>;
};
