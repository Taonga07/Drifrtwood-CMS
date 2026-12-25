import React, { useEffect, useMemo, useState } from 'react';
import {
  App,
  Button,
  Col,
  Empty,
  Flex,
  Form,
  Input,
  Modal,
  Popconfirm,
  Row,
  Segmented,
  Space,
  Tag,
  Tooltip,
  Typography,
  theme
} from 'antd';
import {
  CodeOutlined,
  DeleteOutlined,
  EditOutlined,
  EyeOutlined,
  FileTextOutlined,
  PlusOutlined,
  SaveOutlined,
  SearchOutlined,
  ThunderboltOutlined
} from '@ant-design/icons';
import { dump as yamlDump } from 'js-yaml';
import { HugoFile, HugoLayoutFile, SchemaFieldDef, TemplateSchema } from '../../types';
import { inferSchemaFromLayoutFile } from '../../services/fileSchemaParser';
import { inferDataSchemaFromSample } from '../../services/schemaService';
import { FieldListEditor } from './FieldListEditor';
import { LiveFormFieldsPreview, sampleValueForField } from './LexicalBlockPreviewModal';

const { Text } = Typography;

interface TemplateSchemaTabProps {
  templates: TemplateSchema[];
  layoutFiles: HugoLayoutFile[];
  files?: HugoFile[];
  onSaveTemplates: (next: TemplateSchema[]) => void;
}

const DEFAULT_TEMPLATE_FIELDS: SchemaFieldDef[] = [
  { key: 'title', label: 'Title', type: 'string', required: true },
  {
    key: 'slug',
    label: 'Slug',
    type: 'string',
    pattern: '^[a-z0-9]+(?:-[a-z0-9]+)*$',
    patternMessage: 'Use lowercase letters, numbers, and hyphens only'
  },
  {
    key: 'date',
    label: 'Date',
    type: 'date',
    pattern: '^\\d{4}-\\d{2}-\\d{2}',
    patternMessage: 'Use YYYY-MM-DD date format'
  },
  { key: 'draft', label: 'Draft', type: 'boolean', defaultValue: true },
  { key: 'tags', label: 'Tags', type: 'list', defaultValue: [] },
  { key: 'description', label: 'Description', type: 'text' }
];

function seedTemplatePreview(fields: SchemaFieldDef[]): Record<string, any> {
  const values: Record<string, any> = {};
  for (const f of fields) {
    if (!f.key) continue;
    values[f.key] = sampleValueForField(f);
  }
  return values;
}

