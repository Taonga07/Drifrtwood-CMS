import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  $createParagraphNode, $createTextNode, $getNearestNodeFromDOMNode, $getNodeByKey,
  $getRoot, $getSelection, $isRangeSelection, $isTextNode, COMMAND_PRIORITY_HIGH,
  FORMAT_TEXT_COMMAND, KEY_ARROW_DOWN_COMMAND, KEY_ARROW_UP_COMMAND, KEY_ENTER_COMMAND,
  KEY_ESCAPE_COMMAND, KEY_TAB_COMMAND, ElementNode, LexicalNode, NodeKey
} from 'lexical';
import { LexicalComposer } from '@lexical/react/LexicalComposer';
import { RichTextPlugin } from '@lexical/react/LexicalRichTextPlugin';
import { ContentEditable } from '@lexical/react/LexicalContentEditable';
import { HistoryPlugin } from '@lexical/react/LexicalHistoryPlugin';
import { OnChangePlugin } from '@lexical/react/LexicalOnChangePlugin';
import { LexicalErrorBoundary } from '@lexical/react/LexicalErrorBoundary';
import { ListPlugin } from '@lexical/react/LexicalListPlugin';
import { CheckListPlugin } from '@lexical/react/LexicalCheckListPlugin';
import { LinkPlugin } from '@lexical/react/LexicalLinkPlugin';
import { HorizontalRulePlugin } from '@lexical/react/LexicalHorizontalRulePlugin';
import { $createHorizontalRuleNode, $isHorizontalRuleNode, HorizontalRuleNode, INSERT_HORIZONTAL_RULE_COMMAND } from '@lexical/react/LexicalHorizontalRuleNode';
import { MarkdownShortcutPlugin } from '@lexical/react/LexicalMarkdownShortcutPlugin';
import { TabIndentationPlugin } from '@lexical/react/LexicalTabIndentationPlugin';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { $createHeadingNode, $createQuoteNode, HeadingNode, QuoteNode } from '@lexical/rich-text';
import { INSERT_CHECK_LIST_COMMAND, INSERT_ORDERED_LIST_COMMAND, INSERT_UNORDERED_LIST_COMMAND, ListItemNode, ListNode } from '@lexical/list';
import { $createCodeNode, CodeNode } from '@lexical/code';
import { $isLinkNode, LinkNode, TOGGLE_LINK_COMMAND } from '@lexical/link';
import { $getSelectionStyleValueForProperty, $patchStyleText, $setBlocksType } from '@lexical/selection';
import { $convertFromMarkdownString, $convertToMarkdownString, CHECK_LIST, ElementTransformer, TextMatchTransformer, TRANSFORMERS } from '@lexical/markdown';
import { Alert, App, Button, Dropdown, Flex, Input, Modal, Popconfirm, Popover, Segmented, Select, Space, Typography } from 'antd';
import type { MenuProps } from 'antd';
import {
  AppstoreAddOutlined, ArrowDownOutlined, ArrowLeftOutlined, ArrowUpOutlined,
  BgColorsOutlined, BoldOutlined, CheckOutlined, CheckSquareOutlined, CodeOutlined,
  CopyOutlined, DatabaseOutlined, DeleteOutlined, DiffOutlined, DownOutlined,
  DownloadOutlined, FileTextOutlined, FolderOpenOutlined, FontColorsOutlined,
  HolderOutlined, InfoCircleOutlined, ItalicOutlined, LinkOutlined, MinusOutlined,
  OrderedListOutlined, PictureOutlined, PlayCircleFilled, PlusOutlined,
  ProfileOutlined, QuestionCircleOutlined, RollbackOutlined, SettingOutlined,
  StrikethroughOutlined, UnderlineOutlined, UnorderedListOutlined, UploadOutlined, WarningOutlined
} from '@ant-design/icons';
import {
  BlockIconId, BlockInstance, FrontmatterMap, HugoDataFile, HugoFile,
  HugoFrontmatter, HugoLayoutFile, HugoMediaItem, LocalChangeItem,
  SiteSchemaBundle, UserSettings, ValidationIssue
} from './types';
import {
  blockSchemaRegistry, createDefaultBlockInstance, generateBlockId, getBlockSchema,
  isInlineDataShortcode, listAllDataKeys, parseDocumentSegments, parseHugoDocument,
  serializeHugoDocument, validateBlockInstance, validateFrontmatterValues
} from './hugo';
import {
  $createHugoBlockNode, $isHugoBlockNode, BlockConfigModal, EditorContext,
  FrontmatterPanel, HugoBlockNode, HugoDataRefNode, resolveSiteMediaUrl, useEditorContext
} from './blocks';

const { Text } = Typography;
const { TextArea } = Input;

/* ==================== MARKDOWN IMPORT / EXPORT ==================== */

const INLINE_DATA_TOKEN_RE = /(\{\{[<%]\s*(?:data|param)\s+[^}>%]+[>%]\}\})/g;
const TEXT_COLORS = [
  { label: 'Default', value: '' }, { label: 'Slate', value: '#475569' },
  { label: 'Indigo', value: '#4f46e5' }, { label: 'Blue', value: '#2563eb' },
  { label: 'Emerald', value: '#059669' }, { label: 'Amber', value: '#b45309' },
  { label: 'Crimson', value: '#dc2626' }, { label: 'Purple', value: '#7c3aed' }
];
const HIGHLIGHT_COLORS = [
  { label: 'None', value: '' }, { label: 'Yellow', value: '#fef08a' },
  { label: 'Mint', value: '#bbf7d0' }, { label: 'Sky', value: '#bae6fd' },
  { label: 'Lavender', value: '#e9d5ff' }, { label: 'Rose', value: '#fecdd3' },
  { label: 'Peach', value: '#fed7aa' }
];

const DATA_REF_TRANSFORMER: TextMatchTransformer = {
  dependencies: [HugoDataRefNode],
  export: (node) => (node instanceof HugoDataRefNode ? node.getRaw() : null),
  regExp: /\{\{[<%]\s*(?:data|param)\s+[^}>%]+[>%]\}\}$/,
  replace: () => undefined,
  trigger: '}}',
  type: 'text-match'
};

const HR_TRANSFORMER: ElementTransformer = {
  dependencies: [HorizontalRuleNode],
  export: (node) => ($isHorizontalRuleNode(node) ? '---' : null),
  regExp: /^(---|\*\*\*|___)\s?$/,
  replace: (parentNode, _1, _2, isImport) => {
    const line = $createHorizontalRuleNode();
    if (isImport || parentNode.getNextSibling() != null) parentNode.replace(line);
    else parentNode.insertBefore(line);
    line.selectNext();
  },
  type: 'element'
};

const ALL_TRANSFORMERS = [HR_TRANSFORMER, CHECK_LIST, DATA_REF_TRANSFORMER, ...TRANSFORMERS];

function replaceInlineDataTokens(root: ReturnType<typeof $getRoot>): void {
  for (const tn of root.getAllTextNodes()) {
    if (tn.getParent()?.getType() === 'code') continue;
    const text = tn.getTextContent();
    if (!INLINE_DATA_TOKEN_RE.test(text)) continue;
    INLINE_DATA_TOKEN_RE.lastIndex = 0;
    const parts = text.split(INLINE_DATA_TOKEN_RE).filter((p) => p !== '');
    let cursor: LexicalNode = tn;
    for (const part of parts) {
      const next = isInlineDataShortcode(part) ? new HugoDataRefNode(part) : $createTextNode(part);
      cursor.insertAfter(next);
      cursor = next;
    }
    tn.remove();
  }
}

