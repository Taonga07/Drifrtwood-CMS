import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  App,
  Button,
  Card,
  Col,
  Divider,
  Empty,
  Flex,
  Input,
  InputNumber,
  Modal,
  Row,
  Select,
  Space,
  Spin,
  Switch,
  Tabs,
  Tag,
  Tooltip,
  Typography,
  theme
} from 'antd';
import {
  CodeOutlined,
  DeleteOutlined,
  DownOutlined,
  InfoCircleOutlined,
  PlusOutlined,
  ReloadOutlined,
  RightOutlined,
  SaveOutlined,
  SearchOutlined,
  SettingOutlined
} from '@ant-design/icons';
import {
  inferDataFormat,
  parseDataFileContent,
  serializeDataFileContent,
  setNestedValue
} from '../../services/dataParser';
import {
  HUGO_SCHEMA_URL,
  HugoSchemaOption,
  JsonSchemaNode,
  ResolvedHugoProperty,
  fetchHugoJsonSchema,
  flattenAvailableHugoKeys,
  getHugoArrayItemProperties,
  getHugoSchemaForPath
} from '../../services/hugoConfigSchema';
import { ConfigArrayNodeList, EmptyObjectNode } from './ConfigArrayNodeList';

const { Title, Text } = Typography;

type ConfigEditorTab = 'visual' | 'raw';

interface ConfigLeafEntry {
  key: string;
  path: string;
  value: any;
  isJsonField: boolean;
}

interface ConfigSectionNode {
  id: string;
  title: string;
  fields: ConfigLeafEntry[];
  subsections: ConfigSectionNode[];
  totalCount: number;
}

interface HugoConfigEditorProps {
  configRaw?: string;
  configPath?: string;
  branch: string;
  storageMode?: 'local' | 'local_folder' | 'github';
  onSaveConfig: (path: string, content: string, message: string) => Promise<void>;
}

function isPlainObject(val: unknown): val is Record<string, any> {
  return Boolean(val && typeof val === 'object' && !Array.isArray(val));
}

function deleteNestedValue(obj: Record<string, any>, path: string): Record<string, any> {
  const clone: Record<string, any> = JSON.parse(JSON.stringify(obj || {}));
  const parts = path.split('.').filter(Boolean);
  if (parts.length === 0) return clone;

  const removeAt = (curr: Record<string, any>, idx: number) => {
    const key = parts[idx];
    if (!(key in curr)) return;
    if (idx === parts.length - 1) {
      delete curr[key];
      return;
    }
    if (isPlainObject(curr[key])) {
      removeAt(curr[key], idx + 1);
      if (Object.keys(curr[key]).length === 0) {
        delete curr[key];
      }
    }
  };

  removeAt(clone, 0);
  return clone;
}

function buildLeafEntry(
  key: string,
  path: string,
  val: any,
  hugoSchema: JsonSchemaNode | null
): ConfigLeafEntry {
  if (isPlainObject(val)) {
    return { key, path, value: val, isJsonField: true };
  }
  if (Array.isArray(val)) {
    const schemaProp = getHugoSchemaForPath(hugoSchema, path);
    const hasObjectItem = val.some((item) => isPlainObject(item) || Array.isArray(item));
    const expectsObjects = schemaProp?.itemsType === 'object';
    return {
      key,
      path,
      value: val,
      isJsonField: hasObjectItem || (val.length === 0 && expectsObjects)
    };
  }
  return { key, path, value: val, isJsonField: false };
}

