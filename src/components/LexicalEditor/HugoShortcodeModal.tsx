import React, { useState, useEffect, useMemo } from 'react';
import { Modal, Form, Input, InputNumber, Switch, Select, Radio } from 'antd';
import { ShortcodeSchema, SchemaFieldDef } from '../../types';
import { schemaService } from '../../services/schemaService';
import { getFieldValidationRules } from '../../utils/validation';

interface HugoShortcodeModalProps {
  open: boolean;
  onClose: () => void;
  onInsert: (snippet: string) => void;
  availableMedia?: { name: string; url: string; path: string }[];
  shortcodes?: ShortcodeSchema[];
}

export const HugoShortcodeModal: React.FC<HugoShortcodeModalProps> = ({
  open,
  onClose,
  onInsert,
  availableMedia = [],
  shortcodes
}) => {
  const [form] = Form.useForm();
  const list = useMemo<ShortcodeSchema[]>(() => shortcodes || [], [shortcodes]);

  const [selectedName, setSelectedName] = useState<string>(() => list[0]?.name || '__custom__');

  useEffect(() => {
    if (!open) return;
    if (list.length === 0) {
      setSelectedName('__custom__');
    } else if (selectedName !== '__custom__' && !list.some((s) => s.name === selectedName)) {
      setSelectedName(list[0].name);
    }
  }, [open, list, selectedName]);

  const activeSchema = list.find((s) => s.name === selectedName);

  useEffect(() => {
    if (!open || !activeSchema) return;
    const defaults: Record<string, any> = {};
    for (const p of activeSchema.params) {
      if (p.defaultValue !== undefined) defaults[p.key] = p.defaultValue;
      else if (p.type === 'boolean') defaults[p.key] = false;
      else if (p.type === 'list') defaults[p.key] = [];
    }
    form.resetFields();
    form.setFieldsValue(defaults);
  }, [open, activeSchema, form]);

  const handleFinish = (values: Record<string, any>) => {
    if (selectedName === '__custom__') {
      onInsert(values.customSnippet || '{{< my-shortcode >}}');
    } else if (activeSchema) {
      onInsert(schemaService.formatShortcodeSnippet(activeSchema, values));
    }
    form.resetFields();
    onClose();
  };

  const renderParamInput = (param: SchemaFieldDef) => {
    if (param.type === 'boolean') return <Switch />;
    if (param.type === 'number') return <InputNumber className="w-full" />;
    if (param.type === 'text') return <Input.TextArea rows={3} placeholder={param.description || param.label} />;
    if (param.type === 'list') return <Select mode="tags" className="w-full" tokenSeparators={[',']} />;
    if (param.type === 'select') {
      return (
        <Select
          options={(param.options || []).map((opt) => ({ label: opt, value: opt }))}
          className="w-full"
        />
      );
    }
    if (param.type === 'media') {
      return (
        <div className="space-y-1.5">
          <Input placeholder="/images/example.jpg" className="font-mono text-xs" />
          {availableMedia.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {availableMedia.slice(0, 12).map((m) => (
                <button
                  key={m.path}
                  type="button"
                  onClick={() => form.setFieldsValue({ [param.key]: '/' + m.path.replace(/^static\//, '') })}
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
    return <Input placeholder={param.description || param.key} />;
  };

  return (
    <Modal
      title="Insert Shortcode"
      forceRender
      open={open}
      onCancel={onClose}
      onOk={() => form.submit()}
      okText="Insert"
      width={540}
    >
      {list.length === 0 ? (
        <div className="text-xs text-slate-500 mb-3">
          No shortcode files found in <span className="font-mono">layouts/shortcodes/</span>. Enter custom syntax below.
        </div>
      ) : (
        <div className="mb-4 overflow-x-auto">
          <Radio.Group
            value={selectedName}
            onChange={(e) => setSelectedName(e.target.value)}
            buttonStyle="solid"
            size="small"
          >
            {list.map((sc) => (
              <Radio.Button key={sc.id} value={sc.name}>
                {sc.label}
              </Radio.Button>
            ))}
            <Radio.Button value="__custom__">Custom</Radio.Button>
          </Radio.Group>
        </div>
      )}

      {activeSchema?.description && (
        <div className="text-xs text-slate-500 mb-3">{activeSchema.description}</div>
      )}

      <Form form={form} layout="vertical" onFinish={handleFinish}>
        {selectedName === '__custom__' ? (
          <Form.Item name="customSnippet" label="Shortcode syntax">
            <Input.TextArea rows={3} placeholder='{{< custom param="value" >}}' className="font-mono text-xs" />
          </Form.Item>
        ) : activeSchema && activeSchema.params.length === 0 ? (
          <div className="text-xs text-slate-500 py-2">
            No parameters defined in <span className="font-mono">{activeSchema.id}</span>.
          </div>
        ) : (
          activeSchema?.params.map((param) => (
            <Form.Item
              key={param.key}
              name={param.key}
              label={
                <span className="text-xs font-medium">
                  {param.label}{' '}
                  <span className="font-mono text-[10px] font-normal text-slate-400">
                    {param.key} · {param.type}
                  </span>
                </span>
              }
              valuePropName={param.type === 'boolean' ? 'checked' : 'value'}
              rules={getFieldValidationRules(param)}
              extra={
                param.pattern ? (
                  <span className="text-[10px] font-mono text-slate-400">/{param.pattern}/</span>
                ) : undefined
              }
            >
              {renderParamInput(param)}
            </Form.Item>
          ))
        )}
      </Form>
    </Modal>
  );
};
