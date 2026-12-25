import React, { useState } from 'react';
import {
  App,
  Button,
  Card,
  Col,
  Empty,
  Flex,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Row,
  Select,
  Space,
  Switch,
  Tag,
  Tooltip,
  Typography,
  theme
} from 'antd';
import {
  AppstoreAddOutlined,
  ArrowDownOutlined,
  ArrowUpOutlined,
  CopyOutlined,
  DeleteOutlined,
  PlusOutlined,
  SearchOutlined
} from '@ant-design/icons';
import { DataSchema, SchemaFieldDef } from '../../types';
import { schemaService } from '../../services/schemaService';
import { validateFieldValue } from '../../utils/validation';

const { Text } = Typography;

interface VisualDataEditorProps {
  data: any;
  dataSchema?: DataSchema;
  onUpdate: (newData: any) => void;
}

function renderSchemaControl(
  field: SchemaFieldDef,
  value: any,
  onChange: (val: any) => void
) {
  switch (field.type) {
    case 'boolean':
      return (
        <Space size={8}>
          <Switch size="small" checked={Boolean(value)} onChange={onChange} />
          <Text type="secondary" style={{ fontSize: 12 }}>
            {value ? 'true' : 'false'}
          </Text>
        </Space>
      );
    case 'number':
      return (
        <InputNumber
          size="small"
          value={typeof value === 'number' ? value : value ? Number(value) : undefined}
          onChange={(v) => onChange(v ?? 0)}
          style={{ width: '100%' }}
        />
      );
    case 'text':
      return (
        <Input.TextArea
          rows={2}
          size="small"
          value={value !== undefined && value !== null ? String(value) : ''}
          onChange={(e) => onChange(e.target.value)}
          placeholder={field.description}
        />
      );
    case 'select':
      return (
        <Select
          size="small"
          allowClear
          value={value !== undefined && value !== '' ? String(value) : undefined}
          onChange={(v) => onChange(v ?? '')}
          options={(field.options || []).map((opt) => ({ label: opt, value: opt }))}
          style={{ width: '100%' }}
          placeholder="Select option"
        />
      );
    case 'list':
      return (
        <Select
          size="small"
          mode="tags"
          value={Array.isArray(value) ? value.map(String) : []}
          onChange={(vals) => onChange(vals)}
          tokenSeparators={[',']}
          style={{ width: '100%' }}
          placeholder="Add items and press Enter"
        />
      );
    case 'date':
      return (
        <Input
          size="small"
          type="date"
          value={value ? String(value).slice(0, 10) : ''}
          onChange={(e) => onChange(e.target.value)}
        />
      );
    case 'url':
    case 'media':
      return (
        <Input
          size="small"
          value={value !== undefined && value !== null ? String(value) : ''}
          onChange={(e) => onChange(e.target.value)}
          placeholder={field.type === 'url' ? 'https://example.com' : '/images/photo.jpg'}
          className="font-mono"
        />
      );
    default:
      return (
        <Input
          size="small"
          value={value !== undefined && value !== null ? String(value) : ''}
          onChange={(e) => onChange(e.target.value)}
          placeholder={field.description}
        />
      );
  }
}

