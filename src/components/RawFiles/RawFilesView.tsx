import React, { useEffect, useMemo, useState } from 'react';
import {
  App,
  Button,
  Card,
  Col,
  Empty,
  Flex,
  Form,
  Input,
  Modal,
  Row,
  Space,
  Tag,
  Typography,
  theme
} from 'antd';
import {
  ArrowLeftOutlined,
  CodeOutlined,
  FolderOutlined,
  PlusOutlined,
  ReloadOutlined,
  SaveOutlined,
  SearchOutlined,
  UndoOutlined
} from '@ant-design/icons';
import { RawFileEntry } from '../../utils/sidebarConfig';

const { Title, Text } = Typography;

interface RawFilesViewProps {
  entries: RawFileEntry[];
  title?: string;
  basePath?: string;
  icon?: React.ReactNode;
  isDark?: boolean;
  onSaveEntry: (entry: RawFileEntry, nextRaw: string, commitMsg: string) => Promise<void>;
  onCreateEntry?: (filePath: string, initialRaw: string) => Promise<void>;
  onRefresh?: () => void;
}

const KIND_COLOR: Record<RawFileEntry['kind'], string> = {
  content: 'blue',
  data: 'purple',
  layout: 'cyan',
  config: 'gold'
};

function normDir(p: string): string {
  return (p || '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
}

function getParentDir(filePath: string): string {
  const parts = normDir(filePath).split('/');
  parts.pop();
  return parts.join('/');
}

export const RawFilesView: React.FC<RawFilesViewProps> = ({
  entries,
  title = 'Raw Files',
  basePath = '',
  icon,
  isDark = false,
  onSaveEntry,
  onCreateEntry,
  onRefresh
}) => {
  const { message } = App.useApp();
  const { token } = theme.useToken();
  const rootDir = normDir(basePath);

  const [currentDir, setCurrentDir] = useState(rootDir);
  const [search, setSearch] = useState('');
  const [selectedPath, setSelectedPath] = useState<string>('');
  const [draftRaw, setDraftRaw] = useState('');
  const [saving, setSaving] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [newPathInput, setNewPathInput] = useState('');
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    setCurrentDir(rootDir);
  }, [rootDir]);

  const activeEntry = useMemo(
    () => entries.find((e) => e.path === selectedPath) || null,
    [entries, selectedPath]
  );

  useEffect(() => {
    if (activeEntry) {
      setDraftRaw(activeEntry.raw);
    } else if (entries.length > 0 && !selectedPath) {
      setSelectedPath(entries[0].path);
      setDraftRaw(entries[0].raw);
    }
  }, [activeEntry, entries, selectedPath]);

  const isDirty = Boolean(activeEntry && draftRaw !== activeEntry.raw);

  const { subfolders, visibleEntries } = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (q) {
      return {
        subfolders: [] as { name: string; fullPath: string; count: number }[],
        visibleEntries: entries.filter(
          (e) => e.path.toLowerCase().includes(q) || e.name.toLowerCase().includes(q)
        )
      };
    }

    const folderCounts = new Map<string, number>();
    const direct: RawFileEntry[] = [];

    for (const entry of entries) {
      const normPath = normDir(entry.path);
      const prefix = currentDir ? `${currentDir}/` : '';
      if (currentDir && !normPath.startsWith(prefix)) continue;

      const rel = currentDir ? normPath.slice(prefix.length) : normPath;
      const slashIdx = rel.indexOf('/');
      if (slashIdx === -1) {
        direct.push(entry);
      } else {
        const subName = rel.slice(0, slashIdx);
        const subFull = currentDir ? `${currentDir}/${subName}` : subName;
        folderCounts.set(subFull, (folderCounts.get(subFull) || 0) + 1);
      }
    }

    const folders = Array.from(folderCounts.entries())
      .map(([fullPath, count]) => ({
        name: fullPath.split('/').pop() || fullPath,
        fullPath,
        count
      }))
      .sort((a, b) => a.name.localeCompare(b.name));

    return {
      subfolders: folders,
      visibleEntries: direct.sort((a, b) => a.name.localeCompare(b.name))
    };
  }, [entries, currentDir, search]);

  const canGoUp = currentDir !== rootDir && currentDir.length > 0;

  const handleGoUp = () => {
    if (!canGoUp) return;
    const parent = getParentDir(currentDir);
    if (rootDir && !parent.startsWith(rootDir)) {
      setCurrentDir(rootDir);
    } else {
      setCurrentDir(parent);
    }
  };

  const handleSelectEntry = (entry: RawFileEntry) => {
    setSelectedPath(entry.path);
    setDraftRaw(entry.raw);
  };

  const handleSave = async () => {
    if (!activeEntry) return;
    setSaving(true);
    try {
      await onSaveEntry(activeEntry, draftRaw, `chore(raw): update ${activeEntry.path}`);
      message.success(`Saved ${activeEntry.path}`);
    } catch (err: any) {
      message.error(`Could not save file: ${err?.message || 'Unknown error'}`);
    } finally {
      setSaving(false);
    }
  };

  const handleCreate = async () => {
    if (!onCreateEntry) return;
    const clean = normDir(newPathInput);
    if (!clean) {
      message.warning('Enter a relative file path.');
      return;
    }
    setCreating(true);
    try {
      await onCreateEntry(clean, '');
      setSelectedPath(clean);
      setDraftRaw('');
      setCreateOpen(false);
      setNewPathInput('');
      message.success(`Created ${clean}`);
    } catch (err: any) {
      message.error(`Could not create file: ${err?.message || 'Unknown error'}`);
    } finally {
      setCreating(false);
    }
  };

  return (
    <>
      <Flex vertical gap={16}>
        <Card size="small">
          <Flex justify="space-between" align="center" gap={12} wrap>
            <Space size={10} align="center">
              <span style={{ fontSize: 18, color: token.colorPrimary, display: 'inline-flex' }}>
                {icon || <CodeOutlined />}
              </span>
              <div>
                <Title level={4} style={{ margin: 0 }}>
                  {title}
                </Title>
                <Text type="secondary" style={{ fontSize: 12 }}>
                  {entries.length} raw file{entries.length === 1 ? '' : 's'}
                  {rootDir ? ` in ${rootDir}/` : ''}
                </Text>
              </div>
            </Space>
            <Space size="small" wrap>
              {onCreateEntry && (
                <Button
                  size="small"
                  type="primary"
                  icon={<PlusOutlined />}
                  onClick={() => {
                    setNewPathInput(currentDir ? `${currentDir}/new-file.txt` : 'new-file.txt');
                    setCreateOpen(true);
                  }}
                >
                  New file
                </Button>
              )}
              {onRefresh && (
                <Button size="small" icon={<ReloadOutlined />} onClick={onRefresh}>
                  Refresh
                </Button>
              )}
            </Space>
          </Flex>
        </Card>

        <Row gutter={[16, 16]} align="top">
          <Col xs={24} lg={8}>
            <Card size="small" styles={{ body: { padding: 10 } }}>
              <Flex vertical gap={8}>
                <Input
                  size="small"
                  allowClear
                  prefix={<SearchOutlined style={{ color: token.colorTextTertiary }} />}
                  placeholder="Search raw files…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />

                {!search.trim() && (
                  <Flex align="center" justify="space-between" gap={8}>
                    <Space size={6} style={{ minWidth: 0 }}>
                      {canGoUp && (
                        <Button size="small" type="text" icon={<ArrowLeftOutlined />} onClick={handleGoUp} />
                      )}
                      <Text code ellipsis style={{ fontSize: 11 }}>
                        /{currentDir || ''}
                      </Text>
                    </Space>
                  </Flex>
                )}

                <div style={{ maxHeight: 580, overflowY: 'auto' }}>
                  {subfolders.length === 0 && visibleEntries.length === 0 ? (
                    <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No matching files" />
                  ) : (
                    <Flex vertical>
                      {subfolders.map((folder) => (
                        <div
                          key={folder.fullPath}
                          onClick={() => setCurrentDir(folder.fullPath)}
                          style={{
                            cursor: 'pointer',
                            padding: '8px 10px',
                            borderRadius: token.borderRadiusSM,
                            borderBottom: `1px solid ${token.colorBorderSecondary}`
                          }}
                        >
                          <Flex justify="space-between" align="center" gap={8}>
                            <Space size={8}>
                              <FolderOutlined style={{ color: token.colorWarning }} />
                              <Text strong style={{ fontSize: 13 }}>
                                {folder.name}
                              </Text>
                            </Space>
                            <Text type="secondary" className="tabular-nums" style={{ fontSize: 11 }}>
                              {folder.count}
                            </Text>
                          </Flex>
                        </div>
                      ))}

                      {visibleEntries.map((entry, idx) => {
                        const isSelected = entry.path === selectedPath;
                        const isLast = idx === visibleEntries.length - 1;
                        return (
                          <div
                            key={entry.path}
                            onClick={() => handleSelectEntry(entry)}
                            style={{
                              cursor: 'pointer',
                              padding: '9px 10px',
                              borderRadius: token.borderRadiusSM,
                              backgroundColor: isSelected ? token.controlItemBgActive : 'transparent',
                              borderBottom: isLast ? 'none' : `1px solid ${token.colorBorderSecondary}`
                            }}
                          >
                            <Flex vertical gap={2} style={{ minWidth: 0 }}>
                              <Flex justify="space-between" align="center" gap={8}>
                                <Text strong={isSelected} ellipsis style={{ fontSize: 13 }}>
                                  {entry.name}
                                </Text>
                                <Tag
                                  variant="filled"
                                  color={KIND_COLOR[entry.kind]}
                                  style={{ margin: 0, fontSize: 10, flexShrink: 0 }}
                                >
                                  {entry.kind}
                                </Tag>
                              </Flex>
                              <Text type="secondary" code ellipsis style={{ fontSize: 11 }}>
                                {entry.path}
                              </Text>
                            </Flex>
                          </div>
                        );
                      })}
                    </Flex>
                  )}
                </div>
              </Flex>
            </Card>
          </Col>

          <Col xs={24} lg={16}>
            {!activeEntry ? (
              <Card size="small">
                <Empty
                  image={Empty.PRESENTED_IMAGE_SIMPLE}
                  description="Select a file from the list to view and edit its raw contents."
                />
              </Card>
            ) : (
              <Card
                size="small"
                title={
                  <Space size={8} wrap>
                    <Text code style={{ fontSize: 12 }}>
                      {activeEntry.path}
                    </Text>
                    <Tag variant="filled" color={KIND_COLOR[activeEntry.kind]} style={{ margin: 0 }}>
                      {activeEntry.kind}
                    </Tag>
                    {isDirty && (
                      <Tag variant="filled" color="orange" style={{ margin: 0 }}>
                        Modified
                      </Tag>
                    )}
                  </Space>
                }
                extra={
                  <Space size="small">
                    <Button
                      size="small"
                      icon={<UndoOutlined />}
                      disabled={!isDirty}
                      onClick={() => setDraftRaw(activeEntry.raw)}
                    >
                      Revert
                    </Button>
                    <Button
                      size="small"
                      type="primary"
                      icon={<SaveOutlined />}
                      loading={saving}
                      disabled={!isDirty}
                      onClick={handleSave}
                    >
                      Save file
                    </Button>
                  </Space>
                }
              >
                <textarea
                  value={draftRaw}
                  onChange={(e) => setDraftRaw(e.target.value)}
                  spellCheck={false}
                  style={{
                    width: '100%',
                    height: 540,
                    padding: 14,
                    borderRadius: token.borderRadiusSM,
                    border: `1px solid ${token.colorBorderSecondary}`,
                    backgroundColor: isDark ? '#0b1120' : '#0f172a',
                    color: '#e2e8f0',
                    fontFamily: "'JetBrains Mono', ui-monospace, monospace",
                    fontSize: 13,
                    lineHeight: 1.6,
                    outline: 'none',
                    resize: 'vertical'
                  }}
                />
              </Card>
            )}
          </Col>
        </Row>
      </Flex>

      <Modal
        title="Create Raw File"
        open={createOpen}
        onOk={handleCreate}
        onCancel={() => setCreateOpen(false)}
        confirmLoading={creating}
        okText="Create"
        destroyOnHidden
      >
        <Form layout="vertical" size="small" style={{ paddingTop: 8 }}>
          <Form.Item
            label="File path (relative to repo root)"
            extra="Routes automatically to content, data, layouts, or config based on prefix."
          >
            <Input
              value={newPathInput}
              onChange={(e) => setNewPathInput(e.target.value)}
              placeholder="e.g. layouts/shortcodes/callout.html"
              className="font-mono"
              onPressEnter={handleCreate}
            />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
};
