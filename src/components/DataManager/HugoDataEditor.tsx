import React, { useState, useEffect, useMemo } from 'react';
import {
  Alert,
  App,
  Button,
  Card,
  Col,
  Divider,
  Empty,
  Flex,
  Form,
  Input,
  Modal,
  Popconfirm,
  Row,
  Segmented,
  Space,
  Switch,
  Tag,
  Tooltip,
  Typography,
  theme
} from 'antd';
import {
  BranchesOutlined,
  CheckCircleOutlined,
  CloudUploadOutlined,
  CodeOutlined,
  DeleteOutlined,
  FileTextOutlined,
  PlusOutlined,
  ReloadOutlined,
  SearchOutlined,
  TableOutlined,
  ThunderboltOutlined,
  WarningOutlined
} from '@ant-design/icons';
import { BlockSchemaDef, HugoDataFile, SiteSchemaBundle } from '../../types';
import { DataFormat, inferDataFormat, serializeDataFileContent } from '../../services/dataParser';
import {
  dataSchemaBlockToDataSchema,
  extractDataSchemaHeader,
  parseDataSchemaFromFileContent,
  stripJsonSchemaKey,
  writeDataSchemaToFileContent
} from '../../services/fileSchemaParser';
import { inferDataSchemaFromSample } from '../../services/schemaService';
import { VisualDataEditor } from './VisualDataEditor';
import { RawDataEditor } from './RawDataEditor';
import { HugoSnippetModal } from './HugoSnippetModal';

const { Title, Text } = Typography;

interface HugoDataEditorProps {
  dataFiles: HugoDataFile[];
  activeBranch: string;
  siteSchema?: SiteSchemaBundle;
  initialSelectedPath?: string;
  initialTab?: 'visual' | 'raw';
  onSchemaChange?: (next: SiteSchemaBundle) => void;
  onOpenDataSchemas?: () => void;
  onSaveDataFile: (
    filePath: string,
    rawContent: string,
    commitMsg: string,
    triggerDeploy: boolean,
    sha?: string
  ) => Promise<void>;
  onDeleteDataFile: (filePath: string, sha: string, commitMsg: string) => Promise<void>;
  onCreateDataFile: (
    filePath: string,
    rawContent: string,
    commitMsg: string,
    triggerDeploy: boolean
  ) => Promise<void>;
  onRefresh: () => void;
  isLoading?: boolean;
  titleOverride?: string;
  dataDirOverride?: string;
}

