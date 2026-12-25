import React, { useEffect, useState, useMemo } from 'react';
import {
  Drawer,
  Form,
  Input,
  InputNumber,
  Switch,
  Select,
  Button,
  Space,
  Divider,
  Row,
  Col
} from 'antd';
import { SaveOutlined, PlusOutlined, DeleteOutlined, CloseOutlined } from '@ant-design/icons';
import {
  HugoFrontmatter,
  PageSchema,
  TemplateSchema,
  PartialSchema,
  SchemaFieldDef
} from '../../types';
import { useUserSettings } from '../../context/UserSettingsContext';
import { getFieldValidationRules } from '../../utils/validation';

interface FrontmatterDrawerProps {
  open: boolean;
  onClose: () => void;
  frontmatter: HugoFrontmatter;
  format: 'yaml' | 'toml' | 'json';
  onUpdate: (updated: HugoFrontmatter) => void;
  availableMedia?: { name: string; url: string; path: string }[];
  pageSchema?: PageSchema;
  templates?: TemplateSchema[];
  partials?: PartialSchema[];
  variant?: 'drawer' | 'panel';
}

export const FrontmatterDrawer: React.FC<FrontmatterDrawerProps> = ({
  open,
  onClose,
  frontmatter,
  format,
  onUpdate,
  availableMedia = [],
  pageSchema,
  templates = [],
  partials = [],
  variant = 'drawer'
}) => {
  const { isDark } = useUserSettings();
  const [form] = Form.useForm();
  const [customFields, setCustomFields] = useState<{ key: string; value: string }[]>([]);

  const templateOptions = useMemo(() => {
    const allowed = pageSchema?.allowedTemplates;
    const filtered =
      allowed && allowed.length > 0
        ? templates.filter((t) => allowed.includes(t.name))
        : templates;
    return filtered.map((t) => ({ label: `${t.label} (${t.name})`, value: t.name }));
  }, [templates, pageSchema]);

  const allowedPartials = useMemo(() => {
    const allowed = pageSchema?.allowedPartials;
    return allowed && allowed.length > 0
      ? partials.filter((p) => allowed.includes(p.name))
      : partials;
  }, [partials, pageSchema]);

  const [selectedLayout, setSelectedLayout] = useState<string>(
    frontmatter.layout || pageSchema?.defaultLayout || ''
  );

  useEffect(() => {
    setSelectedLayout(frontmatter.layout || pageSchema?.defaultLayout || '');
  }, [frontmatter.layout, pageSchema?.defaultLayout, open]);

  const activeTemplateSchema = useMemo(
    () => templates.find((t) => t.name === selectedLayout),
    [templates, selectedLayout]
  );

  const schemaFields = useMemo<SchemaFieldDef[]>(() => {
    if (activeTemplateSchema && activeTemplateSchema.fields.length > 0) {
      return activeTemplateSchema.fields;
    }
    if (pageSchema && pageSchema.fields.length > 0) {
      return pageSchema.fields;
    }
    return [
      { key: 'title', label: 'Title', type: 'string', required: true },
      { key: 'slug', label: 'Slug', type: 'string' },
      { key: 'date', label: 'Date', type: 'date' },
      { key: 'draft', label: 'Draft', type: 'boolean', defaultValue: false },
      { key: 'weight', label: 'Weight', type: 'number', defaultValue: 0 },
      { key: 'tags', label: 'Tags', type: 'list', defaultValue: [] },
      { key: 'categories', label: 'Categories', type: 'list', defaultValue: [] },
      { key: 'author', label: 'Author', type: 'string' },
      { key: 'image', label: 'Featured Image', type: 'media' },
      { key: 'description', label: 'SEO Description', type: 'text' },
      { key: 'summary', label: 'Summary', type: 'text' }
    ];
  }, [activeTemplateSchema, pageSchema]);

  useEffect(() => {
    if (!open) return;
    const knownKeys = new Set(['layout', ...schemaFields.map((f) => f.key)]);
    const extra: { key: string; value: string }[] = [];

    for (const [k, v] of Object.entries(frontmatter)) {
      if (!knownKeys.has(k)) {
        extra.push({
          key: k,
          value: typeof v === 'object' ? JSON.stringify(v) : String(v)
        });
      }
    }
    setCustomFields(extra);

    const initial: Record<string, any> = {
      layout: frontmatter.layout || pageSchema?.defaultLayout || ''
    };
    for (const field of schemaFields) {
      const existing = frontmatter[field.key];
      if (existing !== undefined) {
        initial[field.key] = existing;
      } else if (field.type === 'boolean') {
        initial[field.key] = Boolean(field.defaultValue);
      } else if (field.type === 'list') {
        initial[field.key] = Array.isArray(field.defaultValue) ? field.defaultValue : [];
      } else if (field.defaultValue !== undefined) {
        initial[field.key] = field.defaultValue;
      } else if (field.key === 'date') {
        initial[field.key] = new Date().toISOString();
      } else {
        initial[field.key] = '';
      }
    }
    form.setFieldsValue(initial);
  }, [open, frontmatter, schemaFields, pageSchema, form]);

  const handleSave = () => {
    form.validateFields().then((values) => {
      const updated: HugoFrontmatter = { ...values };
      for (const field of schemaFields) {
        if (field.type === 'boolean') {
          updated[field.key] = Boolean(values[field.key]);
        } else if (field.type === 'number' && values[field.key] !== '' && values[field.key] !== undefined) {
          updated[field.key] = Number(values[field.key]);
        } else if (values[field.key] === '') {
          delete updated[field.key];
        }
      }
      if (!updated.layout) delete updated.layout;

      for (const item of customFields) {
        if (item.key.trim()) {
          try {
            updated[item.key.trim()] = JSON.parse(item.value);
          } catch {
            updated[item.key.trim()] = item.value;
          }
        }
      }

      onUpdate(updated);
      if (variant === 'drawer') {
        onClose();
      }
    });
  };

  const renderFieldInput = (field: SchemaFieldDef) => {
    if (field.type === 'boolean') return <Switch />;
    if (field.type === 'number') return <InputNumber className="w-full" />;
    if (field.type === 'text') return <Input.TextArea rows={2} placeholder={field.description || field.key} />;
    if (field.type === 'list') {
      return (
        <Select mode="tags" className="w-full" tokenSeparators={[',']} placeholder={`Add ${field.label.toLowerCase()}`} />
      );
    }
    if (field.type === 'select') {
      return (
        <Select
          allowClear
          className="w-full"
          options={(field.options || []).map((opt) => ({ label: opt, value: opt }))}
        />
      );
    }
    if (field.type === 'media') {
      return (
        <div className="space-y-1.5">
          <Input placeholder="/images/hero.png" className="font-mono text-xs" />
          {availableMedia.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {availableMedia.slice(0, 12).map((m) => (
                <button
                  key={m.path}
                  type="button"
                  onClick={() => form.setFieldsValue({ [field.key]: '/' + m.path.replace(/^static\//, '') })}
                  className="px-1.5 py-0.5 text-[11px] bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded hover:border-blue-500 text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  {m.name}
                </button>
              ))}
            </div>
          )}
        </div>
      );
    }
    return <Input placeholder={field.description || field.key} />;
  };

  const formContent = (
    <Form form={form} layout="vertical">
      <Row gutter={12}>
        {schemaFields.map((field) => {
          const fullWidth =
            variant === 'panel' ||
            field.type === 'text' ||
            field.type === 'media' ||
            field.type === 'list' ||
            field.key === 'title';
          return (
            <Col span={fullWidth ? 24 : 12} key={field.key}>
              <Form.Item
                name={field.key}
                label={
                  <span className="text-xs font-medium">
                    {field.label}{' '}
                    <span className="font-mono text-[10px] font-normal text-slate-400">{field.key}</span>
                  </span>
                }
                valuePropName={field.type === 'boolean' ? 'checked' : 'value'}
                rules={getFieldValidationRules(field)}
                extra={
                  field.pattern ? (
                    <span className="text-[10px] font-mono text-slate-400">
                      /{field.pattern}/
                    </span>
                  ) : undefined
                }
              >
                {renderFieldInput(field)}
              </Form.Item>
            </Col>
          );
        })}
      </Row>

      <Form.Item name="layout" label={<span className="text-xs font-medium">Layout template</span>}>
        {templateOptions.length > 0 ? (
          <Select
            allowClear
            options={templateOptions}
            placeholder="Select template"
            onChange={(val) => setSelectedLayout(val || '')}
          />
        ) : (
          <Input
            placeholder="single, page, or custom"
            className="font-mono text-xs"
            onChange={(e) => setSelectedLayout(e.target.value)}
          />
        )}
      </Form.Item>

      {allowedPartials.length > 0 && (
        <div className="mb-4 text-xs text-slate-500 dark:text-slate-400">
          Partials:{' '}
          <span className="font-mono text-slate-700 dark:text-slate-300">
            {allowedPartials.map((p) => p.name).join(' · ')}
          </span>
        </div>
      )}

      <Divider titlePlacement="start" plain>
        <span className="text-xs font-medium text-slate-500">Additional parameters</span>
      </Divider>

      <div className="space-y-2 mb-4">
        {customFields.map((field, idx) => (
          <div key={idx} className="flex gap-2 items-center">
            <Input
              size="small"
              placeholder="Key"
              value={field.key}
              onChange={(e) => {
                const next = [...customFields];
                next[idx].key = e.target.value;
                setCustomFields(next);
              }}
              style={{ width: '40%' }}
              className="font-mono text-xs"
            />
            <Input
              size="small"
              placeholder="Value"
              value={field.value}
              onChange={(e) => {
                const next = [...customFields];
                next[idx].value = e.target.value;
                setCustomFields(next);
              }}
              style={{ width: '50%' }}
              className="text-xs"
            />
            <Button
              size="small"
              type="text"
              danger
              icon={<DeleteOutlined />}
              onClick={() => setCustomFields(customFields.filter((_, i) => i !== idx))}
            />
          </div>
        ))}

        <Button
          size="small"
          type="dashed"
          block
          icon={<PlusOutlined />}
          onClick={() => setCustomFields([...customFields, { key: '', value: '' }])}
        >
          Add parameter
        </Button>
      </div>
    </Form>
  );

  if (variant === 'panel') {
    if (!open) return null;
    return (
      <div className="flex flex-col h-full">
        <div
          className={`flex items-center justify-between px-4 py-3 border-b shrink-0 ${
            isDark ? 'border-slate-800 bg-slate-900' : 'border-slate-200 bg-slate-50'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-semibold text-sm">Frontmatter</span>
            {pageSchema && (
              <span className="text-xs text-slate-500 truncate">· {pageSchema.name}</span>
            )}
            <span
              className={`text-[10px] px-1.5 py-0.5 rounded uppercase font-mono shrink-0 ${
                isDark ? 'bg-slate-800 text-slate-300' : 'bg-slate-200/70 text-slate-600'
              }`}
            >
              {format}
            </span>
          </div>
          <Space size="small">
            <Button type="primary" size="small" icon={<SaveOutlined />} onClick={handleSave}>
              Apply
            </Button>
            <Button type="text" size="small" icon={<CloseOutlined />} onClick={onClose} />
          </Space>
        </div>

        <div className="flex-1 overflow-y-auto p-4">{formContent}</div>
      </div>
    );
  }

  return (
    <Drawer
      title={
        <Space>
          <span>Frontmatter</span>
          {pageSchema && (
            <span className="text-xs font-normal text-slate-500">· {pageSchema.name}</span>
          )}
          <span className="text-[11px] px-1.5 py-0.5 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 rounded uppercase font-mono">
            {format}
          </span>
        </Space>
      }
      placement="right"
      size="large"
      forceRender
      open={open}
      onClose={onClose}
      extra={
        <Button type="primary" size="small" icon={<SaveOutlined />} onClick={handleSave}>
          Apply
        </Button>
      }
    >
      {formContent}
    </Drawer>
  );
};
