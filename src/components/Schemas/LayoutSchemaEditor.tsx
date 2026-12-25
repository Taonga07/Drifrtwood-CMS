import React, { useMemo, useState } from 'react';
import {
  Alert,
  App,
  Button,
  Col,
  Empty,
  Flex,
  Form,
  Input,
  Modal,
  Row,
  Select,
  Space,
  Switch,
  Tag,
  Tooltip,
  Typography,
  theme
} from 'antd';
import {
  CodeOutlined,
  PlusOutlined,
  SaveOutlined,
  SearchOutlined,
  ThunderboltOutlined,
  WarningOutlined
} from '@ant-design/icons';
import { BlockSchemaDef, HugoLayoutFile } from '../../types';
import {
  inferSchemaFromLayoutFile,
  writeSchemaToFileContent
} from '../../services/fileSchemaParser';
import { FieldListEditor } from './FieldListEditor';
import { LiveBlockPreview } from './LexicalBlockPreviewModal';

const { Text } = Typography;

interface LayoutSchemaEditorProps {
  files: HugoLayoutFile[];
  selectedPath: string;
  draft: BlockSchemaDef | null;
  saving: boolean;
  isDark?: boolean;
  folderHint?: string;
  onSelectFile: (file: HugoLayoutFile) => void;
  onDraftChange: (next: BlockSchemaDef) => void;
  onSave: () => void;
  onCreateFile?: () => void;
  onAutoGenerateAll?: () => Promise<void>;
}