function importMarkdownIntoEditor(markdown: string): void {
  const root = $getRoot();
  const collected: LexicalNode[] = [];
  const segments = parseDocumentSegments(markdown || '');

  for (const seg of segments) {
    if (seg.kind === 'block') {
      collected.push($createHugoBlockNode(seg.block));
      continue;
    }
    if (!seg.content.trim()) continue;
    try {
      $convertFromMarkdownString(seg.content, ALL_TRANSFORMERS, undefined, false);
      replaceInlineDataTokens(root);
      const children = root.getChildren();
      children.forEach((child) => child.remove());
      collected.push(...children);
    } catch {
      // Fallback: never leave a page blank if a Markdown segment fails to parse
      for (const line of seg.content.split(/\r?\n/)) {
        const p = $createParagraphNode();
        if (line) p.append($createTextNode(line));
        collected.push(p);
      }
    }
  }

  root.clear();
  if (collected.length === 0) root.append($createParagraphNode());
  else root.append(...collected);
}

function collectEditorBlocks(): readonly BlockInstance[] {
  const blocks: BlockInstance[] = [];
  for (const child of $getRoot().getChildren()) {
    if ($isHugoBlockNode(child)) blocks.push(child.getBlock());
  }
  return blocks;
}

const exportEditorMarkdown = () => $convertToMarkdownString(ALL_TRANSFORMERS).replace(/\n{3,}/g, '\n\n') + '\n';

function renderSchemaIcon(icon: BlockIconId): React.ReactNode {
  if (icon === 'tabs') return <ProfileOutlined />;
  if (icon === 'slides' || icon === 'figure') return <PictureOutlined />;
  if (icon === 'quiz') return <QuestionCircleOutlined />;
  if (icon === 'video') return <PlayCircleFilled />;
  if (icon === 'callout') return <InfoCircleOutlined />;
  if (icon === 'code') return <CodeOutlined />;
  return <AppstoreAddOutlined />;
}

/* ==================== FLOATING SELECTION TOOLBAR PLUGIN ==================== */

function FloatingSelectionToolbarPlugin() {
  const [editor] = useLexicalComposerContext();
  const [coords, setCoords] = useState<{ left: number; top: number } | null>(null);
  const [formats, setFormats] = useState({ bold: false, italic: false, underline: false, strike: false, code: false, link: false, color: '', bgColor: '' });
  const [linkMode, setLinkMode] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [colorOpen, setColorOpen] = useState(false);
  const [bgOpen, setBgOpen] = useState(false);
  const barRef = useRef<HTMLDivElement>(null);
  const keepOpen = linkMode || colorOpen || bgOpen;

  const updateToolbar = useCallback(() => {
    editor.read(() => {
      const sel = $getSelection();
      if (!$isRangeSelection(sel) || sel.isCollapsed() || sel.getTextContent().trim() === '') { if (!keepOpen) setCoords(null); return; }
      const domSel = window.getSelection();
      if (!domSel || domSel.rangeCount === 0) { if (!keepOpen) setCoords(null); return; }
      const rect = domSel.getRangeAt(0).getBoundingClientRect();
      if (!rect || (rect.width === 0 && rect.height === 0)) { if (!keepOpen) setCoords(null); return; }
      const anchor = sel.anchor.getNode();
      setFormats({
        bold: sel.hasFormat('bold'), italic: sel.hasFormat('italic'), underline: sel.hasFormat('underline'),
        strike: sel.hasFormat('strikethrough'), code: sel.hasFormat('code'),
        link: $isLinkNode(anchor.getParent()) || $isLinkNode(anchor),
        color: $getSelectionStyleValueForProperty(sel, 'color', ''),
        bgColor: $getSelectionStyleValueForProperty(sel, 'background-color', '')
      });
      setCoords({ left: Math.min(window.innerWidth - 230, Math.max(230, rect.left + rect.width / 2)), top: Math.max(68, rect.top - 8) });
    });
  }, [editor, keepOpen]);

  useEffect(() => {
    const unreg = editor.registerUpdateListener(() => updateToolbar());
    document.addEventListener('selectionchange', updateToolbar);
    window.addEventListener('scroll', updateToolbar, true);
    return () => { unreg(); document.removeEventListener('selectionchange', updateToolbar); window.removeEventListener('scroll', updateToolbar, true); };
  }, [editor, updateToolbar]);

  useEffect(() => {
    if (!linkMode) return;
    const onOutside = (e: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) { setLinkMode(false); setLinkUrl(''); setCoords(null); }
    };
    window.addEventListener('mousedown', onOutside);
    return () => window.removeEventListener('mousedown', onOutside);
  }, [linkMode]);

  if (!coords) return null;
  const keepSel = (e: React.MouseEvent) => e.preventDefault();

  const setBlockType = (kind: 'p' | 'h1' | 'h2' | 'h3' | 'quote' | 'code' | 'ul' | 'ol' | 'todo') => {
    if (kind === 'ul') { editor.dispatchCommand(INSERT_UNORDERED_LIST_COMMAND, undefined); return; }
    if (kind === 'ol') { editor.dispatchCommand(INSERT_ORDERED_LIST_COMMAND, undefined); return; }
    if (kind === 'todo') { editor.dispatchCommand(INSERT_CHECK_LIST_COMMAND, undefined); return; }
    editor.update(() => {
      const sel = $getSelection();
      if (!$isRangeSelection(sel)) return;
      if (kind === 'p') $setBlocksType(sel, () => $createParagraphNode());
      else if (kind === 'quote') $setBlocksType(sel, () => $createQuoteNode());
      else if (kind === 'code') $setBlocksType(sel, () => $createCodeNode());
      else $setBlocksType(sel, () => $createHeadingNode(kind));
    });
  };

  const applyStyle = (prop: 'color' | 'background-color', value: string) => {
    editor.update(() => { const sel = $getSelection(); if ($isRangeSelection(sel)) $patchStyleText(sel, { [prop]: value || null }); });
    if (prop === 'color') setColorOpen(false); else setBgOpen(false);
  };

  const applyLink = () => {
    editor.dispatchCommand(TOGGLE_LINK_COMMAND, linkUrl.trim() || null);
    setLinkMode(false); setLinkUrl('');
  };

  return createPortal(
    <div ref={barRef} className="dw-bubble-toolbar" style={{ left: coords.left, top: coords.top }} onMouseDown={(e) => { if (!linkMode) e.preventDefault(); }}>
      {linkMode ? (
        <Flex align="center" gap={4} style={{ padding: '0 2px' }}>
          <Input autoFocus size="small" style={{ width: 220 }} placeholder="https://example.com or /page" value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)} onKeyDown={(e) => {
            if (e.key === 'Enter') { e.preventDefault(); applyLink(); }
            else if (e.key === 'Escape') { setLinkMode(false); setLinkUrl(''); }
          }} />
          <Button size="small" type="primary" icon={<CheckOutlined />} onClick={applyLink} />
        </Flex>
      ) : (
        <>
          <Dropdown trigger={['click']} menu={{ items: [
            { key: 'p', label: 'Text', onClick: () => setBlockType('p') },
            { key: 'h1', label: 'Heading 1', onClick: () => setBlockType('h1') },
            { key: 'h2', label: 'Heading 2', onClick: () => setBlockType('h2') },
            { key: 'h3', label: 'Heading 3', onClick: () => setBlockType('h3') },
            { type: 'divider' },
            { key: 'ul', label: 'Bulleted list', onClick: () => setBlockType('ul') },
            { key: 'ol', label: 'Numbered list', onClick: () => setBlockType('ol') },
            { key: 'todo', label: 'To-do list', onClick: () => setBlockType('todo') },
            { type: 'divider' },
            { key: 'quote', label: 'Quote', onClick: () => setBlockType('quote') },
            { key: 'code', label: 'Code block', onClick: () => setBlockType('code') }
          ] }}>
            <button type="button" className="dw-bubble-btn" onMouseDown={keepSel} style={{ gap: 4 }}>Turn into <DownOutlined style={{ fontSize: 9 }} /></button>
          </Dropdown>
          <span className="dw-bubble-sep" />
          <button type="button" className={`dw-bubble-btn ${formats.bold ? 'is-active' : ''}`} title="Bold" onMouseDown={keepSel} onClick={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, 'bold')}><BoldOutlined /></button>
          <button type="button" className={`dw-bubble-btn ${formats.italic ? 'is-active' : ''}`} title="Italic" onMouseDown={keepSel} onClick={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, 'italic')}><ItalicOutlined /></button>
          <button type="button" className={`dw-bubble-btn ${formats.underline ? 'is-active' : ''}`} title="Underline" onMouseDown={keepSel} onClick={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, 'underline')}><UnderlineOutlined /></button>
          <button type="button" className={`dw-bubble-btn ${formats.strike ? 'is-active' : ''}`} title="Strikethrough" onMouseDown={keepSel} onClick={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, 'strikethrough')}><StrikethroughOutlined /></button>
          <button type="button" className={`dw-bubble-btn ${formats.code ? 'is-active' : ''}`} title="Inline code" onMouseDown={keepSel} onClick={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, 'code')}><CodeOutlined /></button>
          <button type="button" className={`dw-bubble-btn ${formats.link ? 'is-active' : ''}`} title="Link" onMouseDown={keepSel} onClick={() => { if (formats.link) editor.dispatchCommand(TOGGLE_LINK_COMMAND, null); else setLinkMode(true); }}><LinkOutlined /></button>
          <span className="dw-bubble-sep" />
          <Popover trigger="click" open={colorOpen} onOpenChange={setColorOpen} placement="bottom" content={
            <div style={{ padding: 6, width: 176 }}>
              <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 6 }}>Text color</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
                {TEXT_COLORS.map((c) => (
                  <button key={c.label} type="button" title={c.label} onMouseDown={keepSel} onClick={() => applyStyle('color', c.value)}
                    style={{ height: 28, borderRadius: 6, border: formats.color === c.value ? '2px solid var(--accent)' : '1px solid var(--border-strong)', background: 'var(--bg-surface)', color: c.value || 'var(--text-primary)', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>A</button>
                ))}
              </div>
            </div>
          }>
            <button type="button" className="dw-bubble-btn" title="Text color" onMouseDown={keepSel} style={{ color: formats.color || undefined }}><FontColorsOutlined /></button>
          </Popover>
          <Popover trigger="click" open={bgOpen} onOpenChange={setBgOpen} placement="bottom" content={
            <div style={{ padding: 6, width: 176 }}>
              <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 6 }}>Highlight</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
                {HIGHLIGHT_COLORS.map((c) => (
                  <button key={c.label} type="button" title={c.label} onMouseDown={keepSel} onClick={() => applyStyle('background-color', c.value)}
                    style={{ height: 28, borderRadius: 6, border: formats.bgColor === c.value ? '2px solid var(--accent)' : '1px solid var(--border-strong)', background: c.value || 'var(--bg-surface)', color: '#0f172a', fontSize: 11, cursor: 'pointer' }}>{c.value ? '' : '×'}</button>
                ))}
              </div>
            </div>
          }>
            <button type="button" className="dw-bubble-btn" title="Highlight color" onMouseDown={keepSel}><BgColorsOutlined /></button>
          </Popover>
        </>
      )}
    </div>,
    document.body
  );
}

