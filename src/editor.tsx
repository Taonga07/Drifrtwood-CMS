import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  $createParagraphNode, $createTextNode, $getNodeByKey, $getRoot, $getSelection, $isElementNode,
  $isRangeSelection, DecoratorNode, FORMAT_TEXT_COMMAND, LexicalNode, NodeKey, SerializedLexicalNode
} from 'lexical';
import { LexicalComposer } from '@lexical/react/LexicalComposer';
import { RichTextPlugin } from '@lexical/react/LexicalRichTextPlugin';
import { ContentEditable } from '@lexical/react/LexicalContentEditable';
import { HistoryPlugin } from '@lexical/react/LexicalHistoryPlugin';
import { OnChangePlugin } from '@lexical/react/LexicalOnChangePlugin';
import { LexicalErrorBoundary } from '@lexical/react/LexicalErrorBoundary';
import { ListPlugin } from '@lexical/react/LexicalListPlugin';
import { LinkPlugin } from '@lexical/react/LexicalLinkPlugin';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { $createHeadingNode, $createQuoteNode, HeadingNode, QuoteNode } from '@lexical/rich-text';
import { INSERT_ORDERED_LIST_COMMAND, INSERT_UNORDERED_LIST_COMMAND, ListItemNode, ListNode } from '@lexical/list';
import { CodeNode } from '@lexical/code';
import { LinkNode } from '@lexical/link';
import { $setBlocksType } from '@lexical/selection';
import { $convertFromMarkdownString, $convertToMarkdownString, TRANSFORMERS, TextMatchTransformer } from '@lexical/markdown';
import {
  Alert, App, Button, Carousel, Drawer, Dropdown, Empty, Flex, Form, Input, Modal,
  Popconfirm, Segmented, Select, Space, Switch, Tag, Tooltip, Typography
} from 'antd';
import type { CarouselRef } from 'antd/es/carousel';
import {
  ArrowLeftOutlined, BoldOutlined, CheckOutlined, CodeOutlined, DatabaseOutlined,
  DeleteOutlined, DiffOutlined, ExclamationCircleOutlined, FileTextOutlined, InfoCircleOutlined,
  ItalicOutlined, LeftOutlined, OrderedListOutlined, PictureOutlined, PlayCircleFilled,
  PlusOutlined, RightOutlined, RollbackOutlined, SlidersOutlined, UnorderedListOutlined, UploadOutlined, WarningOutlined
} from '@ant-design/icons';
import {
  HugoDataFile, HugoFile, HugoFrontmatter, HugoLayoutFile, HugoMediaItem, LocalChangeItem,
  SchemaFieldDef, SiteSchemaBundle, UserSettings
} from './types';
import {
  STANDARD_FRONTMATTER_KEYS, buildHugoShortcode, getDataRefKey, isInlineDataShortcode,
  listAllDataKeys, parseHugoShortcode, resolveDataPath, serializeHugoFile, splitBodySegments, validateFieldValue
} from './hugo';

const { Text, Title } = Typography;
const { TextArea } = Input;

interface EditorCtxValue {
  dataFiles: HugoDataFile[];
  layoutFiles: HugoLayoutFile[];
  availableMedia: HugoMediaItem[];
  configRaw: string;
  configPath: string;
  siteSchema: SiteSchemaBundle;
}
const EditorSchemaContext = createContext<EditorCtxValue | null>(null);

/* ==================== HOVER-TO-EDIT INLINE DATA REFERENCE NODE ==================== */
const DataRefView: React.FC<{ nodeKey: NodeKey; raw: string }> = ({ nodeKey, raw }) => {
  const [editor] = useLexicalComposerContext();
  const ctx = useContext(EditorSchemaContext);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [selectOpen, setSelectOpen] = useState(false);

  const keyPath = getDataRefKey(raw);
  const resolved = ctx ? resolveDataPath(keyPath, ctx.dataFiles, ctx.configRaw, ctx.configPath) : null;
  const allKeys = useMemo(() => (ctx ? listAllDataKeys(ctx.dataFiles, ctx.configRaw, ctx.configPath) : []), [ctx]);
  const showForm = hovered || focused || selectOpen;

  const updateKey = (nextKey: string) => {
    editor.update(() => {
      const node = $getNodeByKey(nodeKey);
      if (node instanceof HugoDataRefNode) node.setRaw(`{{< data "${nextKey.trim()}" >}}`);
    });
  };

  return (
    <span
      className="dw-data-inline-wrap"
      contentEditable={false}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false); }}
    >
      {!showForm ? (
        <span className="dw-data-inline-preview" title={`Data reference: ${keyPath || 'unset'} (hover to edit)`}>
          <DatabaseOutlined style={{ fontSize: 11, color: 'var(--accent)' }} />
          <span>{resolved ?? (keyPath || 'select data key')}</span>
        </span>
      ) : (
        <span className="dw-data-inline-form">
          <Select
            showSearch size="small" style={{ minWidth: 230 }} placeholder="Pick data key…"
            value={keyPath || undefined} open={selectOpen} onOpenChange={setSelectOpen}
            onChange={(val) => { updateKey(val); setSelectOpen(false); }}
            optionFilterProp="searchLabel"
            options={allKeys.map((entry) => ({
              value: entry.key,
              searchLabel: `${entry.key} ${entry.preview}`,
              label: (
                <Flex justify="space-between" gap={12}>
                  <span className="dw-mono" style={{ fontSize: 11 }}>{entry.key}</span>
                  <Text type="secondary" ellipsis style={{ maxWidth: 130, fontSize: 11 }}>{entry.preview}</Text>
                </Flex>
              )
            }))}
          />
          <Button size="small" type="text" danger icon={<DeleteOutlined />} onClick={() => editor.update(() => $getNodeByKey(nodeKey)?.remove())} />
          <Button size="small" type="primary" icon={<CheckOutlined />} onClick={() => { setHovered(false); setFocused(false); setSelectOpen(false); }} />
        </span>
      )}
    </span>
  );
};

