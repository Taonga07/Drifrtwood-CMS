import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import {
  $getSelection,
  $isRangeSelection,
  FORMAT_TEXT_COMMAND,
  $createParagraphNode
} from 'lexical';
import { $createHeadingNode, $createQuoteNode, HeadingTagType } from '@lexical/rich-text';
import { $setBlocksType } from '@lexical/selection';
import {
  BoldOutlined,
  ItalicOutlined,
  StrikethroughOutlined,
  CodeOutlined,
  LinkOutlined,
  AppstoreAddOutlined
} from '@ant-design/icons';
import { Tooltip } from 'antd';
import { useUserSettings } from '../../context/UserSettingsContext';

interface LexicalFloatingToolbarProps {
  onOpenShortcodeModal: () => void;
}

export const LexicalFloatingToolbar: React.FC<LexicalFloatingToolbarProps> = ({
  onOpenShortcodeModal
}) => {
  const [editor] = useLexicalComposerContext();
  const { isDark } = useUserSettings();
  const toolbarRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{ x: number; y: number } | null>(null);
  const [isBold, setIsBold] = useState(false);
  const [isItalic, setIsItalic] = useState(false);
  const [isStrikethrough, setIsStrikethrough] = useState(false);
  const [isCode, setIsCode] = useState(false);

  const updateToolbar = useCallback(() => {
    const selection = $getSelection();
    if (!$isRangeSelection(selection) || selection.isCollapsed()) {
      setPosition(null);
      return;
    }

    setIsBold(selection.hasFormat('bold'));
    setIsItalic(selection.hasFormat('italic'));
    setIsStrikethrough(selection.hasFormat('strikethrough'));
    setIsCode(selection.hasFormat('code'));

    const domSelection = window.getSelection();
    if (!domSelection || domSelection.rangeCount === 0) {
      setPosition(null);
      return;
    }

    const range = domSelection.getRangeAt(0);
    const rect = range.getBoundingClientRect();

    if (rect.width === 0 && rect.height === 0) {
      setPosition(null);
      return;
    }

    setPosition({
      x: rect.left + rect.width / 2,
      y: rect.top - 8
    });
  }, []);

  useEffect(() => {
    return editor.registerUpdateListener(({ editorState }) => {
      editorState.read(() => {
        updateToolbar();
      });
    });
  }, [editor, updateToolbar]);

  const applyHeading = (level: HeadingTagType | 'paragraph') => {
    editor.update(() => {
      const selection = $getSelection();
      if ($isRangeSelection(selection)) {
        if (level === 'paragraph') {
          $setBlocksType(selection, () => $createParagraphNode());
        } else {
          $setBlocksType(selection, () => $createHeadingNode(level));
        }
      }
    });
    setPosition(null);
  };

  const applyQuote = () => {
    editor.update(() => {
      const selection = $getSelection();
      if ($isRangeSelection(selection)) {
        $setBlocksType(selection, () => $createQuoteNode());
      }
    });
    setPosition(null);
  };

  if (!position) return null;

  return (
    <div
      ref={toolbarRef}
      style={{
        position: 'fixed',
        left: `${position.x}px`,
        top: `${position.y}px`,
        transform: 'translate(-50%, -100%)',
        zIndex: 1050
      }}
      className={`flex items-center gap-0.5 px-1.5 py-1 rounded-lg shadow-xl border backdrop-blur-md transition-opacity select-none ${
        isDark
          ? 'bg-[#181d28]/95 border-slate-700 text-slate-200'
          : 'bg-white/95 border-slate-300 text-slate-700 shadow-slate-300/50'
      }`}
      onMouseDown={(e) => e.preventDefault()}
    >
      <Tooltip title="Bold (Ctrl+B)">
        <button
          type="button"
          onClick={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, 'bold')}
          className={`p-1.5 rounded text-xs transition-colors hover:bg-slate-200 dark:hover:bg-slate-700 ${
            isBold ? 'bg-blue-100 dark:bg-blue-900/60 text-blue-600 font-bold' : ''
          }`}
        >
          <BoldOutlined />
        </button>
      </Tooltip>

      <Tooltip title="Italic (Ctrl+I)">
        <button
          type="button"
          onClick={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, 'italic')}
          className={`p-1.5 rounded text-xs transition-colors hover:bg-slate-200 dark:hover:bg-slate-700 ${
            isItalic ? 'bg-blue-100 dark:bg-blue-900/60 text-blue-600 font-bold' : ''
          }`}
        >
          <ItalicOutlined />
        </button>
      </Tooltip>

      <Tooltip title="Strikethrough">
        <button
          type="button"
          onClick={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, 'strikethrough')}
          className={`p-1.5 rounded text-xs transition-colors hover:bg-slate-200 dark:hover:bg-slate-700 ${
            isStrikethrough ? 'bg-blue-100 dark:bg-blue-900/60 text-blue-600 font-bold' : ''
          }`}
        >
          <StrikethroughOutlined />
        </button>
      </Tooltip>

      <Tooltip title="Inline Code (Ctrl+E)">
        <button
          type="button"
          onClick={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, 'code')}
          className={`p-1.5 rounded text-xs transition-colors hover:bg-slate-200 dark:hover:bg-slate-700 ${
            isCode ? 'bg-blue-100 dark:bg-blue-900/60 text-blue-600 font-bold' : ''
          }`}
        >
          <CodeOutlined />
        </button>
      </Tooltip>

      <div className="w-[1px] h-4 bg-slate-200 dark:bg-slate-700 mx-0.5" />

      <Tooltip title="Heading 1">
        <button
          type="button"
          onClick={() => applyHeading('h1')}
          className="px-1.5 py-1 rounded text-xs font-semibold hover:bg-slate-200 dark:hover:bg-slate-700"
        >
          H1
        </button>
      </Tooltip>

      <Tooltip title="Heading 2">
        <button
          type="button"
          onClick={() => applyHeading('h2')}
          className="px-1.5 py-1 rounded text-xs font-semibold hover:bg-slate-200 dark:hover:bg-slate-700"
        >
          H2
        </button>
      </Tooltip>

      <Tooltip title="Quote">
        <button
          type="button"
          onClick={applyQuote}
          className="px-1.5 py-1 rounded text-xs font-serif italic hover:bg-slate-200 dark:hover:bg-slate-700"
        >
          " "
        </button>
      </Tooltip>

      <div className="w-[1px] h-4 bg-slate-200 dark:bg-slate-700 mx-0.5" />

      <Tooltip title="Insert Hugo Shortcode">
        <button
          type="button"
          onClick={() => {
            setPosition(null);
            onOpenShortcodeModal();
          }}
          className="p-1.5 rounded text-xs text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/40"
        >
          <AppstoreAddOutlined />
        </button>
      </Tooltip>
    </div>
  );
};