/* ==================== SLASH COMMAND MENU PLUGIN ==================== */

interface SlashItem {
  readonly id: string;
  readonly group: 'Basic blocks' | 'Interactive & Containers' | 'Shortcodes' | 'Data references';
  readonly label: string;
  readonly description: string;
  readonly keywords: string;
  readonly icon: React.ReactNode;
  readonly action: () => void;
}

function SlashCommandPlugin(props: {
  dataFiles: readonly HugoDataFile[];
  layoutFiles: readonly HugoLayoutFile[];
  configRaw: string;
  configPath: string;
  siteSchema: SiteSchemaBundle;
  externalTrigger?: { key: NodeKey; rect: { left: number; top: number } } | null;
  onClearExternalTrigger?: () => void;
}) {
  const [editor] = useLexicalComposerContext();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const [pos, setPos] = useState({ left: 0, top: 0 });
  const [regVer, setRegVer] = useState(0);
  const triggerRef = useRef<{ mode: 'slash' | 'gutter'; nodeKey?: NodeKey }>({ mode: 'slash' });
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => blockSchemaRegistry.subscribe(() => setRegVer((v) => v + 1)), []);
  const registeredSchemas = useMemo(() => blockSchemaRegistry.listAll(), [regVer]); // eslint-disable-line react-hooks/exhaustive-deps
  const dataKeys = useMemo(() => listAllDataKeys([...props.dataFiles], props.configRaw, props.configPath), [props.dataFiles, props.configRaw, props.configPath]);

  const extraShortcodes = useMemo(() => {
    const known = new Set(registeredSchemas.map((s) => s.shortcodeName.toLowerCase()));
    const names = new Set<string>();
    for (const k of Object.keys(props.siteSchema.shortcodeSchemas || {})) if (!known.has(k.toLowerCase())) names.add(k);
    for (const lf of props.layoutFiles) if (lf.kind === 'shortcode' && !known.has(lf.name.toLowerCase())) names.add(lf.name);
    return Array.from(names).sort();
  }, [registeredSchemas, props.siteSchema.shortcodeSchemas, props.layoutFiles]);

  const closeMenu = useCallback(() => {
    setOpen(false); setQuery(''); setActiveIdx(0); props.onClearExternalTrigger?.();
  }, [props.onClearExternalTrigger]);

  useEffect(() => {
    if (!props.externalTrigger) return;
    triggerRef.current = { mode: 'gutter', nodeKey: props.externalTrigger.key };
    setPos({ left: Math.min(window.innerWidth - 320, Math.max(16, props.externalTrigger.rect.left)), top: Math.min(window.innerHeight - 360, props.externalTrigger.rect.top + 28) });
    setQuery(''); setActiveIdx(0); setOpen(true);
  }, [props.externalTrigger]);

  const runAction = useCallback((fn: () => void, mode: 'replace' | 'insertBlock') => {
    editor.update(() => {
      if (triggerRef.current.mode === 'slash') {
        const sel = $getSelection();
        if ($isRangeSelection(sel) && sel.isCollapsed()) {
          const anchor = sel.anchor.getNode();
          if ($isTextNode(anchor)) {
            const match = anchor.getTextContent().slice(0, sel.anchor.offset).match(/(?:^|\s)\/([a-zA-Z0-9_.-]*)$/);
            if (match) anchor.spliceText(sel.anchor.offset - match[1].length - 1, match[1].length + 1, '', true);
          }
        }
      } else if (triggerRef.current.nodeKey && mode === 'replace') {
        const target = $getNodeByKey(triggerRef.current.nodeKey);
        if (target) { const p = $createParagraphNode(); target.insertAfter(p); p.selectStart(); }
      }
      fn();
    });
    closeMenu();
  }, [editor, closeMenu]);

  const insertBlockNode = useCallback((createNode: () => LexicalNode) => {
    const node = createNode();
    if (triggerRef.current.mode === 'gutter' && triggerRef.current.nodeKey) {
      const target = $getNodeByKey(triggerRef.current.nodeKey);
      if (target) target.insertAfter(node); else $getRoot().append(node);
    } else {
      const sel = $getSelection();
      const top = $isRangeSelection(sel) ? sel.anchor.getNode().getTopLevelElement() : null;
      if (top && top.getTextContent().trim() === '') top.replace(node);
      else if (top) top.insertAfter(node);
      else $getRoot().append(node);
    }
    const after = $createParagraphNode();
    node.insertAfter(after);
    after.selectStart();
  }, []);

  const allItems = useMemo<readonly SlashItem[]>(() => {
    const blockTurn = (id: string, label: string, description: string, keywords: string, icon: React.ReactNode, make: () => ElementNode): SlashItem => ({
      id, group: 'Basic blocks', label, description, keywords, icon,
      action: () => runAction(() => { const sel = $getSelection(); if ($isRangeSelection(sel)) $setBlocksType(sel, make); }, 'replace')
    });
    const basic: SlashItem[] = [
      blockTurn('text', 'Text', 'Plain body paragraph', 'text paragraph p normal', <span style={{ fontWeight: 600 }}>T</span>, $createParagraphNode),
      blockTurn('h1', 'Heading 1', 'Big section heading', 'h1 heading title large', <span style={{ fontWeight: 700, fontSize: 12 }}>H1</span>, () => $createHeadingNode('h1')),
      blockTurn('h2', 'Heading 2', 'Medium section heading', 'h2 heading subtitle', <span style={{ fontWeight: 700, fontSize: 12 }}>H2</span>, () => $createHeadingNode('h2')),
      blockTurn('h3', 'Heading 3', 'Small section heading', 'h3 heading small', <span style={{ fontWeight: 700, fontSize: 12 }}>H3</span>, () => $createHeadingNode('h3')),
      { id: 'bullet', group: 'Basic blocks', label: 'Bulleted list', description: 'Simple bullet list', keywords: 'ul bullet list', icon: <UnorderedListOutlined />, action: () => runAction(() => editor.dispatchCommand(INSERT_UNORDERED_LIST_COMMAND, undefined), 'replace') },
      { id: 'numbered', group: 'Basic blocks', label: 'Numbered list', description: 'Ordered step list', keywords: 'ol numbered list', icon: <OrderedListOutlined />, action: () => runAction(() => editor.dispatchCommand(INSERT_ORDERED_LIST_COMMAND, undefined), 'replace') },
      { id: 'todo', group: 'Basic blocks', label: 'To-do list', description: 'Track tasks with checkboxes', keywords: 'todo task check', icon: <CheckSquareOutlined />, action: () => runAction(() => editor.dispatchCommand(INSERT_CHECK_LIST_COMMAND, undefined), 'replace') },
      blockTurn('quote', 'Quote', 'Capture a pull quote', 'quote blockquote', <span style={{ fontFamily: 'Georgia, serif', fontSize: 16 }}>“</span>, $createQuoteNode),
      blockTurn('code', 'Code block', 'Formatted source snippet', 'code pre snippet', <CodeOutlined />, $createCodeNode),
      { id: 'divider', group: 'Basic blocks', label: 'Divider', description: 'Horizontal rule separator', keywords: 'hr divider line', icon: <MinusOutlined />, action: () => runAction(() => editor.dispatchCommand(INSERT_HORIZONTAL_RULE_COMMAND, undefined), 'insertBlock') }
    ];
    const containers: SlashItem[] = registeredSchemas.filter((s) => s.category === 'Interactive' || s.category === 'Custom').map((schema) => ({
      id: `schema:${schema.type}`, group: 'Interactive & Containers', label: schema.label, description: schema.description,
      keywords: `${schema.type} ${schema.shortcodeName} ${schema.label} ${schema.bodyFormat.kind}`, icon: renderSchemaIcon(schema.icon),
      action: () => runAction(() => insertBlockNode(() => $createHugoBlockNode(createDefaultBlockInstance(schema.type))), 'insertBlock')
    }));
    const shortcodes: SlashItem[] = [
      ...registeredSchemas.filter((s) => s.category === 'Content' || s.category === 'Media').map((schema) => ({
        id: `schema:${schema.type}`, group: 'Shortcodes' as const, label: schema.label, description: schema.description,
        keywords: `${schema.type} ${schema.shortcodeName} ${schema.label} shortcode`, icon: renderSchemaIcon(schema.icon),
        action: () => runAction(() => insertBlockNode(() => $createHugoBlockNode(createDefaultBlockInstance(schema.type))), 'insertBlock')
      })),
      ...extraShortcodes.map((name) => {
        const scSchema = props.siteSchema.shortcodeSchemas?.[name] || props.layoutFiles.find((l) => l.name === name)?.schema;
        return {
          id: `sc:${name}`, group: 'Shortcodes' as const, label: scSchema?.label || name, description: scSchema?.description || `Insert {{< ${name} >}} shortcode`,
          keywords: `shortcode ${name} ${scSchema?.label || ''}`, icon: <CodeOutlined />,
          action: () => runAction(() => insertBlockNode(() => $createHugoBlockNode(createDefaultBlockInstance(name))), 'insertBlock')
        };
      })
    ];
    const dataRefs: SlashItem[] = dataKeys.slice(0, 14).map((dk) => ({
      id: `data:${dk.key}`, group: 'Data references', label: dk.key, description: dk.preview.slice(0, 46),
      keywords: `data ref ${dk.key} ${dk.preview}`, icon: <DatabaseOutlined />,
      action: () => runAction(() => {
        const node = new HugoDataRefNode(`{{< data "${dk.key}" >}}`);
        if (triggerRef.current.mode === 'gutter' && triggerRef.current.nodeKey) {
          const target = $getNodeByKey(triggerRef.current.nodeKey);
          const p = $createParagraphNode(); p.append(node);
          if (target) target.insertAfter(p); else $getRoot().append(p);
          p.selectEnd();
        } else {
          const sel = $getSelection();
          if ($isRangeSelection(sel)) sel.insertNodes([node]);
        }
      }, 'insertBlock')
    }));
    return [...basic, ...containers, ...shortcodes, ...dataRefs];
  }, [registeredSchemas, extraShortcodes, dataKeys, props.siteSchema.shortcodeSchemas, props.layoutFiles, runAction, insertBlockNode, editor]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? allItems.filter((it) => `${it.label} ${it.description} ${it.keywords}`.toLowerCase().includes(q)) : allItems;
  }, [allItems, query]);

  useEffect(() => { setActiveIdx(0); }, [query]);

  useEffect(() => editor.registerUpdateListener(({ editorState }) => {
    if (triggerRef.current.mode === 'gutter' && open) return;
    editorState.read(() => {
      const sel = $getSelection();
      if (!$isRangeSelection(sel) || !sel.isCollapsed()) { if (triggerRef.current.mode === 'slash' && open) closeMenu(); return; }
      const anchor = sel.anchor.getNode();
      if (!$isTextNode(anchor) || anchor.getParent()?.getType() === 'code') { if (triggerRef.current.mode === 'slash' && open) closeMenu(); return; }
      const match = anchor.getTextContent().slice(0, sel.anchor.offset).match(/(?:^|\s)\/([a-zA-Z0-9_.-]*)$/);
      if (!match) { if (triggerRef.current.mode === 'slash' && open) closeMenu(); return; }
      const domSel = window.getSelection();
      if (domSel && domSel.rangeCount > 0) {
        const rect = domSel.getRangeAt(0).getBoundingClientRect();
        setPos({ left: Math.min(window.innerWidth - 320, Math.max(16, rect.left)), top: rect.bottom + 348 > window.innerHeight ? Math.max(12, rect.top - 348) : rect.bottom + 8 });
      }
      triggerRef.current = { mode: 'slash' }; setQuery(match[1]); setOpen(true);
    }, { editor });
  }), [editor, open, closeMenu]);

  useEffect(() => {
    if (!open) return;
    const unsubs = [
      editor.registerCommand(KEY_ARROW_DOWN_COMMAND, (e) => { e.preventDefault(); setActiveIdx((i) => (filtered.length ? (i + 1) % filtered.length : 0)); return true; }, COMMAND_PRIORITY_HIGH),
      editor.registerCommand(KEY_ARROW_UP_COMMAND, (e) => { e.preventDefault(); setActiveIdx((i) => (filtered.length ? (i - 1 + filtered.length) % filtered.length : 0)); return true; }, COMMAND_PRIORITY_HIGH),
      editor.registerCommand(KEY_ENTER_COMMAND, (e) => { const p = filtered[activeIdx]; if (!p) return false; e?.preventDefault(); p.action(); return true; }, COMMAND_PRIORITY_HIGH),
      editor.registerCommand(KEY_ESCAPE_COMMAND, () => { closeMenu(); return true; }, COMMAND_PRIORITY_HIGH),
      editor.registerCommand(KEY_TAB_COMMAND, (e) => { const p = filtered[activeIdx]; if (!p) return false; e.preventDefault(); p.action(); return true; }, COMMAND_PRIORITY_HIGH)
    ];
    const onOutside = (e: MouseEvent) => { if (menuRef.current && !menuRef.current.contains(e.target as Node)) closeMenu(); };
    window.addEventListener('mousedown', onOutside);
    return () => { unsubs.forEach((u) => u()); window.removeEventListener('mousedown', onOutside); };
  }, [editor, open, filtered, activeIdx, closeMenu]);

  useEffect(() => {
    const el = open ? menuRef.current?.querySelector('.dw-slash-item.is-active') : null;
    if (el instanceof HTMLElement) el.scrollIntoView({ block: 'nearest' });
  }, [open, activeIdx]);

  if (!open) return null;
  const groups: readonly SlashItem['group'][] = ['Basic blocks', 'Interactive & Containers', 'Shortcodes', 'Data references'];
  let runningIdx = -1;

  return createPortal(
    <div ref={menuRef} className="dw-slash-menu" style={{ left: pos.left, top: pos.top }} onMouseDown={(e) => { if (!(e.target instanceof HTMLInputElement)) e.preventDefault(); }}>
      {triggerRef.current.mode === 'gutter' && (
        <div style={{ padding: '4px 6px 6px' }}>
          <Input autoFocus size="small" placeholder="Filter blocks, tabs, quizzes, data…" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setActiveIdx((i) => (filtered.length ? (i + 1) % filtered.length : 0)); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); setActiveIdx((i) => (filtered.length ? (i - 1 + filtered.length) % filtered.length : 0)); }
            else if (e.key === 'Enter' && filtered[activeIdx]) { e.preventDefault(); filtered[activeIdx].action(); }
            else if (e.key === 'Escape') { e.preventDefault(); closeMenu(); }
          }} />
        </div>
      )}
      {filtered.length === 0 ? <div style={{ padding: '14px 12px', fontSize: 12.5, color: 'var(--text-muted)', textAlign: 'center' }}>No matching blocks</div> : groups.map((g) => {
        const items = filtered.filter((it) => it.group === g);
        if (items.length === 0) return null;
        return (
          <div key={g}>
            <div className="dw-slash-group-label">{g}</div>
            {items.map((item) => {
              const idx = ++runningIdx;
              return (
                <button key={item.id} type="button" className={`dw-slash-item ${idx === activeIdx ? 'is-active' : ''}`} onMouseEnter={() => setActiveIdx(idx)} onClick={item.action}>
                  <span className="dw-slash-item-icon">{item.icon}</span>
                  <span style={{ minWidth: 0, flex: 1 }}><div className="dw-slash-item-title">{item.label}</div><div className="dw-slash-item-desc">{item.description}</div></span>
                </button>
              );
            })}
          </div>
        );
      })}
    </div>,
    document.body
  );
}