export const LayoutSchemaEditor: React.FC<LayoutSchemaEditorProps> = ({
  files,
  selectedPath,
  draft,
  saving,
  isDark = false,
  folderHint = 'layouts/shortcodes',
  onSelectFile,
  onDraftChange,
  onSave,
  onCreateFile,
  onAutoGenerateAll
}) => {
  const { message } = App.useApp();
  const { token } = theme.useToken();
  const [search, setSearch] = useState('');
  const [rawOpen, setRawOpen] = useState(false);
  const [autoGeneratingAll, setAutoGeneratingAll] = useState(false);

  const filteredFiles = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return files;
    return files.filter(
      (file) =>
        file.name.toLowerCase().includes(q) ||
        file.path.toLowerCase().includes(q) ||
        (file.schema?.label || '').toLowerCase().includes(q)
    );
  }, [files, search]);

  const activeFile = useMemo(
    () => files.find((f) => f.path === selectedPath) || null,
    [files, selectedPath]
  );

  const subShortcodeOptions = useMemo(
    () =>
      files
        .filter((f) => f.path !== selectedPath)
        .map((f) => ({
          value: f.name,
          label: f.schema?.label ? `${f.schema.label} (${f.name})` : f.name
        })),
    [files, selectedPath]
  );

  const hasBody = Boolean(
    draft && (draft.selfClosing === false || (draft.allowedShortcodes?.length || 0) > 0)
  );
  const isEditable = draft?.options?.editable !== false;
  const paramCount = (draft?.params || []).length;
  const isNameOnly = !hasBody && paramCount === 0;

  const rawPreview = useMemo(() => {
    if (!activeFile || !draft) return '';
    return writeSchemaToFileContent(activeFile.raw, activeFile.path, {
      label: draft.label,
      description: draft.description,
      selfClosing: !hasBody,
      allowedShortcodes:
        hasBody && draft.allowedShortcodes?.length ? draft.allowedShortcodes : undefined,
      options: { editable: isEditable, allowBodyEdit: hasBody },
      params: draft.params || []
    });
  }, [activeFile, draft, hasBody, isEditable]);

  if (files.length === 0) {
    const resolvedFolder = folderHint.replace(/\/+$/, '') + '/';
    return (
      <div style={{ padding: '48px 0' }}>
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description={
            <Text type="secondary">
              No shortcodes found in <Text code>{resolvedFolder}</Text>
            </Text>
          }
        >
          {onCreateFile && (
            <Button size="small" type="primary" icon={<PlusOutlined />} onClick={onCreateFile}>
              Add shortcode
            </Button>
          )}
        </Empty>
      </div>
    );
  }

  const patchDraft = (patch: Partial<BlockSchemaDef>) => {
    if (!draft) return;
    onDraftChange({ ...draft, ...patch });
  };

  const handleToggleBody = (checked: boolean) => {
    if (!draft) return;
    patchDraft({
      selfClosing: !checked,
      allowedShortcodes: checked ? draft.allowedShortcodes || [] : [],
      options: {
        ...draft.options,
        editable: isEditable,
        allowBodyEdit: checked
      }
    });
  };

  const handleToggleEditable = (checked: boolean) => {
    if (!draft) return;
    patchDraft({
      options: {
        ...draft.options,
        editable: checked,
        allowBodyEdit: hasBody
      }
    });
  };

  const handleAutoGenerate = () => {
    if (!activeFile || !draft) return;
    const inferred = inferSchemaFromLayoutFile(activeFile);
    const existingKeys = new Set((draft.params || []).map((p) => p.key.toLowerCase()));
    const newParams = inferred.params.filter((p) => !existingKeys.has(p.key.toLowerCase()));

    const patch: Partial<BlockSchemaDef> = {};
    if (!draft.label || draft.label === activeFile.name) {
      patch.label = activeFile.name
        .replace(/[-_]+/g, ' ')
        .replace(/\b\w/g, (c) => c.toUpperCase());
    }
    if (newParams.length > 0) {
      patch.params = [...(draft.params || []), ...newParams];
    }
    if (inferred.selfClosing === false) {
      patch.selfClosing = false;
      patch.options = { ...draft.options, editable: isEditable, allowBodyEdit: true };
    }

    if (Object.keys(patch).length > 0) {
      patchDraft(patch);
    }

    if (inferred.params.length === 0 && inferred.selfClosing !== false) {
      message.info(`No parameters or body detected in ${activeFile.name}`);
    } else if (newParams.length === 0 && inferred.selfClosing !== false) {
      message.info(`All ${inferred.params.length} detected parameter(s) are already listed`);
    } else {
      const parts: string[] = [];
      if (newParams.length > 0) parts.push(`${newParams.length} parameter(s)`);
      if (inferred.selfClosing === false) parts.push('body');
      message.success(`Auto-generated ${parts.join(' and ')} from ${activeFile.name}`);
    }
  };

  const handleAutoGenerateAll = async () => {
    if (!onAutoGenerateAll) return;
    setAutoGeneratingAll(true);
    try {
      await onAutoGenerateAll();
    } catch (e: any) {
      message.error(`Could not auto-generate schemas: ${e?.message || 'Unknown error'}`);
    } finally {
      setAutoGeneratingAll(false);
    }
  };

  return (
    <>
      <Row gutter={[16, 16]} align="top">
        {/* Sidebar list */}
        <Col xs={24} lg={6} xl={5} className="min-w-0">
          <div
            className="border-b lg:border-b-0 lg:border-r pb-3 lg:pb-0 lg:pr-4"
            style={{ borderColor: token.colorBorderSecondary }}
          >
            <Flex vertical gap={8}>
              <Flex gap={6}>
                <Input
                  size="small"
                  allowClear
                  prefix={<SearchOutlined style={{ color: token.colorTextTertiary }} />}
                  placeholder="Search shortcodes…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                {onCreateFile && (
                  <Tooltip title="Add shortcode">
                    <Button
                      size="small"
                      type="primary"
                      icon={<PlusOutlined />}
                      onClick={onCreateFile}
                    />
                  </Tooltip>
                )}
              </Flex>

              {onAutoGenerateAll && (
                <Button
                  size="small"
                  type="dashed"
                  block
                  icon={<ThunderboltOutlined />}
                  loading={autoGeneratingAll}
                  onClick={handleAutoGenerateAll}
                >
                  Auto-generate missing
                </Button>
              )}

              <div className="max-h-[220px] lg:max-h-[600px] overflow-y-auto">
                {filteredFiles.length === 0 ? (
                  <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No matches" />
                ) : (
                  <Flex vertical gap={2}>
                    {filteredFiles.map((file) => {
                      const isSelected = file.path === selectedPath;
                      const count = file.schema?.params?.length || 0;
                      const missing = !file.hasSchema;
                      const invalid = Boolean(file.schemaError);
                      const fileHasBody =
                        file.schema?.selfClosing === false ||
                        Boolean(file.schema?.allowedShortcodes?.length);
                      return (
                        <div
                          key={file.path}
                          onClick={() => onSelectFile(file)}
                          style={{
                            cursor: 'pointer',
                            padding: '7px 10px',
                            borderRadius: token.borderRadiusSM,
                            backgroundColor: isSelected ? token.controlItemBgActive : 'transparent',
                            transition: 'background-color 0.15s ease'
                          }}
                        >
                          <Flex justify="space-between" align="center" gap={8}>
                            <Text strong={isSelected} ellipsis style={{ fontSize: 13 }}>
                              {file.schema?.label || file.name}
                            </Text>
                            {invalid ? (
                              <Tag color="error" variant="filled" style={{ margin: 0, fontSize: 10 }}>
                                Invalid
                              </Tag>
                            ) : missing ? (
                              <Tag
                                color="warning"
                                variant="filled"
                                style={{ margin: 0, fontSize: 10, flexShrink: 0 }}
                              >
                                Missing
                              </Tag>
                            ) : !fileHasBody && count === 0 ? (
                              <Text type="secondary" style={{ fontSize: 11, flexShrink: 0 }}>
                                Name only
                              </Text>
                            ) : (
                              <Tag
                                variant="filled"
                                className="tabular-nums"
                                style={{ margin: 0, fontSize: 10, flexShrink: 0 }}
                              >
                                {count}
                              </Tag>
                            )}
                          </Flex>
                        </div>
                      );
                    })}
                  </Flex>
                )}
              </div>
            </Flex>
          </div>
        </Col>

        {/* Main editor + inline live preview */}
        <Col xs={24} lg={18} xl={19} className="min-w-0">
          {!activeFile || !draft ? (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description="Select a shortcode to edit its schema."
            />
          ) : (
            <Flex vertical gap={14} className="min-w-0">
              {/* Header row */}
              <Flex
                justify="space-between"
                align="center"
                gap={8}
                wrap
                style={{
                  paddingBottom: 10,
                  borderBottom: `1px solid ${token.colorBorderSecondary}`
                }}
              >
                <Space size={8} wrap className="min-w-0">
                  <Text strong style={{ fontSize: 15 }}>
                    {draft.label || activeFile.name}
                  </Text>
                  <Text type="secondary" code style={{ fontSize: 11, wordBreak: 'break-all' }}>
                    {activeFile.path}
                  </Text>
                  {isNameOnly && (
                    <Tag variant="filled" style={{ margin: 0, fontSize: 11 }}>
                      Name only
                    </Tag>
                  )}
                </Space>
                <Space size={6} wrap>
                  {activeFile.hasSchema && (
                    <Button
                      size="small"
                      icon={<ThunderboltOutlined />}
                      onClick={handleAutoGenerate}
                    >
                      Auto-generate
                    </Button>
                  )}
                  <Button size="small" icon={<CodeOutlined />} onClick={() => setRawOpen(true)}>
                    Raw
                  </Button>
                  <Button
                    size="small"
                    type="primary"
                    icon={<SaveOutlined />}
                    loading={saving}
                    onClick={onSave}
                  >
                    Save
                  </Button>
                </Space>
              </Flex>

              {activeFile.schemaError ? (
                <Alert
                  type="error"
                  showIcon
                  icon={<WarningOutlined />}
                  title="Schema parse error"
                  description={activeFile.schemaError}
                />
              ) : !activeFile.hasSchema ? (
                <Alert
                  type="warning"
                  showIcon
                  title="No schema saved in this shortcode yet"
                  description="Auto-generate reads .Get, .Params, and .Inner directly from the template file."
                  action={
                    <Button
                      size="small"
                      type="primary"
                      icon={<ThunderboltOutlined />}
                      onClick={handleAutoGenerate}
                    >
                      Auto-generate from template
                    </Button>
                  }
                />
              ) : null}

              <Row gutter={[16, 16]} align="top">
                {/* Editor column */}
                <Col xs={24} xl={13} className="min-w-0">
                  <Flex vertical gap={14} className="min-w-0">
                    <div
                      style={{
                        padding: 12,
                        borderRadius: token.borderRadiusLG,
                        border: `1px solid ${token.colorBorderSecondary}`,
                        backgroundColor: token.colorFillQuaternary
                      }}
                    >
                      <Form layout="vertical" size="small">
                        <Row gutter={[12, 0]} align="bottom">
                          <Col xs={24} sm={12}>
                            <Form.Item label="Label" style={{ marginBottom: 8 }}>
                              <Input
                                value={draft.label || ''}
                                onChange={(e) => patchDraft({ label: e.target.value })}
                                placeholder={activeFile.name}
                              />
                            </Form.Item>
                          </Col>
                          <Col xs={24} sm={12}>
                            <Form.Item label="Description" style={{ marginBottom: 8 }}>
                              <Input
                                value={draft.description || ''}
                                onChange={(e) => patchDraft({ description: e.target.value })}
                                placeholder="Shown inside editor form"
                              />
                            </Form.Item>
                          </Col>
                          <Col span={24}>
                            <Flex gap={18} align="center" wrap style={{ paddingTop: 2 }}>
                              <Space size={6}>
                                <Switch size="small" checked={hasBody} onChange={handleToggleBody} />
                                <Text style={{ fontSize: 12 }}>Accepts inner body</Text>
                              </Space>
                              {!isNameOnly && (
                                <Space size={6}>
                                  <Switch
                                    size="small"
                                    checked={isEditable}
                                    onChange={handleToggleEditable}
                                  />
                                  <Text style={{ fontSize: 12 }}>Editable in page editor</Text>
                                </Space>
                              )}
                            </Flex>
                          </Col>
                        </Row>

                        {hasBody && (
                          <Row gutter={[12, 0]} style={{ marginTop: 10 }}>
                            <Col span={24}>
                              <Form.Item
                                label="Allowed nested shortcodes"
                                extra={
                                  <Text type="secondary" style={{ fontSize: 11 }}>
                                    Leave empty for free text, or restrict the body to specific sub-shortcodes.
                                  </Text>
                                }
                                style={{ marginBottom: 0 }}
                              >
                                <Select
                                  mode="multiple"
                                  allowClear
                                  value={draft.allowedShortcodes || []}
                                  onChange={(allowedShortcodes) => patchDraft({ allowedShortcodes })}
                                  options={subShortcodeOptions}
                                  placeholder="Allow any content, or pick sub-shortcodes…"
                                />
                              </Form.Item>
                            </Col>
                          </Row>
                        )}
                      </Form>
                    </div>

                    <Flex vertical gap={8}>
                      <Text strong style={{ fontSize: 13 }}>
                        Parameters{' '}
                        <Text type="secondary" className="tabular-nums" style={{ fontWeight: 400 }}>
                          ({draft.params?.length || 0})
                        </Text>
                      </Text>
                      <FieldListEditor
                        fields={draft.params || []}
                        onChange={(params) => patchDraft({ params })}
                        addLabel="Add parameter"
                      />
                    </Flex>
                  </Flex>
                </Col>

                {/* Live inline preview column */}
                <Col xs={24} xl={11} className="min-w-0">
                  <div className="xl:sticky xl:top-4">
                    <LiveBlockPreview file={activeFile} draft={draft} isDark={isDark} />
                  </div>
                </Col>
              </Row>
            </Flex>
          )}
        </Col>
      </Row>

      {activeFile && (
        <Modal
          open={rawOpen}
          onCancel={() => setRawOpen(false)}
          footer={<Button onClick={() => setRawOpen(false)}>Close</Button>}
          width={680}
          destroyOnHidden
          title={
            <Space size={8}>
              <CodeOutlined />
              <span>Raw file</span>
              <Text code style={{ fontSize: 12 }}>
                {activeFile.path}
              </Text>
            </Space>
          }
        >
          <pre
            style={{
              padding: 12,
              borderRadius: token.borderRadiusSM,
              backgroundColor: token.colorFillTertiary,
              border: `1px solid ${token.colorBorderSecondary}`,
              color: token.colorText,
              fontFamily: "'JetBrains Mono', ui-monospace, monospace",
              fontSize: 11,
              lineHeight: 1.6,
              overflowX: 'auto',
              maxHeight: 480,
              margin: '8px 0 0'
            }}
          >
            {rawPreview}
          </pre>
        </Modal>
      )}
    </>
  );
};
