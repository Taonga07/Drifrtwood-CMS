import React, { useState, useEffect } from 'react';
import { Alert, Button, Flex, Space, Tag, Typography, App, theme } from 'antd';
import {
  CheckCircleOutlined,
  CloseCircleOutlined,
  FormatPainterOutlined,
  CopyOutlined
} from '@ant-design/icons';
import { DataFormat, parseDataFileContent, serializeDataFileContent } from '../../services/dataParser';

const { Text } = Typography;

interface RawDataEditorProps {
  rawContent: string;
  format: DataFormat;
  onChange: (newRaw: string, isValid: boolean, parsedData: any) => void;
  onFormat?: () => void;
}

export const RawDataEditor: React.FC<RawDataEditorProps> = ({
  rawContent,
  format,
  onChange
}) => {
  const { message } = App.useApp();
  const { token } = theme.useToken();
  const [text, setText] = useState(rawContent);
  const [syntaxError, setSyntaxError] = useState<string | null>(null);

  useEffect(() => {
    setText(rawContent);
    const { error } = parseDataFileContent(rawContent, format);
    setSyntaxError(error || null);
  }, [rawContent, format]);

  const handleTextChange = (val: string) => {
    setText(val);
    const { parsed, error } = parseDataFileContent(val, format);
    setSyntaxError(error || null);
    onChange(val, !error, parsed);
  };

  const handleFormat = () => {
    const { parsed, error } = parseDataFileContent(text, format);
    if (error) {
      message.error(`Cannot format: ${error}`);
      return;
    }
    try {
      const formatted = serializeDataFileContent(parsed, format);
      setText(formatted);
      onChange(formatted, true, parsed);
      message.success(`Formatted ${format.toUpperCase()} successfully`);
    } catch (e: any) {
      message.error(`Format error: ${e.message}`);
    }
  };

  const copy = () => {
    navigator.clipboard.writeText(text);
    message.success('Copied content to clipboard');
  };

  const lineCount = text.split('\n').length;
  const charCount = text.length;

  return (
    <Flex vertical gap={10}>
      <Flex
        justify="space-between"
        align="center"
        wrap
        gap={8}
        style={{
          padding: '8px 12px',
          backgroundColor: token.colorFillAlter,
          border: `1px solid ${token.colorBorderSecondary}`,
          borderRadius: token.borderRadiusSM
        }}
      >
        <Space size={8}>
          <Tag
            color={format === 'json' ? 'gold' : format === 'toml' ? 'cyan' : 'blue'}
            bordered={false}
            style={{ margin: 0, textTransform: 'uppercase', fontFamily: "'JetBrains Mono', monospace" }}
          >
            {format}
          </Tag>
          {syntaxError ? (
            <Text style={{ fontSize: 12, color: token.colorError }}>
              <CloseCircleOutlined style={{ marginRight: 4 }} />
              Syntax error
            </Text>
          ) : (
            <Text style={{ fontSize: 12, color: token.colorSuccess }}>
              <CheckCircleOutlined style={{ marginRight: 4 }} />
              Valid {format.toUpperCase()}
            </Text>
          )}
        </Space>

        <Space size="small">
          <Text type="secondary" className="tabular-nums" style={{ fontSize: 11 }}>
            {lineCount} lines · {charCount} chars
          </Text>
          <Button
            size="small"
            icon={<FormatPainterOutlined />}
            onClick={handleFormat}
            disabled={Boolean(syntaxError)}
          >
            Prettify
          </Button>
          <Button size="small" icon={<CopyOutlined />} onClick={copy}>
            Copy
          </Button>
        </Space>
      </Flex>

      {syntaxError && (
        <Alert
          title="Syntax validation error"
          description={syntaxError}
          type="error"
          showIcon
        />
      )}

      <textarea
        value={text}
        onChange={(e) => handleTextChange(e.target.value)}
        style={{
          width: '100%',
          height: 440,
          backgroundColor: token.colorBgLayout,
          color: token.colorText,
          border: `1px solid ${syntaxError ? token.colorError : token.colorBorderSecondary}`,
          borderRadius: token.borderRadiusSM,
          padding: 14,
          fontFamily: "'JetBrains Mono', ui-monospace, monospace",
          fontSize: 12,
          lineHeight: 1.6,
          outline: 'none',
          resize: 'vertical'
        }}
        spellCheck={false}
        autoComplete="off"
        autoCorrect="off"
        placeholder={`Enter valid ${format.toUpperCase()} content...`}
      />
    </Flex>
  );
};
