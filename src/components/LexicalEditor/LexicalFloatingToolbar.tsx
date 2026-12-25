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
  CodeOutlined
} from '@ant-design/icons';
import { Button, Divider, Tooltip, theme } from 'antd';

export const LexicalFloatingToolbar: React.FC = () => {
  const [editor] = useLexicalComposerContext();
  const { token } = theme.useToken();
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
        zIndex: 1050,
        backgroundColor: token.colorBgElevated,
        border: `1px solid ${token.colorBorderSecondary}`,
        boxShadow: token.boxShadowSecondary,
        borderRadius: token.borderRadius
      }}
      className="flex items-center gap-0.5 px-1.5 py-1 select-none"
      onMouseDown={(e) => e.preventDefault()}
    >
      <Tooltip title="Bold (Ctrl+B)">
        <Button
          size="small"
          type={isBold ? 'primary' : 'text'}
          icon={<BoldOutlined />}
          onClick={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, 'bold')}
        />
      </Tooltip>

      <Tooltip title="Italic (Ctrl+I)">
        <Button
          size="small"
          type={isItalic ? 'primary' : 'text'}
          icon={<ItalicOutlined />}
          onClick={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, 'italic')}
        />
      </Tooltip>

      <Tooltip title="Strikethrough">
        <Button
          size="small"
          type={isStrikethrough ? 'primary' : 'text'}
          icon={<StrikethroughOutlined />}
          onClick={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, 'strikethrough')}
        />
      </Tooltip>

      <Tooltip title="Inline Code (Ctrl+E)">
        <Button
          size="small"
          type={isCode ? 'primary' : 'text'}
          icon={<CodeOutlined />}
          onClick={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, 'code')}
        />
      </Tooltip>

      <Divider orientation="vertical" style={{ margin: '0 2px', height: 16 }} />

      <Tooltip title="Heading 1">
        <Button size="small" type="text" onClick={() => applyHeading('h1')}>
          <strong>H1</strong>
        </Button>
      </Tooltip>

      <Tooltip title="Heading 2">
        <Button size="small" type="text" onClick={() => applyHeading('h2')}>
          <strong>H2</strong>
        </Button>
      </Tooltip>

      <Tooltip title="Quote">
        <Button size="small" type="text" onClick={applyQuote}>
          <em>“”</em>
        </Button>
      </Tooltip>
    </div>
  );
};
