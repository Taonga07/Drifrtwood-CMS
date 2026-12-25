import React, { useEffect, useMemo, useState } from 'react';
import {
  Button,
  Divider,
  Flex,
  Input,
  InputNumber,
  Modal,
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
  CopyOutlined,
  DeleteOutlined,
  DownOutlined,
  EditOutlined,
  EnterOutlined,
  EyeOutlined,
  PictureOutlined,
  PlusOutlined,
  RightOutlined
} from '@ant-design/icons';
import { BlockSchemaDef, HugoLayoutFile, SchemaFieldDef } from '../../types';
import { ShortcodeVisualRenderer } from '../LexicalEditor/ShortcodeVisualRenderer';

const { Text } = Typography;
const { TextArea } = Input;

function sampleValueForField(field: SchemaFieldDef): any {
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
      return '2026-12-24';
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

interface LexicalBlockPreviewModalProps {
  open: boolean;
  file: HugoLayoutFile;
  draft: BlockSchemaDef;
  isDark?: boolean;
  onClose: () => void;
}

export const LexicalBlockPreviewModal: React.FC<LexicalBlockPreviewModalProps> = ({
  open,
  file,
  draft,
  isDark = false,
  onClose
}) => {
  const { token } = theme.useToken();
  const isEditable = draft.options?.editable !== false;
  const subShortcodes = draft.allowedShortcodes || [];
  const hasBody = draft.selfClosing === false || subShortcodes.length > 0;
  const params = draft.params || [];
  const isNameOnly = !hasBody && params.length === 0;

  const [values, setValues] = useState<Record<string, any>>({});
  const [bodyText, setBodyText] = useState(
    'This is sample body content inside the block.'
  );
  const [previewMode, setPreviewMode] = useState<'preview' | 'form' | 'raw'>('preview');
  const rawMode = previewMode === 'raw';
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    if (!open) return;
    const seeded: Record<string, any> = {};
    for (const p of draft.params || []) {
      seeded[p.key] = sampleValueForField(p);
    }
    setValues(seeded);
    setPreviewMode('preview');
    setCollapsed(false);
  }, [open, file.path]);

  const snippet = useMemo(() => {
    const attrs = params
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
    const inner =
      subShortcodes.length > 0
        ? `{{< ${subShortcodes[0]} >}}`
        : bodyText;
    return `{{< ${file.name}${attrStr} >}}\n${inner}\n{{< /${file.name} >}}`;
  }, [params, hasBody, file.name, values, bodyText, subShortcodes]);

  const borderColor = isDark ? '#334155' : '#e2e8f0';
  const headerBg = isDark ? 'rgba(30, 41, 59, 0.75)' : '#f8fafc';
  const cardBg = isDark ? '#0f172a' : '#ffffff';
  const titleColor = isDark ? '#e2e8f0' : '#334155';

  const renderFieldInput = (param: SchemaFieldDef) => {
    const val = values[param.key] ?? sampleValueForField(param);
    const setVal = (v: any) => setValues((prev) => ({ ...prev, [param.key]: v }));

    if (param.type === 'boolean') {
      return (
        <Flex key={param.key} justify="space-between" align="center" gap={8} style={{ padding: '4px 0' }}>
          <Text style={{ fontSize: 12 }}>
            {param.label || param.key}
            {param.required && <Text type="danger"> *</Text>}
          </Text>
          <Switch size="small" checked={Boolean(val)} disabled={!isEditable} onChange={setVal} />
        </Flex>
      );
    }

    if (param.type === 'select' && (param.options || []).length > 0) {
      return (
        <div key={param.key}>
          <Text type="secondary" style={{ fontSize: 11, display: 'block', marginBottom: 4 }}>
            {param.label || param.key}
            {param.required && <Text type="danger"> *</Text>}
          </Text>
          <Select
            size="small"
            value={val}
            disabled={!isEditable}
            onChange={setVal}
            style={{ width: '100%' }}
            options={(param.options || []).map((o) => ({ label: o, value: o }))}
          />
        </div>
      );
    }

    if (param.type === 'number') {
      return (
        <div key={param.key}>
          <Text type="secondary" style={{ fontSize: 11, display: 'block', marginBottom: 4 }}>
            {param.label || param.key}
            {param.required && <Text type="danger"> *</Text>}
          </Text>
          <InputNumber
            size="small"
            value={Number(val) || 0}
            disabled={!isEditable}
            onChange={(v) => setVal(v ?? 0)}
            style={{ width: '100%' }}
          />
        </div>
      );
    }

    if (param.type === 'text') {
      return (
        <div key={param.key}>
          <Text type="secondary" style={{ fontSize: 11, display: 'block', marginBottom: 4 }}>
            {param.label || param.key}
            {param.required && <Text type="danger"> *</Text>}
          </Text>
          <TextArea
            size="small"
            rows={2}
            value={String(val)}
            disabled={!isEditable}
            onChange={(e) => setVal(e.target.value)}
          />
        </div>
      );
    }

    return (
      <div key={param.key}>
        <Text type="secondary" style={{ fontSize: 11, display: 'block', marginBottom: 4 }}>
          {param.label || param.key}
          {param.required && <Text type="danger"> *</Text>}
        </Text>
        <Input
          size="small"
          value={String(val)}
          disabled={!isEditable}
          onChange={(e) => setVal(e.target.value)}
          prefix={param.type === 'media' ? <PictureOutlined style={{ color: token.colorTextTertiary }} /> : undefined}
        />
        {param.type === 'media' && (
          <Flex
            align="center"
            justify="center"
            vertical
            gap={4}
            style={{
              height: 84,
              marginTop: 6,
              borderRadius: token.borderRadiusSM,
              border: `1px dashed ${borderColor}`,
              backgroundColor: token.colorFillQuaternary
            }}
          >
            <PictureOutlined style={{ fontSize: 22, color: titleColor, opacity: 0.7 }} />
            <Text type="secondary" style={{ fontSize: 11 }}>
              Media preview
            </Text>
          </Flex>
        )}
      </div>
    );
  };

  return (
    <Modal
      open={open}
      onCancel={onClose}
      footer={
        <Button type="primary" onClick={onClose}>
          Done
        </Button>
      }
      width={680}
      destroyOnHidden
      title={
        <Space size={8}>
          <EyeOutlined style={{ color: token.colorPrimary }} />
          <span>Block Preview</span>
          <Tag variant="filled" style={{ margin: 0, fontFamily: 'monospace', fontSize: 11 }}>
            {file.name}
          </Tag>
        </Space>
      }
    >
      <Flex vertical gap={16} style={{ paddingTop: 8 }}>
        <div
          style={{
            padding: '20px 24px',
            borderRadius: token.borderRadius,
            border: `1px solid ${token.colorBorderSecondary}`,
            backgroundColor: token.colorBgContainer
          }}
        >
          <Text type="secondary" style={{ display: 'block', marginBottom: 12, fontSize: 13 }}>
            Surrounding paragraph text flows above and below this block.
          </Text>

          {isNameOnly ? (
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                padding: '5px 12px',
                borderRadius: 6,
                border: `1px solid ${borderColor}`,
                backgroundColor: headerBg,
                color: titleColor,
                margin: '4px 0'
              }}
            >
              <AppstoreOutlined style={{ fontSize: 12, color: titleColor }} />
              <Text strong style={{ fontSize: 12, color: titleColor }}>
                {draft.label || file.name}
              </Text>
              <DeleteOutlined style={{ fontSize: 11, color: token.colorTextTertiary }} />
            </div>
          ) : (
            <div
              style={{
                borderRadius: 10,
                border: `1px solid ${borderColor}`,
                backgroundColor: cardBg,
                overflow: 'hidden',
                margin: '6px 0'
              }}
            >
              <Flex
                justify="space-between"
                align="center"
                gap={8}
                style={{
                  padding: '8px 12px',
                  backgroundColor: headerBg,
                  borderBottom: collapsed ? 'none' : `1px solid ${borderColor}`
                }}
              >
                <Space size={8}>
                  <button
                    type="button"
                    onClick={() => setCollapsed((v) => !v)}
                    style={{
                      background: 'none',
                      border: 'none',
                      padding: 0,
                      cursor: 'pointer',
                      color: titleColor,
                      display: 'inline-flex',
                      alignItems: 'center'
                    }}
                    aria-label="Toggle collapse"
                  >
                    {collapsed ? <RightOutlined style={{ fontSize: 10 }} /> : <DownOutlined style={{ fontSize: 10 }} />}
                  </button>
                  <AppstoreOutlined style={{ fontSize: 13, color: titleColor }} />
                  <Text strong style={{ fontSize: 12, color: titleColor }}>
                    {draft.label || file.name}
                  </Text>
                  <Tag variant="filled" style={{ margin: 0, fontSize: 10, lineHeight: '16px', fontFamily: 'monospace' }}>
                    {file.name}
                  </Tag>
                  {!isEditable && (
                    <Tag variant="filled" style={{ margin: 0, fontSize: 10, lineHeight: '16px' }}>
                      Read-only
                    </Tag>
                  )}
                </Space>

                <Space size={4}>
                  <Segmented
                    size="small"
                    value={previewMode}
                    onChange={(val) => setPreviewMode(val as 'preview' | 'form' | 'raw')}
                    options={[
                      { value: 'preview', icon: <EyeOutlined />, label: 'Preview' },
                      { value: 'form', icon: <EditOutlined />, label: 'Fields' },
                      { value: 'raw', icon: <CodeOutlined />, label: 'Raw' }
                    ]}
                  />
                  <Button size="small" type="text" icon={<CopyOutlined style={{ fontSize: 12 }} />} />
                  <Button size="small" type="text" icon={<EnterOutlined style={{ fontSize: 12 }} />} />
                  <Button size="small" type="text" danger icon={<DeleteOutlined style={{ fontSize: 12 }} />} />
                </Space>
              </Flex>

              {!collapsed && (
                <div style={{ padding: '12px 14px' }}>
                  {rawMode ? (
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
                      body={
                        subShortcodes.length > 0
                          ? subShortcodes.map((sc) => `{{< ${sc} title="Sample ${sc}" >}}Sample content{{< /${sc} >}}`).join('\n')
                          : bodyText
                      }
                      isDark={isDark}
                    />
                  ) : (
                    <Flex vertical gap={12}>
                      {draft.description && (
                        <Text type="secondary" style={{ fontSize: 12 }}>
                          {draft.description}
                        </Text>
                      )}

                      {params.length > 0 && (
                        <div
                          style={{
                            display: 'grid',
                            gridTemplateColumns:
                              params.length === 1 ? '1fr' : 'repeat(auto-fit, minmax(180px, 1fr))',
                            gap: 10
                          }}
                        >
                          {params.map((param) =>
                            isEditable ? (
                              renderFieldInput(param)
                            ) : (
                              <div
                                key={param.key}
                                style={{
                                  padding: '6px 10px',
                                  borderRadius: token.borderRadiusSM,
                                  border: `1px solid ${token.colorBorderSecondary}`,
                                  backgroundColor: token.colorFillQuaternary
                                }}
                              >
                                <Text type="secondary" style={{ fontSize: 10, display: 'block', textTransform: 'uppercase' }}>
                                  {param.label || param.key}
                                </Text>
                                <Text style={{ fontSize: 12 }}>
                                  {String(values[param.key] ?? sampleValueForField(param))}
                                </Text>
                              </div>
                            )
                          )}
                        </div>
                      )}

                      {hasBody && subShortcodes.length > 0 && (
                        <Flex vertical gap={8}>
                          <Text type="secondary" style={{ fontSize: 11 }}>
                            Sub-shortcodes
                          </Text>
                          <div
                            style={{
                              padding: '8px 10px',
                              borderRadius: 6,
                              border: `1px solid ${borderColor}`,
                              backgroundColor: token.colorFillQuaternary
                            }}
                          >
                            <Text strong style={{ fontSize: 12 }}>
                              {subShortcodes[0]}
                            </Text>
                          </div>
                          {isEditable && (
                            <Flex gap={6} wrap>
                              {subShortcodes.map((sc) => (
                                <Button key={sc} size="small" type="dashed" icon={<PlusOutlined />}>
                                  Add {sc}
                                </Button>
                              ))}
                            </Flex>
                          )}
                        </Flex>
                      )}

                      {hasBody && subShortcodes.length === 0 && (
                        <div>
                          <Text type="secondary" style={{ fontSize: 11, display: 'block', marginBottom: 4 }}>
                            {isEditable ? 'Body' : 'Body (read-only)'}
                          </Text>
                          {isEditable ? (
                            <TextArea
                              size="small"
                              rows={2}
                              value={bodyText}
                              onChange={(e) => setBodyText(e.target.value)}
                            />
                          ) : (
                            <div
                              style={{
                                padding: '8px 10px',
                                borderRadius: token.borderRadiusSM,
                                border: `1px solid ${token.colorBorderSecondary}`,
                                backgroundColor: token.colorFillQuaternary,
                                color: token.colorTextSecondary,
                                fontSize: 12,
                                whiteSpace: 'pre-wrap'
                              }}
                            >
                              {bodyText}
                            </div>
                          )}
                        </div>
                      )}
                    </Flex>
                  )}
                </div>
              )}
            </div>
          )}

          <Text type="secondary" style={{ display: 'block', marginTop: 12, fontSize: 13 }}>
            And another paragraph continues below.
          </Text>
        </div>

        <div>
          <Divider titlePlacement="start" plain style={{ margin: '0 0 8px 0' }}>
            <Text type="secondary" style={{ fontSize: 11 }}>
              Generated Hugo snippet
            </Text>
          </Divider>
          <pre
            style={{
              padding: '10px 12px',
              borderRadius: token.borderRadiusSM,
              backgroundColor: token.colorFillTertiary,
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
        </div>
      </Flex>
    </Modal>
  );
};