export class HugoDataRefNode extends DecoratorNode<React.ReactNode> {
  __raw: string;
  static getType() { return 'hugo-dataref'; }
  static clone(n: HugoDataRefNode) { return new HugoDataRefNode(n.__raw, n.__key); }
  static importJSON(s: SerializedLexicalNode & { raw: string }) { return new HugoDataRefNode(s.raw); }
  exportJSON(): SerializedLexicalNode & { raw: string } { return { type: 'hugo-dataref', version: 1, raw: this.__raw }; }
  constructor(raw: string, key?: NodeKey) { super(key); this.__raw = raw; }
  isInline() { return true; }
  createDOM() { const span = document.createElement('span'); span.style.display = 'inline'; return span; }
  updateDOM() { return false; }
  setRaw(raw: string) { const w = this.getWritable(); w.__raw = raw; }
  getRaw() { return this.__raw; }
  getTextContent() { return this.__raw; }
  decorate() { return <DataRefView nodeKey={this.__key} raw={this.__raw} />; }
}

/* ==================== HOVER-TO-EDIT BLOCK SHORTCODE NODE ==================== */
const ShortcodeBlockView: React.FC<{ nodeKey: NodeKey; raw: string }> = ({ nodeKey, raw }) => {
  const [editor] = useLexicalComposerContext();
  const { message } = App.useApp();
  const ctx = useContext(EditorSchemaContext);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [openDropdowns, setOpenDropdowns] = useState(0);
  const [rawMode, setRawMode] = useState(false);
  const [rawDraft, setRawDraft] = useState(raw);
  useEffect(() => setRawDraft(raw), [raw]);

  const parsed = useMemo(() => parseHugoShortcode(raw), [raw]);
  const layoutFile = ctx?.layoutFiles.find((l) => l.kind === 'shortcode' && l.name.toLowerCase() === parsed.name.toLowerCase());
  const schema = layoutFile?.schema || ctx?.siteSchema.shortcodeSchemas?.[parsed.name.toLowerCase()];
  const params = schema?.params || [];
  const hasBody = schema ? schema.selfClosing === false : parsed.isPaired;
  const isEditing = hovered || focused || openDropdowns > 0 || rawMode;

  const commitRaw = (nextRaw: string) => editor.update(() => {
    const node = $getNodeByKey(nodeKey);
    if (node instanceof HugoShortcodeNode) node.setRaw(nextRaw.trim());
  });

  const commitFields = (nextArgs: Record<string, string>, nextBody = parsed.body) =>
    commitRaw(buildHugoShortcode({ name: parsed.name, isPaired: hasBody, delimiter: parsed.delimiter, args: nextArgs, positionalArgs: parsed.positionalArgs, body: nextBody }));

  const removeSelf = () => editor.update(() => {
    const n = $getNodeByKey(nodeKey);
    if (!n) return;
    const parent = n.getParent();
    n.remove();
    if (parent && parent.getChildrenSize() === 0) parent.append($createParagraphNode());
  });

  const renderRestingPreview = () => {
    const name = parsed.name.toLowerCase();
    if (name === 'youtube') {
      const vid = parsed.args.id || parsed.positionalArgs[0] || '';
      const thumb = vid ? `https://i.ytimg.com/vi/${vid}/hqdefault.jpg` : '';
      return (
        <div style={{ borderRadius: 10, overflow: 'hidden', border: '1px solid var(--border-hairline)', background: '#0f172a', color: '#f8fafc' }}>
          <div style={{ position: 'relative', aspectRatio: '16 / 9', maxHeight: 260, width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
            {thumb && <img src={thumb} alt={parsed.args.title || 'YouTube'} referrerPolicy="no-referrer" style={{ width: '100%', height: '100%', objectFit: 'cover', opacity: 0.85 }} />}
            <PlayCircleFilled style={{ position: 'absolute', fontSize: 48, color: '#ffffff', opacity: 0.92 }} />
          </div>
          <Flex justify="space-between" align="center" style={{ padding: '8px 12px', background: 'var(--bg-subdued)', color: 'var(--text-secondary)', fontSize: 12 }}>
            <span>{parsed.args.title || `YouTube: ${vid || 'Add video ID'}`}</span>
            <span className="dw-mono">Hover to edit</span>
          </Flex>
        </div>
      );
    }
    if (name === 'callout') {
      const tone = (parsed.args.type || 'info').toLowerCase();
      const toneColor = tone === 'warning' ? '#d97706' : tone === 'danger' ? '#dc2626' : tone === 'tip' ? '#059669' : 'var(--accent)';
      const ToneIcon = tone === 'warning' ? <WarningOutlined /> : tone === 'danger' ? <ExclamationCircleOutlined /> : <InfoCircleOutlined />;
      return (
        <div style={{ borderRadius: 10, padding: '12px 16px', border: '1px solid var(--border-hairline)', background: 'var(--bg-subdued)' }}>
          <Flex align="center" gap={8} style={{ color: toneColor, fontWeight: 600, marginBottom: parsed.body ? 4 : 0 }}>
            {ToneIcon}<span>{parsed.args.title || tone.charAt(0).toUpperCase() + tone.slice(1)}</span>
          </Flex>
          {parsed.body && <div style={{ color: 'var(--text-primary)', fontSize: 14, whiteSpace: 'pre-wrap' }}>{parsed.body}</div>}
        </div>
      );
    }
    if (name === 'figure' || parsed.args.src) {
      const rawSrc = parsed.args.src || '';
      const matched = ctx?.availableMedia.find((m) => m.path.endsWith(rawSrc.replace(/^\/+/, '')) || `/${m.path.replace(/^(static|assets)\//, '')}` === rawSrc);
      const displaySrc = matched?.url || rawSrc;
      return (
        <div style={{ borderRadius: 10, border: '1px solid var(--border-hairline)', overflow: 'hidden', background: 'var(--bg-subdued)' }}>
          {displaySrc ? <img src={displaySrc} alt={parsed.args.alt || ''} referrerPolicy="no-referrer" style={{ width: '100%', maxHeight: 260, objectFit: 'contain', display: 'block' }} /> :
            <Flex align="center" justify="center" style={{ height: 100, color: 'var(--text-muted)' }}><Space><PictureOutlined /><span>Select an image</span></Space></Flex>}
          {(parsed.args.caption || rawSrc) && <div style={{ padding: '8px 12px', fontSize: 12, color: 'var(--text-secondary)' }}>{parsed.args.caption || rawSrc}</div>}
        </div>
      );
    }
    return (
      <div style={{ borderRadius: 10, padding: '10px 14px', border: '1px solid var(--border-hairline)', background: 'var(--bg-subdued)' }}>
        <Flex justify="space-between" align="center"><Text strong>{schema?.label || parsed.name}</Text><Text type="secondary" style={{ fontSize: 12 }}>Hover to edit</Text></Flex>
        {Object.keys(parsed.args).length > 0 && <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>{Object.entries(parsed.args).map(([k, v]) => `${k}: ${v}`).join(' · ')}</div>}
        {parsed.body && <div style={{ marginTop: 6, fontSize: 13 }}>{parsed.body}</div>}
      </div>
    );
  };

  const renderFormField = (field: SchemaFieldDef) => {
    const val = parsed.args[field.key] ?? field.defaultValue ?? '';
    const err = validateFieldValue(field, val);
    const updateVal = (next: any) => {
      const nextArgs = { ...parsed.args };
      if (next === '' || next === undefined || next === null) delete nextArgs[field.key];
      else nextArgs[field.key] = String(next);
      commitFields(nextArgs);
    };
    const trackOpen = (o: boolean) => setOpenDropdowns((c) => (o ? c + 1 : Math.max(0, c - 1)));
    return (
      <Form.Item key={field.key} label={field.label} validateStatus={err ? 'error' : undefined} help={err || undefined} style={{ marginBottom: 8 }}>
        {field.type === 'boolean' ? <Switch size="small" checked={val === true || val === 'true'} onChange={(c) => updateVal(c ? 'true' : 'false')} /> :
          field.type === 'select' ? <Select size="small" value={val ? String(val) : undefined} onOpenChange={trackOpen} onChange={(v) => updateVal(v || '')} options={(field.options || []).map((o) => ({ label: o, value: o }))} /> :
          field.type === 'media' ? (
            <Space orientation="vertical" style={{ width: '100%' }} size={4}>
              <Input size="small" prefix={<PictureOutlined />} value={String(val)} onChange={(e) => updateVal(e.target.value)} placeholder="/images/photo.png" />
              {(ctx?.availableMedia.length || 0) > 0 && <Select size="small" placeholder="Choose site image…" onOpenChange={trackOpen} onChange={(v) => updateVal(v)} options={ctx!.availableMedia.map((m) => ({ value: '/' + m.path.replace(/^(static|assets)\//, ''), label: m.name }))} />}
            </Space>
          ) : <Input size="small" value={String(val)} onChange={(e) => updateVal(e.target.value)} placeholder={field.description || field.key} />}
      </Form.Item>
    );
  };

  return (
    <div
      className="dw-hover-card"
      contentEditable={false}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false); }}
    >
      {!isEditing ? (
        <div className="dw-hover-preview-pane">{renderRestingPreview()}</div>
      ) : (
        <div className="dw-hover-form-pane">
          <Flex justify="space-between" align="center" style={{ marginBottom: 10 }}>
            <Space size={8}><Text strong>{schema?.label || parsed.name}</Text><Text type="secondary" className="dw-mono" style={{ fontSize: 11 }}>{`{{< ${parsed.name} >}}`}</Text></Space>
            <Space size={4}>
              <Button size="small" type={rawMode ? 'primary' : 'default'} icon={<CodeOutlined />} onClick={() => setRawMode((v) => !v)}>Raw</Button>
              <Popconfirm title="Remove block?" onOpenChange={(o) => setOpenDropdowns((c) => (o ? c + 1 : Math.max(0, c - 1)))} onConfirm={removeSelf} okButtonProps={{ danger: true }}><Button size="small" danger type="text" icon={<DeleteOutlined />} /></Popconfirm>
              <Button size="small" type="primary" icon={<CheckOutlined />} onClick={() => {
                if (rawMode) { commitRaw(rawDraft); setRawMode(false); message.success('Updated shortcode'); }
                setHovered(false); setFocused(false); setOpenDropdowns(0);
              }}>Done</Button>
            </Space>
          </Flex>
          {rawMode ? (
            <TextArea value={rawDraft} onChange={(e) => setRawDraft(e.target.value)} autoSize={{ minRows: 3, maxRows: 10 }} className="dw-mono" style={{ fontSize: 12 }} />
          ) : (
            <Form layout="vertical" size="small">
              {params.length > 0 ? (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 }}>{params.map(renderFormField)}</div>
              ) : (
                <Form.Item label="Arguments" style={{ marginBottom: 8 }}>
                  <Input size="small" className="dw-mono" value={parsed.rawArgs} onChange={(e) => commitRaw(buildHugoShortcode({ name: parsed.name, isPaired: hasBody, delimiter: parsed.delimiter, rawArgs: e.target.value, body: parsed.body }))} placeholder='key="value"' />
                </Form.Item>
              )}
              {hasBody && <Form.Item label="Body Content" style={{ marginBottom: 0 }}><TextArea rows={3} value={parsed.body} onChange={(e) => commitFields(parsed.args, e.target.value)} /></Form.Item>}
            </Form>
          )}
        </div>
      )}
    </div>
  );
};

export class HugoShortcodeNode extends DecoratorNode<React.ReactNode> {
  __raw: string;
  static getType() { return 'hugo-shortcode'; }
  static clone(n: HugoShortcodeNode) { return new HugoShortcodeNode(n.__raw, n.__key); }
  static importJSON(s: SerializedLexicalNode & { raw: string }) { return new HugoShortcodeNode(s.raw); }
  exportJSON(): SerializedLexicalNode & { raw: string } { return { type: 'hugo-shortcode', version: 1, raw: this.__raw }; }
  constructor(raw: string, key?: NodeKey) { super(key); this.__raw = raw; }
  isInline() { return false; }
  createDOM() { return document.createElement('div'); }
  updateDOM() { return false; }
  setRaw(raw: string) { const w = this.getWritable(); w.__raw = raw; }
  getRaw() { return this.__raw; }
  getTextContent() { return this.__raw; }
  decorate() { return <ShortcodeBlockView nodeKey={this.__key} raw={this.__raw} />; }
}

/* ==================== MARKDOWN IMPORT / EXPORT ==================== */
const INLINE_DATA_TOKEN_RE = /(\{\{[<%]\s*(?:data|param)\s+[^}>%]+[>%]\}\})/g;
const DATA_REF_TRANSFORMER: TextMatchTransformer = {
  dependencies: [HugoDataRefNode],
  export: (node) => (node instanceof HugoDataRefNode ? node.getRaw() : null),
  regExp: /\{\{[<%]\s*(?:data|param)\s+[^}>%]+[>%]\}\}$/,
  replace: () => undefined,
  trigger: '}}',
  type: 'text-match'
};
const ALL_TRANSFORMERS = [DATA_REF_TRANSFORMER, ...TRANSFORMERS];

function importMarkdownWithHugoNodes(markdown: string) {
  const root = $getRoot();
  const collected: LexicalNode[] = [];
  for (const seg of splitBodySegments(markdown)) {
    if (seg.kind === 'shortcode') {
      collected.push(new HugoShortcodeNode(seg.raw));
    } else if (seg.value.trim()) {
      $convertFromMarkdownString(seg.value, ALL_TRANSFORMERS, undefined, false);
      for (const tn of root.getAllTextNodes()) {
        const text = tn.getTextContent();
        if (!INLINE_DATA_TOKEN_RE.test(text)) continue;
        INLINE_DATA_TOKEN_RE.lastIndex = 0;
        const parts = text.split(INLINE_DATA_TOKEN_RE).filter((p) => p !== '');
        const nodes = parts.map((p) => (isInlineDataShortcode(p) ? new HugoDataRefNode(p) : $createTextNode(p)));
        let cursor: LexicalNode = tn;
        for (const nn of nodes) { cursor.insertAfter(nn); cursor = nn; }
        tn.remove();
      }
      collected.push(...root.getChildren());
    }
  }
  root.clear();
  if (collected.length === 0) root.append($createParagraphNode());
  else root.append(...collected);
}

function exportMarkdownWithHugoNodes(): string {
  return $convertToMarkdownString(ALL_TRANSFORMERS).replace(/\n{3,}/g, '\n\n') + '\n';
}

/* ==================== TEMPLATE CAROUSEL & CUSTOM FIELDS ==================== */
const TemplateCustomEditor: React.FC<{
  frontmatter: HugoFrontmatter;
  templateFields: SchemaFieldDef[];
  availableMedia: HugoMediaItem[];
  onChange: (next: HugoFrontmatter) => void;
}> = ({ frontmatter, templateFields, availableMedia, onChange }) => {
  const carouselRef = useRef<CarouselRef>(null);
  const [slideIdx, setSlideIdx] = useState(0);
  const slides: Array<Record<string, any>> = Array.isArray(frontmatter.slides) ? frontmatter.slides : [];
  const customKeys = Array.from(new Set([
    ...templateFields.map((f) => f.key),
    ...Object.keys(frontmatter).filter((k) => !STANDARD_FRONTMATTER_KEYS.has(k) && k !== 'slides')
  ]));

  if (!Array.isArray(frontmatter.slides) && customKeys.length === 0) return null;
  const updateSlide = (idx: number, patch: Record<string, any>) =>
    onChange({ ...frontmatter, slides: slides.map((s, i) => (i === idx ? { ...s, ...patch } : s)) });

  return (
    <div style={{ marginBottom: 22, padding: 16, borderRadius: 10, background: 'var(--bg-subdued)', border: '1px solid var(--border-hairline)' }}>
      <Flex justify="space-between" align="center" style={{ marginBottom: 12 }}>
        <Space><SlidersOutlined style={{ color: 'var(--accent)' }} /><Text strong>Template Options</Text>{frontmatter.layout && <Text type="secondary">({frontmatter.layout})</Text>}</Space>
        {Array.isArray(frontmatter.slides) && (
          <Space size={6}>
            <Button size="small" icon={<LeftOutlined />} disabled={slideIdx <= 0} onClick={() => carouselRef.current?.prev()} />
            <Text className="dw-tabular" style={{ fontSize: 12 }}>{slides.length > 0 ? `${slideIdx + 1} / ${slides.length}` : '0 slides'}</Text>
            <Button size="small" icon={<RightOutlined />} disabled={slideIdx >= slides.length - 1} onClick={() => carouselRef.current?.next()} />
            <Button size="small" type="primary" icon={<PlusOutlined />} onClick={() => {
              const next = [...slides, { title: 'New Slide', caption: '', image: '', cta_text: 'Learn more', cta_url: '/' }];
              onChange({ ...frontmatter, slides: next });
              setTimeout(() => carouselRef.current?.goTo(next.length - 1), 30);
            }}>Add slide</Button>
          </Space>
        )}
      </Flex>
      {Array.isArray(frontmatter.slides) && (slides.length === 0 ? <Empty description="No slides yet" image={Empty.PRESENTED_IMAGE_SIMPLE} /> : (
        <Carousel ref={carouselRef} dots afterChange={setSlideIdx}>
          {slides.map((slide, idx) => (
            <div key={idx}>
              <div style={{ padding: '4px 2px 24px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 10 }}>
                <Space.Compact size="small" style={{ width: '100%' }}><Space.Addon>Title</Space.Addon><Input value={slide.title || ''} onChange={(e) => updateSlide(idx, { title: e.target.value })} /></Space.Compact>
                <Select size="small" placeholder="Image path…" value={slide.image || undefined} allowClear onChange={(v) => updateSlide(idx, { image: v || '' })} options={availableMedia.map((m) => ({ value: '/' + m.path.replace(/^(static|assets)\//, ''), label: m.name }))} />
                <Space.Compact size="small" style={{ width: '100%' }}><Space.Addon>Caption</Space.Addon><Input value={slide.caption || ''} onChange={(e) => updateSlide(idx, { caption: e.target.value })} /></Space.Compact>
                <Flex gap={6}>
                  <Space.Compact size="small" style={{ flex: 1 }}><Space.Addon>CTA</Space.Addon><Input value={slide.cta_text || ''} onChange={(e) => updateSlide(idx, { cta_text: e.target.value })} /></Space.Compact>
                  <Space.Compact size="small" style={{ flex: 1 }}><Space.Addon>URL</Space.Addon><Input value={slide.cta_url || ''} onChange={(e) => updateSlide(idx, { cta_url: e.target.value })} /></Space.Compact>
                  <Popconfirm title="Delete slide?" onConfirm={() => onChange({ ...frontmatter, slides: slides.filter((_, i) => i !== idx) })}><Button size="small" danger icon={<DeleteOutlined />} /></Popconfirm>
                </Flex>
              </div>
            </div>
          ))}
        </Carousel>
      ))}
      {customKeys.length > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10, marginTop: Array.isArray(frontmatter.slides) ? 8 : 0 }}>
          {customKeys.map((k) => {
            const def = templateFields.find((f) => f.key === k);
            const val = frontmatter[k];
            const label = def?.label || k.replace(/[_-]+/g, ' ');
            return (def?.type === 'boolean' || typeof val === 'boolean') ? (
              <Flex key={k} justify="space-between" align="center" style={{ padding: '4px 8px', background: 'var(--bg-surface)', borderRadius: 6, border: '1px solid var(--border-hairline)' }}>
                <Text style={{ fontSize: 12 }}>{label}</Text>
                <Switch size="small" checked={Boolean(val)} onChange={(c) => onChange({ ...frontmatter, [k]: c })} />
              </Flex>
            ) : <Space.Compact key={k} size="small" style={{ width: '100%' }}><Space.Addon>{label}</Space.Addon><Input value={val !== undefined ? String(val) : ''} onChange={(e) => onChange({ ...frontmatter, [k]: e.target.value })} /></Space.Compact>;
          })}
        </div>
      )}
    </div>
  );
};

/* ==================== TOOLBAR & MAIN EDITOR ==================== */
const EditorToolbar: React.FC<{ dataFiles: HugoDataFile[]; layoutFiles: HugoLayoutFile[]; configRaw: string; configPath: string; siteSchema: SiteSchemaBundle }> = ({
  dataFiles, layoutFiles, configRaw, configPath, siteSchema
}) => {
  const [editor] = useLexicalComposerContext();
  const shortcodeNames = Array.from(new Set([...Object.keys(siteSchema.shortcodeSchemas || {}), ...layoutFiles.filter((l) => l.kind === 'shortcode').map((l) => l.name)])).sort();
  const dataKeys = listAllDataKeys(dataFiles, configRaw, configPath);

  const insertShortcode = (name: string) => {
    const schema = siteSchema.shortcodeSchemas?.[name];
    const starter = buildHugoShortcode({
      name,
      isPaired: schema ? schema.selfClosing === false : name === 'callout',
      args: name === 'youtube' ? { id: 'dQw4w9WgXcQ', title: 'Video preview' } : name === 'callout' ? { type: 'info', title: 'Note' } : {},
      body: name === 'callout' ? 'Write your callout notice here.' : ''
    });
    editor.update(() => {
      const sel = $getSelection();
      const node = new HugoShortcodeNode(starter);
      if ($isRangeSelection(sel)) sel.insertNodes([node]);
      else $getRoot().append(node);
    });
  };

  const insertDataRef = (key: string) => editor.update(() => {
    const sel = $getSelection();
    const node = new HugoDataRefNode(`{{< data "${key}" >}}`);
    if ($isRangeSelection(sel)) sel.insertNodes([node]);
    else { const p = $createParagraphNode(); p.append(node); $getRoot().append(p); }
  });

  const setHeading = (tag: 'h1' | 'h2' | 'h3') => editor.update(() => {
    const sel = $getSelection();
    if ($isRangeSelection(sel)) $setBlocksType(sel, () => $createHeadingNode(tag));
  });

  return (
    <Flex wrap gap={6} align="center" style={{ padding: '8px 12px', marginBottom: 16, borderRadius: 8, background: 'var(--bg-subdued)', border: '1px solid var(--border-hairline)' }}>
      <Button size="small" onClick={() => setHeading('h1')}>H1</Button>
      <Button size="small" onClick={() => setHeading('h2')}>H2</Button>
      <Button size="small" onClick={() => setHeading('h3')}>H3</Button>
      <Button size="small" icon={<BoldOutlined />} onClick={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, 'bold')} />
      <Button size="small" icon={<ItalicOutlined />} onClick={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, 'italic')} />
      <Button size="small" icon={<CodeOutlined />} onClick={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, 'code')} />
      <Button size="small" icon={<UnorderedListOutlined />} onClick={() => editor.dispatchCommand(INSERT_UNORDERED_LIST_COMMAND, undefined)} />
      <Button size="small" icon={<OrderedListOutlined />} onClick={() => editor.dispatchCommand(INSERT_ORDERED_LIST_COMMAND, undefined)} />
      <Button size="small" onClick={() => editor.update(() => { const sel = $getSelection(); if ($isRangeSelection(sel)) $setBlocksType(sel, () => $createQuoteNode()); })}>Quote</Button>
      <Dropdown menu={{ items: shortcodeNames.map((n) => ({ key: n, label: siteSchema.shortcodeSchemas?.[n]?.label || n, onClick: () => insertShortcode(n) })) }}>
        <Button size="small" icon={<PlusOutlined />}>Shortcode</Button>
      </Dropdown>
      <Dropdown menu={{ items: dataKeys.slice(0, 18).map((dk) => ({ key: dk.key, label: `${dk.key} (${dk.preview.slice(0, 26)})`, onClick: () => insertDataRef(dk.key) })) }}>
        <Button size="small" icon={<DatabaseOutlined />}>Data Ref</Button>
      </Dropdown>
    </Flex>
  );
};

export interface HugoPageEditorProps {
  file: HugoFile;
  dataFiles: HugoDataFile[];
  layoutFiles: HugoLayoutFile[];
  mediaItems: HugoMediaItem[];
  configRaw: string;
  configPath: string;
  siteSchema: SiteSchemaBundle;
  userSettings: UserSettings;
  localChange?: LocalChangeItem;
  onBack: () => void;
  onAutoSaveFile: (path: string, nextRaw: string) => void;
  onRevertFile: (path: string) => void;
  onPushSingleFile: (path: string, message: string) => Promise<void>;
  onDeleteFile: (file: HugoFile) => void;
}

export const HugoPageEditor: React.FC<HugoPageEditorProps> = ({
  file, dataFiles, layoutFiles, mediaItems, configRaw, configPath, siteSchema, userSettings,
  localChange, onBack, onAutoSaveFile, onRevertFile, onPushSingleFile, onDeleteFile
}) => {
  const { message } = App.useApp();
  const [mode, setMode] = useState<'visual' | 'raw'>('visual');
  const [fmOpen, setFmOpen] = useState(false);
  const [diffOpen, setDiffOpen] = useState(false);
  const [commitMsg, setCommitMsg] = useState(`Update ${file.name}`);
  const [pushing, setPushing] = useState(false);
  const [rawText, setRawText] = useState(file.raw);
  const [editorResetNonce, setEditorResetNonce] = useState(0);

  useEffect(() => { setRawText(file.raw); setCommitMsg(`Update ${file.name}`); }, [file.path]);

  const templateSchema = file.frontmatter.layout
    ? layoutFiles.find((l) => l.name === file.frontmatter.layout || l.path.endsWith(`${file.frontmatter.layout}.html`))?.schema ||
      siteSchema.templateSchemas?.[`layouts/${file.frontmatter.layout}.html`]
    : undefined;

  const updateFrontmatter = (nextFm: HugoFrontmatter) => {
    const nextRaw = serializeHugoFile(nextFm, file.content, file.format);
    setRawText(nextRaw);
    onAutoSaveFile(file.path, nextRaw);
  };

  const wordCount = useMemo(() => (file.content || '').trim().split(/\s+/).filter(Boolean).length, [file.content]);
  const initialConfig = useMemo(() => ({
    namespace: `dw-${file.path}`,
    nodes: [HeadingNode, QuoteNode, ListNode, ListItemNode, CodeNode, LinkNode, HugoShortcodeNode, HugoDataRefNode],
    onError: (e: Error) => console.error(e),
    editorState: () => importMarkdownWithHugoNodes(file.content)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [file.path, mode, editorResetNonce]);

  const shellClass = `dw-editor-shell ${userSettings.editorWidth === 'narrow' ? 'dw-width-narrow' : userSettings.editorWidth === 'full' ? 'dw-width-full' : ''}`;

  return (
    <EditorSchemaContext.Provider value={{ dataFiles, layoutFiles, availableMedia: mediaItems, configRaw, configPath, siteSchema }}>
      <div className="dw-page-wrap">
        <Flex justify="space-between" align="center" wrap gap={10} style={{ marginBottom: 16 }}>
          <Space>
            <Button icon={<ArrowLeftOutlined />} onClick={onBack}>Back</Button>
            <Text strong>{file.frontmatter.title || file.name}</Text>
            <Text type="secondary" className="dw-mono" style={{ fontSize: 12 }}>{file.path}</Text>
            <Tag variant="filled" color="success">Auto-saved</Tag>
            {localChange && <Tag variant="filled" color="processing">Modified (+{localChange.additions} / -{localChange.deletions})</Tag>}
          </Space>
          <Space wrap>
            {userSettings.showReadingStats && <Text type="secondary" className="dw-tabular" style={{ fontSize: 12 }}>{wordCount} words</Text>}
            <Segmented size="small" value={mode} onChange={(v) => setMode(v as 'visual' | 'raw')} options={[{ label: 'Visual', value: 'visual', icon: <FileTextOutlined /> }, { label: 'Markdown', value: 'raw', icon: <CodeOutlined /> }]} />
            <Button icon={<SlidersOutlined />} onClick={() => setFmOpen(true)}>Frontmatter</Button>
            <Button type={localChange ? 'primary' : 'default'} icon={<DiffOutlined />} disabled={!localChange} onClick={() => setDiffOpen(true)}>Diff & Push</Button>
          </Space>
        </Flex>

        {mode === 'raw' ? (
          <div className={shellClass}>
            <TextArea className="dw-mono" value={rawText} spellCheck={false} autoSize={{ minRows: 22, maxRows: 48 }} onChange={(e) => { setRawText(e.target.value); onAutoSaveFile(file.path, e.target.value); }} />
          </div>
        ) : (
          <div className={shellClass}>
            <Title level={2} style={{ marginTop: 0, marginBottom: 16 }}>{file.frontmatter.title || file.name}</Title>
            <TemplateCustomEditor frontmatter={file.frontmatter} templateFields={templateSchema?.params || []} availableMedia={mediaItems} onChange={updateFrontmatter} />
            <LexicalComposer key={`${file.path}:${mode}:${editorResetNonce}`} initialConfig={initialConfig}>
              <EditorToolbar dataFiles={dataFiles} layoutFiles={layoutFiles} configRaw={configRaw} configPath={configPath} siteSchema={siteSchema} />
              <div style={{ position: 'relative' }}>
                <RichTextPlugin contentEditable={<ContentEditable className="dw-lexical-input" spellCheck={userSettings.spellCheck} />} placeholder={<div className="dw-lexical-placeholder">Write Markdown… hover any shortcode or data reference to edit inline.</div>} ErrorBoundary={LexicalErrorBoundary} />
              </div>
              <HistoryPlugin />
              <ListPlugin />
              <LinkPlugin />
              <OnChangePlugin ignoreSelectionChange onChange={(st) => st.read(() => {
                const full = serializeHugoFile(file.frontmatter, exportMarkdownWithHugoNodes(), file.format);
                setRawText(full);
                onAutoSaveFile(file.path, full);
              })} />
            </LexicalComposer>
          </div>
        )}

        <Drawer title="Frontmatter Metadata" open={fmOpen} onClose={() => setFmOpen(false)} size="default">
          <Form layout="vertical">
            <Form.Item label="Title"><Input value={file.frontmatter.title || ''} onChange={(e) => updateFrontmatter({ ...file.frontmatter, title: e.target.value })} /></Form.Item>
            <Form.Item label="Description"><TextArea rows={3} value={file.frontmatter.description || ''} onChange={(e) => updateFrontmatter({ ...file.frontmatter, description: e.target.value })} /></Form.Item>
            <Form.Item label="Date"><Input value={file.frontmatter.date || ''} onChange={(e) => updateFrontmatter({ ...file.frontmatter, date: e.target.value })} /></Form.Item>
            <Form.Item label="Author"><Input value={file.frontmatter.author || ''} onChange={(e) => updateFrontmatter({ ...file.frontmatter, author: e.target.value })} /></Form.Item>
            <Form.Item label="Tags"><Select mode="tags" value={Array.isArray(file.frontmatter.tags) ? file.frontmatter.tags : []} onChange={(tags) => updateFrontmatter({ ...file.frontmatter, tags })} /></Form.Item>
            <Form.Item label="Template Layout"><Input value={file.frontmatter.layout || ''} onChange={(e) => updateFrontmatter({ ...file.frontmatter, layout: e.target.value })} /></Form.Item>
            <Form.Item label="Draft"><Switch checked={Boolean(file.frontmatter.draft)} onChange={(draft) => updateFrontmatter({ ...file.frontmatter, draft })} /></Form.Item>
            <Popconfirm title="Delete this file?" okButtonProps={{ danger: true }} onConfirm={() => { setFmOpen(false); onDeleteFile(file); }}><Button danger block icon={<DeleteOutlined />}>Delete Page</Button></Popconfirm>
          </Form>
        </Drawer>

        <Modal title={`Local Changes · ${file.path}`} open={diffOpen} onCancel={() => setDiffOpen(false)} width={760} footer={[
          <Button key="revert" danger icon={<RollbackOutlined />} onClick={() => { onRevertFile(file.path); setEditorResetNonce((n) => n + 1); setDiffOpen(false); message.info('Reverted file to baseline'); }}>Revert File</Button>,
          <Button key="push" type="primary" loading={pushing} icon={<UploadOutlined />} onClick={async () => {
            setPushing(true);
            try { await onPushSingleFile(file.path, commitMsg || `Update ${file.name}`); setDiffOpen(false); } finally { setPushing(false); }
          }}>Push This File</Button>
        ]}>
          {localChange ? (
            <Space orientation="vertical" style={{ width: '100%' }} size={12}>
              <Space.Compact style={{ width: '100%' }}><Space.Addon>Commit message</Space.Addon><Input value={commitMsg} onChange={(e) => setCommitMsg(e.target.value)} /></Space.Compact>
              <div className="dw-diff-box">{localChange.patch.split('\n').map((line, i) => <div key={i} className={`dw-diff-line ${line.startsWith('+') ? 'add' : line.startsWith('-') ? 'del' : line.startsWith('@@') ? 'hunk' : ''}`}>{line}</div>)}</div>
            </Space>
          ) : <Alert type="info" showIcon title="No local changes vs baseline." />}
        </Modal>
      </div>
    </EditorSchemaContext.Provider>
  );
};