export const HugoDataEditor: React.FC<HugoDataEditorProps> = ({
  dataFiles,
  activeBranch,
  siteSchema,
  initialSelectedPath,
  initialTab,
  onOpenDataSchemas,
  onSaveDataFile,
  onDeleteDataFile,
  onCreateDataFile,
  onRefresh,
  isLoading = false,
  titleOverride,
  dataDirOverride
}) => {
  const { message } = App.useApp();
  const { token } = theme.useToken();

  const dataDir = (dataDirOverride || siteSchema?.config.dataPath || 'data').replace(/\/+$/, '');

  const [selectedPath, setSelectedPath] = useState<string>(
    initialSelectedPath || dataFiles[0]?.path || ''
  );
  const [activeTab, setActiveTab] = useState<'visual' | 'raw'>(initialTab || 'visual');
  const [searchTerm, setSearchTerm] = useState('');
  const [formatFilter, setFormatFilter] = useState<'all' | 'yaml' | 'json' | 'toml'>('all');

  const [currentRaw, setCurrentRaw] = useState<string>('');
  const [currentParsed, setCurrentParsed] = useState<any>(null);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [isValidSyntax, setIsValidSyntax] = useState(true);
  const [commitMessage, setCommitMessage] = useState('');
  const [triggerDeploy, setTriggerDeploy] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [generatingSchema, setGeneratingSchema] = useState(false);

  const [newFileModalOpen, setNewFileModalOpen] = useState(false);
  const [customPath, setCustomPath] = useState(`${dataDir}/custom.yaml`);
  const [newMode, setNewMode] = useState<'list' | 'object'>('list');
  const [snippetModalOpen, setSnippetModalOpen] = useState(false);

  useEffect(() => {
    if (initialSelectedPath) {
      setSelectedPath(initialSelectedPath);
    }
  }, [initialSelectedPath]);

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab, initialSelectedPath]);

  useEffect(() => {
    if (dataFiles.length > 0) {
      const match = dataFiles.find((f) => f.path === selectedPath) || dataFiles[0];
      if (match) {
        if (match.path !== selectedPath) setSelectedPath(match.path);
        setCurrentRaw(match.raw);
        setCurrentParsed(match.parsed);
        setHasUnsavedChanges(false);
        setIsValidSyntax(true);
        setCommitMessage(`data: update ${match.path}`);
      }
    } else {
      setSelectedPath('');
      setCurrentRaw('');
      setCurrentParsed(null);
      setHasUnsavedChanges(false);
    }
  }, [selectedPath, dataFiles]);

  const activeFile = dataFiles.find((f) => f.path === selectedPath);
  const activeFormat: DataFormat =
    activeFile?.format || inferDataFormat(selectedPath || `${dataDir}/file.yaml`);

  const activeSchemaMeta = useMemo(() => {
    if (!activeFile) return { hasSchema: false, supportsInline: true as boolean };
    return parseDataSchemaFromFileContent(currentRaw || activeFile.raw, activeFile.path);
  }, [activeFile, currentRaw]);

  const visualData = useMemo(
    () => (activeFormat === 'json' ? stripJsonSchemaKey(currentParsed) : currentParsed),
    [activeFormat, currentParsed]
  );

  const activeDataSchema = useMemo(() => {
    if (!activeFile || !activeSchemaMeta.schema) return undefined;
    return dataSchemaBlockToDataSchema(activeFile.path, visualData, activeSchemaMeta.schema);
  }, [activeFile, visualData, activeSchemaMeta.schema]);

  const handleVisualUpdate = (newParsed: any) => {
    try {
      let nextParsed = newParsed;
      let serialized = '';

      if (activeFormat === 'json') {
        if (
          activeSchemaMeta.hasSchema &&
          activeSchemaMeta.schema &&
          newParsed &&
          typeof newParsed === 'object' &&
          !Array.isArray(newParsed)
        ) {
          nextParsed = { _schema: activeSchemaMeta.schema, ...stripJsonSchemaKey(newParsed) };
        }
        serialized = serializeDataFileContent(nextParsed, 'json');
      } else {
        const header = extractDataSchemaHeader(
          currentRaw || activeFile?.raw || '',
          activeFile?.path || selectedPath
        );
        const body = serializeDataFileContent(newParsed, activeFormat);
        serialized = header ? `${header}${body}` : body;
      }

      setCurrentParsed(nextParsed);
      setCurrentRaw(serialized);
      setHasUnsavedChanges(true);
      setIsValidSyntax(true);
    } catch (e: any) {
      message.error(`Serialization error: ${e.message}`);
    }
  };

  const handleRawChange = (newRaw: string, valid: boolean, parsed: any) => {
    setCurrentRaw(newRaw);
    setIsValidSyntax(valid);
    if (valid) setCurrentParsed(parsed);
    setHasUnsavedChanges(true);
  };

  const handleSave = async () => {
    if (!activeFile) return;
    if (!isValidSyntax) {
      message.error('Fix syntax errors before saving');
      return;
    }
    setIsSaving(true);
    try {
      const msg = commitMessage.trim() || `data: update ${activeFile.path}`;
      await onSaveDataFile(activeFile.path, currentRaw, msg, triggerDeploy, activeFile.sha);
      setHasUnsavedChanges(false);
      message.success(`Saved ${activeFile.name}`);
    } catch (err: any) {
      message.error(`Save failed: ${err.message}`);
    } finally {
      setIsSaving(false);
    }
  };

  const handleDiscard = () => {
    if (!activeFile) return;
    setCurrentRaw(activeFile.raw);
    setCurrentParsed(activeFile.parsed);
    setHasUnsavedChanges(false);
    setIsValidSyntax(true);
    message.info('Discarded uncommitted changes');
  };

  const handleDelete = async () => {
    if (!activeFile) return;
    try {
      await onDeleteDataFile(activeFile.path, activeFile.sha, `data: delete ${activeFile.path}`);
      message.success(`Deleted ${activeFile.path}`);
      const remaining = dataFiles.filter((f) => f.path !== activeFile.path);
      setSelectedPath(remaining[0]?.path || '');
    } catch (err: any) {
      message.error(`Delete failed: ${err.message}`);
    }
  };

  const handleCreateNewFile = async () => {
    let filePath = customPath.trim();
    if (!filePath) return message.warning('Enter a file path');
    if (!filePath.startsWith(`${dataDir}/`)) filePath = `${dataDir}/${filePath}`;

    if (dataFiles.some((f) => f.path.toLowerCase() === filePath.toLowerCase())) {
      message.error(`File ${filePath} already exists`);
      return;
    }

    const fmt = inferDataFormat(filePath);
    const seed =
      newMode === 'list' ? [{ title: 'Item 1', description: '' }] : { title: 'Sample', active: true };
    const raw = serializeDataFileContent(seed, fmt);

    try {
      await onCreateDataFile(filePath, raw, `data: create ${filePath}`, triggerDeploy);
      setNewFileModalOpen(false);
      setSelectedPath(filePath);
      message.success(`Created ${filePath}`);
    } catch (err: any) {
      message.error(`Create failed: ${err.message}`);
    }
  };

  const handleGenerateSchema = async () => {
    if (!activeFile || !activeSchemaMeta.supportsInline) return;
    setGeneratingSchema(true);
    try {
      const inferred = inferDataSchemaFromSample(activeFile.path, visualData);
      const block: BlockSchemaDef = {
        label: inferred.label,
        description: inferred.description,
        mode: inferred.mode,
        params: inferred.fields
      };
      const nextRaw = writeDataSchemaToFileContent(
        currentRaw || activeFile.raw,
        activeFile.path,
        block
      );
      await onSaveDataFile(
        activeFile.path,
        nextRaw,
        `chore(schema): add schema to ${activeFile.path}`,
        false,
        activeFile.sha
      );
      message.success(`Saved inline schema into ${activeFile.path}`);
    } catch (err: any) {
      message.error(`Could not create schema: ${err.message || 'Unknown error'}`);
    } finally {
      setGeneratingSchema(false);
    }
  };

  const filteredFiles = dataFiles.filter((f) => {
    const matchSearch =
      f.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      f.path.toLowerCase().includes(searchTerm.toLowerCase());
    const matchFormat = formatFilter === 'all' || f.format === formatFilter;
    return matchSearch && matchFormat;
  });

  return (
    <Flex vertical gap={16}>
      <Card size="small">
        <Flex justify="space-between" align="center" gap={12} wrap>
          <div>
            <Title level={4} style={{ margin: 0 }}>
              {titleOverride || 'Data Files'}
            </Title>
            <Text type="secondary" style={{ fontSize: 12 }}>
              Structured YAML, JSON, and TOML datasets in <Text code>{dataDir}/</Text>
            </Text>
          </div>

          <Space size="small" wrap>
            {onOpenDataSchemas && (
              <Button size="small" onClick={onOpenDataSchemas}>
                Manage schemas
              </Button>
            )}
            <Tooltip title="Reload data files">
              <Button icon={<ReloadOutlined />} onClick={onRefresh} loading={isLoading} size="small">
                Sync
              </Button>
            </Tooltip>
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => {
                setCustomPath(`${dataDir}/dataset.yaml`);
                setNewFileModalOpen(true);
              }}
              size="small"
            >
              New data file
            </Button>
          </Space>
        </Flex>
      </Card>

      <Row gutter={[16, 16]} align="top">
        <Col xs={24} lg={8} xl={6}>
          <Card
            size="small"
            title={
              <Flex justify="space-between" align="center">
                <Text strong>Files ({dataFiles.length})</Text>
                <Text type="secondary" code style={{ fontSize: 11 }}>
                  {dataDir}/
                </Text>
              </Flex>
            }
            styles={{ body: { padding: 12 } }}
          >
            <Flex vertical gap={10}>
              <Input
                placeholder="Search data files…"
                prefix={<SearchOutlined style={{ color: token.colorTextTertiary }} />}
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                allowClear
                size="small"
              />

              <Segmented
                block
                size="small"
                value={formatFilter}
                onChange={(val) => setFormatFilter(val as 'all' | 'yaml' | 'json' | 'toml')}
                options={[
                  { label: 'All', value: 'all' },
                  { label: 'YAML', value: 'yaml' },
                  { label: 'JSON', value: 'json' },
                  { label: 'TOML', value: 'toml' }
                ]}
              />

              <div style={{ maxHeight: 500, overflowY: 'auto' }}>
                {filteredFiles.length === 0 ? (
                  <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No matching files" />
                ) : (
                  <Flex vertical>
                    {filteredFiles.map((file, idx) => {
                      const isSelected = file.path === selectedPath;
                      const isLast = idx === filteredFiles.length - 1;
                      const fileSchemaMeta = parseDataSchemaFromFileContent(file.raw, file.path);
                      const cleanParsed =
                        file.format === 'json' ? stripJsonSchemaKey(file.parsed) : file.parsed;
                      const itemCount = Array.isArray(cleanParsed)
                        ? `${cleanParsed.length} items`
                        : typeof cleanParsed === 'object' && cleanParsed !== null
                        ? `${Object.keys(cleanParsed).length} keys`
                        : 'scalar';

                      return (
                        <div
                          key={file.path}
                          onClick={() => setSelectedPath(file.path)}
                          style={{
                            cursor: 'pointer',
                            padding: '8px 10px',
                            borderRadius: token.borderRadiusSM,
                            backgroundColor: isSelected ? token.controlItemBgActive : 'transparent',
                            borderBottom: isLast ? 'none' : `1px solid ${token.colorBorderSecondary}`
                          }}
                        >
                          <Flex vertical gap={2} style={{ width: '100%', minWidth: 0 }}>
                            <Flex justify="space-between" align="center" gap={6}>
                              <Space size={6} style={{ minWidth: 0 }}>
                                <FileTextOutlined
                                  style={{
                                    fontSize: 12,
                                    color: isSelected ? token.colorPrimary : token.colorTextTertiary
                                  }}
                                />
                                <Text strong={isSelected} ellipsis style={{ fontSize: 13 }}>
                                  {file.name}
                                </Text>
                              </Space>
                              <Tag variant="filled" style={{ margin: 0, fontSize: 10 }}>
                                {file.format.toUpperCase()}
                              </Tag>
                            </Flex>
                            <Flex justify="space-between" align="center" gap={6}>
                              <Text type="secondary" style={{ fontSize: 11 }}>
                                {itemCount} · {(file.size / 1024).toFixed(1)} KB
                              </Text>
                              {fileSchemaMeta.hasSchema && !fileSchemaMeta.schemaError ? (
                                <Tooltip title={`Schema: ${fileSchemaMeta.schema?.label || file.name}`}>
                                  <CheckCircleOutlined style={{ fontSize: 11, color: token.colorSuccess }} />
                                </Tooltip>
                              ) : (
                                <Tooltip
                                  title={
                                    fileSchemaMeta.schemaError
                                      ? `Invalid schema: ${fileSchemaMeta.schemaError}`
                                      : 'No schema in file frontmatter'
                                  }
                                >
                                  <WarningOutlined
                                    style={{
                                      fontSize: 11,
                                      color: fileSchemaMeta.schemaError
                                        ? token.colorError
                                        : token.colorWarning
                                    }}
                                  />
                                </Tooltip>
                              )}
                            </Flex>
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

        <Col xs={24} lg={16} xl={18}>
          {activeFile ? (
            <Card
              size="small"
              title={
                <Space size={8} wrap>
                  <Text code style={{ fontSize: 12 }}>
                    {activeFile.path}
                  </Text>
                  <Tag icon={<BranchesOutlined />} variant="filled" style={{ margin: 0 }}>
                    {activeBranch}
                  </Tag>
                  <Tag
                    color={hasUnsavedChanges ? 'warning' : 'success'}
                    variant="filled"
                    style={{ margin: 0 }}
                  >
                    {hasUnsavedChanges ? 'Unsaved' : 'Saved'}
                  </Tag>
                </Space>
              }
              extra={
                <Space size="small">
                  <Button
                    size="small"
                    icon={<CodeOutlined />}
                    onClick={() => setSnippetModalOpen(true)}
                  >
                    Hugo snippet
                  </Button>
                  <Popconfirm
                    title="Delete this data file?"
                    okText="Delete"
                    okButtonProps={{ danger: true }}
                    onConfirm={handleDelete}
                  >
                    <Button size="small" danger icon={<DeleteOutlined />}>
                      Delete
                    </Button>
                  </Popconfirm>
                </Space>
              }
            >
              <Flex vertical gap={14}>
                {activeSchemaMeta.schemaError ? (
                  <Alert
                    type="error"
                    showIcon
                    title="Invalid inline schema"
                    description={activeSchemaMeta.schemaError}
                  />
                ) : !activeSchemaMeta.hasSchema && !activeSchemaMeta.supportsInline ? (
                  <Alert
                    type="info"
                    showIcon
                    title="Inline schema not supported for JSON array roots"
                    description="Convert this file to YAML or TOML to store a schema header inside the file."
                  />
                ) : !activeSchemaMeta.hasSchema ? (
                  <Alert
                    type="warning"
                    showIcon
                    title="No schema in this file's frontmatter"
                    description="Generate and save an inline schema to guide field labels, types, required checks, and defaults."
                    action={
                      <Button
                        size="small"
                        icon={<ThunderboltOutlined />}
                        loading={generatingSchema}
                        onClick={handleGenerateSchema}
                      >
                        Create schema
                      </Button>
                    }
                  />
                ) : activeDataSchema ? (
                  <Flex justify="space-between" align="center" wrap gap={8}>
                    <Text type="secondary" style={{ fontSize: 12 }}>
                      Inline schema: <Text strong>{activeDataSchema.label}</Text> ·{' '}
                      {activeDataSchema.fields.length} fields
                    </Text>
                    {onOpenDataSchemas && (
                      <Button size="small" type="link" onClick={onOpenDataSchemas} style={{ padding: 0 }}>
                        Edit schema
                      </Button>
                    )}
                  </Flex>
                ) : null}

                <Flex justify="space-between" align="center" wrap gap={8}>
                  <Segmented
                    size="small"
                    value={activeTab}
                    onChange={(val) => setActiveTab(val as 'visual' | 'raw')}
                    options={[
                      { label: 'Visual editor', value: 'visual', icon: <TableOutlined /> },
                      { label: `Raw ${activeFormat.toUpperCase()}`, value: 'raw', icon: <CodeOutlined /> }
                    ]}
                  />
                  <Text type="secondary" code style={{ fontSize: 11 }}>
                    {activeFile.sha.slice(0, 7)}
                  </Text>
                </Flex>

                {activeTab === 'visual' ? (
                  <VisualDataEditor
                    data={visualData}
                    dataSchema={activeDataSchema}
                    onUpdate={handleVisualUpdate}
                  />
                ) : (
                  <RawDataEditor
                    rawContent={currentRaw}
                    format={activeFormat}
                    onChange={handleRawChange}
                  />
                )}

                <Divider style={{ margin: '4px 0' }} />

                <Flex justify="space-between" align="center" gap={12} wrap>
                  <Input
                    size="small"
                    value={commitMessage}
                    onChange={(e) => setCommitMessage(e.target.value)}
                    placeholder={`data: update ${activeFile.path}`}
                    style={{ maxWidth: 360 }}
                  />

                  <Space size="middle" wrap>
                    <Space size={6}>
                      <Switch size="small" checked={triggerDeploy} onChange={setTriggerDeploy} />
                      <Text type="secondary" style={{ fontSize: 12 }}>
                        Trigger deploy
                      </Text>
                    </Space>
                    <Space size="small">
                      <Button
                        size="small"
                        onClick={handleDiscard}
                        disabled={!hasUnsavedChanges || isSaving}
                      >
                        Discard
                      </Button>
                      <Button
                        size="small"
                        type="primary"
                        icon={<CloudUploadOutlined />}
                        onClick={handleSave}
                        loading={isSaving}
                        disabled={!isValidSyntax}
                      >
                        Save to {activeBranch}
                      </Button>
                    </Space>
                  </Space>
                </Flex>
              </Flex>
            </Card>
          ) : (
            <Card size="small">
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description={`No data files found in ${dataDir}/`}
              >
                <Button
                  type="primary"
                  icon={<PlusOutlined />}
                  onClick={() => setNewFileModalOpen(true)}
                >
                  Create data file
                </Button>
              </Empty>
            </Card>
          )}
        </Col>
      </Row>

      <Modal
        title="New data file"
        open={newFileModalOpen}
        onCancel={() => setNewFileModalOpen(false)}
        onOk={handleCreateNewFile}
        okText="Create"
        width={460}
        destroyOnHidden
      >
        <Form layout="vertical" style={{ paddingTop: 8 }}>
          <Form.Item label={`File path (under ${dataDir}/)`}>
            <Input
              value={customPath}
              onChange={(e) => setCustomPath(e.target.value)}
              placeholder={`${dataDir}/team.yaml`}
              className="font-mono"
            />
          </Form.Item>
          <Form.Item label="Structure">
            <Segmented
              block
              value={newMode}
              onChange={(val) => setNewMode(val as 'list' | 'object')}
              options={[
                { label: 'List of records', value: 'list' },
                { label: 'Single object', value: 'object' }
              ]}
            />
          </Form.Item>
        </Form>
      </Modal>

      {activeFile && (
        <HugoSnippetModal
          open={snippetModalOpen}
          onClose={() => setSnippetModalOpen(false)}
          filePath={activeFile.path}
          parsedData={visualData}
        />
      )}
    </Flex>
  );
};
