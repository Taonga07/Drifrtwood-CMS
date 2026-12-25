import React, { useState } from 'react';
import {
  Button,
  Col,
  Flex,
  Input,
  Row,
  Select,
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
    <Flex vertical gap={6} className="w-full min-w-0">
      {fields.length > 0 && (
        <Row
          gutter={[8, 0]}
          align="middle"
          className="hidden md:flex px-1 pb-1"
          style={{ borderBottom: `1px solid ${token.colorBorderSecondary}` }}
        >
          <Col md={5}>
            <Text type="secondary" style={{ fontSize: 11 }}>
              Key
            </Text>
          </Col>
          <Col md={5}>
            <Text type="secondary" style={{ fontSize: 11 }}>
              Label
            </Text>
          </Col>
          <Col md={4}>
            <Text type="secondary" style={{ fontSize: 11 }}>
              Type
            </Text>
          </Col>
          <Col md={5}>
            <Text type="secondary" style={{ fontSize: 11 }}>
              {showSection ? 'Section' : 'Default / Options'}
            </Text>
          </Col>
          <Col md={5}>
            <Text type="secondary" style={{ fontSize: 11 }}>
              Req / Regex
            </Text>
          </Col>
        </Row>
      )}

      {fields.map((field, idx) => {
        const hasPattern = Boolean(field.pattern?.trim());
        const patternValid = isValidRegexPattern(field.pattern);
        const showRegexRow = Boolean(expandedRegex[idx] || hasPattern);

        return (
          <div
            key={idx}
            className="px-1 py-2 md:py-1.5 min-w-0"
            style={{ borderBottom: `1px solid ${token.colorBorderSecondary}` }}
          >
            <Row gutter={[8, 6]} align="middle">
              <Col xs={12} md={5}>
                <Text type="secondary" className="block md:hidden text-[10px] mb-0.5">
                  Key
                </Text>
                <Input
                  size="small"
                  variant="filled"
                  value={field.key}
                  onChange={(e) => updateField(idx, { key: e.target.value })}
                  placeholder="key"
                  className="font-mono"
                />
              </Col>
              <Col xs={12} md={5}>
                <Text type="secondary" className="block md:hidden text-[10px] mb-0.5">
                  Label
                </Text>
                <Input
                  size="small"
                  variant="filled"
                  value={field.label}
                  onChange={(e) => updateField(idx, { label: e.target.value })}
                  placeholder="Label"
                />
              </Col>
              <Col xs={10} md={4}>
                <Text type="secondary" className="block md:hidden text-[10px] mb-0.5">
                  Type
                </Text>
                <Select
                  size="small"
                  variant="filled"
                  value={field.type}
                  onChange={(val: SchemaFieldType) => updateField(idx, { type: val })}
                  options={SCHEMA_FIELD_TYPES}
                  style={{ width: '100%' }}
                />
              </Col>
              <Col xs={14} md={5}>
                <Text type="secondary" className="block md:hidden text-[10px] mb-0.5">
                  {showSection ? 'Section' : 'Default / Options'}
                </Text>
                {showSection ? (
                  <Input
                    size="small"
                    variant="filled"
                    value={field.section || ''}
                    onChange={(e) => updateField(idx, { section: e.target.value })}
                    placeholder="Section"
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
                    placeholder={field.type === 'select' ? 'opt1, opt2' : 'Default'}
                  />
                )}
              </Col>
              <Col xs={24} md={5}>
                <Flex justify="space-between" align="center" gap={4}>
                  <Flex align="center" gap={6}>
                    <Switch
                      size="small"
                      checked={Boolean(field.required)}
                      onChange={(checked) => updateField(idx, { required: checked })}
                    />
                    <Tooltip title="Regex validation pattern">
                      <Button
                        size="small"
                        type={hasPattern ? 'primary' : 'text'}
                        ghost={hasPattern}
                        danger={hasPattern && !patternValid}
                        icon={<SafetyCertificateOutlined />}
                        onClick={() =>
                          setExpandedRegex((prev) => ({ ...prev, [idx]: !prev[idx] }))
                        }
                      />
                    </Tooltip>
                  </Flex>
                  <Button
                    size="small"
                    type="text"
                    danger
                    icon={<DeleteOutlined />}
                    onClick={() => onChange(fields.filter((_, i) => i !== idx))}
                    aria-label="Remove field"
                  />
                </Flex>
              </Col>

              {showSection && field.type === 'select' && (
                <Col span={24}>
                  <Input
                    size="small"
                    variant="filled"
                    value={(field.options || []).join(', ')}
                    onChange={(e) =>
                      updateField(idx, { options: parseSelectOptions(e.target.value) })
                    }
                    placeholder="Select options (comma-separated)"
                  />
                </Col>
              )}

              {showRegexRow && (
                <Col span={24}>
                  <div
                    className="rounded px-2 py-1.5 mt-0.5"
                    style={{ backgroundColor: token.colorFillQuaternary }}
                  >
                    <Row gutter={[8, 6]} align="middle">
                      <Col xs={24} sm={9}>
                        <Input
                          size="small"
                          prefix={<span className="text-[10px] font-mono text-slate-400">/</span>}
                          suffix={
                            <span className="text-[10px] font-mono text-slate-400">/</span>
                          }
                          status={hasPattern && !patternValid ? 'error' : undefined}
                          value={field.pattern || ''}
                          onChange={(e) => updateField(idx, { pattern: e.target.value })}
                          placeholder="Regex pattern e.g. ^[a-z0-9-]+$"
                          className="font-mono"
                        />
                      </Col>
                      <Col xs={24} sm={8}>
                        <Input
                          size="small"
                          value={field.patternMessage || ''}
                          onChange={(e) => updateField(idx, { patternMessage: e.target.value })}
                          placeholder="Validation error message"
                        />
                      </Col>
                      <Col xs={24} sm={7}>
                        <Select
                          size="small"
                          allowClear
                          className="w-full"
                          placeholder="Quick preset…"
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
                      <Tag color="error" className="mt-1 text-[10px]">
                        Invalid regular expression syntax
                      </Tag>
                    )}
                  </div>
                </Col>
              )}
            </Row>
          </div>
        );
      })}

      <div style={{ paddingTop: 4 }}>
        <Button size="small" type="dashed" icon={<PlusOutlined />} onClick={addField}>
          {addLabel}
        </Button>
      </div>
    </Flex>
  );
};
