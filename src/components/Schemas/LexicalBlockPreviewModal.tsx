import React, { useEffect, useMemo, useState } from 'react';
import {
  Button,
  Flex,
  Input,
  InputNumber,
  Segmented,
  Select,
  Space,
  Switch,
  Tag,
  Typography,
  theme
} from 'antd';
import {
  AppstoreOutlined,
  CodeOutlined,
  DownOutlined,
  EditOutlined,
  EyeOutlined,
  PictureOutlined,
  PlusOutlined,
  RightOutlined
} from '@ant-design/icons';
import { BlockSchemaDef, HugoLayoutFile, SchemaFieldDef } from '../../types';
import { ShortcodeVisualRenderer } from '../LexicalEditor/ShortcodeVisualRenderer';

const { Text } = Typography;
const { TextArea } = Input;

export function sampleValueForField(field: SchemaFieldDef): any {
  if (field.defaultValue !== undefined && field.defaultValue !== '') {
    if (field.type === 'boolean') return field.defaultValue === true || field.defaultValue === 'true';
    if (field.type === 'number') return Number(field.defaultValue) || 0;
    return field.defaultValue;
  }
  switch (field.type) {
    case 'boolean':
      return true;
    case 'number':
      return 42;
    case 'date':
      return '2026-12-25';
    case 'url':
      return 'https://example.com';
    case 'media':
      return '/images/sample.jpg';
    case 'select':
      return field.options?.[0] || 'option-1';
    case 'list':
      return 'alpha, beta';
    case 'text':
      return 'Sample multi-line text content inside this block.';
    default:
      return `Sample ${field.label || field.key}`;
  }
}

interface LiveFormFieldsPreviewProps {
  fields: SchemaFieldDef[];
  values: Record<string, any>;
  editable?: boolean;
  onChange?: (key: string, value: any) => void;
}

export const LiveFormFieldsPreview: React.FC<LiveFormFieldsPreviewProps> = ({
  fields,
  values,
  editable = true,
  onChange
}) => {
  const { token } = theme.useToken();

  if (fields.length === 0) {
    return (
      <Text type="secondary" style={{ fontSize: 12 }}>
        No fields defined yet. Add a field or click Auto-generate.
      </Text>
    );
  }

  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: fields.length === 1 ? '1fr' : 'repeat(auto-fit, minmax(170px, 1fr))',
        gap: 10
      }}
    >
      {fields.map((param) => {
        const key = param.key || param.label;
        const val = values[param.key] ?? sampleValueForField(param);
        const setVal = (v: any) => onChange?.(param.key, v);
        const label = param.label || param.key || 'Untitled';

        if (!editable) {
          return (
            <div
              key={key}
              style={{
                padding: '6px 10px',
                borderRadius: token.borderRadiusSM,
                border: `1px solid ${token.colorBorderSecondary}`,
                backgroundColor: token.colorFillQuaternary
              }}
            >
              <Text
                type="secondary"
                style={{ fontSize: 10, display: 'block', textTransform: 'uppercase' }}
              >
                {label}
              </Text>
              <Text style={{ fontSize: 12 }}>{String(val)}</Text>
            </div>
          );
        }

        if (param.type === 'boolean') {
          return (
            <Flex
              key={key}
              justify="space-between"
              align="center"
              gap={8}
              style={{
                padding: '6px 8px',
                borderRadius: token.borderRadiusSM,
                backgroundColor: token.colorFillQuaternary
              }}
            >
              <Text style={{ fontSize: 12 }}>
                {label}
                {param.required && <Text type="danger"> *</Text>}
              </Text>
              <Switch size="small" checked={Boolean(val)} onChange={setVal} />
            </Flex>
          );
        }

        const fieldLabel = (
          <Flex justify="space-between" align="center" style={{ marginBottom: 4 }}>
            <Text type="secondary" style={{ fontSize: 11 }}>
              {label}
              {param.required && <Text type="danger"> *</Text>}
            </Text>
            {param.pattern && (
              <Tag variant="filled" style={{ margin: 0, fontSize: 10, lineHeight: '15px' }}>
                Regex
              </Tag>
            )}
          </Flex>
        );

        if (param.type === 'select' && (param.options || []).length > 0) {
          return (
            <div key={key}>
              {fieldLabel}
              <Select
                size="small"
                value={val}
                onChange={setVal}
                style={{ width: '100%' }}
                options={(param.options || []).map((o) => ({ label: o, value: o }))}
              />
            </div>
          );
        }

        if (param.type === 'number') {
          return (
            <div key={key}>
              {fieldLabel}
              <InputNumber
                size="small"
                value={Number(val) || 0}
                onChange={(v) => setVal(v ?? 0)}
                style={{ width: '100%' }}
              />
            </div>
          );
        }

        if (param.type === 'text') {
          return (
            <div key={key}>
              {fieldLabel}
              <TextArea
                size="small"
                rows={2}
                value={String(val)}
                onChange={(e) => setVal(e.target.value)}
              />
            </div>
          );
        }

        return (
          <div key={key}>
            {fieldLabel}
            <Input
              size="small"
              value={String(val)}
              onChange={(e) => setVal(e.target.value)}
              prefix={
                param.type === 'media' ? (
                  <PictureOutlined style={{ color: token.colorTextTertiary }} />
                ) : undefined
              }
            />
          </div>
        );
      })}
    </div>
  );
};

