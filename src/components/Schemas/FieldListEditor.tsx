import React, { useState } from 'react';
import {
  Button,
  Col,
  Empty,
  Flex,
  Input,
  Row,
  Select,
  Space,
  Switch,
  Tag,
  Tooltip,
  Typography,
  theme
} from 'antd';
import { DeleteOutlined, PlusOutlined, SafetyCertificateOutlined } from '@ant-design/icons';
import { SchemaFieldDef, SchemaFieldType } from '../../types';
import { SCHEMA_FIELD_TYPES } from '../../services/schemaService';
import { REGEX_PRESETS, isValidRegexPattern } from '../../utils/validation';

const { Text } = Typography;

interface FieldListEditorProps {
  fields: SchemaFieldDef[];
  onChange: (next: SchemaFieldDef[]) => void;
  showSection?: boolean;
  addLabel?: string;
}

export const FieldListEditor: React.FC<FieldListEditorProps> = ({
  fields,
  onChange,
  showSection = false,
  addLabel = 'Add field'
}) => {
  const { token } = theme.useToken();
  const [expandedRegex, setExpandedRegex] = useState<Record<number, boolean>>({});

  const updateField = (idx: number, patch: Partial<SchemaFieldDef>) => {
    onChange(fields.map((f, i) => (i === idx ? { ...f, ...patch } : f)));
  };

  const parseSelectOptions = (raw: string) =>
    raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

  const addField = () => {
    onChange([
      ...fields,
      {
        key: `field_${fields.length + 1}`,
        label: `Field ${fields.length + 1}`,
        type: 'string',
        section: showSection ? 'Params' : undefined
      }
    ]);
  };

  return (
    <Flex vertical gap={8} className="w-full min-w-0">
      {fields.length === 0 ? (
        <div
          style={{
            padding: '20px 12px',
            borderRadius: token.borderRadius,
            border: `1px dashed ${token.colorBorder}`,
            backgroundColor: token.colorFillQuaternary
          }}
        >
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description={
              <Text type="secondary" style={{ fontSize: 12 }}>
                No fields yet — add one manually or use Auto-generate.
              </Text>
            }
          />
        </div>
      ) : (
        fields.map((field, idx) => {
          const hasPattern = Boolean(field.pattern?.trim());
          const patternValid = isValidRegexPattern(field.pattern);
          const showRegexRow = Boolean(expandedRegex[idx] || hasPattern);

          return (
            <div
              key={idx}
              style={{
                padding: '10px 12px',
                borderRadius: token.borderRadius,
                border: `1px solid ${token.colorBorderSecondary}`,
                backgroundColor: token.colorBgContainer
              }}
            >
              <Flex vertical gap={8}>
                <Row gutter={[8, 8]} align="middle">
                  <Col xs={12} sm={7}>
                    <Text type="secondary" style={{ fontSize: 10, display: 'block', marginBottom: 2 }}>
                      Key
                    </Text>
                    <Input
                      size="small"
                      value={field.key}
                      onChange={(e) => updateField(idx, { key: e.target.value })}
                      placeholder="key"
                      className="font-mono"
                    />
                  </Col>
                  <Col xs={12} sm={8}>
                    <Text type="secondary" style={{ fontSize: 10, display: 'block', marginBottom: 2 }}>
                      Label
                    </Text>
                    <Input
                      size="small"
                      value={field.label}
                      onChange={(e) => updateField(idx, { label: e.target.value })}
                      placeholder="Display label"
                    />
                  </Col>
                  <Col xs={20} sm={7}>
                    <Text type="secondary" style={{ fontSize: 10, display: 'block', marginBottom: 2 }}>
                      Type
                    </Text>
                    <Select
                      size="small"
                      value={field.type}
                      onChange={(val: SchemaFieldType) => updateField(idx, { type: val })}
                      options={SCHEMA_FIELD_TYPES}
                      style={{ width: '100%' }}
                    />
                  </Col>
                  <Col xs={4} sm={2} style={{ textAlign: 'right', paddingTop: 14 }}>
                    <Tooltip title="Remove field">
                      <Button
                        size="small"
                        type="text"
                        danger
                        icon={<DeleteOutlined />}
                        onClick={() => onChange(fields.filter((_, i) => i !== idx))}
                        aria-label="Remove field"
                      />
                    </Tooltip>
                  </Col>
                </Row>

                <Flex justify="space-between" align="center" gap={8} wrap>
                  <div style={{ flex: 1, minWidth: 160 }}>
                    {showSection ? (
                      <Input
                        size="small"
                        variant="filled"
                        value={field.section || ''}
                        onChange={(e) => updateField(idx, { section: e.target.value })}
                        placeholder="Section group (optional)"
                      />
                    ) : (
                      <Input
                        size="small"
                        variant="filled"
                        value={
                          field.type === 'select'
                            ? (field.options || []).join(', ')
                            : field.defaultValue !== undefined
                            ? String(field.defaultValue)
                            : ''
                        }
                        onChange={(e) =>
                          updateField(
                            idx,
                            field.type === 'select'
                              ? { options: parseSelectOptions(e.target.value) }
                              : { defaultValue: e.target.value }
                          )
                        }
                        placeholder={
                          field.type === 'select'
                            ? 'Options (comma-separated: opt1, opt2)'
                            : 'Default value (optional)'
                        }
                      />
                    )}
                  </div>

                  <Space size={10}>
                    <Space size={6}>
                      <Switch
                        size="small"
                        checked={Boolean(field.required)}
                        onChange={(checked) => updateField(idx, { required: checked })}
                      />
                      <Text type="secondary" style={{ fontSize: 11 }}>
                        Required
                      </Text>
                    </Space>

                    <Button
                      size="small"
                      type={hasPattern ? 'primary' : 'text'}
                      ghost={hasPattern}
                      danger={hasPattern && !patternValid}
                      icon={<SafetyCertificateOutlined />}
                      onClick={() =>
                        setExpandedRegex((prev) => ({ ...prev, [idx]: !prev[idx] }))
                      }
                    >
                      Regex
                    </Button>
                  </Space>
                </Flex>

                {showSection && field.type === 'select' && (
                  <Input
                    size="small"
                    variant="filled"
                    value={(field.options || []).join(', ')}
                    onChange={(e) =>
                      updateField(idx, { options: parseSelectOptions(e.target.value) })
                    }
                    placeholder="Select options (comma-separated)"
                  />
                )}

                {showRegexRow && (
                  <div
                    style={{
                      padding: '8px 10px',
                      borderRadius: token.borderRadiusSM,
                      backgroundColor: token.colorFillQuaternary,
                      border: `1px solid ${token.colorBorderSecondary}`
                    }}
                  >
                    <Row gutter={[8, 6]} align="middle">
                      <Col xs={24} sm={9}>
                        <Input
                          size="small"
                          prefix={
                            <Text type="secondary" style={{ fontSize: 10, fontFamily: 'monospace' }}>
                              /
                            </Text>
                          }
                          suffix={
                            <Text type="secondary" style={{ fontSize: 10, fontFamily: 'monospace' }}>
                              /
                            </Text>
                          }
                          status={hasPattern && !patternValid ? 'error' : undefined}
                          value={field.pattern || ''}
                          onChange={(e) => updateField(idx, { pattern: e.target.value })}
                          placeholder="^[a-z0-9-]+$"
                          className="font-mono"
                        />
                      </Col>
                      <Col xs={24} sm={8}>
                        <Input
                          size="small"
                          value={field.patternMessage || ''}
                          onChange={(e) => updateField(idx, { patternMessage: e.target.value })}
                          placeholder="Validation message"
                        />
                      </Col>
                      <Col xs={24} sm={7}>
                        <Select
                          size="small"
                          allowClear
                          style={{ width: '100%' }}
                          placeholder="Preset…"
                          value={undefined}
                          onChange={(presetPat) => {
                            const preset = REGEX_PRESETS.find((p) => p.pattern === presetPat);
                            if (preset) {
                              updateField(idx, {
                                pattern: preset.pattern,
                                patternMessage: preset.message
                              });
                            }
                          }}
                          options={REGEX_PRESETS.map((p) => ({
                            value: p.pattern,
                            label: p.label
                          }))}
                        />
                      </Col>
                    </Row>
                    {hasPattern && !patternValid && (
                      <Tag color="error" variant="filled" style={{ marginTop: 6, fontSize: 10 }}>
                        Invalid regular expression syntax
                      </Tag>
                    )}
                  </div>
                )}
              </Flex>
            </div>
          );
        })
      )}

      <div>
        <Button size="small" type="dashed" icon={<PlusOutlined />} onClick={addField} block>
          {addLabel}
        </Button>
      </div>
    </Flex>
  );
};