/* ==================== BLOCK HOVER & DRAG-DROP GUTTER PLUGIN ==================== */

function BlockGutterPlugin({ stageRef, onOpenInsertMenu }: {
  stageRef: React.RefObject<HTMLDivElement | null>;
  onOpenInsertMenu: (key: NodeKey, rect: { left: number; top: number }) => void;
}) {
  const [editor] = useLexicalComposerContext();
  const ctx = useEditorContext();
  const [hovered, setHovered] = useState<{ key: NodeKey; top: number; isCustomBlock: boolean } | null>(null);
  const [dropLine, setDropLine] = useState<{ top: number; targetKey: NodeKey; position: 'before' | 'after' } | null>(null);
  const dragKeyRef = useRef<NodeKey | null>(null);
  const dropLineRef = useRef<{ top: number; targetKey: NodeKey; position: 'before' | 'after' } | null>(null);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    const findTopEl = (target: EventTarget | null) => {
      const rootEl = editor.getRootElement();
      if (!(target instanceof Node) || !rootEl) return null;
      let cur: Node | null = target;
      while (cur && cur.parentNode !== rootEl) cur = cur.parentNode;
      if (!(cur instanceof HTMLElement) || cur.parentNode !== rootEl) return null;
      let key: NodeKey | null = null;
      let isCustomBlock = false;
      editor.read(() => {
        const node = $getNearestNodeFromDOMNode(cur as HTMLElement);
        const top = node?.getTopLevelElement() || node;
        if (top) { key = top.getKey(); isCustomBlock = $isHugoBlockNode(top); }
      });
      return key ? { el: cur, key, isCustomBlock } : null;
    };

    const onMouseMove = (e: MouseEvent) => {
      if (dragKeyRef.current) return;
      const hit = findTopEl(e.target);
      if (!hit) return;
      setHovered({ key: hit.key, top: Math.max(0, hit.el.getBoundingClientRect().top - stage.getBoundingClientRect().top + 4), isCustomBlock: hit.isCustomBlock });
    };
    const onMouseLeave = () => { if (!dragKeyRef.current) setHovered(null); };
    const onDragOver = (e: DragEvent) => {
      const rootEl = editor.getRootElement();
      if (!dragKeyRef.current || !rootEl) return;
      e.preventDefault();
      const children = Array.from(rootEl.children).filter((c): c is HTMLElement => c instanceof HTMLElement);
      let best: { el: HTMLElement; position: 'before' | 'after'; dist: number } | null = null;
      for (const el of children) {
        const r = el.getBoundingClientRect();
        const pos: 'before' | 'after' = e.clientY < r.top + r.height / 2 ? 'before' : 'after';
        const dist = Math.abs(e.clientY - (pos === 'before' ? r.top : r.bottom));
        if (!best || dist < best.dist) best = { el, position: pos, dist };
      }
      if (!best) return;
      let targetKey: NodeKey | null = null;
      editor.read(() => { const n = $getNearestNodeFromDOMNode(best!.el); targetKey = n?.getTopLevelElement()?.getKey() || n?.getKey() || null; });
      if (!targetKey) return;
      const br = best.el.getBoundingClientRect();
      const next = { top: (best.position === 'before' ? br.top : br.bottom) - stage.getBoundingClientRect().top, targetKey, position: best.position };
      dropLineRef.current = next; setDropLine(next);
    };
    const onDrop = (e: DragEvent) => {
      const movingKey = dragKeyRef.current; const target = dropLineRef.current;
      if (!movingKey || !target) return;
      e.preventDefault();
      if (movingKey !== target.targetKey) {
        editor.update(() => {
          const moving = $getNodeByKey(movingKey); const dest = $getNodeByKey(target.targetKey);
          if (!moving || !dest) return;
          if (target.position === 'before') dest.insertBefore(moving); else dest.insertAfter(moving);
        });
      }
      dragKeyRef.current = null; dropLineRef.current = null; setDropLine(null);
    };
    const onDragEnd = () => { dragKeyRef.current = null; dropLineRef.current = null; setDropLine(null); };

    stage.addEventListener('mousemove', onMouseMove); stage.addEventListener('mouseleave', onMouseLeave);
    stage.addEventListener('dragover', onDragOver); stage.addEventListener('drop', onDrop); window.addEventListener('dragend', onDragEnd);
    return () => {
      stage.removeEventListener('mousemove', onMouseMove); stage.removeEventListener('mouseleave', onMouseLeave);
      stage.removeEventListener('dragover', onDragOver); stage.removeEventListener('drop', onDrop); window.removeEventListener('dragend', onDragEnd);
    };
  }, [editor, stageRef]);

  const moveBlock = (key: NodeKey, dir: 'up' | 'down') => editor.update(() => {
    const n = $getNodeByKey(key);
    const sib = dir === 'up' ? n?.getPreviousSibling() : n?.getNextSibling();
    if (!n || !sib) return;
    if (dir === 'up') sib.insertBefore(n); else sib.insertAfter(n);
  });
  const duplicateBlock = (key: NodeKey) => editor.update(() => {
    const n = $getNodeByKey(key);
    if (!n) return;
    if ($isHugoBlockNode(n)) { n.insertAfter($createHugoBlockNode({ ...n.getBlock(), id: generateBlockId(n.getBlock().type) })); return; }
    const copy = $createParagraphNode();
    const text = n.getTextContent();
    if (text) copy.append($createTextNode(text));
    n.insertAfter(copy);
  });
  const deleteBlock = (key: NodeKey) => editor.update(() => {
    const n = $getNodeByKey(key); if (!n) return;
    n.remove();
    if ($getRoot().getChildrenSize() === 0) $getRoot().append($createParagraphNode());
  });

  const menuItems: MenuProps['items'] = hovered ? [
    ...(hovered.isCustomBlock && ctx?.onEditBlockProperties ? [
      { key: 'props', icon: <SettingOutlined />, label: 'Edit properties', onClick: () => editor.read(() => { const n = $getNodeByKey(hovered.key); if ($isHugoBlockNode(n)) ctx.onEditBlockProperties?.(hovered.key, n.getBlock()); }) },
      { type: 'divider' as const }
    ] : []),
    { key: 'up', icon: <ArrowUpOutlined />, label: 'Move up', onClick: () => moveBlock(hovered.key, 'up') },
    { key: 'down', icon: <ArrowDownOutlined />, label: 'Move down', onClick: () => moveBlock(hovered.key, 'down') },
    { key: 'dup', icon: <CopyOutlined />, label: 'Duplicate', onClick: () => duplicateBlock(hovered.key) },
    { type: 'divider' as const },
    { key: 'del', icon: <DeleteOutlined />, danger: true, label: 'Delete block', onClick: () => deleteBlock(hovered.key) }
  ] : [];

  return (
    <>
      <div className={`dw-block-gutter ${hovered ? 'is-visible' : ''}`} style={{ top: hovered?.top ?? 0 }} onMouseDown={(e) => { if ((e.target as HTMLElement).closest('.dw-gutter-add')) e.preventDefault(); }}>
        <button type="button" className="dw-gutter-btn dw-gutter-add" title="Insert block below" onClick={(e) => { if (!hovered) return; const r = e.currentTarget.getBoundingClientRect(); onOpenInsertMenu(hovered.key, { left: r.left, top: r.top }); }}><PlusOutlined style={{ fontSize: 12 }} /></button>
        <Dropdown trigger={['click']} menu={{ items: menuItems }}>
          <button type="button" className="dw-gutter-btn dw-gutter-drag" title="Drag to reorder or click for options" draggable onDragStart={(e) => { if (!hovered) return; dragKeyRef.current = hovered.key; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', hovered.key); }}><HolderOutlined style={{ fontSize: 13 }} /></button>
        </Dropdown>
      </div>
      {dropLine && <div className="dw-drop-indicator" style={{ top: dropLine.top }} />}
    </>
  );
}

function BlockModalBridge({ target, onClose }: { target: { nodeKey: NodeKey; block: BlockInstance } | null; onClose: () => void }) {
  const [editor] = useLexicalComposerContext();
  return (
    <BlockConfigModal open={Boolean(target)} block={target?.block || null} onCancel={onClose} onSave={(nextBlock) => {
      if (target) editor.update(() => { const node = $getNodeByKey(target.nodeKey); if ($isHugoBlockNode(node)) node.setBlock(nextBlock); });
      onClose();
    }} />
  );
}

/* ==================== MAIN HUGO PAGE EDITOR ==================== */

export interface HugoPageEditorProps {
  readonly file: HugoFile;
  readonly dataFiles: readonly HugoDataFile[];
  readonly layoutFiles: readonly HugoLayoutFile[];
  readonly mediaItems: readonly HugoMediaItem[];
  readonly configRaw: string;
  readonly configPath: string;
  readonly siteSchema: SiteSchemaBundle;
  readonly userSettings: UserSettings;
  readonly localChange?: LocalChangeItem;
  readonly onBack: () => void;
  readonly onAutoSaveFile: (path: string, nextRaw: string) => void;
  readonly onRevertFile: (path: string) => void;
  readonly onPushSingleFile: (path: string, message: string) => Promise<void>;
  readonly onDeleteFile: (file: HugoFile) => void;
  readonly onResolveMedia?: (item: HugoMediaItem) => Promise<string | null>;
}

export const HugoPageEditor: React.FC<HugoPageEditorProps> = (props) => {
  const { file, mediaItems, userSettings, localChange } = props;
  const { message } = App.useApp();
  const [mode, setMode] = useState<'visual' | 'raw' | 'diff'>('visual');
  const [commitMsg, setCommitMsg] = useState(`Update ${file.name}`);
  const [pushModalOpen, setPushModalOpen] = useState(false);
  const [pushing, setPushing] = useState(false);
  const [rawText, setRawText] = useState(file.raw);
  const [resetNonce, setResetNonce] = useState(0);
  const [coverModalOpen, setCoverModalOpen] = useState(false);
  const [coverInput, setCoverInput] = useState('');
  const [coverFailed, setCoverFailed] = useState(false);
  const [coverResolved, setCoverResolved] = useState<string | null>(null);
  const [insertTrigger, setInsertTrigger] = useState<{ key: NodeKey; rect: { left: number; top: number } } | null>(null);
  const [editingBlock, setEditingBlock] = useState<{ nodeKey: NodeKey; block: BlockInstance } | null>(null);
  const [blockIssues, setBlockIssues] = useState<readonly ValidationIssue[]>([]);

  const stageRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const openFileRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef(file);
  fileRef.current = file;

  useEffect(() => { setRawText(file.raw); setCommitMsg(`Update ${file.name}`); }, [file.path, resetNonce]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (titleRef.current) { titleRef.current.style.height = 'auto'; titleRef.current.style.height = `${titleRef.current.scrollHeight}px`; } }, [file.frontmatter.title, mode]);

  const frontmatterMap = useMemo(() => file.frontmatter as unknown as FrontmatterMap, [file.frontmatter]);
  const fmIssues = useMemo(() => validateFrontmatterValues(frontmatterMap), [frontmatterMap]);
  const allIssues = useMemo(() => [...fmIssues, ...blockIssues], [fmIssues, blockIssues]);

  const coverPath = typeof file.frontmatter.image === 'string' ? file.frontmatter.image : '';
  const { matched: coverMedia, src: coverBaseSrc } = resolveSiteMediaUrl(coverPath, mediaItems);
  const coverSrc = coverResolved || coverBaseSrc;
  useEffect(() => { setCoverFailed(false); setCoverResolved(null); }, [coverPath, coverMedia?.url]);

  const updateFrontmatter = useCallback((nextFm: FrontmatterMap) => {
    const nextRaw = serializeHugoDocument(nextFm, fileRef.current.content, 'yaml');
    setRawText(nextRaw);
    props.onAutoSaveFile(fileRef.current.path, nextRaw);
  }, [props.onAutoSaveFile]);

  const handleOpenLocalMd = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0]; e.target.value = '';
    if (!picked) return;
    try {
      const parsed = parseHugoDocument(await picked.text());
      const compiled = serializeHugoDocument(parsed.frontmatter, parsed.body, 'yaml');
      setRawText(compiled); props.onAutoSaveFile(file.path, compiled); setResetNonce((n) => n + 1); setMode('visual');
      message.success(`Loaded ${picked.name}`);
    } catch { message.error('Failed to read Markdown file.'); }
  };

  const handleDownloadMd = () => {
    if (allIssues.length > 0) { message.error(`Fix ${allIssues.length} validation ${allIssues.length === 1 ? 'issue' : 'issues'} before exporting.`); return; }
    const url = URL.createObjectURL(new Blob([rawText], { type: 'text/markdown;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = file.name.endsWith('.md') ? file.name : `${file.name}.md`; a.click(); URL.revokeObjectURL(url);
    message.success(`Downloaded ${a.download}`);
  };

  const wordCount = useMemo(() => (file.content || '').trim().split(/\s+/).filter(Boolean).length, [file.content]);
  const readMins = Math.max(1, Math.round(wordCount / 220));

  const initialConfig = useMemo(() => ({
    namespace: `dw-notion-${file.path}`,
    theme: {
      list: { listitemChecked: 'dw-checklist-item dw-checklist-item-checked', listitemUnchecked: 'dw-checklist-item' },
      text: { bold: 'dw-text-bold', italic: 'dw-text-italic', underline: 'dw-text-underline', strikethrough: 'dw-text-strikethrough', code: 'dw-text-code' }
    },
    nodes: [HeadingNode, QuoteNode, ListNode, ListItemNode, CodeNode, LinkNode, HorizontalRuleNode, HugoBlockNode, HugoDataRefNode],
    onError: (err: Error) => console.error(err),
    editorState: () => importMarkdownIntoEditor(file.content)
  }), [file.path, mode, resetNonce]); // eslint-disable-line react-hooks/exhaustive-deps

  const shellClass = `dw-editor-shell ${userSettings.editorWidth === 'narrow' ? 'dw-width-narrow' : userSettings.editorWidth === 'full' ? 'dw-width-full' : ''}`;
  const typographyStyle: React.CSSProperties = {
    fontFamily: userSettings.fontFamily === 'mono' ? "'JetBrains Mono', monospace" : userSettings.fontFamily === 'serif' ? "Georgia, Cambria, 'Times New Roman', serif" : "'Public Sans', system-ui, sans-serif",
    fontSize: userSettings.fontSize === 'sm' ? 14.5 : userSettings.fontSize === 'lg' ? 18 : 16,
    lineHeight: userSettings.lineHeight === 'compact' ? 1.48 : userSettings.lineHeight === 'normal' ? 1.62 : 1.74
  };

  const clearInsertTrigger = useCallback(() => setInsertTrigger(null), []);
  const handleEditProps = useCallback((nodeKey: NodeKey, block: BlockInstance) => setEditingBlock({ nodeKey, block }), []);
  const ctxValue = useMemo(() => ({
    dataFiles: props.dataFiles, layoutFiles: props.layoutFiles, availableMedia: mediaItems,
    configRaw: props.configRaw, configPath: props.configPath, siteSchema: props.siteSchema,
    onResolveMedia: props.onResolveMedia, onEditBlockProperties: handleEditProps
  }), [props.dataFiles, props.layoutFiles, mediaItems, props.configRaw, props.configPath, props.siteSchema, props.onResolveMedia, handleEditProps]);

  return (
    <EditorContext.Provider value={ctxValue}>
      <div className="dw-editor-page">
        <input ref={openFileRef} type="file" accept=".md,.markdown" style={{ display: 'none' }} onChange={(e) => void handleOpenLocalMd(e)} />
        <div className="dw-editor-topbar">
          <div className="dw-editor-topbar-meta" style={{ minWidth: 0 }}>
            <Button size="small" type="text" icon={<ArrowLeftOutlined />} onClick={props.onBack}>Back</Button>
            <span aria-hidden="true" style={{ color: 'var(--border-strong)' }}>/</span>
            <Text ellipsis style={{ maxWidth: 220, fontSize: 13, fontWeight: 500, color: 'var(--text-primary)' }}>{file.frontmatter.title || file.name}</Text>
            <Text type="secondary" className="dw-mono" ellipsis style={{ maxWidth: 165, fontSize: 11.5 }}>{file.path}</Text>
          </div>
          <Space size={8} wrap={false}>
            {userSettings.showReadingStats && (
              <span className="dw-editor-topbar-meta dw-tabular">
                <span>{wordCount} words</span><span aria-hidden="true">·</span><span>{readMins} min</span>
                {allIssues.length > 0 && <><span aria-hidden="true">·</span><span className="dw-validation-inline" role="alert"><WarningOutlined style={{ fontSize: 11 }} />{allIssues.length}</span></>}
              </span>
            )}
            <Segmented size="small" value={mode} onChange={(v) => setMode(v as 'visual' | 'raw' | 'diff')} options={[
              { label: 'Visual', value: 'visual', icon: <FileTextOutlined /> },
              { label: 'Markdown', value: 'raw', icon: <CodeOutlined /> },
              { label: 'Diff', value: 'diff', icon: <DiffOutlined /> }
            ]} />
            <Button size="small" type="text" icon={<FolderOpenOutlined />} title="Open local .md file" onClick={() => openFileRef.current?.click()} />
            <Button size="small" type="text" icon={<DownloadOutlined />} title="Download compiled .md file" onClick={handleDownloadMd} />
            <Button size="small" type={localChange ? 'primary' : 'default'} icon={<UploadOutlined />} disabled={!localChange} onClick={() => setPushModalOpen(true)}>Push</Button>
          </Space>
        </div>

        {mode === 'visual' && coverPath && !coverFailed && (
          <div className="dw-editor-cover">
            <img src={coverSrc} alt={file.frontmatter.title || 'Page cover'} referrerPolicy="no-referrer" onError={async () => {
              if (!coverResolved && coverMedia && props.onResolveMedia) {
                const dataUrl = await props.onResolveMedia(coverMedia);
                if (dataUrl) { setCoverResolved(dataUrl); return; }
              }
              setCoverFailed(true);
            }} />
            <div className="dw-editor-cover-actions">
              <Button size="small" onClick={() => { setCoverInput(coverPath); setCoverModalOpen(true); }}>Change cover</Button>
              <Button size="small" danger onClick={() => updateFrontmatter({ ...frontmatterMap, image: null })}>Remove</Button>
            </div>
          </div>
        )}

        {mode === 'raw' ? (
          <div className={shellClass} style={{ paddingTop: 24 }}>
            {allIssues.length > 0 && <Alert type="error" showIcon style={{ marginBottom: 14 }} title={`${allIssues.length} schema validation ${allIssues.length === 1 ? 'issue' : 'issues'}`} description={allIssues.map((i) => i.message).join(' ')} />}
            <TextArea className="dw-mono" value={rawText} spellCheck={false} autoSize={{ minRows: 24, maxRows: 60 }} style={{ fontSize: 13, lineHeight: 1.65, background: 'var(--bg-subdued)', borderColor: 'var(--border-hairline)' }} onChange={(e) => { setRawText(e.target.value); props.onAutoSaveFile(file.path, e.target.value); }} />
          </div>
        ) : mode === 'diff' ? (
          <div className={shellClass} style={{ paddingTop: 24 }}>
            {localChange ? (
              <Space orientation="vertical" style={{ width: '100%' }} size={12}>
                <Flex justify="space-between" align="center" wrap gap={8}>
                  <span style={{ fontSize: 13, color: 'var(--text-secondary)' }} className="dw-tabular">+{localChange.additions} / -{localChange.deletions} lines changed vs baseline</span>
                  <Button size="small" danger icon={<RollbackOutlined />} onClick={() => { props.onRevertFile(file.path); setResetNonce((n) => n + 1); message.info('Reverted file to baseline'); }}>Revert changes</Button>
                </Flex>
                <div className="dw-diff-box" style={{ maxHeight: 560 }}>
                  {localChange.patch.split('\n').map((line, i) => (
                    <div key={i} className={`dw-diff-line ${line.startsWith('+') ? 'add' : line.startsWith('-') ? 'del' : line.startsWith('@@') ? 'hunk' : ''}`}>{line}</div>
                  ))}
                </div>
              </Space>
            ) : <Alert type="info" showIcon title="No local changes compared to baseline." />}
          </div>
        ) : (
          <div className={shellClass}>
            <div className="dw-page-controls-row">
              {!coverPath && <button type="button" className="dw-page-meta-trigger" onClick={() => { setCoverInput(''); setCoverModalOpen(true); }}><Space size={5}><PictureOutlined style={{ fontSize: 12 }} /><span>Add cover</span></Space></button>}
              <button type="button" className="dw-page-meta-trigger" onClick={() => updateFrontmatter({ ...frontmatterMap, draft: !file.frontmatter.draft })}>{file.frontmatter.draft ? 'Draft · Click to publish' : 'Published'}</button>
              <Popconfirm title="Delete this page?" okButtonProps={{ danger: true }} onConfirm={() => props.onDeleteFile(file)}>
                <button type="button" className="dw-page-meta-trigger" style={{ color: 'var(--text-muted)' }}><Space size={4}><DeleteOutlined style={{ fontSize: 11 }} /><span>Delete</span></Space></button>
              </Popconfirm>
            </div>
            <textarea ref={titleRef} rows={1} className="dw-page-title-input" value={file.frontmatter.title ?? ''} placeholder="Untitled" onChange={(e) => updateFrontmatter({ ...frontmatterMap, title: e.target.value })} />
            <div className="dw-page-meta-row">
              <span>{file.frontmatter.author || 'Unassigned author'}</span>
              {file.frontmatter.date && <><span aria-hidden="true">·</span><span className="dw-tabular">{String(file.frontmatter.date).slice(0, 10)}</span></>}
              {file.frontmatter.layout && <><span aria-hidden="true">·</span><span>{file.frontmatter.layout}</span></>}
              {Array.isArray(file.frontmatter.tags) && file.frontmatter.tags.length > 0 && <><span aria-hidden="true">·</span><span>{file.frontmatter.tags.join(', ')}</span></>}
            </div>

            <FrontmatterPanel frontmatter={frontmatterMap} mediaItems={mediaItems} onChange={updateFrontmatter} />

            <LexicalComposer key={`${file.path}:${mode}:${resetNonce}`} initialConfig={initialConfig}>
              <div ref={stageRef} className="dw-lexical-stage">
                <BlockGutterPlugin stageRef={stageRef} onOpenInsertMenu={(key, rect) => setInsertTrigger({ key, rect })} />
                <RichTextPlugin
                  contentEditable={<ContentEditable className="dw-lexical-input" style={typographyStyle} spellCheck={userSettings.spellCheck} />}
                  placeholder={<div className="dw-lexical-placeholder" style={typographyStyle}>Write, or press &apos;/&apos; for tabs, slides, quizzes, shortcodes, and blocks…</div>}
                  ErrorBoundary={LexicalErrorBoundary}
                />
              </div>
              <HistoryPlugin /><ListPlugin /><CheckListPlugin /><LinkPlugin /><HorizontalRulePlugin /><TabIndentationPlugin />
              <MarkdownShortcutPlugin transformers={ALL_TRANSFORMERS} />
              <FloatingSelectionToolbarPlugin />
              <SlashCommandPlugin
                dataFiles={props.dataFiles} layoutFiles={props.layoutFiles} configRaw={props.configRaw}
                configPath={props.configPath} siteSchema={props.siteSchema} externalTrigger={insertTrigger}
                onClearExternalTrigger={clearInsertTrigger}
              />
              <BlockModalBridge target={editingBlock} onClose={() => setEditingBlock(null)} />
              <OnChangePlugin ignoreSelectionChange onChange={(editorState, editor) => {
                editorState.read(() => {
                  const nextIssues: ValidationIssue[] = [];
                  for (const blk of collectEditorBlocks()) nextIssues.push(...validateBlockInstance(blk, getBlockSchema));
                  setBlockIssues(nextIssues);
                  const cur = fileRef.current;
                  const full = serializeHugoDocument(cur.frontmatter as unknown as FrontmatterMap, exportEditorMarkdown(), 'yaml');
                  setRawText(full);
                  props.onAutoSaveFile(cur.path, full);
                }, { editor });
              }} />
            </LexicalComposer>
          </div>
        )}

        <Modal title="Page Cover Image" open={coverModalOpen} onCancel={() => setCoverModalOpen(false)} onOk={() => {
          updateFrontmatter({ ...frontmatterMap, image: coverInput.trim() || null } as unknown as HugoFrontmatter & FrontmatterMap);
          setCoverModalOpen(false);
        }}>
          <Space orientation="vertical" style={{ width: '100%' }} size={10}>
            <Input value={coverInput} onChange={(e) => setCoverInput(e.target.value)} placeholder="/images/hero-studio.svg or https://…" />
            {mediaItems.length > 0 && <Select showSearch allowClear style={{ width: '100%' }} placeholder="Or pick from site media…" onChange={(v: string | undefined) => setCoverInput(v || '')} options={mediaItems.map((m) => ({ value: '/' + m.path.replace(/^(static|assets)\//, ''), label: m.name }))} />}
          </Space>
        </Modal>

        <Modal title={`Push Changes · ${file.path}`} open={pushModalOpen} onCancel={() => setPushModalOpen(false)} width={720} footer={[
          <Button key="revert" danger icon={<RollbackOutlined />} onClick={() => { props.onRevertFile(file.path); setResetNonce((n) => n + 1); setPushModalOpen(false); message.info('Reverted file to baseline'); }}>Revert File</Button>,
          <Button key="push" type="primary" loading={pushing} disabled={allIssues.length > 0} icon={<UploadOutlined />} onClick={async () => {
            setPushing(true);
            try { await props.onPushSingleFile(file.path, commitMsg || `Update ${file.name}`); setPushModalOpen(false); } finally { setPushing(false); }
          }}>Push This File</Button>
        ]}>
          <Space orientation="vertical" style={{ width: '100%' }} size={12}>
            {allIssues.length > 0 && <Alert type="error" showIcon title={`Fix ${allIssues.length} validation ${allIssues.length === 1 ? 'issue' : 'issues'} before pushing`} description={allIssues.map((i) => i.message).join(' ')} />}
            <Space.Compact style={{ width: '100%' }}><Space.Addon>Commit message</Space.Addon><Input value={commitMsg} onChange={(e) => setCommitMsg(e.target.value)} /></Space.Compact>
            {localChange && (
              <div className="dw-diff-box">
                {localChange.patch.split('\n').map((line, i) => (
                  <div key={i} className={`dw-diff-line ${line.startsWith('+') ? 'add' : line.startsWith('-') ? 'del' : line.startsWith('@@') ? 'hunk' : ''}`}>{line}</div>
                ))}
              </div>
            )}
          </Space>
        </Modal>
      </div>
    </EditorContext.Provider>
  );
};
