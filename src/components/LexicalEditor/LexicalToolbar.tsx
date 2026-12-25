import React from 'react';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import {
  FORMAT_TEXT_COMMAND,
  UNDO_COMMAND,
  REDO_COMMAND,
  $getSelection,
  $isRangeSelection,
  $createParagraphNode
} from 'lexical';
import {
  $createHeadingNode,
  $createQuoteNode,
  HeadingTagType
} from '@lexical/rich-text';
import {
  INSERT_ORDERED_LIST_COMMAND,
  INSERT_UNORDERED_LIST_COMMAND
} from '@lexical/list';
import { $setBlocksType } from '@lexical/selection';
import { Button, Tooltip, Select, Space, Divider, theme } from 'antd';
import {
  BoldOutlined,
  ItalicOutlined,
  StrikethroughOutlined,
  CodeOutlined,
  UndoOutlined,
  RedoOutlined,
  UnorderedListOutlined,
  OrderedListOutlined,
  CommentOutlined,
  PictureOutlined,
  AppstoreAddOutlined,
  DatabaseOutlined
} from '@ant-design/icons';

interface LexicalToolbarProps {
  onOpenShortcodeModal: () => void;
  onOpenDataModal?: () => void;
  onOpenMediaPicker?: () => void;
}

export const LexicalToolbar: React.FC<LexicalToolbarProps> = ({
  onOpenShortcodeModal,
  onOpenDataModal,
  onOpenMediaPicker
}) => {
  const [editor] = useLexicalComposerContext();
  const { token } = theme.useToken();

  const applyHeading = (level: string) => {
    editor.update(() => {
      const selection = $getSelection();
      if ($isRangeSelection(selection)) {
        if (level === 'paragraph') {
          $setBlocksType(selection, () => $createParagraphNode());
        } else {
          $setBlocksType(selection, () => $createHeadingNode(level as HeadingTagType));
        }
      }
    });
  };

  const applyQuote = () => {
    editor.update(() => {
      const selection = $getSelection();
      if ($isRangeSelection(selection)) {
        $setBlocksType(selection, () => $createQuoteNode());
      }
    });
  };

  return (
    <div
      className="flex flex-wrap items-center gap-1 p-2 select-none"
      style={{
        backgroundColor: token.colorFillAlter,
        borderBottom: `1px solid ${token.colorBorderSecondary}`,
        color: token.colorText
      }}
    >
      <Space orientation="horizontal" size={2} className="flex-wrap items-center">
        <Tooltip title="Undo (Ctrl+Z)">
          <Button
            size="small"
            type="text"
            icon={<UndoOutlined />}
            onClick={() => editor.dispatchCommand(UNDO_COMMAND, undefined)}
          />
        </Tooltip>
        <Tooltip title="Redo (Ctrl+Y)">
          <Button
            size="small"
            type="text"
            icon={<RedoOutlined />}
            onClick={() => editor.dispatchCommand(REDO_COMMAND, undefined)}
          />
        </Tooltip>

        <Divider orientation="vertical" style={{ margin: '0 4px', height: '18px' }} />

        <Select
          defaultValue="paragraph"
          size="small"
          style={{ width: 110 }}
          onChange={applyHeading}
          options={[
            { value: 'paragraph', label: 'Paragraph' },
            { value: 'h1', label: 'Heading 1' },
            { value: 'h2', label: 'Heading 2' },
            { value: 'h3', label: 'Heading 3' }
          ]}
        />

        <Divider orientation="vertical" style={{ margin: '0 4px', height: '18px' }} />

        <Tooltip title="Bold (Ctrl+B)">
          <Button
            size="small"
            type="text"
            icon={<BoldOutlined />}
            onClick={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, 'bold')}
          />
        </Tooltip>

        <Tooltip title="Italic (Ctrl+I)">
          <Button
            size="small"
            type="text"
            icon={<ItalicOutlined />}
            onClick={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, 'italic')}
          />
        </Tooltip>

        <Tooltip title="Strikethrough">
          <Button
            size="small"
            type="text"
            icon={<StrikethroughOutlined />}
            onClick={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, 'strikethrough')}
          />
        </Tooltip>

        <Tooltip title="Inline Code">
          <Button
            size="small"
            type="text"
            icon={<CodeOutlined />}
            onClick={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, 'code')}
          />
        </Tooltip>

        <Divider orientation="vertical" style={{ margin: '0 4px', height: '18px' }} />

        <Tooltip title="Bullet List">
          <Button
            size="small"
            type="text"
            icon={<UnorderedListOutlined />}
            onClick={() => editor.dispatchCommand(INSERT_UNORDERED_LIST_COMMAND, undefined)}
          />
        </Tooltip>

        <Tooltip title="Numbered List">
          <Button
            size="small"
            type="text"
            icon={<OrderedListOutlined />}
            onClick={() => editor.dispatchCommand(INSERT_ORDERED_LIST_COMMAND, undefined)}
          />
        </Tooltip>

        <Tooltip title="Blockquote">
          <Button
            size="small"
            type="text"
            icon={<CommentOutlined />}
            onClick={applyQuote}
          />
        </Tooltip>

        <Divider orientation="vertical" style={{ margin: '0 4px', height: '18px' }} />

        {onOpenMediaPicker && (
          <Tooltip title="Insert Image Asset">
            <Button
              size="small"
              type="dashed"
              icon={<PictureOutlined />}
              onClick={onOpenMediaPicker}
            >
              Asset
            </Button>
          </Tooltip>
        )}

        <Tooltip title="Insert Hugo Shortcode (Carousel, Notice, Figure, etc.)">
          <Button
            size="small"
            type="primary"
            ghost
            icon={<AppstoreAddOutlined />}
            onClick={onOpenShortcodeModal}
          >
            Hugo Shortcode
          </Button>
        </Tooltip>

        {onOpenDataModal && (
          <Tooltip title="Insert Hugo Data from data/">
            <Button
              size="small"
              icon={<DatabaseOutlined />}
              onClick={onOpenDataModal}
            >
              Data
            </Button>
          </Tooltip>
        )}
      </Space>
    </div>
  );
};