export const TemplateSchemaTab: React.FC<TemplateSchemaTabProps> = ({
  templates,
  layoutFiles,
  files = [],
  onSaveTemplates
}) => {
  const { message } = App.useApp();
  const { token } = theme.useToken();

  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string>(templates[0]?.id || '');
  const [draft, setDraft] = useState<TemplateSchema | null>(templates[0] || null);
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPath, setNewPath] = useState('layouts/single.html');
  const [previewMode, setPreviewMode] = useState<'form' | 'yaml'>('form');
  const [previewValues, setPreviewValues] = useState<Record<string, any>>(() =>
    templates[0] ? seedTemplatePreview(templates[0].fields) : {}
  );

  const detectedTemplates = useMemo(
    () => layoutFiles.filter((f) => f.kind === 'template' || f.kind === 'archetype'),
    [layoutFiles]
  );

  useEffect(() => {
    if (templates.length === 0) {
      setSelectedId('');
      setDraft(null);
      return;
    }
    const found = templates.find((t) => t.id === selectedId) || templates[0];
    if (found.id !== selectedId || !draft) {
      setSelectedId(found.id);
      const nextDraft = { ...found, fields: found.fields.map((f) => ({ ...f })) };
      setDraft(nextDraft);
      setPreviewValues(seedTemplatePreview(nextDraft.fields));
    }
  }, [templates, selectedId]);

  useEffect(() => {
    if (!draft) return;
    setPreviewValues((prev) => {
      const next: Record<string, any> = {};
      for (const f of draft.fields) {
        if (!f.key) continue;
        next[f.key] = prev[f.key] !== undefined ? prev[f.key] : sampleValueForField(f);
      }
      return next;
    });
  }, [draft?.id, draft?.fields]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return templates;
    return templates.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.label.toLowerCase().includes(q) ||
        t.path.toLowerCase().includes(q)
    );
  }, [templates, search]);

  const frontmatterPreview = useMemo(() => {
    if (!draft) return '';
    const sample: Record<string, any> = { layout: draft.name };
    for (const f of draft.fields) {
      if (!f.key) continue;
      const val = previewValues[f.key] ?? sampleValueForField(f);
      if (f.type === 'list') {
        sample[f.key] = Array.isArray(val)
          ? val
          : String(val)
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean);
      } else if (f.type === 'boolean') {
        sample[f.key] = Boolean(val);
      } else if (f.type === 'number') {
        sample[f.key] = Number(val) || 0;
      } else {
        sample[f.key] = val;
      }
    }
    return `---\n${yamlDump(sample, { indent: 2, lineWidth: -1 }).trim()}\n---\n`;
  }, [draft, previewValues]);

  const handleSelectTemplate = (tpl: TemplateSchema) => {
    setSelectedId(tpl.id);
    const nextDraft = { ...tpl, fields: tpl.fields.map((f) => ({ ...f })) };
    setDraft(nextDraft);
    setPreviewValues(seedTemplatePreview(nextDraft.fields));
  };

  const handleCreate = () => {
    const cleanName = newName
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '-');
    if (!cleanName) {
      message.warning('Enter a template name.');
      return;
    }
    const created: TemplateSchema = {
      id: `tpl-${cleanName}-${Date.now()}`,
      name: cleanName,
      label: cleanName.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
      path: newPath.trim() || `layouts/${cleanName}.html`,
      description: '',
      fields: DEFAULT_TEMPLATE_FIELDS.map((f) => ({ ...f }))
    };
    const next = [...templates, created];
    onSaveTemplates(next);
    handleSelectTemplate(created);
    setCreateOpen(false);
    setNewName('');
    message.success(`Created template schema "${created.label}"`);
  };

  const handleAutoGenerateTemplate = () => {
    if (!draft) return;
    const existingKeys = new Set(draft.fields.map((f) => f.key.toLowerCase()));
    const discovered: SchemaFieldDef[] = [];
    const sources: string[] = [];

    // 1. Inspect matching layout template file
    const matchingLayout = layoutFiles.find(
      (lf) =>
        lf.path.toLowerCase() === draft.path.toLowerCase() ||
        lf.name.toLowerCase() === draft.name.toLowerCase()
    );
    if (matchingLayout) {
      const inferred = inferSchemaFromLayoutFile(matchingLayout);
      if (inferred.params.length > 0) {
        sources.push('layout');
        for (const p of inferred.params) {
          if (!existingKeys.has(p.key.toLowerCase())) {
            existingKeys.add(p.key.toLowerCase());
            discovered.push(p);
          }
        }
      }
    }

    // 2. Inspect real content pages using this layout
    const matchingPages = files.filter(
      (f) =>
        typeof f.frontmatter?.layout === 'string' &&
        f.frontmatter.layout.toLowerCase() === draft.name.toLowerCase()
    );
    if (matchingPages.length > 0) {
      const mergedSample: Record<string, any> = {};
      for (const page of matchingPages) {
        for (const [k, v] of Object.entries(page.frontmatter || {})) {
          if (k === 'layout') continue;
          if (mergedSample[k] === undefined && v !== undefined && v !== null) {
            mergedSample[k] = v;
          }
        }
      }
      const inferred = inferDataSchemaFromSample(draft.path || draft.name, mergedSample);
      if (inferred.fields.length > 0) {
        sources.push(`${matchingPages.length} page${matchingPages.length === 1 ? '' : 's'}`);
        for (const field of inferred.fields) {
          if (!existingKeys.has(field.key.toLowerCase())) {
            existingKeys.add(field.key.toLowerCase());
            discovered.push(field);
          }
        }
      }
    }

    // 3. Fallback to standard Hugo frontmatter defaults when nothing was found
    if (sources.length === 0 && draft.fields.length === 0) {
      for (const f of DEFAULT_TEMPLATE_FIELDS) {
        if (!existingKeys.has(f.key.toLowerCase())) {
          existingKeys.add(f.key.toLowerCase());
          discovered.push({ ...f });
        }
      }
      sources.push('defaults');
    }

    if (discovered.length === 0) {
      message.info(
        sources.length > 0
          ? `All fields detected from ${sources.join(' and ')} are already included.`
          : 'No layout parameters or matching pages found for this template.'
      );
      return;
    }

    setDraft({ ...draft, fields: [...draft.fields, ...discovered] });
    message.success(`Added ${discovered.length} field(s) from ${sources.join(' and ')}`);
  };

  const handleImportDetected = () => {
    const existingNames = new Set(templates.map((t) => t.name.toLowerCase()));
    const additions: TemplateSchema[] = [];
    for (const lf of detectedTemplates) {
      if (existingNames.has(lf.name.toLowerCase())) continue;
      const inferred = inferSchemaFromLayoutFile(lf);
      additions.push({
        id: `tpl-${lf.name}-${Date.now()}-${additions.length}`,
        name: lf.name,
        label: lf.schema?.label || lf.name,
        path: lf.path,
        description: lf.schema?.description || `Frontmatter schema for ${lf.path}`,
        fields:
          lf.schema?.params && lf.schema.params.length > 0
            ? lf.schema.params.map((p) => ({ ...p }))
            : inferred.params.length > 0
            ? inferred.params
            : DEFAULT_TEMPLATE_FIELDS.map((f) => ({ ...f }))
      });
    }
    if (additions.length === 0) {
      message.info('All detected layout templates already have schemas.');
      return;
    }
    onSaveTemplates([...templates, ...additions]);
    handleSelectTemplate(additions[0]);
    message.success(`Synced ${additions.length} template schema(s)`);
  };

  const handleSave = () => {
    if (!draft) return;
    onSaveTemplates(templates.map((t) => (t.id === draft.id ? draft : t)));
    message.success(`Saved template schema "${draft.label || draft.name}"`);
  };

  const handleDelete = (id: string) => {
    const next = templates.filter((t) => t.id !== id);
    onSaveTemplates(next);
    if (selectedId === id) {
      if (next[0]) handleSelectTemplate(next[0]);
      else {
        setSelectedId('');
        setDraft(null);
      }
    }
    message.success('Removed template schema');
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
                  placeholder="Search templates…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                <Tooltip title="New template schema">
                  <Button
                    size="small"
                    type="primary"
                    icon={<PlusOutlined />}
                    onClick={() => setCreateOpen(true)}
                  />
                </Tooltip>
              </Flex>

              {detectedTemplates.length > 0 && (
                <Button
                  size="small"
                  type="dashed"
                  icon={<ThunderboltOutlined />}
                  onClick={handleImportDetected}
                  block
                >
                  Sync from layouts ({detectedTemplates.length})
                </Button>
              )}

              <div className="max-h-[220px] lg:max-h-[560px] overflow-y-auto">
                {filtered.length === 0 ? (
                  <Empty
                    image={Empty.PRESENTED_IMAGE_SIMPLE}
                    description={
                      <Text type="secondary" style={{ fontSize: 12 }}>
                        No template schemas yet
                      </Text>
                    }
                  >
                    <Button
                      size="small"
                      type="primary"
                      icon={<PlusOutlined />}
                      onClick={() => setCreateOpen(true)}
                    >
                      Add template
                    </Button>
                  </Empty>
                ) : (
                  <Flex vertical gap={2}>
                    {filtered.map((tpl) => {
                      const isSelected = tpl.id === selectedId;
                      return (
                        <div
                          key={tpl.id}
                          onClick={() => handleSelectTemplate(tpl)}
                          style={{
                            cursor: 'pointer',
                            padding: '7px 10px',
                            borderRadius: token.borderRadiusSM,
                            backgroundColor: isSelected ? token.controlItemBgActive : 'transparent',
                            transition: 'background-color 0.15s ease'
                          }}
                        >
                          <Flex justify="space-between" align="center" gap={8}>
                            <Space size={6} className="min-w-0">
                              <FileTextOutlined style={{ color: token.colorPrimary }} />
                              <Text strong={isSelected} ellipsis style={{ fontSize: 13 }}>
                                {tpl.label || tpl.name}
                              </Text>
                            </Space>
                            <Tag
                              variant="filled"
                              className="tabular-nums"
                              style={{ margin: 0, fontSize: 10 }}
                            >
                              {tpl.fields.length}
                            </Tag>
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
          {!draft ? (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description="Create or select a template schema to define what frontmatter fields look like and validate them with regex."
            >
              <Button
                type="primary"
                size="small"
                icon={<PlusOutlined />}
                onClick={() => setCreateOpen(true)}
              >
                Create template schema
              </Button>
            </Empty>
          ) : (
            <Flex vertical gap={14} className="min-w-0">
              {/* Header row */}
              <Flex
                justify="space-between"
                align="center"
                gap={8}
                wrap
                style={{ paddingBottom: 10, borderBottom: `1px solid ${token.colorBorderSecondary}` }}
              >
                <Space size={8} wrap>
                  <Text strong style={{ fontSize: 15 }}>
                    {draft.label || draft.name}
                  </Text>
                  <Tag variant="filled" color="blue" className="m-0 font-mono text-[11px]">
                    layout: {draft.name}
                  </Tag>
                </Space>
                <Space size={6} wrap>
                  <Button
                    size="small"
                    icon={<ThunderboltOutlined />}
                    onClick={handleAutoGenerateTemplate}
                  >
                    Auto-generate
                  </Button>
                  <Popconfirm
                    title={`Delete template schema "${draft.label}"?`}
                    okButtonProps={{ danger: true }}
                    onConfirm={() => handleDelete(draft.id)}
                  >
                    <Button size="small" danger icon={<DeleteOutlined />} />
                  </Popconfirm>
                  <Button size="small" type="primary" icon={<SaveOutlined />} onClick={handleSave}>
                    Save
                  </Button>
                </Space>
              </Flex>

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
                        <Row gutter={[12, 0]}>
                          <Col xs={12} sm={8}>
                            <Form.Item label="Layout key" style={{ marginBottom: 8 }}>
                              <Input
                                value={draft.name}
                                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                                className="font-mono"
                              />
                            </Form.Item>
                          </Col>
                          <Col xs={12} sm={8}>
                            <Form.Item label="Display label" style={{ marginBottom: 8 }}>
                              <Input
                                value={draft.label}
                                onChange={(e) => setDraft({ ...draft, label: e.target.value })}
                              />
                            </Form.Item>
                          </Col>
                          <Col xs={24} sm={8}>
                            <Form.Item label="Template path" style={{ marginBottom: 8 }}>
                              <Input
                                value={draft.path}
                                onChange={(e) => setDraft({ ...draft, path: e.target.value })}
                                placeholder="layouts/single.html"
                                className="font-mono"
                              />
                            </Form.Item>
                          </Col>
                          <Col span={24}>
                            <Form.Item label="Description" style={{ marginBottom: 0 }}>
                              <Input
                                value={draft.description || ''}
                                onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                                placeholder="Describe what pages use this template"
                              />
                            </Form.Item>
                          </Col>
                        </Row>
                      </Form>
                    </div>

                    <Flex vertical gap={8}>
                      <Text strong style={{ fontSize: 13 }}>
                        Frontmatter fields{' '}
                        <Text type="secondary" className="tabular-nums font-normal">
                          ({draft.fields.length})
                        </Text>
                      </Text>

                      <FieldListEditor
                        fields={draft.fields}
                        onChange={(fields) => setDraft({ ...draft, fields })}
                        addLabel="Add frontmatter field"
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
                            Live frontmatter preview
                          </Text>
                        </Space>
                        <Segmented
                          size="small"
                          value={previewMode}
                          onChange={(v) => setPreviewMode(v as 'form' | 'yaml')}
                          options={[
                            { value: 'form', icon: <EditOutlined />, label: 'Form' },
                            { value: 'yaml', icon: <CodeOutlined />, label: 'YAML' }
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
                            fields={draft.fields}
                            values={previewValues}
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
                          {frontmatterPreview}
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

      <Modal
        title="New Template Schema"
        open={createOpen}
        onOk={handleCreate}
        onCancel={() => setCreateOpen(false)}
        okText="Create"
        destroyOnHidden
      >
        <Form layout="vertical" size="small" style={{ paddingTop: 8 }}>
          <Form.Item label="Template / layout name" required>
            <Input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g. blog-post, landing, docs"
              onPressEnter={handleCreate}
            />
          </Form.Item>
          <Form.Item label="Associated template path">
            <Input
              value={newPath}
              onChange={(e) => setNewPath(e.target.value)}
              placeholder="layouts/blog/single.html"
              className="font-mono"
            />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
};