function buildSectionTree(
  obj: Record<string, any>,
  hugoSchema: JsonSchemaNode | null
): { sections: ConfigSectionNode[]; allSectionIds: string[]; totalLeafCount: number } {
  const allSectionIds: string[] = [];

  const buildNode = (curr: Record<string, any>, prefix: string, title: string): ConfigSectionNode => {
    const fields: ConfigLeafEntry[] = [];
    const subsections: ConfigSectionNode[] = [];
    for (const [key, val] of Object.entries(curr)) {
      const path = prefix ? `${prefix}.${key}` : key;
      if (isPlainObject(val) && Object.keys(val).length > 0) {
        subsections.push(buildNode(val, path, key));
      } else {
        fields.push(buildLeafEntry(key, path, val, hugoSchema));
      }
    }
    const totalCount = fields.length + subsections.reduce((sum, s) => sum + s.totalCount, 0);
    allSectionIds.push(prefix);
    return { id: prefix, title, fields, subsections, totalCount };
  };

  const rootFields: ConfigLeafEntry[] = [];
  const sections: ConfigSectionNode[] = [];

  for (const [key, val] of Object.entries(obj)) {
    if (isPlainObject(val) && Object.keys(val).length > 0) {
      sections.push(buildNode(val, key, key));
    } else {
      rootFields.push(buildLeafEntry(key, key, val, hugoSchema));
    }
  }

  if (rootFields.length > 0) {
    allSectionIds.unshift('__general__');
    sections.unshift({
      id: '__general__',
      title: 'General',
      fields: rootFields,
      subsections: [],
      totalCount: rootFields.length
    });
  }

  const totalLeafCount = sections.reduce((sum, s) => sum + s.totalCount, 0);
  return { sections, allSectionIds, totalLeafCount };
}

function hasPathInObject(obj: Record<string, any>, dotPath: string): boolean {
  const parts = dotPath.split('.').filter(Boolean);
  let curr: any = obj;
  for (const part of parts) {
    if (!curr || typeof curr !== 'object' || !(part in curr)) return false;
    curr = curr[part];
  }
  return true;
}

function getAncestorSectionIds(dotPath: string): string[] {
  const parts = dotPath.split('.').filter(Boolean);
  if (parts.length <= 1) return ['__general__'];
  const ids: string[] = [];
  for (let i = 0; i < parts.length - 1; i++) {
    ids.push(parts.slice(0, i + 1).join('.'));
  }
  return ids;
}

