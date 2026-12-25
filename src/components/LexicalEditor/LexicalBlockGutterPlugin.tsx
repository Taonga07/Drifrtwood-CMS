import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import {
  $getRoot,
  $getNodeByKey,
  $createParagraphNode,
  $createTextNode,
  LexicalNode
} from 'lexical';
import {
  $createHeadingNode,
  $createQuoteNode,
  $isHeadingNode,
  $isQuoteNode
} from '@lexical/rich-text';
import { $createCodeNode, $isCodeNode } from '@lexical/code';
import {
  INSERT_UNORDERED_LIST_COMMAND,
  INSERT_ORDERED_LIST_COMMAND
} from '@lexical/list';
import { Dropdown, Tooltip, MenuProps } from 'antd';
import {
  PlusOutlined,
  HolderOutlined,
  FontSizeOutlined,
  UnorderedListOutlined,
  OrderedListOutlined,
  CommentOutlined,
  AppstoreAddOutlined,
  CodeOutlined,
  DatabaseOutlined,
  ArrowUpOutlined,
  ArrowDownOutlined,
  CopyOutlined,
  DeleteOutlined
} from '@ant-design/icons';
import { $createHugoShortcodeNode, $isHugoShortcodeNode } from './HugoShortcodeNode';
import { useUserSettings } from '../../context/UserSettingsContext';

export const LEXICAL_BLOCK_DRAG_MIME = 'application/x-driftwood-lexical-block';

interface LexicalBlockGutterPluginProps {
  containerRef: React.RefObject<HTMLDivElement | null>;
  onOpenShortcodeModal: () => void;
  onOpenDataModal?: () => void;
}

