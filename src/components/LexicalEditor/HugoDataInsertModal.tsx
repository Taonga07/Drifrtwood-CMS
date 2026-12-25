import React, { useEffect, useMemo, useState } from 'react';
import {
  Descriptions,
  Empty,
  Input,
  Modal,
  Segmented,
  Select,
  Space,
  Table,
  Tag,
  Typography
} from 'antd';
import { DatabaseOutlined } from '@ant-design/icons';
import { HugoDataFile } from '../../types';
import { toHugoDataAccessor as toDataAccessor, getNestedValue as getNested } from '../../services/dataParser';

const { Text } = Typography;

interface HugoDataInsertModalProps {
  open: boolean;
  dataFiles: HugoDataFile[];
  onClose: () => void;
  onInsert: (snippet: string) => void;
}

type InsertMode = 'block' | 'expression' | 'markdown';

function buildMarkdownSnapshot(value: any, title: string): string {
  if (Array.isArray(value)) {
    if (value.length === 0) return `<!-- Empty data list: ${title} -->`;
    if (typeof value[0] === 'object' && value[0] !== null) {
      const cols = Array.from(
        new Set(value.flatMap((r) => (r && typeof r === 'object' ? Object.keys(r) : [])))
      ).slice(0, 6);
      const header = `| ${cols.join(' | ')} |`;
      const divider = `| ${cols.map(() => '---').join(' | ')} |`;
      const rows = value.map(
        (r) =>
          `| ${cols
            .map((c) => {
              const v = r?.[c];
              return typeof v === 'object' ? JSON.stringify(v) : String(v ?? '');
            })
            .join(' | ')} |`
      );
      return [header, divider, ...rows].join('\n');
    }
    return value.map((v) => `- ${String(v)}`).join('\n');
  }
  if (typeof value === 'object' && value !== null) {
    return Object.entries(value)
      .map(([k, v]) => `- **${k}**: ${typeof v === 'object' ? JSON.stringify(v) : String(v ?? '')}`)
      .join('\n');
  }
  return String(value ?? '');
}

