import React, { useEffect, useMemo, useState } from 'react';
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
  Segmented,
  Space,
  Tag,
  Typography,
  theme
} from 'antd';
import {
  CodeOutlined,
  EditOutlined,
  EyeOutlined,
  SaveOutlined,
  SearchOutlined,
  ThunderboltOutlined,
  WarningOutlined
} from '@ant-design/icons';
import { BlockSchemaDef, HugoDataFile } from '../../types';
import {
  parseDataSchemaFromFileContent,
  stripJsonSchemaKey,
  writeDataSchemaToFileContent
} from '../../services/fileSchemaParser';
import { inferDataSchemaFromSample } from '../../services/schemaService';
import { FieldListEditor } from './FieldListEditor';
import { LiveFormFieldsPreview, sampleValueForField } from './LexicalBlockPreviewModal';

const { Text } = Typography;

interface DataSchemaTabProps {
  dataFiles: HugoDataFile[];
  dataPath?: string;
  onSaveDataFile: (
    filePath: string,
    rawContent: string,
    commitMsg: string,
    triggerDeploy?: boolean,
    sha?: string
  ) => Promise<void>;
  onAutoGenerateAll?: () => Promise<void>;
}

function buildDraftFromDataFile(file: HugoDataFile, schema?: BlockSchemaDef): BlockSchemaDef {
  const cleanParsed = stripJsonSchemaKey(file.parsed);
  return {
    label: schema?.label ?? file.name,
    description: schema?.description ?? '',
    mode: schema?.mode ?? (Array.isArray(cleanParsed) ? 'list' : 'object'),
    params: (schema?.params || []).map((p) => ({ ...p }))
  };
}

function seedPreviewValues(file: HugoDataFile | null, draft: BlockSchemaDef | null): Record<string, any> {
  if (!draft) return {};
  const clean = file ? stripJsonSchemaKey(file.parsed) : null;
  const sampleRecord = Array.isArray(clean)
    ? clean.find((item) => item && typeof item === 'object' && !Array.isArray(item)) || {}
    : clean && typeof clean === 'object'
    ? clean
    : {};
  const values: Record<string, any> = {};
  for (const field of draft.params || []) {
    if (!field.key) continue;
    const rawVal = sampleRecord[field.key];
    if (rawVal !== undefined && rawVal !== null && rawVal !== '') {
      values[field.key] = Array.isArray(rawVal) ? rawVal.join(', ') : rawVal;
    } else {
      values[field.key] = sampleValueForField(field);
    }
  }
  return values;
}

