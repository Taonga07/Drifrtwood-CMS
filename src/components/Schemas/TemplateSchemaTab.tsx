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
  Space,
  Tag,
  Tooltip,
  Typography,
  theme
} from 'antd';
import {
  CodeOutlined,
  DeleteOutlined,
  FileTextOutlined,
  PlusOutlined,
  SaveOutlined,
  SearchOutlined,
  ThunderboltOutlined
} from '@ant-design/icons';
import { dump as yamlDump } from 'js-yaml';
import { HugoLayoutFile, SchemaFieldDef, TemplateSchema } from '../../types';
import { FieldListEditor } from './FieldListEditor';

const { Text } = Typography;

interface TemplateSchemaTabProps {
  templates: TemplateSchema[];
  layoutFiles: HugoLayoutFile[];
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

export const TemplateSchemaTab: React.FC<TemplateSchemaTabProps> = ({
  templates,
  layoutFiles,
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
  const [previewOpen, setPreviewOpen] = useState(false);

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
      setDraft({ ...found, fields: found.fields.map((f) => ({ ...f })) });
    }
  }, [templates, selectedId]);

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
      if (f.defaultValue !== undefined && f.defaultValue !== '') {
        sample[f.key] = f.defaultValue;
      } else if (f.type === 'boolean') {
        sample[f.key] = false;
      } else if (f.type === 'number') {
        sample[f.key] = 0;
      } else if (f.type === 'list') {
        sample[f.key] = ['example'];
      } else if (f.type === 'date') {
        sample[f.key] = '2026-12-25';
      } else if (f.type === 'url') {
        sample[f.key] = 'https://example.com';
      } else if (f.type === 'media') {
        sample[f.key] = '/images/cover.jpg';
      } else if (f.type === 'select') {
        sample[f.key] = f.options?.[0] || 'option';
      } else {
        sample[f.key] = `Sample ${f.label || f.key}`;
      }
    }
    return `---\n${yamlDump(sample, { indent: 2, lineWidth: -1 }).trim()}\n---\n`;
  }, [draft]);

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
    setSelectedId(created.id);
    setDraft(created);
    setCreateOpen(false);
    setNewName('');
    message.success(`Created template schema "${created.label}"`);
  };

  const handleImportDetected = () => {
    const existingNames = new Set(templates.map((t) => t.name.toLowerCase()));
    const additions: TemplateSchema[] = [];
    for (const lf of detectedTemplates) {
      if (existingNames.has(lf.name.toLowerCase())) continue;
      additions.push({
        id: `tpl-${lf.name}-${Date.now()}-${additions.length}`,
        name: lf.name,
        label: lf.schema?.label || lf.name,
        path: lf.path,
        description: lf.schema?.description || `Frontmatter schema for ${lf.path}`,
        fields:
          lf.schema?.params && lf.schema.params.length > 0
            ? lf.schema.params.map((p) => ({ ...p }))
            : DEFAULT_TEMPLATE_FIELDS.map((f) => ({ ...f }))
      });
    }
    if (additions.length === 0) {
      message.info('All detected layout templates already have schemas.');
      return;
    }
    onSaveTemplates([...templates, ...additions]);
    setSelectedId(additions[0].id);
    setDraft(additions[0]);
    message.success(`Imported ${additions.length} template schema(s)`);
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
      setSelectedId(next[0]?.id || '');
      setDraft(next[0] || null);
    }
    message.success('Removed template schema');
  };

  return (
    <>
      <Row gutter={[16, 16]} align="top">
        <Col xs={24} lg={7} className="min-w-0">
          <div className="border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-700 pb-3 lg:pb-0 lg:pr-4">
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

              <div className="max-h-[220px] lg:max-h-[520px] overflow-y-auto">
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
                          onClick={() => {
                            setSelectedId(tpl.id);
                            setDraft({ ...tpl, fields: tpl.fields.map((f) => ({ ...f })) });
                          }}
                          style={{
                            cursor: 'pointer',
                            padding: '7px 10px',
                            borderRadius: token.borderRadiusSM,
                            backgroundColor: isSelected ? token.controlItemBgActive : 'transparent'
                          }}
                        >
                          <Flex justify="space-between" align="center" gap={8}>
                            <Space size={6} className="min-w-0">
                              <FileTextOutlined style={{ color: token.colorPrimary }} />
                              <Text strong={isSelected} ellipsis style={{ fontSize: 13 }}>
                                {tpl.label || tpl.name}
                              </Text>
                            </Space>
                            <Text type="secondary" className="tabular-nums text-[11px]">
                              {tpl.fields.length}
                            </Text>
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

        <Col xs={24} lg={17} className="min-w-0">
          {!draft ? (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description="Create or select a template schema to define what frontmatter fields look like and validate them with regex."
            >
              <Button type="primary" size="small" icon={<PlusOutlined />} onClick={() => setCreateOpen(true)}>
                Create template schema
              </Button>
            </Empty>
          ) : (
            <Flex vertical gap={14}>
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
                  <Button size="small" icon={<CodeOutlined />} onClick={() => setPreviewOpen(true)}>
                    Preview frontmatter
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

              <Form layout="vertical" size="small">
                <Row gutter={[12, 0]}>
                  <Col xs={12} sm={6}>
                    <Form.Item label="Layout key" style={{ marginBottom: 8 }}>
                      <Input
                        value={draft.name}
                        onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                        className="font-mono"
                      />
                    </Form.Item>
                  </Col>
                  <Col xs={12} sm={6}>
                    <Form.Item label="Display label" style={{ marginBottom: 8 }}>
                      <Input
                        value={draft.label}
                        onChange={(e) => setDraft({ ...draft, label: e.target.value })}
                      />
                    </Form.Item>
                  </Col>
                  <Col xs={24} sm={12}>
                    <Form.Item label="Template file path" style={{ marginBottom: 8 }}>
                      <Input
                        value={draft.path}
                        onChange={(e) => setDraft({ ...draft, path: e.target.value })}
                        placeholder="layouts/blog/single.html"
                        className="font-mono"
                      />
                    </Form.Item>
                  </Col>
                  <Col span={24}>
                    <Form.Item label="Description" style={{ marginBottom: 4 }}>
                      <Input
                        value={draft.description || ''}
                        onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                        placeholder="Describe what pages use this template"
                      />
                    </Form.Item>
                  </Col>
                </Row>
              </Form>

              <Flex vertical gap={8}>
                <Flex justify="space-between" align="center">
                  <Text strong style={{ fontSize: 13 }}>
                    Frontmatter fields{' '}
                    <Text type="secondary" className="tabular-nums font-normal">
                      ({draft.fields.length})
                    </Text>
                  </Text>
                  <Text type="secondary" style={{ fontSize: 11 }}>
                    Click the shield icon on any field to add regex validation
                  </Text>
                </Flex>

                <FieldListEditor
                  fields={draft.fields}
                  onChange={(fields) => setDraft({ ...draft, fields })}
                  addLabel="Add frontmatter field"
                />
              </Flex>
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
        <Form layout="vertical" size="small" className="pt-2">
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

      <Modal
        title="Generated Frontmatter Preview"
        open={previewOpen}
        onCancel={() => setPreviewOpen(false)}
        footer={<Button onClick={() => setPreviewOpen(false)}>Close</Button>}
        destroyOnHidden
      >
        <pre className="p-3 rounded bg-slate-950 text-slate-100 font-mono text-xs overflow-x-auto leading-relaxed">
          {frontmatterPreview}
        </pre>
      </Modal>
    </>
  );
};
