import React, { useEffect, useMemo, useState } from 'react';
import {
  App,
  Button,
  Card,
  Col,
  Dropdown,
  Empty,
  Flex,
  Form,
  Input,
  Modal,
  Row,
  Select,
  Space,
  Tag,
  Tooltip,
  Typography,
  theme
} from 'antd';
import {
  ArrowLeftOutlined,
  CodeOutlined,
  DeleteOutlined,
  DownloadOutlined,
  DragOutlined,
  EditOutlined,
  FolderOutlined,
  GlobalOutlined,
  MoreOutlined,
  PlusOutlined,
  ReloadOutlined,
  SaveOutlined,
  SearchOutlined,
  UndoOutlined
} from '@ant-design/icons';
import { RawFileEntry } from '../../utils/sidebarConfig';
import { compileSafeRegex, downloadTextFile, isValidRegexPattern } from '../../utils/validation';
import { normalizePath as normDir, getParentDir } from '../../utils/path';

const { Title, Text } = Typography;

interface RawFilesViewProps {
  entries: RawFileEntry[];
  allEntries?: RawFileEntry[];
  title?: string;
  basePath?: string;
  icon?: React.ReactNode;
  isDark?: boolean;
  onSaveEntry: (entry: RawFileEntry, nextRaw: string, commitMsg: string) => Promise<void>;
  onCreateEntry?: (filePath: string, initialRaw: string) => Promise<void>;
  onRenameEntry?: (oldPath: string, newPath: string, kind: RawFileEntry['kind']) => Promise<void>;
  onDeleteEntry?: (entry: RawFileEntry) => Promise<void>;
  onRenameFolder?: (oldPrefix: string, newPrefix: string) => Promise<void>;
  onDeleteFolder?: (folderPrefix: string) => Promise<void>;
  onRefresh?: () => void;
}

const KIND_COLOR: Record<RawFileEntry['kind'], string> = {
  content: 'blue',
  data: 'purple',
  layout: 'cyan',
  config: 'gold'
};

