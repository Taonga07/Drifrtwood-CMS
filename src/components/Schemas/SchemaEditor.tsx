import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  App,
  Badge,
  Button,
  Card,
  Flex,
  Form,
  Input,
  Modal,
  Space,
  Tabs,
  Typography
} from 'antd';
import {
  DownloadOutlined,
  UploadOutlined
} from '@ant-design/icons';
import {
  BlockSchemaDef,
  HugoDataFile,
  HugoFile,
  HugoLayoutFile,
  HugoMediaItem,
  SchemaExportBundle,
  SiteSchemaBundle
} from '../../types';
import {
  inferSchemaFromLayoutFile,
  parseDataSchemaFromFileContent,
  stripJsonSchemaKey,
  writeDataSchemaToFileContent,
  writeSchemaToFileContent
} from '../../services/fileSchemaParser';
import { inferDataSchemaFromSample } from '../../services/schemaService';
import { isHugoConfigPath } from '../../services/hugoConfigSchema';
import { RawFileEntry } from '../../utils/sidebarConfig';
import { CmsConfigView } from '../CmsConfig/CmsConfigView';
import { DataSchemaTab } from './DataSchemaTab';
import { LayoutSchemaEditor } from './LayoutSchemaEditor';
import { TemplateSchemaTab } from './TemplateSchemaTab';

const { Title, Text } = Typography;

export type SchemaEditorTab = 'data' | 'shortcode' | 'templates' | 'workspace';

interface SchemaEditorProps {
  schema: SiteSchemaBundle;
  layoutFiles: HugoLayoutFile[];
  dataFiles?: HugoDataFile[];
  files?: HugoFile[];
  mediaItems?: HugoMediaItem[];
  rawFiles?: RawFileEntry[];
  configRaw?: string;
  configPath?: string;
  initialTab?: SchemaEditorTab;
  isDark?: boolean;
  onConfigSchemaChange: (next: SiteSchemaBundle) => void;
  onResetConfigSchema: () => void;
  onSaveLayoutFile: (filePath: string, rawContent: string, commitMsg: string) => Promise<void>;
  onSaveDataFile: (
    filePath: string,
    rawContent: string,
    commitMsg: string,
    triggerDeploy?: boolean,
    sha?: string
  ) => Promise<void>;
}

function buildDraftFromFile(file: HugoLayoutFile): BlockSchemaDef {
  const hasBody =
    file.schema?.selfClosing === false || Boolean(file.schema?.allowedShortcodes?.length);
  return {
    label: file.schema?.label ?? file.name,
    description: file.schema?.description ?? '',
    selfClosing: !hasBody,
    allowedShortcodes: file.schema?.allowedShortcodes ? [...file.schema.allowedShortcodes] : [],
    options: {
      editable: file.schema?.options?.editable !== false,
      allowBodyEdit: file.schema?.options?.allowBodyEdit !== false
    },
    params: (file.schema?.params || []).map((p) => ({ ...p }))
  };
}