export const DataSchemaTab: React.FC<DataSchemaTabProps> = ({
  dataFiles,
  dataPath = 'data',
  onSaveDataFile,
  onAutoGenerateAll
}) => {
  const { message } = App.useApp();
  const { token } = theme.useToken();
  const [selectedPath, setSelectedPath] = useState<string>(dataFiles[0]?.path || '');
  const [draft, setDraft] = useState<BlockSchemaDef | null>(null);
  const [showRawPreview, setShowRawPreview] = useState(false);
  const [saving, setSaving] = useState(false);
  const [autoGeneratingAll, setAutoGeneratingAll] = useState(false);
  const [search, setSearch] = useState('');
  const [previewMode, setPreviewMode] = useState<'form' | 'raw'>('form');
  const [previewValues, setPreviewValues] = useState<Record<string, any>>({});

  const fileMeta = useMemo(() => {
    const map = new Map<
      string,
      {
        hasSchema: boolean;
        schema?: BlockSchemaDef;
        schemaError?: string;
        supportsInline: boolean;
      }
    >();
    for (const df of dataFiles) {
      map.set(df.path, parseDataSchemaFromFileContent(df.raw, df.path));
    }
    return map;
  }, [dataFiles]);

  const filteredFiles = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return dataFiles;
    return dataFiles.filter((file) => {
      const meta = fileMeta.get(file.path);
      return (
        file.name.toLowerCase().includes(q) ||
        file.path.toLowerCase().includes(q) ||
        (meta?.schema?.label || '').toLowerCase().includes(q)
      );
    });
  }, [dataFiles, fileMeta, search]);

  useEffect(() => {
    if (dataFiles.length === 0) {
      setSelectedPath('');
      setDraft(null);
      return;
    }
    const target = dataFiles.find((f) => f.path === selectedPath) || dataFiles[0];
    if (target.path !== selectedPath || !draft) {
      setSelectedPath(target.path);
      const parsedMeta = fileMeta.get(target.path);
      const nextDraft = buildDraftFromDataFile(target, parsedMeta?.schema);
      setDraft(nextDraft);
      setPreviewValues(seedPreviewValues(target, nextDraft));
    }
  }, [dataFiles, selectedPath]);

  const activeFile = useMemo(
    () => dataFiles.find((f) => f.path === selectedPath) || null,
    [dataFiles, selectedPath]
  );

  // Keep preview values synced when fields change while preserving custom preview edits
  useEffect(() => {
    if (!draft) return;
    setPreviewValues((prev) => {
      const seeded = seedPreviewValues(activeFile, draft);
      const next: Record<string, any> = {};
      for (const f of draft.params || []) {
        if (!f.key) continue;
        next[f.key] = prev[f.key] !== undefined ? prev[f.key] : seeded[f.key];
      }
      return next;
    });
  }, [activeFile?.path, draft?.params]);

  const activeMeta = activeFile ? fileMeta.get(activeFile.path) : undefined;

  const previewContent = useMemo(
    () =>
      activeFile && draft ? writeDataSchemaToFileContent(activeFile.raw, activeFile.path, draft) : '',
    [activeFile, draft]
  );

  const handleSelectFile = (file: HugoDataFile) => {
    setSelectedPath(file.path);
    const meta = fileMeta.get(file.path);
    const nextDraft = buildDraftFromDataFile(file, meta?.schema);
    setDraft(nextDraft);
    setPreviewValues(seedPreviewValues(file, nextDraft));
    setShowRawPreview(false);
  };

  const patchDraft = (patch: Partial<BlockSchemaDef>) => {
    if (!draft) return;
    setDraft({ ...draft, ...patch });
  };

  const handleAutoGenerate = () => {
    if (!activeFile || !draft) return;
    const sample = stripJsonSchemaKey(activeFile.parsed);
    const inferred = inferDataSchemaFromSample(activeFile.path, sample);
    const nextDraft: BlockSchemaDef = {
      ...draft,
      label: !draft.label || draft.label === activeFile.name ? inferred.label : draft.label,
      mode: inferred.mode,
      params: inferred.fields
    };
    setDraft(nextDraft);
    setPreviewValues(seedPreviewValues(activeFile, nextDraft));
    message.success(`Auto-generated ${inferred.fields.length} field(s) from ${activeFile.name}`);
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

  const handleSave = async () => {
    if (!activeFile || !draft || activeMeta?.supportsInline === false) return;
    setSaving(true);
    try {
      const nextRaw = writeDataSchemaToFileContent(activeFile.raw, activeFile.path, draft);
      await onSaveDataFile(
        activeFile.path,
        nextRaw,
        `chore(schema): update schema in ${activeFile.path}`,
        false,
        activeFile.sha
      );
      message.success(`Saved schema into ${activeFile.path}`);
    } catch (e: any) {
      message.error(`Could not save schema: ${e.message || 'Unknown error'}`);
    } finally {
      setSaving(false);
    }
  };

  const isJsonArrayUnsupported = activeMeta?.supportsInline === false;

  if (dataFiles.length === 0) {
    return (
      <div style={{ padding: '48px 0' }}>
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description={
            <Text type="secondary">
              No data files found in <Text code>{dataPath.replace(/\/+$/, '')}/</Text>
            </Text>
          }
        />
      </div>
    );
  }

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
              <Input
                size="small"
                allowClear
                prefix={<SearchOutlined style={{ color: token.colorTextTertiary }} />}
                placeholder="Search data files…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />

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
                      const meta = fileMeta.get(file.path);
                      const fieldCount = meta?.schema?.params?.length || 0;
                      const invalid = Boolean(meta?.schemaError);
                      const missing = !meta?.hasSchema;
                      return (
                        <div
                          key={file.path}
                          onClick={() => handleSelectFile(file)}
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
                              {meta?.schema?.label || file.name}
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
                            ) : (
                              <Tag
                                variant="filled"
                                className="tabular-nums"
                                style={{ margin: 0, fontSize: 10, flexShrink: 0 }}
                              >
                                {fieldCount}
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

        {/* Main editor + live inline preview */}
        <Col xs={24} lg={18} xl={19} className="min-w-0">
          {!activeFile || !draft ? (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description="Select a data file to edit its schema."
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
                </Space>
                <Space size={6} wrap>
                  {activeMeta?.hasSchema && !isJsonArrayUnsupported && (
                    <Button
                      size="small"
                      icon={<ThunderboltOutlined />}
                      onClick={handleAutoGenerate}
                    >
                      Auto-generate
                    </Button>
                  )}
                  <Button
                    size="small"
                    icon={<CodeOutlined />}
                    disabled={isJsonArrayUnsupported}
                    onClick={() => setShowRawPreview(true)}
                  >
                    Raw
                  </Button>
                  <Button
                    size="small"
                    type="primary"
                    icon={<SaveOutlined />}
                    loading={saving}
                    disabled={isJsonArrayUnsupported}
                    onClick={handleSave}
                  >
                    Save
                  </Button>
                </Space>
              </Flex>

              {isJsonArrayUnsupported ? (
                <Alert
                  type="warning"
                  showIcon
                  icon={<WarningOutlined />}
                  title="JSON array root cannot store an inline schema"
                  description="Convert this file to YAML or TOML to store its schema inside the file."
                />
              ) : activeMeta?.schemaError ? (
                <Alert
                  type="error"
                  showIcon
                  icon={<WarningOutlined />}
                  title="Schema parse error"
                  description={activeMeta.schemaError}
                />
              ) : !activeMeta?.hasSchema ? (
                <Alert
                  type="warning"
                  showIcon
                  title="No schema saved in this data file yet"
                  description="Auto-generate inspects the existing records in this file to detect field types and structure."
                  action={
                    <Button
                      size="small"
                      type="primary"
                      icon={<ThunderboltOutlined />}
                      onClick={handleAutoGenerate}
                    >
                      Auto-generate from data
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
                      <Form layout="vertical" size="small" disabled={isJsonArrayUnsupported}>
                        <Row gutter={[12, 0]}>
                          <Col xs={24} sm={9}>
                            <Form.Item label="Label" style={{ marginBottom: 8 }}>
                              <Input
                                value={draft.label || ''}
                                onChange={(e) => patchDraft({ label: e.target.value })}
                                placeholder={activeFile.name}
                              />
                            </Form.Item>
                          </Col>
                          <Col xs={24} sm={7}>
                            <Form.Item label="Structure" style={{ marginBottom: 8 }}>
                              <Segmented
                                block
                                value={draft.mode || 'object'}
                                onChange={(val) => patchDraft({ mode: val as 'list' | 'object' })}
                                options={[
                                  { label: 'List', value: 'list' },
                                  { label: 'Object', value: 'object' }
                                ]}
                              />
                            </Form.Item>
                          </Col>
                          <Col xs={24} sm={8}>
                            <Form.Item label="Description" style={{ marginBottom: 8 }}>
                              <Input
                                value={draft.description || ''}
                                onChange={(e) => patchDraft({ description: e.target.value })}
                                placeholder="Optional hint"
                              />
                            </Form.Item>
                          </Col>
                        </Row>
                      </Form>
                    </div>

                    <Flex vertical gap={8}>
                      <Text strong style={{ fontSize: 13 }}>
                        Fields{' '}
                        <Text type="secondary" className="tabular-nums" style={{ fontWeight: 400 }}>
                          ({draft.params?.length || 0})
                        </Text>
                      </Text>
                      <FieldListEditor
                        fields={draft.params || []}
                        onChange={(params) => patchDraft({ params })}
                        addLabel="Add field"
                      />
                    </Flex>
                  </Flex>
                </Col>

                {/* Live inline preview column */}
                <Col xs={24} xl={11} className="min-w-0">
                  <div className="xl:sticky xl:top-4">
                    <Flex
                      vertical
                      gap={10}
                      style={{
                        padding: 14,
                        borderRadius: token.borderRadiusLG,
                        border: `1px solid ${token.colorBorderSecondary}`,
                        backgroundColor: token.colorFillQuaternary
                      }}
                    >
                      <Flex justify="space-between" align="center" gap={8} wrap>
                        <Space size={6}>
                          <EyeOutlined style={{ color: token.colorPrimary }} />
                          <Text strong style={{ fontSize: 13 }}>
                            Live data preview
                          </Text>
                          <Tag variant="filled" color="blue" style={{ margin: 0, fontSize: 10 }}>
                            {draft.mode === 'list' ? 'List item' : 'Object'}
                          </Tag>
                        </Space>
                        <Segmented
                          size="small"
                          value={previewMode}
                          onChange={(v) => setPreviewMode(v as 'form' | 'raw')}
                          options={[
                            { value: 'form', icon: <EditOutlined />, label: 'Form' },
                            { value: 'raw', icon: <CodeOutlined />, label: 'Raw' }
                          ]}
                        />
                      </Flex>

                      {previewMode === 'form' ? (
                        <div
                          style={{
                            padding: 12,
                            borderRadius: token.borderRadius,
                            border: `1px solid ${token.colorBorderSecondary}`,
                            backgroundColor: token.colorBgContainer
                          }}
                        >
                          {draft.description && (
                            <Text
                              type="secondary"
                              style={{ display: 'block', marginBottom: 10, fontSize: 12 }}
                            >
                              {draft.description}
                            </Text>
                          )}
                          <LiveFormFieldsPreview
                            fields={draft.params || []}
                            values={previewValues}
                            editable={!isJsonArrayUnsupported}
                            onChange={(key, val) =>
                              setPreviewValues((prev) => ({ ...prev, [key]: val }))
                            }
                          />
                        </div>
                      ) : (
                        <pre
                          style={{
                            padding: '10px 12px',
                            borderRadius: token.borderRadius,
                            backgroundColor: token.colorBgContainer,
                            border: `1px solid ${token.colorBorderSecondary}`,
                            color: token.colorText,
                            fontFamily: "'JetBrains Mono', ui-monospace, monospace",
                            fontSize: 11,
                            lineHeight: 1.55,
                            overflowX: 'auto',
                            maxHeight: 380,
                            margin: 0
                          }}
                        >
                          {previewContent}
                        </pre>
                      )}
                    </Flex>
                  </div>
                </Col>
              </Row>
            </Flex>
          )}
        </Col>
      </Row>

      {activeFile && !isJsonArrayUnsupported && (
        <Modal
          open={showRawPreview}
          onCancel={() => setShowRawPreview(false)}
          footer={<Button onClick={() => setShowRawPreview(false)}>Close</Button>}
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
            {previewContent}
          </pre>
        </Modal>
      )}
    </>
  );
};