export const RawFilesView: React.FC<RawFilesViewProps> = ({
  entries,
  allEntries,
  title = 'Raw Files',
  basePath = '',
  icon,
  isDark = false,
  onSaveEntry,
  onCreateEntry,
  onRenameEntry,
  onDeleteEntry,
  onRenameFolder,
  onDeleteFolder,
  onRefresh
}) => {
  const { message } = App.useApp();
  const { token } = theme.useToken();
  const [showAll, setShowAll] = useState(false);
  const rootDir = showAll ? '' : normDir(basePath);
  const sourceEntries = showAll && allEntries ? allEntries : entries;

  const [currentDir, setCurrentDir] = useState(rootDir);
  const [search, setSearch] = useState('');
  const [isRegex, setIsRegex] = useState(false);
  const [selectedPath, setSelectedPath] = useState<string>('');
  const [draftRaw, setDraftRaw] = useState('');
  const [saving, setSaving] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [newPathInput, setNewPathInput] = useState('');
  const [creating, setCreating] = useState(false);

  const [renameTarget, setRenameTarget] = useState<{
    kind: 'file' | 'folder';
    entry?: RawFileEntry;
    path: string;
    name: string;
    mode: 'rename' | 'move';
  } | null>(null);
  const [renameValue, setRenameValue] = useState('');

  useEffect(() => {
    setCurrentDir(rootDir);
  }, [rootDir]);

  const activeEntry = useMemo(
    () => sourceEntries.find((e) => e.path === selectedPath) || null,
    [sourceEntries, selectedPath]
  );

  useEffect(() => {
    if (activeEntry) {
      setDraftRaw(activeEntry.raw);
    } else if (sourceEntries.length > 0 && !selectedPath) {
      setSelectedPath(sourceEntries[0].path);
      setDraftRaw(sourceEntries[0].raw);
    }
  }, [activeEntry, sourceEntries, selectedPath]);

  const isDirty = Boolean(activeEntry && draftRaw !== activeEntry.raw);

  const allDirs = useMemo(() => {
    const set = new Set<string>(['']);
    (allEntries || sourceEntries).forEach((e) => {
      const parts = normDir(e.path).split('/');
      parts.pop();
      let acc = '';
      parts.forEach((seg) => {
        acc = acc ? `${acc}/${seg}` : seg;
        set.add(acc);
      });
    });
    return Array.from(set).sort();
  }, [allEntries, sourceEntries]);

  const combinedItems = useMemo(() => {
    const q = search.trim();
    if (q) {
      const re = isRegex ? compileSafeRegex(q, 'i') : null;
      const matches = sourceEntries
        .filter((e) => {
          if (isRegex) return re ? re.test(e.path) || re.test(e.name) : true;
          const lower = q.toLowerCase();
          return e.path.toLowerCase().includes(lower) || e.name.toLowerCase().includes(lower);
        })
        .sort((a, b) => a.path.localeCompare(b.path));
      return {
        folders: [] as { name: string; fullPath: string; count: number }[],
        files: matches
      };
    }

    const folderCounts = new Map<string, number>();
    const direct: RawFileEntry[] = [];
    for (const entry of sourceEntries) {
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

    return {
      folders: Array.from(folderCounts.entries())
        .map(([fullPath, count]) => ({
          name: fullPath.split('/').pop() || fullPath,
          fullPath,
          count
        }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      files: direct.sort((a, b) => a.name.localeCompare(b.name))
    };
  }, [sourceEntries, currentDir, search, isRegex]);

  const canGoUp = currentDir !== rootDir && currentDir.length > 0;
  const handleGoUp = () => {
    if (!canGoUp) return;
    const parent = getParentDir(currentDir);
    setCurrentDir(rootDir && !parent.startsWith(rootDir) ? rootDir : parent);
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

  const handleConfirmRename = async () => {
    if (!renameTarget) return;
    const val = renameValue.trim();
    if (renameTarget.mode === 'rename' && !val) return;
    try {
      if (renameTarget.kind === 'folder' && onRenameFolder) {
        const nextPrefix =
          renameTarget.mode === 'rename'
            ? [getParentDir(renameTarget.path), normDir(val)].filter(Boolean).join('/')
            : [normDir(val), renameTarget.name].filter(Boolean).join('/');
        if (nextPrefix && nextPrefix !== renameTarget.path) {
          await onRenameFolder(renameTarget.path, nextPrefix);
          if (currentDir === renameTarget.path || currentDir.startsWith(`${renameTarget.path}/`)) {
            setCurrentDir(currentDir.replace(renameTarget.path, nextPrefix));
          }
          message.success(`Updated folder to ${nextPrefix}`);
        }
      } else if (renameTarget.entry && onRenameEntry) {
        const nextPath =
          renameTarget.mode === 'rename'
            ? [getParentDir(renameTarget.path), val.replace(/^\/+/, '')].filter(Boolean).join('/')
            : [normDir(val), renameTarget.name].filter(Boolean).join('/');
        if (nextPath && nextPath !== renameTarget.path) {
          await onRenameEntry(renameTarget.path, nextPath, renameTarget.entry.kind);
          if (selectedPath === renameTarget.path) setSelectedPath(nextPath);
          message.success(`Updated path to ${nextPath}`);
        }
      }
      setRenameTarget(null);
    } catch (err: any) {
      message.error(`Failed: ${err?.message || 'Unknown error'}`);
    }
  };

  return (
    <>
      <Flex vertical gap={12}>
        <Card size="small" styles={{ body: { padding: '10px 14px' } }}>
          <Flex justify="space-between" align="center" gap={8} wrap>
            <Space size={8} align="center" wrap>
              <span style={{ fontSize: 16, color: token.colorPrimary, display: 'inline-flex' }}>
                {icon || <CodeOutlined />}
              </span>
              <Title level={5} style={{ margin: 0 }}>
                {showAll ? 'All Raw Files' : title}
              </Title>
              <Text type="secondary" className="font-mono text-[11px] tabular-nums">
                {sourceEntries.length} files{rootDir ? ` in /${rootDir}` : ''}
              </Text>
              {normDir(basePath) && (
                <Button
                  size="small"
                  type={showAll ? 'primary' : 'default'}
                  ghost={showAll}
                  icon={<GlobalOutlined />}
                  onClick={() => setShowAll((v) => !v)}
                >
                  All files
                </Button>
              )}
            </Space>
            <Space size={6}>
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
              {onRefresh && <Button size="small" icon={<ReloadOutlined />} onClick={onRefresh} />}
            </Space>
          </Flex>
        </Card>

        <Row gutter={[12, 12]} align="top">
          <Col xs={24} lg={8}>
            <Card size="small" styles={{ body: { padding: 8 } }}>
              <Flex vertical gap={6}>
                <Input
                  size="small"
                  allowClear
                  prefix={<SearchOutlined style={{ color: token.colorTextTertiary }} />}
                  suffix={
                    <Tooltip title="Toggle regex search">
                      <button
                        type="button"
                        onClick={() => setIsRegex((v) => !v)}
                        className={`px-1 rounded text-[10px] font-mono border-0 cursor-pointer ${
                          isRegex ? 'bg-blue-500 text-white' : 'bg-transparent text-slate-400'
                        }`}
                      >
                        .*
                      </button>
                    </Tooltip>
                  }
                  status={isRegex && search && !isValidRegexPattern(search) ? 'error' : undefined}
                  placeholder={isRegex ? 'Regex…' : 'Search files…'}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />

                {!search.trim() && (
                  <Flex align="center" gap={4}>
                    {canGoUp && (
                      <Button size="small" type="text" icon={<ArrowLeftOutlined />} onClick={handleGoUp} />
                    )}
                    <Text code ellipsis style={{ fontSize: 11 }}>
                      /{currentDir || ''}
                    </Text>
                  </Flex>
                )}

                <div style={{ maxHeight: 560, overflowY: 'auto' }}>
                  {combinedItems.folders.length === 0 && combinedItems.files.length === 0 ? (
                    <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No matching files" />
                  ) : (
                    <Flex vertical>
                      {combinedItems.folders.map((folder) => (
                        <div
                          key={folder.fullPath}
                          onClick={() => setCurrentDir(folder.fullPath)}
                          className={`cursor-pointer px-2 py-1.5 rounded flex items-center justify-between gap-2 transition-colors ${
                            isDark ? 'hover:bg-slate-800' : 'hover:bg-slate-50'
                          }`}
                        >
                          <Space size={6} className="min-w-0">
                            <FolderOutlined style={{ color: '#f59e0b' }} />
                            <Text strong ellipsis style={{ fontSize: 12 }}>
                              {folder.name}
                            </Text>
                          </Space>
                          <Space size={4} onClick={(e) => e.stopPropagation()}>
                            <Text type="secondary" className="tabular-nums text-[10px]">
                              {folder.count}
                            </Text>
                            {(onRenameFolder || onDeleteFolder) && (
                              <Dropdown
                                trigger={['click']}
                                menu={{
                                  items: [
                                    ...(onRenameFolder
                                      ? [
                                          {
                                            key: 'rename',
                                            icon: <EditOutlined />,
                                            label: 'Rename',
                                            onClick: () => {
                                              setRenameTarget({
                                                kind: 'folder',
                                                path: folder.fullPath,
                                                name: folder.name,
                                                mode: 'rename'
                                              });
                                              setRenameValue(folder.name);
                                            }
                                          },
                                          {
                                            key: 'move',
                                            icon: <DragOutlined />,
                                            label: 'Move',
                                            onClick: () => {
                                              setRenameTarget({
                                                kind: 'folder',
                                                path: folder.fullPath,
                                                name: folder.name,
                                                mode: 'move'
                                              });
                                              setRenameValue(getParentDir(folder.fullPath));
                                            }
                                          }
                                        ]
                                      : []),
                                    ...(onDeleteFolder
                                      ? [
                                          { type: 'divider' as const },
                                          {
                                            key: 'delete',
                                            danger: true,
                                            icon: <DeleteOutlined />,
                                            label: 'Delete folder',
                                            onClick: () =>
                                              Modal.confirm({
                                                title: `Delete folder "${folder.name}"?`,
                                                content: `Removes ${folder.count} file(s).`,
                                                okButtonProps: { danger: true },
                                                onOk: () => onDeleteFolder(folder.fullPath)
                                              })
                                          }
                                        ]
                                      : [])
                                  ]
                                }}
                              >
                                <Button size="small" type="text" icon={<MoreOutlined />} className="h-5 w-5 min-w-0 p-0" />
                              </Dropdown>
                            )}
                          </Space>
                        </div>
                      ))}

                      {combinedItems.files.map((entry) => {
                        const isSelected = entry.path === selectedPath;
                        return (
                          <div
                            key={entry.path}
                            onClick={() => {
                              setSelectedPath(entry.path);
                              setDraftRaw(entry.raw);
                            }}
                            style={{
                              backgroundColor: isSelected ? token.controlItemBgActive : undefined
                            }}
                            className={`cursor-pointer px-2 py-1.5 rounded flex items-center justify-between gap-2 transition-colors ${
                              !isSelected ? (isDark ? 'hover:bg-slate-800/70' : 'hover:bg-slate-50') : ''
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <Flex align="center" gap={6}>
                                <Text strong={isSelected} ellipsis style={{ fontSize: 12 }}>
                                  {entry.name}
                                </Text>
                                <Tag
                                  variant="filled"
                                  color={KIND_COLOR[entry.kind]}
                                  style={{ margin: 0, fontSize: 9, lineHeight: '14px', padding: '0 4px' }}
                                >
                                  {entry.kind}
                                </Tag>
                              </Flex>
                              {search.trim() && (
                                <Text type="secondary" ellipsis className="font-mono text-[10px] block">
                                  {entry.path}
                                </Text>
                              )}
                            </div>

                            <div onClick={(e) => e.stopPropagation()}>
                              <Dropdown
                                trigger={['click']}
                                menu={{
                                  items: [
                                    {
                                      key: 'download',
                                      icon: <DownloadOutlined />,
                                      label: 'Download',
                                      onClick: () => downloadTextFile(entry.name, entry.raw)
                                    },
                                    ...(onRenameEntry && entry.kind !== 'config'
                                      ? [
                                          {
                                            key: 'rename',
                                            icon: <EditOutlined />,
                                            label: 'Rename',
                                            onClick: () => {
                                              setRenameTarget({
                                                kind: 'file',
                                                entry,
                                                path: entry.path,
                                                name: entry.name,
                                                mode: 'rename'
                                              });
                                              setRenameValue(entry.name);
                                            }
                                          },
                                          {
                                            key: 'move',
                                            icon: <DragOutlined />,
                                            label: 'Move',
                                            onClick: () => {
                                              setRenameTarget({
                                                kind: 'file',
                                                entry,
                                                path: entry.path,
                                                name: entry.name,
                                                mode: 'move'
                                              });
                                              setRenameValue(getParentDir(entry.path));
                                            }
                                          }
                                        ]
                                      : []),
                                    ...(onDeleteEntry && entry.kind !== 'config'
                                      ? [
                                          { type: 'divider' as const },
                                          {
                                            key: 'delete',
                                            danger: true,
                                            icon: <DeleteOutlined />,
                                            label: 'Delete',
                                            onClick: () =>
                                              Modal.confirm({
                                                title: `Delete "${entry.name}"?`,
                                                okButtonProps: { danger: true },
                                                onOk: () => onDeleteEntry(entry)
                                              })
                                          }
                                        ]
                                      : [])
                                  ]
                                }}
                              >
                                <Button size="small" type="text" icon={<MoreOutlined />} className="h-5 w-5 min-w-0 p-0 text-slate-400" />
                              </Dropdown>
                            </div>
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
                <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Select a file to edit." />
              </Card>
            ) : (
              <Card
                size="small"
                title={
                  <Space size={6} wrap>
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
                  <Space size={6}>
                    <Tooltip title="Download">
                      <Button
                        size="small"
                        icon={<DownloadOutlined />}
                        onClick={() => downloadTextFile(activeEntry.name, draftRaw)}
                      />
                    </Tooltip>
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
                      Save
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
                    height: 520,
                    padding: 12,
                    borderRadius: token.borderRadiusSM,
                    border: `1px solid ${token.colorBorderSecondary}`,
                    backgroundColor: isDark ? '#0b1120' : '#0f172a',
                    color: '#e2e8f0',
                    fontFamily: "'JetBrains Mono', ui-monospace, monospace",
                    fontSize: 12,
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
          <Form.Item label="File path (relative to repo root)">
            <Input
              value={newPathInput}
              onChange={(e) => setNewPathInput(e.target.value)}
              placeholder="layouts/shortcodes/callout.html"
              className="font-mono"
              onPressEnter={handleCreate}
            />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={renameTarget?.mode === 'move' ? 'Move' : 'Rename'}
        open={Boolean(renameTarget)}
        onOk={handleConfirmRename}
        onCancel={() => setRenameTarget(null)}
        okText={renameTarget?.mode === 'move' ? 'Move' : 'Rename'}
        destroyOnHidden
      >
        <Form layout="vertical" size="small" className="pt-2">
          {renameTarget?.mode === 'rename' ? (
            <Form.Item label="New name">
              <Input
                value={renameValue}
                onChange={(e) => setRenameValue(e.target.value)}
                onPressEnter={handleConfirmRename}
                className="font-mono"
                autoFocus
              />
            </Form.Item>
          ) : (
            <Form.Item label="Destination folder">
              <Select
                showSearch
                allowClear
                value={renameValue || undefined}
                onChange={(v) => setRenameValue(v || '')}
                onSearch={(v) => setRenameValue(v)}
                options={allDirs.map((d) => ({ value: d, label: d ? `/${d}` : '/ (Root)' }))}
                className="w-full font-mono"
              />
            </Form.Item>
          )}
        </Form>
      </Modal>
    </>
  );
};