export const LexicalBlockGutterPlugin: React.FC<LexicalBlockGutterPluginProps> = ({
  containerRef,
  onOpenShortcodeModal,
  onOpenDataModal
}) => {
  const [editor] = useLexicalComposerContext();
  const { isDark } = useUserSettings();
  const [targetNodeKey, setTargetNodeKey] = useState<string | null>(null);
  const [targetElement, setTargetElement] = useState<HTMLElement | null>(null);
  const [gutterTop, setGutterTop] = useState<number | null>(null);
  const [dropLineTop, setDropLineTop] = useState<number | null>(null);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isDragMenuOpen, setIsDragMenuOpen] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const gutterRef = useRef<HTMLDivElement>(null);
  const dropTargetRef = useRef<{ key: string; pos: 'before' | 'after' } | null>(null);
  const lastPointerYRef = useRef<number | null>(null);

  const findTopLevelBlockAtPoint = useCallback(
    (clientY: number): { key: string; dom: HTMLElement } | null => {
      const container = containerRef.current;
      if (!container) return null;
      let match: { key: string; dom: HTMLElement } | null = null;
      let closest: { key: string; dom: HTMLElement; dist: number } | null = null;

      editor.getEditorState().read(() => {
        const root = $getRoot();
        for (const child of root.getChildren()) {
          const key = child.getKey();
          const dom = editor.getElementByKey(key);
          if (!dom) continue;
          const rect = dom.getBoundingClientRect();
          if (clientY >= rect.top && clientY <= rect.bottom) {
            match = { key, dom };
            break;
          }
          const dist = Math.min(Math.abs(clientY - rect.top), Math.abs(clientY - rect.bottom));
          if (!closest || dist < closest.dist) {
            closest = { key, dom, dist };
          }
        }
      });

      return match || (closest ? { key: (closest as any).key, dom: (closest as any).dom } : null);
    },
    [containerRef, editor]
  );

  // Position gutter centered vertically on single-line blocks and aligned to top on tall blocks
  const updateGutterPosition = useCallback(
    (element: HTMLElement) => {
      if (!containerRef.current) return;
      const containerRect = containerRef.current.getBoundingClientRect();
      const elemRect = element.getBoundingClientRect();
      const offset = elemRect.height <= 36 ? Math.max(0, (elemRect.height - 22) / 2) : 4;
      const top = elemRect.top - containerRect.top + offset;
      setGutterTop(top);
      setTargetElement(element);
    },
    [containerRef]
  );

  // Match only when pointer Y is directly within a top-level block's row (plus small margin between lines)
  const findHoveredBlockByY = useCallback(
    (clientY: number): { key: string; dom: HTMLElement } | null => {
      const container = containerRef.current;
      if (!container) return null;
      let match: { key: string; dom: HTMLElement } | null = null;

      editor.getEditorState().read(() => {
        const root = $getRoot();
        const children = root.getChildren();
        for (const child of children) {
          const key = child.getKey();
          const dom = editor.getElementByKey(key);
          if (!dom) continue;
          const rect = dom.getBoundingClientRect();
          if (clientY >= rect.top - 6 && clientY <= rect.bottom + 6) {
            match = { key, dom };
            break;
          }
        }
      });

      return match;
    },
    [containerRef, editor]
  );

  const hideGutter = useCallback(() => {
    setIsHovered(false);
    setTargetNodeKey(null);
    setTargetElement(null);
    setGutterTop(null);
  }, []);

  // Track hover across every top-level block (including new empty paragraphs) and hide when not hovered
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const handleMouseMove = (e: MouseEvent) => {
      lastPointerYRef.current = e.clientY;
      if (isMenuOpen || isDragMenuOpen) return;
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (gutterRef.current && gutterRef.current.contains(target)) {
        setIsHovered(true);
        return;
      }

      const found = findHoveredBlockByY(e.clientY);
      if (found) {
        setIsHovered(true);
        if (found.key !== targetNodeKey || found.dom !== targetElement) {
          setTargetNodeKey(found.key);
          updateGutterPosition(found.dom);
        }
      } else {
        hideGutter();
      }
    };

    const handleMouseLeave = () => {
      lastPointerYRef.current = null;
      if (isMenuOpen || isDragMenuOpen) return;
      hideGutter();
    };

    container.addEventListener('mousemove', handleMouseMove);
    container.addEventListener('mouseleave', handleMouseLeave);
    return () => {
      container.removeEventListener('mousemove', handleMouseMove);
      container.removeEventListener('mouseleave', handleMouseLeave);
    };
  }, [
    containerRef,
    findHoveredBlockByY,
    hideGutter,
    isDragMenuOpen,
    isMenuOpen,
    targetElement,
    targetNodeKey,
    updateGutterPosition
  ]);

  // Keep gutter aligned after edits/new lines if still hovering
  useEffect(() => {
    let rafId = 0;
    const syncPosition = () => {
      if (!isHovered || isMenuOpen || isDragMenuOpen) return;
      if (lastPointerYRef.current === null) return;
      const found = findHoveredBlockByY(lastPointerYRef.current);
      if (found) {
        setTargetNodeKey(found.key);
        updateGutterPosition(found.dom);
      } else {
        hideGutter();
      }
    };
    const schedule = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(syncPosition);
    };

    const unregister = editor.registerUpdateListener(schedule);
    window.addEventListener('resize', schedule);
    return () => {
      cancelAnimationFrame(rafId);
      unregister();
      window.removeEventListener('resize', schedule);
    };
  }, [editor, findHoveredBlockByY, hideGutter, isDragMenuOpen, isHovered, isMenuOpen, updateGutterPosition]);

  // Real drag-and-drop reordering for all top-level blocks (including shortcodes)
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const handleDragOver = (e: DragEvent) => {
      const types = Array.from(e.dataTransfer?.types || []);
      if (!types.includes(LEXICAL_BLOCK_DRAG_MIME)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';

      const found = findTopLevelBlockAtPoint(e.clientY);
      if (!found) {
        dropTargetRef.current = null;
        setDropLineTop(null);
        return;
      }

      const rect = found.dom.getBoundingClientRect();
      const containerRect = container.getBoundingClientRect();
      const pos: 'before' | 'after' = e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
      dropTargetRef.current = { key: found.key, pos };
      setDropLineTop((pos === 'before' ? rect.top : rect.bottom) - containerRect.top);
    };

    const handleDragLeave = (e: DragEvent) => {
      if (container.contains(e.relatedTarget as Node | null)) return;
      dropTargetRef.current = null;
      setDropLineTop(null);
    };

    const handleDrop = (e: DragEvent) => {
      const draggedKey = e.dataTransfer?.getData(LEXICAL_BLOCK_DRAG_MIME);
      if (!draggedKey) return;
      e.preventDefault();
      e.stopPropagation();

      const dropInfo = dropTargetRef.current;
      dropTargetRef.current = null;
      setDropLineTop(null);

      if (!dropInfo || dropInfo.key === draggedKey) return;

      editor.update(() => {
        const dragged = $getNodeByKey(draggedKey);
        const target = $getNodeByKey(dropInfo.key);
        if (!dragged || !target) return;
        if (dropInfo.pos === 'before') {
          target.insertBefore(dragged);
        } else {
          target.insertAfter(dragged);
        }
      });

      // Reposition gutter next to moved node after DOM updates
      requestAnimationFrame(() => {
        const movedDom = editor.getElementByKey(draggedKey);
        if (movedDom) {
          movedDom.style.opacity = '1';
          setTargetNodeKey(draggedKey);
          updateGutterPosition(movedDom);
        }
      });
    };

    container.addEventListener('dragover', handleDragOver);
    container.addEventListener('dragleave', handleDragLeave);
    container.addEventListener('drop', handleDrop);

    return () => {
      container.removeEventListener('dragover', handleDragOver);
      container.removeEventListener('dragleave', handleDragLeave);
      container.removeEventListener('drop', handleDrop);
    };
  }, [containerRef, editor, findTopLevelBlockAtPoint, updateGutterPosition]);

  // Insert a block relative to the hovered block (replaces empty paragraph when picking a block type)
  const insertBlockRelative = (type: string) => {
    editor.update(() => {
      const root = $getRoot();
      const targetNode = targetNodeKey ? $getNodeByKey(targetNodeKey) : null;

      let newNode: LexicalNode;
      if (type === 'h1') newNode = $createHeadingNode('h1');
      else if (type === 'h2') newNode = $createHeadingNode('h2');
      else if (type === 'h3') newNode = $createHeadingNode('h3');
      else if (type === 'quote') newNode = $createQuoteNode();
      else if (type === 'code') newNode = $createCodeNode();
      else newNode = $createParagraphNode();

      if (targetNode) {
        const isEmptyPara =
          targetNode.getType() === 'paragraph' && targetNode.getTextContent().trim().length === 0;
        if (isEmptyPara && type !== 'paragraph') {
          targetNode.replace(newNode);
        } else {
          targetNode.insertAfter(newNode);
        }
      } else {
        root.append(newNode);
      }
      (newNode as any).select?.();
    });
    setIsMenuOpen(false);
  };

  const selectTargetForInsert = () => {
    if (!targetNodeKey) return;
    editor.update(() => {
      const target = $getNodeByKey(targetNodeKey);
      (target as any)?.select?.();
    });
  };

  const handleMoveUp = () => {
    if (!targetNodeKey) return;
    editor.update(() => {
      const node = $getNodeByKey(targetNodeKey);
      if (!node) return;
      const prev = node.getPreviousSibling();
      if (prev) prev.insertBefore(node);
    });
    requestAnimationFrame(() => {
      const dom = editor.getElementByKey(targetNodeKey);
      if (dom) updateGutterPosition(dom);
    });
    setIsDragMenuOpen(false);
  };

  const handleMoveDown = () => {
    if (!targetNodeKey) return;
    editor.update(() => {
      const node = $getNodeByKey(targetNodeKey);
      if (!node) return;
      const next = node.getNextSibling();
      if (next) next.insertAfter(node);
    });
    requestAnimationFrame(() => {
      const dom = editor.getElementByKey(targetNodeKey);
      if (dom) updateGutterPosition(dom);
    });
    setIsDragMenuOpen(false);
  };

  const handleDuplicate = () => {
    editor.update(() => {
      if (!targetNodeKey) return;
      const node = $getNodeByKey(targetNodeKey);
      if (!node) return;

      let clone: LexicalNode;
      if ($isHugoShortcodeNode(node)) {
        clone = $createHugoShortcodeNode(node.getRaw());
      } else if ($isHeadingNode(node)) {
        const h = $createHeadingNode(node.getTag());
        h.append($createTextNode(node.getTextContent()));
        clone = h;
      } else if ($isQuoteNode(node)) {
        const q = $createQuoteNode();
        q.append($createTextNode(node.getTextContent()));
        clone = q;
      } else if ($isCodeNode(node)) {
        const c = $createCodeNode(node.getLanguage());
        c.append($createTextNode(node.getTextContent()));
        clone = c;
      } else {
        const p = $createParagraphNode();
        p.append($createTextNode(node.getTextContent()));
        clone = p;
      }
      node.insertAfter(clone);
    });
    setIsDragMenuOpen(false);
  };

  const handleDelete = () => {
    editor.update(() => {
      if (!targetNodeKey) return;
      const node = $getNodeByKey(targetNodeKey);
      if (!node) return;
      node.remove();
      const root = $getRoot();
      if (root.getChildrenSize() === 0) {
        const p = $createParagraphNode();
        root.append(p);
        p.select();
      }
      setTargetNodeKey(null);
      setGutterTop(null);
    });
    setIsDragMenuOpen(false);
  };

  const plusMenuItems: MenuProps['items'] = [
    {
      key: 'text',
      icon: <FontSizeOutlined />,
      label: 'Paragraph',
      onClick: () => insertBlockRelative('paragraph')
    },
    {
      key: 'h1',
      icon: <FontSizeOutlined className="font-bold" />,
      label: 'Heading 1',
      onClick: () => insertBlockRelative('h1')
    },
    {
      key: 'h2',
      icon: <FontSizeOutlined className="font-semibold" />,
      label: 'Heading 2',
      onClick: () => insertBlockRelative('h2')
    },
    {
      key: 'h3',
      icon: <FontSizeOutlined />,
      label: 'Heading 3',
      onClick: () => insertBlockRelative('h3')
    },
    { type: 'divider' },
    {
      key: 'bullet',
      icon: <UnorderedListOutlined />,
      label: 'Bullet List',
      onClick: () => {
        insertBlockRelative('paragraph');
        editor.dispatchCommand(INSERT_UNORDERED_LIST_COMMAND, undefined);
      }
    },
    {
      key: 'number',
      icon: <OrderedListOutlined />,
      label: 'Numbered List',
      onClick: () => {
        insertBlockRelative('paragraph');
        editor.dispatchCommand(INSERT_ORDERED_LIST_COMMAND, undefined);
      }
    },
    {
      key: 'quote',
      icon: <CommentOutlined />,
      label: 'Quote',
      onClick: () => insertBlockRelative('quote')
    },
    {
      key: 'code',
      icon: <CodeOutlined />,
      label: 'Code Block',
      onClick: () => insertBlockRelative('code')
    },
    { type: 'divider' },
    {
      key: 'shortcode',
      icon: <AppstoreAddOutlined className="text-blue-500" />,
      label: 'Shortcode…',
      onClick: () => {
        selectTargetForInsert();
        setIsMenuOpen(false);
        onOpenShortcodeModal();
      }
    },
    ...(onOpenDataModal
      ? [
          {
            key: 'hugo-data',
            icon: <DatabaseOutlined className="text-emerald-500" />,
            label: 'Hugo Data…',
            onClick: () => {
              selectTargetForInsert();
              setIsMenuOpen(false);
              onOpenDataModal();
            }
          }
        ]
      : [])
  ];

  const dragMenuItems: MenuProps['items'] = [
    {
      key: 'up',
      icon: <ArrowUpOutlined />,
      label: 'Move Up',
      onClick: handleMoveUp
    },
    {
      key: 'down',
      icon: <ArrowDownOutlined />,
      label: 'Move Down',
      onClick: handleMoveDown
    },
    {
      key: 'duplicate',
      icon: <CopyOutlined />,
      label: 'Duplicate',
      onClick: handleDuplicate
    },
    { type: 'divider' },
    {
      key: 'delete',
      icon: <DeleteOutlined />,
      label: 'Delete',
      danger: true,
      onClick: handleDelete
    }
  ];

  const handleDragStart = (e: React.DragEvent) => {
    if (!targetNodeKey) return;
    e.dataTransfer.setData(LEXICAL_BLOCK_DRAG_MIME, targetNodeKey);
    e.dataTransfer.setData('text/plain', targetNodeKey);
    e.dataTransfer.effectAllowed = 'move';
    if (targetElement) targetElement.style.opacity = '0.4';
  };

  const handleDragEnd = () => {
    if (targetElement) targetElement.style.opacity = '1';
    dropTargetRef.current = null;
    setDropLineTop(null);
  };

  return (
    <>
      {dropLineTop !== null && (
        <div
          style={{
            position: 'absolute',
            top: `${dropLineTop}px`,
            left: '44px',
            right: '24px',
            height: '2px',
            backgroundColor: '#3b82f6',
            borderRadius: '1px',
            pointerEvents: 'none',
            zIndex: 60
          }}
        />
      )}

      {gutterTop !== null && targetNodeKey && (isHovered || isMenuOpen || isDragMenuOpen) && (
        <div
          ref={gutterRef}
          style={{
            position: 'absolute',
            top: `${gutterTop}px`,
            left: '8px',
            zIndex: 50
          }}
          className="flex items-center gap-0.5 select-none opacity-80 hover:opacity-100 transition-opacity"
          contentEditable={false}
        >
          <Dropdown
            menu={{ items: plusMenuItems }}
            trigger={['click']}
            open={isMenuOpen}
            onOpenChange={(open) => {
              setIsMenuOpen(open);
              if (!open && lastPointerYRef.current === null) hideGutter();
            }}
            placement="bottomLeft"
          >
            <Tooltip title="Add block">
              <button
                type="button"
                aria-label="Add block"
                className={`w-5 h-5 flex items-center justify-center rounded transition-colors text-xs cursor-pointer border-none ${
                  isDark
                    ? 'text-slate-400 hover:text-slate-100 hover:bg-slate-700 bg-transparent'
                    : 'text-slate-400 hover:text-slate-800 hover:bg-slate-200 bg-transparent'
                }`}
              >
                <PlusOutlined />
              </button>
            </Tooltip>
          </Dropdown>

          <Dropdown
            menu={{ items: dragMenuItems }}
            trigger={['click']}
            open={isDragMenuOpen}
            onOpenChange={(open) => {
              setIsDragMenuOpen(open);
              if (!open && lastPointerYRef.current === null) hideGutter();
            }}
            placement="bottomLeft"
          >
            <Tooltip title="Drag to reorder or click for options">
              <div
                draggable
                onDragStart={handleDragStart}
                onDragEnd={handleDragEnd}
                className={`w-5 h-5 flex items-center justify-center rounded transition-colors text-xs cursor-grab active:cursor-grabbing ${
                  isDark
                    ? 'text-slate-400 hover:text-slate-100 hover:bg-slate-700'
                    : 'text-slate-400 hover:text-slate-800 hover:bg-slate-200'
                }`}
              >
                <HolderOutlined />
              </div>
            </Tooltip>
          </Dropdown>
        </div>
      )}
    </>
  );
};