export const HugoDataInsertModal: React.FC<HugoDataInsertModalProps> = ({
  open,
  dataFiles,
  onClose,
  onInsert
}) => {
  const usableDataFiles = useMemo(
    () => dataFiles.filter((df) => df.path.toLowerCase().startsWith('data/')),
    [dataFiles]
  );
  const allOptions = usableDataFiles.length > 0 ? usableDataFiles : dataFiles;

  const [selectedPath, setSelectedPath] = useState<string>('');
  const [keyPath, setKeyPath] = useState<string>('');
  const [insertMode, setInsertMode] = useState<InsertMode>('block');

  useEffect(() => {
    if (!open) return;
    if (!selectedPath && allOptions[0]) {
      setSelectedPath(allOptions[0].path);
    }
    setKeyPath('');
  }, [open, allOptions, selectedPath]);

  const activeFile = useMemo(
    () => allOptions.find((df) => df.path === selectedPath) || allOptions[0],
    [allOptions, selectedPath]
  );

  const keySuggestions = useMemo(() => {
    const parsed = activeFile?.parsed;
    if (!parsed) return [];
    if (Array.isArray(parsed)) {
      return parsed.slice(0, 20).map((_, idx) => ({
        value: String(idx),
        label: `Item [${idx}]`
      }));
    }
    if (typeof parsed === 'object') {
      return Object.keys(parsed).map((k) => ({
        value: k,
        label: k
      }));
    }
    return [];
  }, [activeFile]);

  const previewValue = useMemo(
    () => (activeFile ? getNested(activeFile.parsed, keyPath) : undefined),
    [activeFile, keyPath]
  );

  const generatedSnippet = useMemo(() => {
    if (!activeFile) return '';
    const shortName = activeFile.path
      .replace(/\\/g, '/')
      .replace(/^data\//i, '')
      .replace(/\.(yaml|yml|json|toml)$/i, '');

    if (insertMode === 'block') {
      const keyAttr = keyPath.trim() ? ` key="${keyPath.trim()}"` : '';
      return `{{< data file="${shortName}"${keyAttr} >}}`;
    }

    if (insertMode === 'expression') {
      const base = `site.Data${toDataAccessor(activeFile.path)}`;
      if (!keyPath.trim()) return `{{ ${base} }}`;
      const parts = keyPath.trim().split('.').filter(Boolean);
      const expr = parts.reduce((acc, part) => {
        if (/^\d+$/.test(part)) return `(index ${acc} ${part})`;
        if (/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(part)) return `${acc}.${part}`;
        return `(index ${acc} "${part}")`;
      }, base);
      return `{{ ${expr} }}`;
    }

    return buildMarkdownSnapshot(previewValue, shortName);
  }, [activeFile, keyPath, insertMode, previewValue]);

  const renderPreview = () => {
    if (!activeFile) return null;
    if (previewValue === undefined) {
      return (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description={`No value at key "${keyPath}"`}
        />
      );
    }
    if (Array.isArray(previewValue)) {
      if (previewValue.length === 0) {
        return <Text type="secondary" style={{ fontSize: 12 }}>Empty list</Text>;
      }
      if (typeof previewValue[0] === 'object' && previewValue[0] !== null) {
        const keys = Array.from(
          new Set(previewValue.flatMap((r) => (r && typeof r === 'object' ? Object.keys(r) : [])))
        ).slice(0, 5);
        return (
          <Table
            size="small"
            pagination={false}
            scroll={{ x: 'max-content', y: 150 }}
            columns={keys.map((k) => ({
              title: k,
              dataIndex: k,
              key: k,
              ellipsis: true,
              render: (v: any) => (typeof v === 'object' ? JSON.stringify(v) : String(v ?? '—'))
            }))}
            dataSource={previewValue.slice(0, 6).map((row, idx) => ({ key: idx, ...row }))}
          />
        );
      }
      return (
        <div className="flex flex-wrap gap-1.5">
          {previewValue.slice(0, 20).map((item, idx) => (
            <Tag key={idx} variant="filled" style={{ margin: 0 }}>
              {String(item)}
            </Tag>
          ))}
        </div>
      );
    }
    if (typeof previewValue === 'object' && previewValue !== null) {
      return (
        <Descriptions size="small" column={1} bordered>
          {Object.entries(previewValue)
            .slice(0, 8)
            .map(([k, v]) => (
              <Descriptions.Item key={k} label={<span className="font-mono text-[11px]">{k}</span>}>
                <span className="text-xs break-words">
                  {typeof v === 'object' ? JSON.stringify(v) : String(v ?? '—')}
                </span>
              </Descriptions.Item>
            ))}
        </Descriptions>
      );
    }
    return <Text className="text-sm font-medium">{String(previewValue)}</Text>;
  };

  return (
    <Modal
      open={open}
      onCancel={onClose}
      onOk={() => {
        if (!generatedSnippet) return;
        onInsert(generatedSnippet);
        onClose();
      }}
      okText="Insert Data"
      okButtonProps={{ disabled: !activeFile || !generatedSnippet }}
      width={620}
      destroyOnHidden
      title={
        <Space size={8}>
          <DatabaseOutlined className="text-blue-500" />
          <span>Insert Hugo Data</span>
        </Space>
      }
    >
      {allOptions.length === 0 ? (
        <Empty
          description="No Hugo data files found in data/. Create a YAML, JSON, or TOML file first."
        />
      ) : (
        <div className="space-y-4 pt-2">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Data file
              </label>
              <Select
                className="w-full"
                showSearch
                optionFilterProp="label"
                value={activeFile?.path}
                onChange={(val) => {
                  setSelectedPath(val);
                  setKeyPath('');
                }}
                options={allOptions.map((df) => ({
                  value: df.path,
                  label: df.path
                }))}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Key / index (optional)
              </label>
              <Select
                className="w-full"
                showSearch
                allowClear
                mode={undefined}
                placeholder="Whole file or pick key…"
                value={keyPath || undefined}
                onChange={(val) => setKeyPath(val || '')}
                options={keySuggestions}
                dropdownRender={(menu) => (
                  <>
                    {menu}
                    <div className="p-1.5 border-t border-slate-200 dark:border-slate-700">
                      <Input
                        size="small"
                        placeholder="Custom dot path e.g. members.0.name"
                        value={keyPath}
                        onChange={(e) => setKeyPath(e.target.value)}
                      />
                    </div>
                  </>
                )}
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
              Insert as
            </label>
            <Segmented
              block
              value={insertMode}
              onChange={(val) => setInsertMode(val as InsertMode)}
              options={[
                { label: 'Interactive Block', value: 'block' },
                { label: 'Hugo Expression', value: 'expression' },
                { label: 'Markdown Snapshot', value: 'markdown' }
              ]}
            />
          </div>

          <div>
            <Text type="secondary" style={{ fontSize: 11, display: 'block', marginBottom: 6 }}>
              Live data preview
            </Text>
            <div className="max-h-52 overflow-auto rounded-lg border border-slate-200 dark:border-slate-700 p-2 bg-slate-50/70 dark:bg-slate-900/50">
              {renderPreview()}
            </div>
          </div>

          <div>
            <Text type="secondary" style={{ fontSize: 11, display: 'block', marginBottom: 4 }}>
              Snippet to insert
            </Text>
            <pre className="m-0 p-2.5 rounded-lg bg-slate-950 text-slate-100 font-mono text-xs overflow-x-auto max-h-32">
              {generatedSnippet}
            </pre>
          </div>
        </div>
      )}
    </Modal>
  );
};
