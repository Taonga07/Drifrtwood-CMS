import React from 'react';
import { Modal, Typography, Button, message, Alert } from 'antd';
import { CopyOutlined, CodeOutlined } from '@ant-design/icons';
import { generateHugoSnippet } from '../../services/dataParser';

const { Text, Paragraph } = Typography;

interface HugoSnippetModalProps {
  open: boolean;
  onClose: () => void;
  filePath: string;
  parsedData: any;
}

export const HugoSnippetModal: React.FC<HugoSnippetModalProps> = ({
  open,
  onClose,
  filePath,
  parsedData
}) => {
  const { dotPath, templateExample } = generateHugoSnippet(filePath, parsedData);

  const copy = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    message.success(`Copied ${label} to clipboard!`);
  };

  return (
    <Modal
      title={
        <div className="flex items-center gap-2">
          <CodeOutlined className="text-blue-600" />
          <span>Hugo Template Usage for <code>{filePath}</code></span>
        </div>
      }
      open={open}
      onCancel={onClose}
      footer={[
        <Button key="close" onClick={onClose}>
          Close
        </Button>,
        <Button
          key="copy"
          type="primary"
          icon={<CopyOutlined />}
          onClick={() => copy(templateExample, 'Hugo Template Snippet')}
        >
          Copy Template Code
        </Button>
      ]}
      width={620}
    >
      <div className="space-y-4 py-2 text-xs">
        <Alert
          title="Hugo Data Directory Resolution"
          description={
            <span>
              Hugo automatically parses files in <code>data/</code> into the global <code>site.Data</code> map.
              Changes committed here are immediately available to your layouts and shortcodes during Hugo builds.
            </span>
          }
          type="info"
          showIcon
        />

        <div>
          <Text strong className="block text-slate-700 mb-1">
            Data Variable Identifier:
          </Text>
          <div className="flex items-center justify-between bg-slate-100 p-2 rounded border border-slate-200 font-mono text-xs">
            <span className="text-blue-700 font-bold">{dotPath}</span>
            <Button
              size="small"
              type="text"
              icon={<CopyOutlined />}
              onClick={() => copy(dotPath, 'Variable')}
            >
              Copy
            </Button>
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <Text strong className="text-slate-700">
              Sample Hugo Layout / Shortcode Snippet:
            </Text>
            <span className="text-[11px] text-slate-400">Go HTML Template</span>
          </div>

          <pre className="bg-slate-900 text-slate-100 p-3.5 rounded-lg overflow-x-auto font-mono text-xs leading-relaxed">
            {templateExample}
          </pre>
        </div>

        <div className="bg-amber-50 border border-amber-200 p-2.5 rounded text-amber-800 text-[11px] space-y-1">
          <span className="font-semibold block">Pro Tip:</span>
          <span>
            You can embed this in single-page layouts (e.g. <code>layouts/index.html</code>), theme partials (e.g. <code>layouts/partials/team.html</code>), or create custom Hugo shortcodes to render this data dynamically inside your Markdown articles!
          </span>
        </div>
      </div>
    </Modal>
  );
};
