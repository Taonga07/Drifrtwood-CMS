import React from 'react';
import { Button, Col, Flex, Input, Row, Select, Switch, Typography, theme } from 'antd';
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { SchemaFieldDef, SchemaFieldType } from '../../types';
import { SCHEMA_FIELD_TYPES } from '../../services/schemaService';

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
          <Col md={6}>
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
          <Col md={4}>
            <Text type="secondary" style={{ fontSize: 11 }}>
              Required
            </Text>
          </Col>
        </Row>
      )}

      {fields.map((field, idx) => (
        <div
          key={idx}
          className="px-1 py-2 md:py-1.5 min-w-0"
          style={{ borderBottom: `1px solid ${token.colorBorderSecondary}` }}
        >
          <Row gutter={[8, 6]} align="middle">
            <Col xs={12} md={6}>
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
            <Col xs={24} md={4}>
              <Flex justify="space-between" align="center" gap={6}>
                <Flex align="center" gap={6}>
                  <Switch
                    size="small"
                    checked={Boolean(field.required)}
                    onChange={(checked) => updateField(idx, { required: checked })}
                  />
                  <Text type="secondary" className="md:hidden" style={{ fontSize: 11 }}>
                    Required
                  </Text>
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
                  onChange={(e) => updateField(idx, { options: parseSelectOptions(e.target.value) })}
                  placeholder="Select options (comma-separated)"
                />
              </Col>
            )}
          </Row>
        </div>
      ))}

      <div style={{ paddingTop: 4 }}>
        <Button size="small" type="dashed" icon={<PlusOutlined />} onClick={addField}>
          {addLabel}
        </Button>
      </div>
    </Flex>
  );
};