function renderDynamicControl(
  key: string,
  val: any,
  onChange: (nextVal: any) => void
) {
  const isLongText =
    key === 'bio' || key === 'description' || key === 'quote' || (typeof val === 'string' && val.length > 90);
  if (typeof val === 'boolean') {
    return (
      <Space size={8}>
        <Switch size="small" checked={val} onChange={onChange} />
        <Text type="secondary" style={{ fontSize: 12 }}>
          {val ? 'true' : 'false'}
        </Text>
      </Space>
    );
  }
  if (typeof val === 'number') {
    return (
      <InputNumber
        size="small"
        value={val}
        onChange={(v) => onChange(v ?? 0)}
        style={{ width: '100%' }}
      />
    );
  }
  if (isLongText) {
    return (
      <Input.TextArea
        rows={2}
        size="small"
        value={val !== undefined ? String(val) : ''}
        onChange={(e) => onChange(e.target.value)}
      />
    );
  }
  if (Array.isArray(val)) {
    return (
      <Select
        size="small"
        mode="tags"
        value={val.map((x) => (typeof x === 'object' ? JSON.stringify(x) : String(x)))}
        onChange={(parts) => onChange(parts)}
        tokenSeparators={[',']}
        style={{ width: '100%' }}
        placeholder="Add items"
      />
    );
  }
  if (typeof val === 'object' && val !== null) {
    return (
      <Input.TextArea
        rows={2}
        size="small"
        className="font-mono"
        value={JSON.stringify(val, null, 2)}
        onChange={(e) => {
          try {
            onChange(JSON.parse(e.target.value));
          } catch {
            // allow typing intermediate invalid JSON
          }
        }}
      />
    );
  }
  return (
    <Input
      size="small"
      value={val !== undefined && val !== null ? String(val) : ''}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

export const VisualDataEditor: React.FC<VisualDataEditorProps> = ({
  data,
  dataSchema,
  onUpdate
}) => {
  const { message } = App.useApp();
  const { token } = theme.useToken();
  const [searchTerm, setSearchTerm] = useState('');
  const [newFieldModalOpen, setNewFieldModalOpen] = useState(false);
  const [newFieldName, setNewFieldName] = useState('');
  const [newFieldType, setNewFieldType] = useState<'string' | 'number' | 'boolean' | 'array'>('string');

  if (data === null || data === undefined) {
    return (
      <div style={{ padding: '40px 0' }}>
        <Empty description="No valid data structure found. Switch to Raw Editor to fix syntax." />
      </div>
    );
  }

  const schemaFields = dataSchema?.fields || [];
  const schemaFieldMap = new Map(schemaFields.map((f) => [f.key, f]));

  const renderObjectFields = (
    obj: Record<string, any>,
    onFieldChange: (key: string, val: any) => void
  ) => {
    const schemaKeys = schemaFields.map((f) => f.key);
    const extraKeys = Object.keys(obj).filter((k) => !schemaFieldMap.has(k));
    const orderedKeys = [...schemaKeys, ...extraKeys];

    return (
      <Row gutter={[12, 12]}>
        {orderedKeys.map((key) => {
          const def = schemaFieldMap.get(key);
          const val = obj[key];
          const isWide =
            def?.type === 'text' ||
            def?.type === 'list' ||
            Array.isArray(val) ||
            (typeof val === 'object' && val !== null);
          const missingRequired =
            Boolean(def?.required) &&
            (val === undefined || val === null || val === '' || (Array.isArray(val) && val.length === 0));

          const validationError = def ? validateFieldValue(def, val) : null;

          return (
            <Col xs={24} md={isWide ? 24 : 12} key={key}>
              <Flex vertical gap={4}>
                <Flex align="center" gap={6} wrap>
                  <Text strong style={{ fontSize: 12 }}>
                    {def?.label || key}
                  </Text>
                  {def && (
                    <Text type="secondary" code style={{ fontSize: 10 }}>
                      {key}
                    </Text>
                  )}
                  {def?.required && (
                    <Text style={{ fontSize: 11, color: missingRequired ? token.colorError : token.colorTextTertiary }}>
                      *
                    </Text>
                  )}
                  {def?.pattern && (
                    <Text type="secondary" className="font-mono text-[10px]">
                      /{def.pattern}/
                    </Text>
                  )}
                </Flex>
                {def
                  ? renderSchemaControl(def, val, (v) => onFieldChange(key, v))
                  : renderDynamicControl(key, val, (v) => onFieldChange(key, v))}
                {validationError && (
                  <Text type="danger" style={{ fontSize: 11 }}>
                    {validationError}
                  </Text>
                )}
                {def?.description && !validationError && (
                  <Text type="secondary" style={{ fontSize: 11 }}>
                    {def.description}
                  </Text>
                )}
              </Flex>
            </Col>
          );
        })}
      </Row>
    );
  };

  if (Array.isArray(data)) {
    const allKeys = Array.from(
      new Set([
        ...schemaFields.map((f) => f.key),
        ...data.flatMap((item) => (item && typeof item === 'object' ? Object.keys(item) : []))
      ])
    );

    const filteredItems = data.filter((item) => {
      if (!searchTerm.trim()) return true;
      return JSON.stringify(item).toLowerCase().includes(searchTerm.toLowerCase());
    });

    const handleUpdateItemField = (itemIndex: number, key: string, value: any) => {
      const copy = [...data];
      copy[itemIndex] = { ...(copy[itemIndex] || {}), [key]: value };
      onUpdate(copy);
    };

    const handleDeleteItem = (index: number) => {
      onUpdate(data.filter((_, i) => i !== index));
      message.success('Item removed');
    };

    const handleDuplicateItem = (index: number) => {
      const clone = JSON.parse(JSON.stringify(data[index]));
      if (clone.id) clone.id = `${clone.id}-copy`;
      if (clone.name) clone.name = `${clone.name} (Copy)`;
      if (clone.title) clone.title = `${clone.title} (Copy)`;
      const copy = [...data];
      copy.splice(index + 1, 0, clone);
      onUpdate(copy);
      message.success('Item duplicated');
    };

    const handleMoveItem = (index: number, direction: 'up' | 'down') => {
      const targetIndex = direction === 'up' ? index - 1 : index + 1;
      if (targetIndex < 0 || targetIndex >= data.length) return;
      const copy = [...data];
      [copy[index], copy[targetIndex]] = [copy[targetIndex], copy[index]];
      onUpdate(copy);
    };

    const handleAddItem = () => {
      let newItem: Record<string, any> = {};
      if (dataSchema && dataSchema.fields.length > 0) {
        newItem = schemaService.buildDefaultDataRecord(dataSchema);
      } else if (allKeys.length > 0) {
        for (const k of allKeys) {
          const sample = data[0]?.[k];
          if (typeof sample === 'number') newItem[k] = 0;
          else if (typeof sample === 'boolean') newItem[k] = false;
          else if (Array.isArray(sample)) newItem[k] = [];
          else newItem[k] = '';
        }
      } else {
        newItem = { name: 'New Item', description: '' };
      }
      if (newItem.id !== undefined) newItem.id = `item-${Date.now().toString().slice(-4)}`;
      onUpdate([...data, newItem]);
      message.success('New record added');
    };

    const handleAddFieldToAll = () => {
      if (!newFieldName.trim()) return;
      const cleanKey = newFieldName.trim().replace(/\s+/g, '_');
      const defaultValue =
        newFieldType === 'number'
          ? 0
          : newFieldType === 'boolean'
          ? false
          : newFieldType === 'array'
          ? []
          : '';
      onUpdate(
        data.map((item) =>
          typeof item === 'object' && item !== null ? { ...item, [cleanKey]: defaultValue } : item
        )
      );
      setNewFieldModalOpen(false);
      setNewFieldName('');
      message.success(`Added "${cleanKey}" to all records`);
    };

    return (
      <Flex vertical gap={12}>
        <Flex justify="space-between" align="center" gap={12} wrap>
          <Space size="small" wrap>
            <Input
              placeholder="Filter records…"
              prefix={<SearchOutlined style={{ color: token.colorTextTertiary }} />}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              style={{ width: 220 }}
              allowClear
              size="small"
            />
            <Text type="secondary" className="tabular-nums" style={{ fontSize: 12 }}>
              {data.length} records
            </Text>
          </Space>

          <Space size="small">
            <Button
              size="small"
              icon={<AppstoreAddOutlined />}
              onClick={() => setNewFieldModalOpen(true)}
            >
              Add property
            </Button>
            <Button size="small" type="primary" icon={<PlusOutlined />} onClick={handleAddItem}>
              Add record
            </Button>
          </Space>
        </Flex>

        <Flex vertical gap={12}>
          {filteredItems.map((item) => {
            const actualIndex = data.indexOf(item);
            const itemTitle =
              item?.title ||
              item?.name ||
              item?.tier ||
              item?.author ||
              item?.id ||
              `Record #${actualIndex + 1}`;

            return (
              <Card
                key={actualIndex}
                size="small"
                title={
                  <Space size={8}>
                    <Text type="secondary" className="tabular-nums font-mono" style={{ fontSize: 11 }}>
                      #{actualIndex + 1}
                    </Text>
                    <Text strong style={{ fontSize: 13 }}>
                      {String(itemTitle)}
                    </Text>
                    {item?.id && (
                      <Tag variant="filled" style={{ margin: 0, fontSize: 10 }}>
                        {item.id}
                      </Tag>
                    )}
                  </Space>
                }
                extra={
                  <Space size={2}>
                    <Tooltip title="Move up">
                      <Button
                        size="small"
                        type="text"
                        icon={<ArrowUpOutlined />}
                        disabled={actualIndex === 0}
                        onClick={() => handleMoveItem(actualIndex, 'up')}
                      />
                    </Tooltip>
                    <Tooltip title="Move down">
                      <Button
                        size="small"
                        type="text"
                        icon={<ArrowDownOutlined />}
                        disabled={actualIndex === data.length - 1}
                        onClick={() => handleMoveItem(actualIndex, 'down')}
                      />
                    </Tooltip>
                    <Tooltip title="Duplicate">
                      <Button
                        size="small"
                        type="text"
                        icon={<CopyOutlined />}
                        onClick={() => handleDuplicateItem(actualIndex)}
                      />
                    </Tooltip>
                    <Popconfirm
                      title="Delete this record?"
                      okText="Delete"
                      okButtonProps={{ danger: true }}
                      onConfirm={() => handleDeleteItem(actualIndex)}
                    >
                      <Button size="small" type="text" danger icon={<DeleteOutlined />} />
                    </Popconfirm>
                  </Space>
                }
              >
                {typeof item === 'object' && item !== null ? (
                  renderObjectFields(item, (key, val) => handleUpdateItemField(actualIndex, key, val))
                ) : (
                  <Input
                    size="small"
                    value={String(item)}
                    onChange={(e) => {
                      const copy = [...data];
                      copy[actualIndex] = e.target.value;
                      onUpdate(copy);
                    }}
                  />
                )}
              </Card>
            );
          })}
        </Flex>

        {filteredItems.length === 0 && (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description={`No records match "${searchTerm}"`}
          />
        )}

        <Button type="dashed" icon={<PlusOutlined />} onClick={handleAddItem} block>
          Add record
        </Button>

        <Modal
          title="Add property to all records"
          open={newFieldModalOpen}
          onCancel={() => setNewFieldModalOpen(false)}
          onOk={handleAddFieldToAll}
          okText="Add property"
          destroyOnHidden
        >
          <Form layout="vertical" style={{ paddingTop: 8 }}>
            <Form.Item label="Property name (key)">
              <Input
                placeholder="e.g. linkedin, github, priority"
                value={newFieldName}
                onChange={(e) => setNewFieldName(e.target.value)}
              />
            </Form.Item>
            <Form.Item label="Data type">
              <Select
                value={newFieldType}
                onChange={setNewFieldType}
                options={[
                  { label: 'Text / String', value: 'string' },
                  { label: 'Number', value: 'number' },
                  { label: 'Boolean', value: 'boolean' },
                  { label: 'List of strings', value: 'array' }
                ]}
              />
            </Form.Item>
          </Form>
        </Modal>
      </Flex>
    );
  }

  if (typeof data === 'object') {
    const entries = Object.entries(data);

    const handleUpdateKey = (oldKey: string, newKey: string) => {
      if (oldKey === newKey || !newKey.trim()) return;
      const copy: Record<string, any> = {};
      for (const [k, v] of entries) {
        copy[k === oldKey ? newKey.trim() : k] = v;
      }
      onUpdate(copy);
    };

    const handleUpdateVal = (key: string, newVal: any) => {
      onUpdate({ ...data, [key]: newVal });
    };

    const handleDeleteKey = (key: string) => {
      const copy = { ...data };
      delete copy[key];
      onUpdate(copy);
      message.success(`Removed key "${key}"`);
    };

    const handleAddKey = () => {
      const newKeyName = `new_key_${Date.now().toString().slice(-4)}`;
      onUpdate({ ...data, [newKeyName]: '' });
    };

    if (dataSchema && dataSchema.fields.length > 0) {
      return (
        <Flex vertical gap={12}>
          <Flex justify="space-between" align="center">
            <Text type="secondary" style={{ fontSize: 12 }}>
              Guided by schema: <Text strong>{dataSchema.label}</Text>
            </Text>
            <Button size="small" icon={<PlusOutlined />} onClick={handleAddKey}>
              Add key
            </Button>
          </Flex>
          <Card size="small">
            {renderObjectFields(data, handleUpdateVal)}
          </Card>
        </Flex>
      );
    }

    return (
      <Flex vertical gap={12}>
        <Flex justify="space-between" align="center">
          <Text type="secondary" style={{ fontSize: 12 }}>
            {entries.length} top-level attributes
          </Text>
          <Button size="small" type="primary" icon={<PlusOutlined />} onClick={handleAddKey}>
            Add key
          </Button>
        </Flex>

        <Card size="small">
          <Flex vertical gap={10}>
            {entries.map(([key, val]) => (
              <Row key={key} gutter={[12, 8]} align="middle">
                <Col xs={24} sm={8}>
                  <Input
                    size="small"
                    className="font-mono"
                    defaultValue={key}
                    onBlur={(e) => handleUpdateKey(key, e.target.value)}
                  />
                </Col>
                <Col xs={20} sm={14}>
                  {renderDynamicControl(key, val, (next) => handleUpdateVal(key, next))}
                </Col>
                <Col xs={4} sm={2} style={{ textAlign: 'right' }}>
                  <Popconfirm
                    title={`Delete key "${key}"?`}
                    okText="Delete"
                    okButtonProps={{ danger: true }}
                    onConfirm={() => handleDeleteKey(key)}
                  >
                    <Button size="small" type="text" danger icon={<DeleteOutlined />} />
                  </Popconfirm>
                </Col>
              </Row>
            ))}
          </Flex>
        </Card>
      </Flex>
    );
  }

  return (
    <div style={{ padding: '32px 0', textAlign: 'center' }}>
      <Text>Primitive value: {String(data)}</Text>
    </div>
  );
};
