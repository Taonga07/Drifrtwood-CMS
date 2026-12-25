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
import { Button, Tooltip, Select, Space, Divider, Tag } from 'antd';
import {
  BoldOutlined,
  ItalicOutlined,
  UnderlineOutlined,
  StrikethroughOutlined,
  CodeOutlined,
  UndoOutlined,
  RedoOutlined,
  UnorderedListOutlined,
  OrderedListOutlined,
  CommentOutlined,
  PictureOutlined,
  AppstoreAddOutlined,
  SettingOutlined,
  SunOutlined,
  MoonOutlined,
  FormatPainterOutlined
} from '@ant-design/icons';
import { useUserSettings } from '../../context/UserSettingsContext';

interface LexicalToolbarProps {
  onOpenShortcodeModal: () => void;
  onOpenMediaPicker: () => void;
  onOpenSettings?: () => void;
}

export const LexicalToolbar: React.FC<LexicalToolbarProps> = ({
  onOpenShortcodeModal,
  onOpenMediaPicker,
  onOpenSettings
}) => {
  const [editor] = useLexicalComposerContext();
  const { settings, isDark, toggleThemeMode, applyNotionPreset, applyClassicPreset } = useUserSettings();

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
    <div className="flex flex-wrap items-center justify-between gap-1 p-2 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 select-none">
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

        <Tooltip title="Insert Hugo Shortcode (Figure, YouTube, Notice, Highlight)">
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
      </Space>

      {/* Right side editor style and appearance controls */}
      <div className="flex items-center gap-1.5 ml-auto">
        <Tooltip title={settings.editorLayout === 'notion' ? 'Currently in Notion-like Mode (Click for Classic)' : 'Switch to Notion-like Centered Mode'}>
          <button
            type="button"
            onClick={() => {
              if (settings.editorLayout === 'notion') {
                applyClassicPreset();
              } else {
                applyNotionPreset();
              }
            }}
            className={`flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded cursor-pointer transition-colors ${
              settings.editorLayout === 'notion'
                ? 'bg-blue-100 dark:bg-blue-900/60 text-blue-700 dark:text-blue-300'
                : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-300'
            }`}
          >
            <span>📝</span>
            <span>{settings.editorLayout === 'notion' ? 'Notion Mode' : 'Classic Mode'}</span>
          </button>
        </Tooltip>

        <Tooltip title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}>
          <Button
            size="small"
            type="text"
            icon={isDark ? <SunOutlined className="text-amber-400" /> : <MoonOutlined className="text-slate-600" />}
            onClick={toggleThemeMode}
            className="text-xs"
          />
        </Tooltip>

        {onOpenSettings && (
          <Tooltip title="Customize Editor & Appearance">
            <Button
              size="small"
              type="text"
              icon={<FormatPainterOutlined className="text-blue-500" />}
              onClick={onOpenSettings}
              className="text-xs"
            >
              <span className="hidden sm:inline text-xs">Style</span>
            </Button>
          </Tooltip>
        )}
      </div>
    </div>
  );
};
