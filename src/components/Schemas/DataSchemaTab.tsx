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
  Select,
  Space,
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
import { BlockSchemaDef, HugoDataFile } from '../../types';
import {
  parseDataSchemaFromFileContent,
  stripJsonSchemaKey,
  writeDataSchemaToFileContent
} from '../../services/fileSchemaParser';
import { inferDataSchemaFromSample } from '../../services/schemaService';
import { FieldListEditor } from './FieldListEditor';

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

export const DataSchemaTab: React.FC<DataSchemaTabProps> = ({
  dataFiles,
  dataPath = 'data',
  onSaveDataFile
}) => {
  const { message } = App.useApp();
  const { token } = theme.useToken();
  const [selectedPath, setSelectedPath] = useState<string>(dataFiles[0]?.path || '');
  const [draft, setDraft] = useState<BlockSchemaDef | null>(null);
  const [showRawPreview, setShowRawPreview] = useState(false);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newFormat, setNewFormat] = useState<'yaml' | 'toml' | 'json'>('yaml');
  const [newMode, setNewMode] = useState<'list' | 'object'>('list');
  const [creating, setCreating] = useState(false);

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
      setDraft(buildDraftFromDataFile(target, parsedMeta?.schema));
    }
  }, [dataFiles, selectedPath]);

  const activeFile = useMemo(
    () => dataFiles.find((f) => f.path === selectedPath) || null,
    [dataFiles, selectedPath]
  );

  const activeMeta = activeFile ? fileMeta.get(activeFile.path) : undefined;

  const previewContent = useMemo(
    () =>
      activeFile && draft ? writeDataSchemaToFileContent(activeFile.raw, activeFile.path, draft) : '',
    [activeFile, draft]
  );

  const handleSelectFile = (file: HugoDataFile) => {
    setSelectedPath(file.path);
    const meta = fileMeta.get(file.path);
    setDraft(buildDraftFromDataFile(file, meta?.schema));
    setShowRawPreview(false);
  };

  const patchDraft = (patch: Partial<BlockSchemaDef>) => {
    if (!draft) return;
    setDraft({ ...draft, ...patch });
  };

  const handleInferFields = () => {
    if (!activeFile || !draft) return;
    const sample = stripJsonSchemaKey(activeFile.parsed);
    const inferred = inferDataSchemaFromSample(activeFile.path, sample);
    patchDraft({
      mode: inferred.mode,
      params: inferred.fields
    });
    message.success(`Inferred ${inferred.fields.length} field(s) from ${activeFile.name}`);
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

  const handleCreateDataFile = async () => {
    const cleanStem = newName.trim().replace(/\.(ya?ml|json|toml)$/i, '').replace(/^\/+/, '');
    if (!cleanStem) {
      message.warning('Enter a data file name.');
      return;
    }
    const baseDir = dataPath.replace(/\/+$/, '') || 'data';
    const filePath = `${baseDir}/${cleanStem}.${newFormat}`;
    const starterBody =
      newFormat === 'json'
        ? newMode === 'list'
          ? '[]\n'
          : '{\n}\n'
        : newMode === 'list'
        ? '[]\n'
        : '';
    const starterSchema: BlockSchemaDef = {
      label: cleanStem.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
      description: '',
      mode: newMode,
      params: [{ key: 'title', label: 'Title', type: 'string' }]
    };
    const rawContent =
      newFormat === 'json' && newMode === 'list'
        ? starterBody
        : writeDataSchemaToFileContent(starterBody, filePath, starterSchema);

    setCreating(true);
    try {
      await onSaveDataFile(filePath, rawContent, `feat(data): create ${filePath}`, false);
      setSelectedPath(filePath);
      setDraft(starterSchema);
      setCreateOpen(false);
      setNewName('');
      message.success(`Created ${filePath}`);
    } catch (e: any) {
      message.error(`Could not create data file: ${e.message || 'Unknown error'}`);
    } finally {
      setCreating(false);
    }
  };

  const isJsonArrayUnsupported = activeMeta?.supportsInline === false;

  return (
    <>
      <Row gutter={[16, 16]} align="top">
        {/* Flat sidebar list */}
        <Col xs={24} lg={7} className="min-w-0">
          <div className="border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-700 pb-3 lg:pb-0 lg:pr-4">
          <Flex vertical gap={8}>
            <Flex gap={6}>
              <Input
                size="small"
                allowClear
                prefix={<SearchOutlined style={{ color: token.colorTextTertiary }} />}
                placeholder="Search data files…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <Tooltip title="Add data file">
                <Button
                  size="small"
                  type="primary"
                  icon={<PlusOutlined />}
                  onClick={() => setCreateOpen(true)}
                />
              </Tooltip>
            </Flex>

            <div className="max-h-[220px] lg:max-h-[560px] overflow-y-auto">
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
                          backgroundColor: isSelected ? token.controlItemBgActive : 'transparent'
                        }}
                      >
                        <Flex justify="space-between" align="center" gap={8}>
                          <Text strong={isSelected} ellipsis style={{ fontSize: 13 }}>
                            {meta?.schema?.label || file.name}
                          </Text>
                          {invalid ? (
                            <Tag color="error" variant="filled" style={{ margin: 0, fontSize: 11 }}>
                              Invalid
                            </Tag>
                          ) : missing ? (
                            <Text type="secondary" style={{ fontSize: 11, flexShrink: 0 }}>
                              No schema
                            </Text>
                          ) : (
                            <Text type="secondary" className="tabular-nums" style={{ fontSize: 11, flexShrink: 0 }}>
                              {fieldCount}
                            </Text>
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

        {/* Flat editor pane */}
        <Col xs={24} lg={17} className="min-w-0">
          {!activeFile || !draft ? (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description="Select a data file to edit its schema."
            />
          ) : (
            <Flex vertical gap={16} className="min-w-0">
              {/* Header row */}
              <Flex
                justify="space-between"
                align="center"
                gap={8}
                wrap
                style={{
                  paddingBottom: 12,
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
              ) : null}

              {/* Basics */}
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

              {/* Fields */}
              <Flex vertical gap={8}>
                <Flex justify="space-between" align="center">
                  <Text strong style={{ fontSize: 13 }}>
                    Fields{' '}
                    <Text type="secondary" className="tabular-nums" style={{ fontWeight: 400 }}>
                      ({draft.params?.length || 0})
                    </Text>
                  </Text>
                  <Button
                    size="small"
                    type="text"
                    icon={<ThunderboltOutlined />}
                    disabled={isJsonArrayUnsupported}
                    onClick={handleInferFields}
                  >
                    Infer fields
                  </Button>
                </Flex>
                <FieldListEditor
                  fields={draft.params || []}
                  onChange={(params) => patchDraft({ params })}
                  addLabel="Add field"
                />
              </Flex>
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

      <Modal
        title="Add Data File"
        open={createOpen}
        onOk={handleCreateDataFile}
        onCancel={() => setCreateOpen(false)}
        confirmLoading={creating}
        okText="Create"
        destroyOnHidden
      >
        <Form layout="vertical" size="small" style={{ paddingTop: 8 }}>
          <Form.Item label="File name (without extension)">
            <Input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g. team or navigation"
              onPressEnter={handleCreateDataFile}
            />
          </Form.Item>
          <Row gutter={12}>
            <Col span={12}>
              <Form.Item label="Format">
                <Select
                  value={newFormat}
                  onChange={setNewFormat}
                  options={[
                    { value: 'yaml', label: 'YAML (.yaml)' },
                    { value: 'toml', label: 'TOML (.toml)' },
                    { value: 'json', label: 'JSON (.json)' }
                  ]}
                />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item label="Structure">
                <Select
                  value={newMode}
                  onChange={setNewMode}
                  options={[
                    { value: 'list', label: 'List of records' },
                    { value: 'object', label: 'Single object' }
                  ]}
                />
              </Form.Item>
            </Col>
          </Row>
        </Form>
      </Modal>
    </>
  );
};