export const SchemaEditor: React.FC<SchemaEditorProps> = ({
  schema,
  layoutFiles,
  dataFiles = [],
  files = [],
  mediaItems = [],
  rawFiles = [],
  configRaw = '',
  configPath = 'hugo.toml',
  initialTab,
  isDark = false,
  onConfigSchemaChange,
  onResetConfigSchema,
  onSaveLayoutFile,
  onSaveDataFile
}) => {
  const { message } = App.useApp();
  const importInputRef = useRef<HTMLInputElement>(null);

  const [activeTab, setActiveTab] = useState<SchemaEditorTab>(initialTab || 'data');
  const [selectedPath, setSelectedPath] = useState('');
  const [draft, setDraft] = useState<BlockSchemaDef | null>(null);
  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);

  const [createShortcodeOpen, setCreateShortcodeOpen] = useState(false);
  const [newShortcodeName, setNewShortcodeName] = useState('');
  const [creatingShortcode, setCreatingShortcode] = useState(false);

  useEffect(() => {
    if (initialTab) setActiveTab(initialTab);
  }, [initialTab]);

  // Exclude Hugo config files from Schemas -> Data (Hugo config uses SchemaStore directly)
  const effectiveDataFiles = useMemo<HugoDataFile[]>(() => {
    const resolvedConfigPath = configPath || schema.config.configPath || 'hugo.toml';
    return dataFiles.filter((d) => !isHugoConfigPath(d.path, resolvedConfigPath));
  }, [dataFiles, configPath, schema.config.configPath]);

  const shortcodes = useMemo(
    () => layoutFiles.filter((f) => f.kind === 'shortcode'),
    [layoutFiles]
  );

  const missingDataCount = useMemo(
    () =>
      effectiveDataFiles.filter((df) => {
        const meta = parseDataSchemaFromFileContent(df.raw, df.path);
        return meta.supportsInline && !meta.hasSchema;
      }).length,
    [effectiveDataFiles]
  );

  const missingShortcodeCount = useMemo(
    () => shortcodes.filter((sc) => !sc.hasSchema).length,
    [shortcodes]
  );

  const handleAutoGenerateMissingData = async () => {
    const targets = effectiveDataFiles.filter((df) => {
      const meta = parseDataSchemaFromFileContent(df.raw, df.path);
      return meta.supportsInline && !meta.hasSchema;
    });
    if (targets.length === 0) return;
    let count = 0;
    for (const df of targets) {
      const inferred = inferDataSchemaFromSample(df.path, stripJsonSchemaKey(df.parsed));
      const def: BlockSchemaDef = {
        label: inferred.label,
        description: '',
        mode: inferred.mode,
        params: inferred.fields
      };
      const nextRaw = writeDataSchemaToFileContent(df.raw, df.path, def);
      await onSaveDataFile(
        df.path,
        nextRaw,
        `chore(schema): auto-generate schema for ${df.path}`,
        false,
        df.sha
      );
      count++;
    }
    message.success(`Auto-generated ${count} data schema(s)`);
  };

  const handleAutoGenerateMissingShortcodes = async () => {
    const targets = shortcodes.filter((sc) => !sc.hasSchema);
    if (targets.length === 0) return;
    let count = 0;
    for (const sc of targets) {
      const inferred = inferSchemaFromLayoutFile(sc);
      const hasBody = inferred.selfClosing === false;
      const def: BlockSchemaDef = {
        label: sc.name.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
        description: '',
        selfClosing: !hasBody,
        options: { editable: true, allowBodyEdit: hasBody },
        params: inferred.params
      };
      await onSaveLayoutFile(
        sc.path,
        writeSchemaToFileContent(sc.raw, sc.path, def),
        `chore(schema): auto-generate schema for ${sc.path}`
      );
      count++;
    }
    message.success(`Auto-generated ${count} shortcode schema(s)`);
  };

  useEffect(() => {
    if (activeTab !== 'shortcode') return;
    if (shortcodes.length === 0) {
      setSelectedPath('');
      setDraft(null);
      return;
    }
    const target = shortcodes.find((f) => f.path === selectedPath) || shortcodes[0];
    if (target.path !== selectedPath || !draft) {
      setSelectedPath(target.path);
      setDraft(buildDraftFromFile(target));
    }
  }, [activeTab, shortcodes, selectedPath]);

  const activeFile = useMemo(
    () => shortcodes.find((f) => f.path === selectedPath) || null,
    [shortcodes, selectedPath]
  );

  const handleSelectFile = (file: HugoLayoutFile) => {
    setSelectedPath(file.path);
    setDraft(buildDraftFromFile(file));
  };

  const handleSaveShortcodeSchema = async () => {
    if (!activeFile || !draft) return;
    setSaving(true);
    try {
      const hasBody = draft.selfClosing === false || Boolean(draft.allowedShortcodes?.length);
      const cleanDraft: BlockSchemaDef = {
        label: draft.label,
        description: draft.description,
        selfClosing: !hasBody,
        allowedShortcodes: hasBody && draft.allowedShortcodes?.length ? draft.allowedShortcodes : undefined,
        options: {
          editable: draft.options?.editable !== false,
          allowBodyEdit: hasBody
        },
        params: draft.params || []
      };
      await onSaveLayoutFile(
        activeFile.path,
        writeSchemaToFileContent(activeFile.raw, activeFile.path, cleanDraft),
        `chore(schema): update shortcode schema in ${activeFile.path}`
      );
      message.success(`Saved schema into ${activeFile.path}`);
    } catch (e: any) {
      message.error(`Could not save schema: ${e.message || 'Unknown error'}`);
    } finally {
      setSaving(false);
    }
  };

  const handleCreateShortcode = async () => {
    const clean = newShortcodeName
      .trim()
      .toLowerCase()
      .replace(/\.html$/i, '')
      .replace(/[^a-z0-9_-]/g, '-');
    if (!clean) {
      message.warning('Enter a valid shortcode name.');
      return;
    }
    const baseDir = (schema.config.shortcodesPath || 'layouts/shortcodes').replace(/\/+$/, '');
    const filePath = `${baseDir}/${clean}.html`;
    const starterBody = `<div class="shortcode-${clean}"></div>\n`;
    const starterSchema: BlockSchemaDef = {
      label: clean.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
      description: '',
      selfClosing: true,
      allowedShortcodes: [],
      options: { editable: true, allowBodyEdit: false },
      params: []
    };
    const rawContent = writeSchemaToFileContent(starterBody, filePath, starterSchema);

    setCreatingShortcode(true);
    try {
      await onSaveLayoutFile(filePath, rawContent, `feat(shortcode): create ${filePath}`);
      setSelectedPath(filePath);
      setDraft(starterSchema);
      setCreateShortcodeOpen(false);
      setNewShortcodeName('');
      message.success(`Created shortcode ${filePath}`);
    } catch (e: any) {
      message.error(`Could not create shortcode: ${e.message || 'Unknown error'}`);
    } finally {
      setCreatingShortcode(false);
    }
  };

  const handleExportAllSchemas = () => {
    const dataSchemasMap: Record<string, BlockSchemaDef> = {};
    for (const df of effectiveDataFiles) {
      if (df.schema) {
        dataSchemasMap[df.path] = df.schema;
      } else {
        const meta = parseDataSchemaFromFileContent(df.raw, df.path);
        if (meta.schema) dataSchemasMap[df.path] = meta.schema;
      }
    }

    const shortcodeSchemasMap: Record<string, BlockSchemaDef> = {};
    for (const sc of shortcodes) {
      if (sc.schema) shortcodeSchemasMap[sc.path] = sc.schema;
    }

    const exportBundle: SchemaExportBundle = {
      format: 'driftwood-schemas',
      version: 1,
      exportedAt: new Date().toISOString(),
      workspaceSchema: {
        ...schema.config
      },
      dataSchemas: dataSchemasMap,
      shortcodeSchemas: shortcodeSchemasMap
    };

    const blob = new Blob([JSON.stringify(exportBundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'site-schemas.json';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    message.success('Exported schemas to site-schemas.json');
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setImporting(true);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Partial<SchemaExportBundle>;
      if (!parsed || typeof parsed !== 'object') {
        throw new Error('Invalid JSON file.');
      }

      const applied: string[] = [];

      if (parsed.workspaceSchema && typeof parsed.workspaceSchema === 'object') {
        onConfigSchemaChange({
          ...schema,
          config: { ...schema.config, ...parsed.workspaceSchema }
        });
        applied.push('workspace');
      }

      let dataCount = 0;
      if (parsed.dataSchemas && typeof parsed.dataSchemas === 'object') {
        const resolvedCfg = configPath || schema.config.configPath || 'hugo.toml';
        for (const [pathKey, def] of Object.entries(parsed.dataSchemas)) {
          if (!def || typeof def !== 'object') continue;
          if (isHugoConfigPath(pathKey, resolvedCfg)) continue;
          const existing = dataFiles.find((d) => d.path === pathKey);
          if (!existing) continue;
          const meta = parseDataSchemaFromFileContent(existing.raw, existing.path);
          if (!meta.supportsInline) continue;
          const nextRaw = writeDataSchemaToFileContent(existing.raw, existing.path, def);
          await onSaveDataFile(
            existing.path,
            nextRaw,
            `chore(schema): import schema into ${existing.path}`,
            false,
            existing.sha
          );
          dataCount++;
        }
        if (dataCount > 0) applied.push(`${dataCount} data`);
      }

      let shortcodeCount = 0;
      if (parsed.shortcodeSchemas && typeof parsed.shortcodeSchemas === 'object') {
        for (const [pathKey, def] of Object.entries(parsed.shortcodeSchemas)) {
          if (!def || typeof def !== 'object') continue;
          const existing = shortcodes.find((s) => s.path === pathKey);
          if (!existing) continue;
          const nextRaw = writeSchemaToFileContent(existing.raw, existing.path, def);
          await onSaveLayoutFile(
            existing.path,
            nextRaw,
            `chore(schema): import shortcode schema into ${existing.path}`
          );
          shortcodeCount++;
        }
        if (shortcodeCount > 0) applied.push(`${shortcodeCount} shortcode`);
      }

      if (applied.length === 0) {
        message.warning('No matching schemas found in the selected file.');
      } else {
        message.success(`Imported schemas (${applied.join(', ')})`);
      }
    } catch (err: any) {
      message.error(`Import failed: ${err?.message || 'Invalid schema file'}`);
    } finally {
      setImporting(false);
    }
  };

  return (
    <Card size="small" className="min-w-0 overflow-hidden" styles={{ body: { padding: '14px 16px' } }}>
      <Flex vertical gap={8} className="min-w-0">
        <Flex justify="space-between" align="center" gap={12} wrap>
          <div>
            <Title level={4} style={{ margin: 0 }}>
              Schemas
            </Title>
            <Text type="secondary" style={{ fontSize: 12 }}>
              Define fields, validation, and live editor previews for your site content.
            </Text>
          </div>
          <Space size="small" wrap>
            <input
              ref={importInputRef}
              type="file"
              accept=".json,application/json"
              style={{ display: 'none' }}
              onChange={handleImportFile}
            />
            <Button
              size="small"
              icon={<UploadOutlined />}
              loading={importing}
              onClick={() => importInputRef.current?.click()}
            >
              Import
            </Button>
            <Button size="small" icon={<DownloadOutlined />} onClick={handleExportAllSchemas}>
              Export
            </Button>
          </Space>
        </Flex>

        <Tabs
          activeKey={activeTab}
          onChange={(k) => setActiveTab(k as SchemaEditorTab)}
          items={[
            {
              key: 'data',
              label: (
                <Space size={6}>
                  <span>Data</span>
                  <Text type="secondary" className="tabular-nums" style={{ fontSize: 12 }}>
                    {effectiveDataFiles.length}
                  </Text>
                  {missingDataCount > 0 && (
                    <Badge count={missingDataCount} size="small" color="#d97706" />
                  )}
                </Space>
              ),
              children: (
                <DataSchemaTab
                  dataFiles={effectiveDataFiles}
                  dataPath={schema.config.dataPath || 'data'}
                  onSaveDataFile={onSaveDataFile}
                  onAutoGenerateAll={
                    missingDataCount > 0 ? handleAutoGenerateMissingData : undefined
                  }
                />
              )
            },
            {
              key: 'shortcode',
              label: (
                <Space size={6}>
                  <span>Shortcodes</span>
                  <Text type="secondary" className="tabular-nums" style={{ fontSize: 12 }}>
                    {shortcodes.length}
                  </Text>
                  {missingShortcodeCount > 0 && (
                    <Badge count={missingShortcodeCount} size="small" color="#d97706" />
                  )}
                </Space>
              ),
              children: (
                <LayoutSchemaEditor
                  files={shortcodes}
                  selectedPath={selectedPath}
                  draft={draft}
                  saving={saving}
                  isDark={isDark}
                  folderHint={schema.config.shortcodesPath || 'layouts/shortcodes'}
                  onSelectFile={handleSelectFile}
                  onDraftChange={setDraft}
                  onSave={handleSaveShortcodeSchema}
                  onCreateFile={() => setCreateShortcodeOpen(true)}
                  onAutoGenerateAll={
                    missingShortcodeCount > 0 ? handleAutoGenerateMissingShortcodes : undefined
                  }
                />
              )
            },
            {
              key: 'templates',
              label: (
                <Space size={6}>
                  <span>Templates</span>
                  <Text type="secondary" className="tabular-nums" style={{ fontSize: 12 }}>
                    {(schema.templates || []).length}
                  </Text>
                </Space>
              ),
              children: (
                <TemplateSchemaTab
                  templates={schema.templates || []}
                  layoutFiles={layoutFiles}
                  files={files}
                  onSaveTemplates={(templates) =>
                    onConfigSchemaChange({
                      ...schema,
                      templates
                    })
                  }
                />
              )
            },
            {
              key: 'workspace',
              label: 'Workspace',
              children: (
                <CmsConfigView
                  embedded
                  config={schema.config}
                  files={files}
                  mediaItems={mediaItems}
                  dataFiles={effectiveDataFiles}
                  rawFiles={rawFiles}
                  onChange={(patch) =>
                    onConfigSchemaChange({
                      ...schema,
                      config: { ...schema.config, ...patch }
                    })
                  }
                  onReset={onResetConfigSchema}
                />
              )
            }
          ]}
        />
      </Flex>

      <Modal
        title="Add Shortcode"
        open={createShortcodeOpen}
        onOk={handleCreateShortcode}
        onCancel={() => setCreateShortcodeOpen(false)}
        confirmLoading={creatingShortcode}
        okText="Create"
        destroyOnHidden
      >
        <Form layout="vertical" size="small" style={{ paddingTop: 8 }}>
          <Form.Item label="Shortcode name (filename without .html)">
            <Input
              value={newShortcodeName}
              onChange={(e) => setNewShortcodeName(e.target.value)}
              placeholder="e.g. callout or tabs"
              onPressEnter={handleCreateShortcode}
            />
          </Form.Item>
        </Form>
      </Modal>
    </Card>
  );
};
