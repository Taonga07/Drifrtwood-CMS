import React from 'react';
import { App, Modal, Typography, Button, Alert, theme } from 'antd';
import { CopyOutlined, CodeOutlined } from '@ant-design/icons';
import { generateHugoSnippet } from '../../services/dataParser';

const { Text } = Typography;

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
  const { message } = App.useApp();
  const { token } = theme.useToken();
  const { dotPath, templateExample } = generateHugoSnippet(filePath, parsedData);

  const copy = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    message.success(`Copied ${label} to clipboard!`);
  };

  return (
    <Modal
      title={
        <div className="flex items-center gap-2">
          <CodeOutlined style={{ color: token.colorPrimary }} />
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
          <Text strong className="block mb-1">
            Data Variable Identifier:
          </Text>
          <div
            className="flex items-center justify-between p-2 rounded font-mono text-xs"
            style={{
              backgroundColor: token.colorFillTertiary,
              border: `1px solid ${token.colorBorderSecondary}`
            }}
          >
            <Text strong style={{ color: token.colorPrimary, fontFamily: 'monospace' }}>
              {dotPath}
            </Text>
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
            <Text strong>Sample Hugo Layout / Shortcode Snippet:</Text>
            <Text type="secondary" style={{ fontSize: 11 }}>Go HTML Template</Text>
          </div>

          <pre
            className="p-3.5 rounded-lg overflow-x-auto font-mono text-xs leading-relaxed"
            style={{
              backgroundColor: token.colorBgLayout,
              border: `1px solid ${token.colorBorderSecondary}`,
              color: token.colorText
            }}
          >
            {templateExample}
          </pre>
        </div>

        <Alert
          type="warning"
          title="Pro Tip"
          description={
            <span className="text-[11px]">
              You can embed this in single-page layouts (e.g. <code>layouts/index.html</code>), theme partials (e.g. <code>layouts/partials/team.html</code>), or create custom Hugo shortcodes to render this data dynamically inside your Markdown articles.
            </span>
          }
        />
      </div>
    </Modal>
  );
};