export const HugoConfigEditor: React.FC<HugoConfigEditorProps> = ({
  configRaw = '',
  configPath = 'hugo.toml',
  branch,
  storageMode = 'local',
  onSaveConfig
}) => {
  const { message } = App.useApp();
  const { token } = theme.useToken();
  const [activeTab, setActiveTab] = useState<ConfigEditorTab>('visual');
  const [rawText, setRawText] = useState(configRaw);
  const [isSaving, setIsSaving] = useState(false);
  const [commitMsg, setCommitMsg] = useState(`config: update ${configPath}`);

  const [hugoSchema, setHugoSchema] = useState<JsonSchemaNode | null>(null);
  const [schemaLoading, setSchemaLoading] = useState(false);
  const [schemaError, setSchemaError] = useState<string | null>(null);

  const [addModalOpen, setAddModalOpen] = useState(false);
  const [addSearch, setAddSearch] = useState('');
  const [addGroupFilter, setAddGroupFilter] = useState<string>('all');
  const [customKey, setCustomKey] = useState('');
  const [customType, setCustomType] = useState<'string' | 'boolean' | 'number' | 'array' | 'object'>('string');

  // Everything starts collapsed by default
  const [expandedSections, setExpandedSections] = useState<Set<string>>(() => new Set());

  const toggleSection = (sectionId: string) => {
    setExpandedSections((prev) => {
      const next = new Set(prev);
      if (next.has(sectionId)) next.delete(sectionId);
      else next.add(sectionId);
      return next;
    });
  };

  const expandAncestors = (dotPath: string) => {
    const ancestors = getAncestorSectionIds(dotPath);
    setExpandedSections((prev) => {
      const next = new Set(prev);
      for (const id of ancestors) next.add(id);
      return next;
    });
  };

  const effectivePath = configPath || 'hugo.toml';
  const format = useMemo(() => inferDataFormat(effectivePath), [effectivePath]);

  useEffect(() => {
    setRawText(configRaw || '');
    setCommitMsg(`config: update ${effectivePath}`);
  }, [configRaw, effectivePath]);

  const loadSchema = (force = false) => {
    setSchemaLoading(true);
    setSchemaError(null);
    fetchHugoJsonSchema(force)
      .then((data) => {
        setHugoSchema(data);
      })
      .catch((err: any) => {
        setSchemaError(err?.message || 'Could not load Hugo schema');
      })
      .finally(() => {
        setSchemaLoading(false);
      });
  };

  useEffect(() => {
    loadSchema(false);
  }, []);

  const parsedResult = useMemo(() => parseDataFileContent(rawText, format), [rawText, format]);

  const parsedObject = useMemo<Record<string, any>>(() => {
    if (isPlainObject(parsedResult.parsed)) {
      return parsedResult.parsed;
    }
    return {};
  }, [parsedResult.parsed]);

  const { sections, allSectionIds, totalLeafCount } = useMemo(
    () => buildSectionTree(parsedObject, hugoSchema),
    [parsedObject, hugoSchema]
  );

  const allSchemaOptions = useMemo(() => flattenAvailableHugoKeys(hugoSchema), [hugoSchema]);

  const availableGroups = useMemo(() => {
    const set = new Set<string>();
    for (const opt of allSchemaOptions) set.add(opt.group);
    return Array.from(set).sort((a, b) => {
      if (a === 'General') return -1;
      if (b === 'General') return 1;
      return a.localeCompare(b);
    });
  }, [allSchemaOptions]);

  const filteredAddOptions = useMemo(() => {
    const q = addSearch.trim().toLowerCase();
    return allSchemaOptions.filter((opt) => {
      if (hasPathInObject(parsedObject, opt.path)) return false;
      if (addGroupFilter !== 'all' && opt.group !== addGroupFilter) return false;
      if (!q) return true;
      return (
        opt.path.toLowerCase().includes(q) ||
        opt.group.toLowerCase().includes(q) ||
        (opt.description || '').toLowerCase().includes(q)
      );
    });
  }, [allSchemaOptions, parsedObject, addSearch, addGroupFilter]);

  const isDirty = rawText !== (configRaw || '');
  const areAllExpanded = allSectionIds.length > 0 && allSectionIds.every((id) => expandedSections.has(id));

  const updateObject = (nextObj: Record<string, any>) => {
    const serialized = serializeDataFileContent(nextObj, format);
    setRawText(serialized);
  };

  const handleFieldChange = (dotPath: string, value: any) => {
    if (parsedResult.error) return;
    const nextObj = setNestedValue(parsedObject, dotPath, value);
    // Preserve explicit empty strings/booleans/0/false/[] so the active key doesn't vanish while editing
    const parts = dotPath.split('.').filter(Boolean);
    if (
      value === '' ||
      value === false ||
      value === 0 ||
      (Array.isArray(value) && value.length === 0)
    ) {
      let curr: Record<string, any> = nextObj;
      for (let i = 0; i < parts.length - 1; i++) {
        if (!isPlainObject(curr[parts[i]])) curr[parts[i]] = {};
        curr = curr[parts[i]];
      }
      curr[parts[parts.length - 1]] = value;
    }
    updateObject(nextObj);
  };

  const handleRemoveKey = (dotPath: string) => {
    if (parsedResult.error) return;
    const nextObj = deleteNestedValue(parsedObject, dotPath);
    updateObject(nextObj);
  };

  const handleAddOption = (opt: HugoSchemaOption) => {
    if (parsedResult.error) {
      message.error(`Fix syntax error in Raw ${format.toUpperCase()} before adding settings.`);
      return;
    }
    const nextObj: Record<string, any> = JSON.parse(JSON.stringify(parsedObject));
    const parts = opt.path.split('.').filter(Boolean);
    let curr: Record<string, any> = nextObj;
    for (let i = 0; i < parts.length - 1; i++) {
      if (!isPlainObject(curr[parts[i]])) curr[parts[i]] = {};
      curr = curr[parts[i]];
    }
    curr[parts[parts.length - 1]] =
      opt.defaultStarter !== undefined
        ? typeof opt.defaultStarter === 'object'
          ? JSON.parse(JSON.stringify(opt.defaultStarter))
          : opt.defaultStarter
        : '';
    updateObject(nextObj);
    expandAncestors(opt.path);
    setAddModalOpen(false);
    setAddSearch('');
    message.success(`Added ${opt.path}`);
  };

  const handleAddCustomKey = () => {
    const clean = customKey.trim().replace(/^\.+|\.+$/g, '');
    if (!clean) return;
    if (parsedResult.error) {
      message.error(`Fix syntax error in Raw ${format.toUpperCase()} before adding settings.`);
      return;
    }
    if (hasPathInObject(parsedObject, clean)) {
      message.warning(`${clean} is already present.`);
      return;
    }
    const starter =
      customType === 'boolean'
        ? false
        : customType === 'number'
        ? 0
        : customType === 'array'
        ? []
        : customType === 'object'
        ? {}
        : '';
    const nextObj: Record<string, any> = JSON.parse(JSON.stringify(parsedObject));
    const parts = clean.split('.').filter(Boolean);
    let curr: Record<string, any> = nextObj;
    for (let i = 0; i < parts.length - 1; i++) {
      if (!isPlainObject(curr[parts[i]])) curr[parts[i]] = {};
      curr = curr[parts[i]];
    }
    curr[parts[parts.length - 1]] = starter;
    updateObject(nextObj);
    expandAncestors(clean);
    setCustomKey('');
    setAddModalOpen(false);
    message.success(`Added ${clean}`);
  };

  const save = async () => {
    const check = parseDataFileContent(rawText, format);
    if (check.error) {
      message.error(`Invalid ${format.toUpperCase()}: ${check.error}`);
      return;
    }
    setIsSaving(true);
    try {
      await onSaveConfig(
        effectivePath,
        rawText,
        commitMsg.trim() || `config: update ${effectivePath}`
      );
      message.success(
        storageMode === 'github'
          ? `Saved ${effectivePath} to ${branch}`
          : `Saved ${effectivePath}`
      );
    } catch (e: any) {
      message.error(`Failed to save config: ${e.message || 'Unknown error'}`);
    } finally {
      setIsSaving(false);
    }
  };

  const renderInputForEntry = (entry: ConfigLeafEntry, schemaProp: ResolvedHugoProperty | null) => {
    if (entry.isJsonField) {
      if (Array.isArray(entry.value)) {
        const itemSchemaProps = getHugoArrayItemProperties(hugoSchema, entry.path);
        return (
          <ConfigArrayNodeList
            items={entry.value}
            itemSchemaProps={itemSchemaProps}
            onChange={(nextItems) => handleFieldChange(entry.path, nextItems)}
          />
        );
      }
      return (
        <EmptyObjectNode
          onAddKey={(newKey, starter) => handleFieldChange(`${entry.path}.${newKey}`, starter)}
        />
      );
    }

    if (Array.isArray(entry.value)) {
      const isNumArray =
        schemaProp?.itemsType === 'integer' ||
        schemaProp?.itemsType === 'number' ||
        (entry.value.length > 0 && entry.value.every((v) => typeof v === 'number'));
      return (
        <Select
          size="small"
          mode="tags"
          style={{ width: '100%' }}
          tokenSeparators={[',']}
          value={entry.value.map(String)}
          onChange={(vals: string[]) =>
            handleFieldChange(
              entry.path,
              isNumArray ? vals.map((v) => Number(v)).filter((n) => !Number.isNaN(n)) : vals
            )
          }
          placeholder="Add items and press Enter"
        />
      );
    }

    if (schemaProp?.enumValues && schemaProp.enumValues.length > 0) {
      return (
        <Select
          size="small"
          style={{ width: '100%' }}
          value={entry.value}
          onChange={(val) => handleFieldChange(entry.path, val)}
          options={schemaProp.enumValues.map((opt) => ({
            label: String(opt),
            value: opt
          }))}
        />
      );
    }

    if (typeof entry.value === 'boolean' || schemaProp?.type === 'boolean') {
      return (
        <Switch
          size="small"
          checked={Boolean(entry.value)}
          onChange={(checked) => handleFieldChange(entry.path, checked)}
        />
      );
    }

    if (
      typeof entry.value === 'number' ||
      schemaProp?.type === 'integer' ||
      schemaProp?.type === 'number'
    ) {
      return (
        <InputNumber
          size="small"
          style={{ width: '100%' }}
          value={typeof entry.value === 'number' ? entry.value : Number(entry.value) || 0}
          onChange={(val) => handleFieldChange(entry.path, val ?? 0)}
        />
      );
    }

    const strVal = entry.value === null || entry.value === undefined ? '' : String(entry.value);
    if (strVal.includes('\n') || strVal.length > 100) {
      return (
        <Input.TextArea
          size="small"
          value={strVal}
          onChange={(e) => handleFieldChange(entry.path, e.target.value)}
          autoSize={{ minRows: 2, maxRows: 5 }}
          placeholder={schemaProp?.description || entry.path}
        />
      );
    }

    return (
      <Input
        size="small"
        value={strVal}
        onChange={(e) => handleFieldChange(entry.path, e.target.value)}
        placeholder={schemaProp?.description || entry.path}
      />
    );
  };

  const renderSectionNode = (node: ConfigSectionNode, depth = 0): React.ReactNode => {
    const isExpanded = expandedSections.has(node.id);
    const isTopLevel = depth === 0;

    return (
      <div
        key={node.id}
        style={{
          marginBottom: isTopLevel ? 8 : 6,
          border: isTopLevel ? `1px solid ${token.colorBorderSecondary}` : 'none',
          borderLeft: isTopLevel
            ? `1px solid ${token.colorBorderSecondary}`
            : `2px solid ${token.colorBorderSecondary}`,
          borderRadius: isTopLevel ? token.borderRadiusSM : 0,
          overflow: 'hidden'
        }}
      >
        <button
          type="button"
          onClick={() => toggleSection(node.id)}
          className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-left border-0 cursor-pointer"
          style={{
            backgroundColor: isTopLevel ? token.colorFillQuaternary : 'transparent',
            borderBottom:
              isTopLevel && isExpanded ? `1px solid ${token.colorBorderSecondary}` : 'none'
          }}
        >
          <Space size={6} className="min-w-0">
            <span
              style={{
                color: token.colorTextTertiary,
                fontSize: 9,
                display: 'inline-flex'
              }}
            >
              {isExpanded ? <DownOutlined /> : <RightOutlined />}
            </span>
            <Text strong={isTopLevel} style={{ fontSize: isTopLevel ? 13 : 12 }}>
              {node.title}
            </Text>
            <Text type="secondary" className="tabular-nums" style={{ fontSize: 11 }}>
              {node.totalCount}
            </Text>
          </Space>
        </button>

        {isExpanded && (
          <div
            className={isTopLevel ? 'px-3 py-2.5' : 'pl-3 pr-1 py-1.5'}
            style={
              isTopLevel
                ? undefined
                : { borderTop: `1px solid ${token.colorBorderSecondary}` }
            }
          >
            {node.fields.length > 0 && (
              <Row gutter={[12, 8]}>
                {node.fields.map((entry) => {
                  const schemaProp = getHugoSchemaForPath(hugoSchema, entry.path);
                  const isWide =
                    entry.isJsonField ||
                    (typeof entry.value === 'string' &&
                      (entry.value.includes('\n') || entry.value.length > 100));
                  return (
                    <Col xs={24} md={isWide ? 24 : 12} key={entry.path}>
                      <Flex vertical gap={2} className="min-w-0">
                        <Flex justify="space-between" align="center" gap={6}>
                          <Space size={4} wrap className="min-w-0">
                            <Text code style={{ fontSize: 11, wordBreak: 'break-all' }}>
                              {entry.key}
                            </Text>
                            {schemaProp?.deprecated && (
                              <Tag
                                color="warning"
                                variant="filled"
                                style={{ margin: 0, fontSize: 10, lineHeight: '14px', padding: '0 4px' }}
                              >
                                Deprecated
                              </Tag>
                            )}
                            {schemaProp?.description && (
                              <Tooltip title={schemaProp.description}>
                                <InfoCircleOutlined
                                  style={{ color: token.colorTextTertiary, fontSize: 11 }}
                                />
                              </Tooltip>
                            )}
                          </Space>
                          <Tooltip title={`Remove ${entry.path}`}>
                            <Button
                              size="small"
                              type="text"
                              danger
                              icon={<DeleteOutlined style={{ fontSize: 11 }} />}
                              onClick={() => handleRemoveKey(entry.path)}
                              aria-label={`Remove ${entry.path}`}
                              style={{ height: 18, width: 18, minWidth: 18 }}
                            />
                          </Tooltip>
                        </Flex>
                        {renderInputForEntry(entry, schemaProp)}
                      </Flex>
                    </Col>
                  );
                })}
              </Row>
            )}

            {node.subsections.length > 0 && (
              <div style={{ marginTop: node.fields.length > 0 ? 10 : 2, paddingLeft: 4 }}>
                {node.subsections.map((sub) => renderSectionNode(sub, depth + 1))}
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  const saveLabel = storageMode === 'github' ? 'Commit config' : 'Save config';

  return (
    <Flex vertical gap={16}>
      <Card size="small">
        <Flex justify="space-between" align="center" gap={12} wrap>
          <div>
            <Space size={8} align="center" wrap>
              <Title level={4} style={{ margin: 0 }}>
                {effectivePath}
              </Title>
              <Tag variant="filled" style={{ margin: 0, textTransform: 'uppercase' }}>
                {format}
              </Tag>
            </Space>
            <Text type="secondary" className="tabular-nums" style={{ fontSize: 12 }}>
              {branch} · {totalLeafCount} active setting{totalLeafCount === 1 ? '' : 's'}
            </Text>
          </div>

          <Space size="small" wrap>
            <Button
              size="small"
              icon={<PlusOutlined />}
              disabled={Boolean(parsedResult.error)}
              onClick={() => setAddModalOpen(true)}
            >
              Add setting
            </Button>
            <Button
              size="small"
              icon={<ReloadOutlined />}
              onClick={() => setRawText(configRaw || '')}
              disabled={!isDirty}
            >
              Reset
            </Button>
            <Button
              type="primary"
              size="small"
              icon={<SaveOutlined />}
              loading={isSaving}
              onClick={save}
            >
              {saveLabel}
            </Button>
          </Space>
        </Flex>
      </Card>

      {parsedResult.error && (
        <Alert
          type="error"
          showIcon
          title={`Could not parse ${effectivePath} as ${format.toUpperCase()}`}
          description={<Text code>{parsedResult.error}</Text>}
        />
      )}

      {schemaError && (
        <Alert
          type="warning"
          showIcon
          title="Could not load Hugo schema from SchemaStore"
          description={
            <Space size={8} wrap>
              <Text type="secondary" style={{ fontSize: 12 }}>
                {schemaError} — active keys can still be edited.
              </Text>
              <Button size="small" onClick={() => loadSchema(true)}>
                Retry
              </Button>
            </Space>
          }
        />
      )}

      <Card size="small" className="min-w-0 overflow-hidden">
        <Tabs
          activeKey={activeTab}
          onChange={(k) => setActiveTab(k as ConfigEditorTab)}
          items={[
            {
              key: 'visual',
              label: (
                <Space size={6}>
                  <SettingOutlined />
                  <span>Fields</span>
                </Space>
              ),
              children: (
                <div style={{ paddingTop: 4 }}>
                  {sections.length === 0 ? (
                    <Empty
                      image={Empty.PRESENTED_IMAGE_SIMPLE}
                      description={`No settings are set in ${effectivePath} yet.`}
                    >
                      <Button
                        type="primary"
                        size="small"
                        icon={<PlusOutlined />}
                        disabled={Boolean(parsedResult.error)}
                        onClick={() => setAddModalOpen(true)}
                      >
                        Add setting from schema
                      </Button>
                    </Empty>
                  ) : (
                    <>
                      {allSectionIds.length > 0 && (
                        <Flex justify="flex-end" style={{ marginBottom: 6 }}>
                          <Button
                            size="small"
                            type="text"
                            onClick={() => {
                              if (areAllExpanded) {
                                setExpandedSections(new Set());
                              } else {
                                setExpandedSections(new Set(allSectionIds));
                              }
                            }}
                          >
                            {areAllExpanded ? 'Collapse all' : 'Expand all'}
                          </Button>
                        </Flex>
                      )}

                      {sections.map((section) => renderSectionNode(section, 0))}

                      <Divider style={{ margin: '12px 0' }} />

                      <Flex justify="space-between" align="center" gap={12} wrap>
                        <Input
                          size="small"
                          value={commitMsg}
                          onChange={(e) => setCommitMsg(e.target.value)}
                          placeholder="Commit message"
                          style={{ maxWidth: 360 }}
                        />
                        <Space size={8} wrap>
                          <Button
                            size="small"
                            icon={<PlusOutlined />}
                            disabled={Boolean(parsedResult.error)}
                            onClick={() => setAddModalOpen(true)}
                          >
                            Add setting
                          </Button>
                          <Button
                            type="primary"
                            size="small"
                            icon={<SaveOutlined />}
                            loading={isSaving}
                            onClick={save}
                          >
                            {saveLabel}
                          </Button>
                        </Space>
                      </Flex>
                    </>
                  )}
                </div>
              )
            },
            {
              key: 'raw',
              label: (
                <Space size={6}>
                  <CodeOutlined />
                  <span>Raw {format.toUpperCase()}</span>
                </Space>
              ),
              children: (
                <Flex vertical gap={12} style={{ paddingTop: 8 }}>
                  <textarea
                    value={rawText}
                    onChange={(e) => setRawText(e.target.value)}
                    style={{
                      width: '100%',
                      height: 420,
                      backgroundColor: token.colorBgLayout,
                      color: token.colorText,
                      border: `1px solid ${token.colorBorderSecondary}`,
                      borderRadius: token.borderRadiusSM,
                      padding: 14,
                      fontFamily: "'JetBrains Mono', ui-monospace, monospace",
                      fontSize: 12,
                      lineHeight: 1.6,
                      outline: 'none',
                      resize: 'vertical'
                    }}
                    spellCheck={false}
                  />
                  <Flex justify="space-between" align="center" gap={12} wrap>
                    <Input
                      size="small"
                      value={commitMsg}
                      onChange={(e) => setCommitMsg(e.target.value)}
                      placeholder="Commit message"
                      style={{ maxWidth: 360 }}
                    />
                    <Button
                      type="primary"
                      size="small"
                      icon={<SaveOutlined />}
                      loading={isSaving}
                      onClick={save}
                    >
                      {saveLabel}
                    </Button>
                  </Flex>
                </Flex>
              )
            }
          ]}
        />
      </Card>

      <Modal
        open={addModalOpen}
        onCancel={() => setAddModalOpen(false)}
        footer={null}
        width={620}
        destroyOnHidden
        title={
          <Space size={8}>
            <span>Add Hugo setting</span>
            <Text type="secondary" style={{ fontSize: 11, fontWeight: 400 }}>
              schemastore.org/hugo.json
            </Text>
          </Space>
        }
      >
        <Flex vertical gap={10} style={{ paddingTop: 4 }}>
          <Flex gap={8} wrap>
            <Input
              size="small"
              allowClear
              autoFocus
              prefix={<SearchOutlined style={{ color: token.colorTextTertiary }} />}
              placeholder="Search Hugo settings (e.g. build, markup, baseURL)…"
              value={addSearch}
              onChange={(e) => setAddSearch(e.target.value)}
              style={{ flex: 1, minWidth: 200 }}
            />
            <Select
              size="small"
              value={addGroupFilter}
              onChange={setAddGroupFilter}
              style={{ width: 150 }}
              options={[
                { label: 'All sections', value: 'all' },
                ...availableGroups.map((g) => ({ label: g, value: g }))
              ]}
            />
          </Flex>

          <div
            style={{
              maxHeight: 340,
              overflowY: 'auto',
              border: `1px solid ${token.colorBorderSecondary}`,
              borderRadius: token.borderRadiusSM
            }}
          >
            {schemaLoading ? (
              <Flex justify="center" align="center" style={{ padding: 36 }}>
                <Spin size="small" />
                <Text type="secondary" style={{ marginLeft: 8, fontSize: 12 }}>
                  Loading {HUGO_SCHEMA_URL}…
                </Text>
              </Flex>
            ) : filteredAddOptions.length === 0 ? (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description={
                  hugoSchema
                    ? 'No matching unused settings.'
                    : 'Schema unavailable — add a custom key below.'
                }
                style={{ padding: '24px 0' }}
              />
            ) : (
              <div>
                {filteredAddOptions.map((opt) => (
                  <div
                    key={opt.path}
                    className="px-3 py-2 flex items-start justify-between gap-3"
                    style={{ borderBottom: `1px solid ${token.colorBorderSecondary}` }}
                  >
                    <div className="min-w-0 flex-1">
                      <Space size={6} wrap>
                        <Text code style={{ fontSize: 12 }}>
                          {opt.path}
                        </Text>
                        <Tag variant="filled" style={{ margin: 0, fontSize: 10, lineHeight: '16px' }}>
                          {opt.type}
                        </Tag>
                        {opt.deprecated && (
                          <Tag color="warning" variant="filled" style={{ margin: 0, fontSize: 10, lineHeight: '16px' }}>
                            Deprecated
                          </Tag>
                        )}
                      </Space>
                      {opt.description && (
                        <Text
                          type="secondary"
                          className="block mt-0.5 line-clamp-2"
                          style={{ fontSize: 11, lineHeight: 1.4 }}
                        >
                          {opt.description}
                        </Text>
                      )}
                    </div>
                    <Button size="small" type="primary" onClick={() => handleAddOption(opt)}>
                      Add
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <Divider titlePlacement="start" plain style={{ margin: '4px 0' }}>
            <Text type="secondary" style={{ fontSize: 11 }}>
              Or add a custom key (e.g. params.tagline)
            </Text>
          </Divider>

          <Flex gap={8} wrap>
            <Input
              size="small"
              value={customKey}
              onChange={(e) => setCustomKey(e.target.value)}
              onPressEnter={handleAddCustomKey}
              placeholder="params.myKey"
              className="font-mono"
              style={{ flex: 1, minWidth: 180 }}
            />
            <Select
              size="small"
              value={customType}
              onChange={setCustomType}
              style={{ width: 110 }}
              options={[
                { label: 'String', value: 'string' },
                { label: 'Boolean', value: 'boolean' },
                { label: 'Number', value: 'number' },
                { label: 'Array', value: 'array' },
                { label: 'Object', value: 'object' }
              ]}
            />
            <Button
              size="small"
              icon={<PlusOutlined />}
              disabled={!customKey.trim()}
              onClick={handleAddCustomKey}
            >
              Add custom
            </Button>
          </Flex>
        </Flex>
      </Modal>
    </Flex>
  );
};