interface LiveBlockPreviewProps {
  file: HugoLayoutFile;
  draft: BlockSchemaDef;
  isDark?: boolean;
}

export const LiveBlockPreview: React.FC<LiveBlockPreviewProps> = ({
  file,
  draft,
  isDark = false
}) => {
  const { token } = theme.useToken();
  const isEditable = draft.options?.editable !== false;
  const subShortcodes = draft.allowedShortcodes || [];
  const hasBody = draft.selfClosing === false || subShortcodes.length > 0;
  const params = draft.params || [];
  const isNameOnly = !hasBody && params.length === 0;

  const [values, setValues] = useState<Record<string, any>>({});
  const [bodyText, setBodyText] = useState('This is sample body content inside the block.');
  const [previewMode, setPreviewMode] = useState<'preview' | 'form' | 'raw'>('preview');
  const [collapsed, setCollapsed] = useState(false);

  // Sync sample values whenever params change while preserving custom preview edits
  useEffect(() => {
    setValues((prev) => {
      const next: Record<string, any> = {};
      for (const p of draft.params || []) {
        if (!p.key) continue;
        next[p.key] = prev[p.key] !== undefined ? prev[p.key] : sampleValueForField(p);
      }
      return next;
    });
  }, [file.path, draft.params]);

  const snippet = useMemo(() => {
    const attrs = params
      .filter((p) => p.key)
      .map((p) => {
        const val = values[p.key] ?? sampleValueForField(p);
        if (val === '' || val === undefined || val === null) return '';
        if (p.type === 'boolean' || p.type === 'number') return `${p.key}=${val}`;
        return `${p.key}="${String(val).replace(/"/g, '\\"')}"`;
      })
      .filter(Boolean)
      .join(' ');
    const attrStr = attrs ? ` ${attrs}` : '';
    if (!hasBody) {
      return `{{< ${file.name}${attrStr} >}}`;
    }
    const inner = subShortcodes.length > 0 ? `{{< ${subShortcodes[0]} >}}` : bodyText;
    return `{{< ${file.name}${attrStr} >}}\n${inner}\n{{< /${file.name} >}}`;
  }, [params, hasBody, file.name, values, bodyText, subShortcodes]);

  const renderedBody =
    subShortcodes.length > 0
      ? subShortcodes
          .map((sc) => `{{< ${sc} title="Sample ${sc}" >}}Sample content{{< /${sc} >}}`)
          .join('\n')
      : bodyText;

  return (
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
            Live block preview
          </Text>
          {!isEditable && (
            <Tag variant="filled" style={{ margin: 0, fontSize: 10 }}>
              Read-only
            </Tag>
          )}
        </Space>
        {!isNameOnly && (
          <Segmented
            size="small"
            value={previewMode}
            onChange={(val) => setPreviewMode(val as 'preview' | 'form' | 'raw')}
            options={[
              { value: 'preview', icon: <EyeOutlined />, label: 'Visual' },
              { value: 'form', icon: <EditOutlined />, label: 'Form' },
              { value: 'raw', icon: <CodeOutlined />, label: 'Raw' }
            ]}
          />
        )}
      </Flex>

      <div
        style={{
          padding: '14px 16px',
          borderRadius: token.borderRadius,
          border: `1px solid ${token.colorBorderSecondary}`,
          backgroundColor: token.colorBgContainer
        }}
      >
        <Text type="secondary" style={{ display: 'block', marginBottom: 8, fontSize: 12 }}>
          Paragraph text above the block…
        </Text>

        {isNameOnly ? (
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              padding: '5px 12px',
              borderRadius: token.borderRadiusSM,
              border: `1px solid ${token.colorBorderSecondary}`,
              backgroundColor: token.colorFillAlter,
              margin: '4px 0'
            }}
          >
            <AppstoreOutlined style={{ fontSize: 12, color: token.colorTextSecondary }} />
            <Text strong style={{ fontSize: 12 }}>
              {draft.label || file.name}
            </Text>
          </div>
        ) : (
          <div
            style={{
              borderRadius: token.borderRadius,
              border: `1px solid ${token.colorBorderSecondary}`,
              backgroundColor: token.colorBgElevated,
              overflow: 'hidden',
              margin: '4px 0'
            }}
          >
            <Flex
              justify="space-between"
              align="center"
              gap={8}
              style={{
                padding: '6px 10px',
                backgroundColor: token.colorFillAlter,
                borderBottom: collapsed ? 'none' : `1px solid ${token.colorBorderSecondary}`
              }}
            >
              <Space size={6}>
                <Button
                  type="text"
                  size="small"
                  onClick={() => setCollapsed((v) => !v)}
                  aria-label="Toggle collapse"
                  style={{ width: 20, height: 20, minWidth: 20, padding: 0 }}
                  icon={
                    collapsed ? (
                      <RightOutlined style={{ fontSize: 10 }} />
                    ) : (
                      <DownOutlined style={{ fontSize: 10 }} />
                    )
                  }
                />
                <AppstoreOutlined style={{ fontSize: 12, color: token.colorTextSecondary }} />
                <Text strong style={{ fontSize: 12 }}>
                  {draft.label || file.name}
                </Text>
                <Tag
                  variant="filled"
                  style={{ margin: 0, fontSize: 10, lineHeight: '16px', fontFamily: 'monospace' }}
                >
                  {file.name}
                </Tag>
              </Space>
            </Flex>

            {!collapsed && (
              <div style={{ padding: 12 }}>
                {previewMode === 'raw' ? (
                  <TextArea
                    value={snippet}
                    readOnly
                    autoSize={{ minRows: 2, maxRows: 8 }}
                    className="font-mono"
                    style={{ fontSize: 12 }}
                  />
                ) : previewMode === 'preview' ? (
                  <ShortcodeVisualRenderer
                    name={file.name}
                    args={Object.fromEntries(
                      Object.entries(values).map(([k, v]) => [k, String(v ?? '')])
                    )}
                    body={renderedBody}
                    isDark={isDark}
                  />
                ) : (
                  <Flex vertical gap={10}>
                    {draft.description && (
                      <Text type="secondary" style={{ fontSize: 12 }}>
                        {draft.description}
                      </Text>
                    )}

                    <LiveFormFieldsPreview
                      fields={params}
                      values={values}
                      editable={isEditable}
                      onChange={(key, val) => setValues((prev) => ({ ...prev, [key]: val }))}
                    />

                    {hasBody && subShortcodes.length > 0 && (
                      <Flex vertical gap={6}>
                        <Text type="secondary" style={{ fontSize: 11 }}>
                          Allowed sub-shortcodes
                        </Text>
                        <Flex gap={6} wrap>
                          {subShortcodes.map((sc) => (
                            <Button key={sc} size="small" type="dashed" icon={<PlusOutlined />}>
                              Add {sc}
                            </Button>
                          ))}
                        </Flex>
                      </Flex>
                    )}

                    {hasBody && subShortcodes.length === 0 && (
                      <div>
                        <Text
                          type="secondary"
                          style={{ fontSize: 11, display: 'block', marginBottom: 4 }}
                        >
                          {isEditable ? 'Body content' : 'Body content (read-only)'}
                        </Text>
                        <TextArea
                          size="small"
                          rows={2}
                          readOnly={!isEditable}
                          value={bodyText}
                          onChange={(e) => setBodyText(e.target.value)}
                        />
                      </div>
                    )}
                  </Flex>
                )}
              </div>
            )}
          </div>
        )}

        <Text type="secondary" style={{ display: 'block', marginTop: 8, fontSize: 12 }}>
          Paragraph text below the block…
        </Text>
      </div>

      <pre
        style={{
          padding: '8px 10px',
          borderRadius: token.borderRadiusSM,
          backgroundColor: token.colorBgContainer,
          border: `1px solid ${token.colorBorderSecondary}`,
          color: token.colorText,
          fontFamily: "'JetBrains Mono', ui-monospace, monospace",
          fontSize: 11,
          lineHeight: 1.5,
          overflowX: 'auto',
          margin: 0
        }}
      >
        {snippet}
      </pre>
    </Flex>
  );
};
