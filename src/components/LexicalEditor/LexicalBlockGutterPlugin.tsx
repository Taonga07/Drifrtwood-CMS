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
}

export const LexicalBlockGutterPlugin: React.FC<LexicalBlockGutterPluginProps> = ({
  containerRef,
  onOpenShortcodeModal
}) => {
  const [editor] = useLexicalComposerContext();
  const { isDark } = useUserSettings();
  const [targetNodeKey, setTargetNodeKey] = useState<string | null>(null);
  const [targetElement, setTargetElement] = useState<HTMLElement | null>(null);
  const [gutterTop, setGutterTop] = useState<number | null>(null);
  const [dropLineTop, setDropLineTop] = useState<number | null>(null);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isDragMenuOpen, setIsDragMenuOpen] = useState(false);
  const gutterRef = useRef<HTMLDivElement>(null);
  const dropTargetRef = useRef<{ key: string; pos: 'before' | 'after' } | null>(null);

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

  // Position gutter when target element changes
  const updateGutterPosition = useCallback(
    (element: HTMLElement) => {
      if (!containerRef.current) return;
      const containerRect = containerRef.current.getBoundingClientRect();
      const elemRect = element.getBoundingClientRect();
      const top = elemRect.top - containerRect.top + 2;
      setGutterTop(top);
      setTargetElement(element);
    },
    [containerRef]
  );

  // Track hover on top-level block elements
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const handleMouseMove = (e: MouseEvent) => {
      if (isMenuOpen || isDragMenuOpen) return;
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (gutterRef.current && gutterRef.current.contains(target)) return;

      const contentEditable = container.querySelector('[contenteditable="true"]');
      if (!contentEditable) return;

      let current: HTMLElement | null = target;
      let topLevelBlock: HTMLElement | null = null;
      while (current && current !== contentEditable) {
        if (current.parentElement === contentEditable) {
          topLevelBlock = current;
          break;
        }
        current = current.parentElement;
      }

      if (topLevelBlock && topLevelBlock !== targetElement) {
        editor.getEditorState().read(() => {
          const root = $getRoot();
          for (const child of root.getChildren()) {
            const key = child.getKey();
            const dom = editor.getElementByKey(key);
            if (dom === topLevelBlock) {
              setTargetNodeKey(key);
              updateGutterPosition(topLevelBlock);
              break;
            }
          }
        });
      }
    };

    container.addEventListener('mousemove', handleMouseMove);
    return () => container.removeEventListener('mousemove', handleMouseMove);
  }, [editor, targetElement, isMenuOpen, isDragMenuOpen, updateGutterPosition, containerRef]);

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

  // Insert a block below the current target node
  const insertBlockBelow = (type: string) => {
    editor.update(() => {
      const root = $getRoot();
      const targetNode = targetNodeKey ? $getNodeByKey(targetNodeKey) : null;

      let newNode: LexicalNode;
      if (type === 'h1') newNode = $createHeadingNode('h1');
      else if (type === 'h2') newNode = $createHeadingNode('h2');
      else if (type === 'h3') newNode = $createHeadingNode('h3');
      else if (type === 'quote') newNode = $createQuoteNode();
      else newNode = $createParagraphNode();

      if (targetNode) {
        targetNode.insertAfter(newNode);
      } else {
        root.append(newNode);
      }
      (newNode as any).select?.();
    });
    setIsMenuOpen(false);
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
      onClick: () => insertBlockBelow('paragraph')
    },
    {
      key: 'h2',
      icon: <FontSizeOutlined className="font-semibold" />,
      label: 'Heading 2',
      onClick: () => insertBlockBelow('h2')
    },
    {
      key: 'h3',
      icon: <FontSizeOutlined />,
      label: 'Heading 3',
      onClick: () => insertBlockBelow('h3')
    },
    { type: 'divider' },
    {
      key: 'bullet',
      icon: <UnorderedListOutlined />,
      label: 'Bullet List',
      onClick: () => {
        insertBlockBelow('paragraph');
        editor.dispatchCommand(INSERT_UNORDERED_LIST_COMMAND, undefined);
      }
    },
    {
      key: 'number',
      icon: <OrderedListOutlined />,
      label: 'Numbered List',
      onClick: () => {
        insertBlockBelow('paragraph');
        editor.dispatchCommand(INSERT_ORDERED_LIST_COMMAND, undefined);
      }
    },
    {
      key: 'quote',
      icon: <CommentOutlined />,
      label: 'Quote',
      onClick: () => insertBlockBelow('quote')
    },
    { type: 'divider' },
    {
      key: 'shortcode',
      icon: <AppstoreAddOutlined className="text-blue-500" />,
      label: 'Shortcode…',
      onClick: () => {
        setIsMenuOpen(false);
        onOpenShortcodeModal();
      }
    }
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

      {gutterTop !== null && targetNodeKey && (
        <div
          ref={gutterRef}
          style={{
            position: 'absolute',
            top: `${gutterTop}px`,
            left: '8px',
            zIndex: 50
          }}
          className="flex items-center gap-0.5 select-none opacity-65 hover:opacity-100 transition-opacity"
          contentEditable={false}
        >
          <Dropdown
            menu={{ items: plusMenuItems }}
            trigger={['click']}
            open={isMenuOpen}
            onOpenChange={setIsMenuOpen}
            placement="bottomLeft"
          >
            <Tooltip title="Add block below">
              <button
                type="button"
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
            onOpenChange={setIsDragMenuOpen}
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
