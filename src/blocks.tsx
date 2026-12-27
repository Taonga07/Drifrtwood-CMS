import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { $createParagraphNode, $getNodeByKey, DecoratorNode, NodeKey, SerializedLexicalNode } from 'lexical';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import {
  Alert, Button, Checkbox, Flex, Form, Input, InputNumber, Modal, Popconfirm,
  Radio, Segmented, Select, Space, Switch, Tooltip, Typography
} from 'antd';
import {
  ArrowLeftOutlined, ArrowRightOutlined, CheckCircleOutlined, CheckOutlined,
  CloseCircleOutlined, CodeOutlined, DatabaseOutlined, DeleteOutlined,
  DownOutlined, ExclamationCircleOutlined, InfoCircleOutlined, LeftOutlined,
  PictureOutlined, PlayCircleFilled, PlusOutlined, ProfileOutlined,
  QuestionCircleOutlined, RightOutlined, SettingOutlined, SlidersOutlined, WarningOutlined
} from '@ant-design/icons';
import {
  BlockInstance, CalloutBlockInstance, ContainerFormatVariant, CustomBlockInstance,
  DEFAULT_FRONTMATTER_SCHEMA, FigureBlockInstance, FrontmatterFieldSchema, FrontmatterMap,
  FrontmatterValue, HugoDataFile, HugoLayoutFile, HugoMediaItem, PrimitiveFieldValue,
  QuizBlockInstance, QuizOptionItem, SchemaField, SiteSchemaBundle, SlidesBlockInstance,
  StructuredItemRecord, TabsBlockInstance, ValidationIssue, YouTubeBlockInstance
} from './types';
import {
  generateBlockId, getBlockSchema, getDataRefKey, listAllDataKeys,
  parseShortcodeToBlock, resolveDataPath, serializeBlockInstance,
  validateBlockInstance, validateFrontmatterValues
} from './hugo';

const { Text } = Typography;
const { TextArea } = Input;

/* ==================== EDITOR CONTEXT & MEDIA HELPER ==================== */

export interface EditorContextValue {
  readonly dataFiles: readonly HugoDataFile[];
  readonly layoutFiles: readonly HugoLayoutFile[];
  readonly availableMedia: readonly HugoMediaItem[];
  readonly configRaw: string;
  readonly configPath: string;
  readonly siteSchema: SiteSchemaBundle;
  readonly onResolveMedia?: (item: HugoMediaItem) => Promise<string | null>;
  readonly onEditBlockProperties?: (nodeKey: NodeKey, block: BlockInstance) => void;
}

export const EditorContext = createContext<EditorContextValue | null>(null);
export const useEditorContext = () => useContext(EditorContext);

export function resolveSiteMediaUrl(rawSrc: string, media: readonly HugoMediaItem[]): { matched: HugoMediaItem | undefined; src: string } {
  if (!rawSrc) return { matched: undefined, src: '' };
  const clean = rawSrc.replace(/^\/+/, '');
  const matched = media.find((m) => m.path.endsWith(clean) || `/${m.path.replace(/^(static|assets)\//, '')}` === rawSrc);
  return { matched, src: matched?.url || rawSrc };
}

function mediaOptions(media: readonly HugoMediaItem[]) {
  return media.map((m) => ({ value: '/' + m.path.replace(/^(static|assets)\//, ''), label: m.name }));
}

/* ==================== VALIDATION BADGE ==================== */

export const BlockValidationBadge: React.FC<{ readonly issues: readonly ValidationIssue[] }> = ({ issues }) => {
  if (issues.length === 0) return null;
  const content = (
    <div style={{ maxWidth: 320, fontSize: 12 }}>
      {issues.map((iss, idx) => (
        <div key={`${iss.path}-${idx}`} style={{ marginBottom: idx < issues.length - 1 ? 4 : 0 }}>{iss.message}</div>
      ))}
    </div>
  );
  return (
    <Tooltip title={content}>
      <span className="dw-validation-inline" role="alert">
        <WarningOutlined style={{ fontSize: 11 }} />
        <span>{issues.length} {issues.length === 1 ? 'issue' : 'issues'}</span>
      </span>
    </Tooltip>
  );
};

/* ==================== COLLAPSIBLE YAML FRONTMATTER PANEL ==================== */

function renderFrontmatterInput(
  field: FrontmatterFieldSchema,
  val: FrontmatterValue | undefined,
  mediaItems: readonly HugoMediaItem[],
  onSet: (key: string, next: FrontmatterValue | undefined) => void
) {
  if (field.type === 'boolean') return <Switch size="small" checked={Boolean(val)} onChange={(c) => onSet(field.key, c)} />;
  if (field.type === 'number') {
    return (
      <InputNumber
        style={{ width: '100%' }}
        value={typeof val === 'number' ? val : undefined}
        placeholder={field.placeholder}
        onChange={(num) => onSet(field.key, num === null || num === undefined || Number.isNaN(num) ? undefined : num)}
      />
    );
  }
  if (field.type === 'list') {
    const tags = Array.isArray(val) ? val.filter((v): v is string => typeof v === 'string') : [];
    return <Select mode="tags" style={{ width: '100%' }} placeholder={field.placeholder} value={tags} onChange={(t: string[]) => onSet(field.key, t)} />;
  }
  if (field.type === 'text') {
    return <TextArea rows={2} value={typeof val === 'string' ? val : ''} placeholder={field.placeholder} onChange={(e) => onSet(field.key, e.target.value)} />;
  }
  if (field.type === 'media') {
    return (
      <Space.Compact style={{ width: '100%' }}>
        <Input value={typeof val === 'string' ? val : ''} placeholder={field.placeholder} onChange={(e) => onSet(field.key, e.target.value)} />
        {mediaItems.length > 0 && (
          <Select style={{ width: 130 }} placeholder="Pick…" value={undefined} onChange={(v: string) => onSet(field.key, v)} options={mediaOptions(mediaItems)} />
        )}
      </Space.Compact>
    );
  }
  return <Input value={typeof val === 'string' || typeof val === 'number' ? String(val) : ''} placeholder={field.placeholder} onChange={(e) => onSet(field.key, e.target.value)} />;
}

export const FrontmatterPanel: React.FC<{
  readonly frontmatter: FrontmatterMap;
  readonly mediaItems: readonly HugoMediaItem[];
  readonly schema?: readonly FrontmatterFieldSchema[];
  readonly onChange: (next: FrontmatterMap) => void;
}> = ({ frontmatter, mediaItems, schema = DEFAULT_FRONTMATTER_SCHEMA, onChange }) => {
  const [expanded, setExpanded] = useState(false);
  const [newKey, setNewKey] = useState('');
  const [newVal, setNewVal] = useState('');

  const issues = useMemo(() => validateFrontmatterValues(frontmatter, schema), [frontmatter, schema]);
  const issueByKey = useMemo(() => new Map(issues.map((i) => [i.field, i])), [issues]);
  const standardKeys = useMemo(() => new Set(schema.map((f) => f.key)), [schema]);
  const extraKeys = useMemo(() => Object.keys(frontmatter).filter((k) => !standardKeys.has(k)), [frontmatter, standardKeys]);

  const setKey = (key: string, val: FrontmatterValue | undefined) => {
    const next: FrontmatterMap = { ...frontmatter };
    if (val === undefined || val === '') delete next[key];
    else next[key] = val;
    onChange(next);
  };

  const addParam = () => {
    const clean = newKey.trim();
    if (!clean) return;
    let parsed: FrontmatterValue = newVal;
    if (newVal === 'true') parsed = true;
    else if (newVal === 'false') parsed = false;
    else if (newVal.trim() !== '' && !Number.isNaN(Number(newVal))) parsed = Number(newVal);
    setKey(clean, parsed);
    setNewKey('');
    setNewVal('');
  };

  const summary = [
    frontmatter.draft ? 'Draft' : 'Published',
    typeof frontmatter.date === 'string' ? frontmatter.date.slice(0, 10) : null,
    typeof frontmatter.layout === 'string' ? `${frontmatter.layout} layout` : null,
    extraKeys.length > 0 ? `${extraKeys.length} extra ${extraKeys.length === 1 ? 'param' : 'params'}` : null
  ].filter(Boolean).join(' · ');

  return (
    <div className="dw-template-panel">
      <button type="button" className="dw-template-panel-toggle" onClick={() => setExpanded((v) => !v)} aria-expanded={expanded}>
        <Flex align="center" gap={8} style={{ minWidth: 0 }}>
          <SlidersOutlined style={{ color: 'var(--accent)', fontSize: 12 }} />
          <span style={{ fontWeight: 500, color: 'var(--text-primary)' }}>YAML Frontmatter</span>
          <span style={{ color: 'var(--text-muted)', fontSize: 12 }} className="dw-tabular">{summary}</span>
          {issues.length > 0 && (
            <span className="dw-validation-inline" role="alert">
              <WarningOutlined style={{ fontSize: 11 }} />
              <span>{issues.length} {issues.length === 1 ? 'error' : 'errors'}</span>
            </span>
          )}
        </Flex>
        {expanded ? <DownOutlined style={{ fontSize: 11 }} /> : <RightOutlined style={{ fontSize: 11 }} />}
      </button>

      {expanded && (
        <div style={{ padding: '14px 16px 16px', borderTop: '1px solid var(--border-hairline)', background: 'var(--bg-surface)' }}>
          <Form layout="vertical" size="small">
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '4px 12px' }}>
              {schema.map((field) => {
                const err = issueByKey.get(field.key)?.message;
                return (
                  <Form.Item key={field.key} label={field.label} required={field.validation?.required} validateStatus={err ? 'error' : undefined} help={err || field.description} style={{ marginBottom: 10 }}>
                    {renderFrontmatterInput(field, frontmatter[field.key], mediaItems, setKey)}
                  </Form.Item>
                );
              })}
            </div>

            <div style={{ marginTop: 10, paddingTop: 12, borderTop: '1px solid var(--border-hairline)' }}>
              <Text strong style={{ fontSize: 12.5, display: 'block', marginBottom: 8 }}>Extra & Global Parameters</Text>
              {extraKeys.length > 0 && (
                <Space orientation="vertical" size={6} style={{ width: '100%', marginBottom: 10 }}>
                  {extraKeys.map((k) => {
                    const v = frontmatter[k];
                    const isComplex = typeof v === 'object' && v !== null;
                    return (
                      <Flex key={k} gap={8} align="center">
                        <span className="dw-mono" style={{ minWidth: 130, fontSize: 12, color: 'var(--text-secondary)' }}>{k}</span>
                        <Input
                          size="small"
                          style={{ flex: 1 }}
                          value={isComplex ? JSON.stringify(v) : v === null ? '' : String(v)}
                          onChange={(e) => {
                            if (!isComplex) { setKey(k, e.target.value); return; }
                            try { setKey(k, JSON.parse(e.target.value) as FrontmatterValue); } catch { /* wait for valid JSON */ }
                          }}
                        />
                        <Button size="small" type="text" danger icon={<DeleteOutlined />} onClick={() => setKey(k, undefined)} />
                      </Flex>
                    );
                  })}
                </Space>
              )}
              <Flex gap={8} wrap>
                <Input size="small" className="dw-mono" style={{ width: 170 }} placeholder="param_key" value={newKey} onChange={(e) => setNewKey(e.target.value)} onPressEnter={addParam} />
                <Input size="small" style={{ flex: 1, minWidth: 180 }} placeholder="Value (string, number, true/false)" value={newVal} onChange={(e) => setNewVal(e.target.value)} onPressEnter={addParam} />
                <Button size="small" icon={<PlusOutlined />} onClick={addParam}>Add parameter</Button>
              </Flex>
            </div>
          </Form>
        </div>
      )}
    </div>
  );
};

/* ==================== SHARED CONTAINER HEADER ==================== */

function ContainerHeader(props: {
  icon: React.ReactNode;
  title: string;
  meta: string;
  issues: readonly ValidationIssue[];
  formatVariant?: ContainerFormatVariant;
  onFormatChange?: (next: ContainerFormatVariant) => void;
  showRaw: boolean;
  onToggleRaw: () => void;
  onEditProps?: () => void;
  onRemove: () => void;
  extraControls?: React.ReactNode;
}) {
  return (
    <div className="dw-container-header">
      <Flex align="center" gap={8} style={{ minWidth: 0 }}>
        {props.icon}
        <Text strong style={{ fontSize: 13 }}>{props.title}</Text>
        <span className="dw-container-meta dw-tabular">{props.meta}</span>
        <BlockValidationBadge issues={props.issues} />
      </Flex>
      <Space size={4} wrap>
        {props.extraControls}
        {props.formatVariant && props.onFormatChange && (
          <Segmented
            size="small"
            value={props.formatVariant}
            onChange={(val) => props.onFormatChange?.(val as ContainerFormatVariant)}
            options={[{ label: 'Nested', value: 'nested-shortcodes' }, { label: 'Indented', value: 'indented-sections' }]}
          />
        )}
        <Button size="small" type={props.showRaw ? 'primary' : 'text'} icon={<CodeOutlined />} title="Toggle compiled Hugo shortcode" onClick={props.onToggleRaw} />
        {props.onEditProps && <Button size="small" type="text" icon={<SettingOutlined />} title="Block properties" onClick={props.onEditProps} />}
        <Popconfirm title="Delete this block?" okButtonProps={{ danger: true }} onConfirm={props.onRemove}>
          <Button size="small" type="text" danger icon={<DeleteOutlined />} />
        </Popconfirm>
      </Space>
    </div>
  );
}

/* ==================== INTERACTIVE CONTAINER BLOCK VIEWS ==================== */

function TabsBlockView({ nodeKey, block, onChange, onRemove }: { nodeKey: NodeKey; block: TabsBlockInstance; onChange: (b: TabsBlockInstance) => void; onRemove: () => void }) {
  const ctx = useEditorContext();
  const [activeIdx, setActiveIdx] = useState(Math.min(block.defaultTab, Math.max(0, block.tabs.length - 1)));
  const [showRaw, setShowRaw] = useState(false);
  const safeIdx = Math.min(activeIdx, Math.max(0, block.tabs.length - 1));
  const activeTab = block.tabs[safeIdx];
  const issues = useMemo(() => validateBlockInstance(block), [block]);
  const tabErr = (idx: number) => issues.find((iss) => iss.path === `tabs[${idx}].title`)?.message;

  const updateTab = (idx: number, patch: { title?: string; content?: string }) =>
    onChange({ ...block, tabs: block.tabs.map((t, i) => (i === idx ? { ...t, ...patch } : t)) });
  const moveTab = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= block.tabs.length) return;
    const next = [...block.tabs];
    const [moved] = next.splice(idx, 1);
    next.splice(target, 0, moved);
    onChange({ ...block, tabs: next });
    setActiveIdx(target);
  };
  const addTab = () => {
    const next = [...block.tabs, { id: generateBlockId('tab'), title: `Tab ${block.tabs.length + 1}`, content: '' }];
    onChange({ ...block, tabs: next });
    setActiveIdx(next.length - 1);
  };
  const deleteTab = (idx: number) => {
    if (block.tabs.length <= 1) return;
    const next = block.tabs.filter((_, i) => i !== idx);
    onChange({ ...block, tabs: next, defaultTab: Math.min(block.defaultTab, next.length - 1) });
    setActiveIdx(Math.max(0, Math.min(safeIdx, next.length - 1)));
  };

  return (
    <div className={`dw-container-block ${issues.length > 0 ? 'has-error' : ''}`} contentEditable={false}>
      <ContainerHeader
        icon={<ProfileOutlined style={{ color: 'var(--accent)', fontSize: 13 }} />}
        title={block.title || 'Tabs'}
        meta={`${block.tabs.length} ${block.tabs.length === 1 ? 'tab' : 'tabs'} · ${block.formatVariant}`}
        issues={issues}
        formatVariant={block.formatVariant}
        onFormatChange={(formatVariant) => onChange({ ...block, formatVariant })}
        showRaw={showRaw}
        onToggleRaw={() => setShowRaw((v) => !v)}
        onEditProps={ctx?.onEditBlockProperties ? () => ctx.onEditBlockProperties?.(nodeKey, block) : undefined}
        onRemove={onRemove}
      />
      {showRaw ? <pre className="dw-container-raw">{serializeBlockInstance(block)}</pre> : (
        <div className="dw-container-body">
          <div className="dw-tabs-strip">
            {block.tabs.map((tab, idx) => (
              <button key={tab.id} type="button" className={`dw-tab-btn ${idx === safeIdx ? 'is-active' : ''}`} onClick={() => setActiveIdx(idx)}>{tab.title || `Tab ${idx + 1}`}</button>
            ))}
            <button type="button" className="dw-tab-add" onClick={addTab}><PlusOutlined style={{ fontSize: 11 }} /> Add tab</button>
          </div>
          {activeTab && (
            <div style={{ paddingTop: 12 }}>
              <Flex gap={8} align="center" style={{ marginBottom: 8 }} wrap>
                <Input size="small" style={{ flex: 1, minWidth: 160 }} value={activeTab.title} status={tabErr(safeIdx) ? 'error' : undefined} placeholder="Tab title" onChange={(e) => updateTab(safeIdx, { title: e.target.value })} />
                <Space size={4}>
                  <Button size="small" icon={<ArrowLeftOutlined />} disabled={safeIdx === 0} onClick={() => moveTab(safeIdx, -1)} />
                  <Button size="small" icon={<ArrowRightOutlined />} disabled={safeIdx === block.tabs.length - 1} onClick={() => moveTab(safeIdx, 1)} />
                  <Button size="small" danger type="text" icon={<DeleteOutlined />} disabled={block.tabs.length <= 1} onClick={() => deleteTab(safeIdx)} />
                </Space>
              </Flex>
              {tabErr(safeIdx) && <div className="dw-field-error">{tabErr(safeIdx)}</div>}
              <TextArea autoSize={{ minRows: 3, maxRows: 12 }} value={activeTab.content} placeholder="Write Markdown content for this tab…" onChange={(e) => updateTab(safeIdx, { content: e.target.value })} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function SlidesBlockView({ nodeKey, block, onChange, onRemove }: { nodeKey: NodeKey; block: SlidesBlockInstance; onChange: (b: SlidesBlockInstance) => void; onRemove: () => void }) {
  const ctx = useEditorContext();
  const [idx, setIdx] = useState(0);
  const [showRaw, setShowRaw] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const [resolvedUrl, setResolvedUrl] = useState<string | null>(null);
  const safeIdx = Math.min(idx, Math.max(0, block.slides.length - 1));
  const slide = block.slides[safeIdx];
  const issues = useMemo(() => validateBlockInstance(block), [block]);
  const mediaInfo = resolveSiteMediaUrl(slide?.image || '', ctx?.availableMedia || []);
  const displaySrc = resolvedUrl || mediaInfo.src;

  useEffect(() => { setImgFailed(false); setResolvedUrl(null); }, [slide?.image, mediaInfo.matched?.url]);
  const slideErr = (field: string) => issues.find((i) => i.path === `slides[${safeIdx}].${field}`)?.message;

  const updateSlide = (patch: Partial<typeof slide>) =>
    onChange({ ...block, slides: block.slides.map((s, si) => (si === safeIdx ? { ...s, ...patch } : s)) });
  const moveSlide = (dir: -1 | 1) => {
    const target = safeIdx + dir;
    if (target < 0 || target >= block.slides.length) return;
    const next = [...block.slides];
    const [moved] = next.splice(safeIdx, 1);
    next.splice(target, 0, moved);
    onChange({ ...block, slides: next });
    setIdx(target);
  };
  const addSlide = () => {
    const next = [...block.slides, { id: generateBlockId('slide'), title: `Slide ${block.slides.length + 1}`, caption: '', image: '', content: '' }];
    onChange({ ...block, slides: next });
    setIdx(next.length - 1);
  };
  const deleteSlide = () => {
    if (block.slides.length <= 1) return;
    const next = block.slides.filter((_, si) => si !== safeIdx);
    onChange({ ...block, slides: next });
    setIdx(Math.max(0, Math.min(safeIdx, next.length - 1)));
  };

  return (
    <div className={`dw-container-block ${issues.length > 0 ? 'has-error' : ''}`} contentEditable={false}>
      <ContainerHeader
        icon={<PictureOutlined style={{ color: 'var(--accent)', fontSize: 13 }} />}
        title={block.title || 'Slides'}
        meta={`${safeIdx + 1} / ${block.slides.length} · ${block.formatVariant}`}
        issues={issues}
        formatVariant={block.formatVariant}
        onFormatChange={(formatVariant) => onChange({ ...block, formatVariant })}
        showRaw={showRaw}
        onToggleRaw={() => setShowRaw((v) => !v)}
        onEditProps={ctx?.onEditBlockProperties ? () => ctx.onEditBlockProperties?.(nodeKey, block) : undefined}
        onRemove={onRemove}
      />
      {showRaw ? <pre className="dw-container-raw">{serializeBlockInstance(block)}</pre> : slide && (
        <div className="dw-container-body">
          <div className="dw-slide-stage">
            {displaySrc && !imgFailed ? (
              <img
                src={displaySrc} alt={slide.title || 'Slide image'} referrerPolicy="no-referrer"
                style={{ width: '100%', maxHeight: 240, objectFit: 'cover', display: 'block' }}
                onError={async () => {
                  if (!resolvedUrl && mediaInfo.matched && ctx?.onResolveMedia) {
                    const url = await ctx.onResolveMedia(mediaInfo.matched);
                    if (url) { setResolvedUrl(url); return; }
                  }
                  setImgFailed(true);
                }}
              />
            ) : (
              <Flex align="center" justify="center" vertical style={{ height: 112, color: 'var(--text-muted)', gap: 4 }}>
                <PictureOutlined style={{ fontSize: 18 }} />
                <span style={{ fontSize: 12 }}>{slide.image ? 'Image preview unavailable' : 'Optional slide image'}</span>
              </Flex>
            )}
            <button type="button" className="dw-slide-nav is-prev" disabled={safeIdx === 0} onClick={() => setIdx((i) => Math.max(0, i - 1))} aria-label="Previous slide"><LeftOutlined /></button>
            <button type="button" className="dw-slide-nav is-next" disabled={safeIdx === block.slides.length - 1} onClick={() => setIdx((i) => Math.min(block.slides.length - 1, i + 1))} aria-label="Next slide"><RightOutlined /></button>
          </div>
          <Flex justify="space-between" align="center" style={{ margin: '10px 0 12px' }} wrap gap={8}>
            <Flex align="center" gap={6}>
              {block.slides.map((s, i) => (
                <button key={s.id} type="button" className={`dw-slide-dot ${i === safeIdx ? 'is-active' : ''}`} onClick={() => setIdx(i)} aria-label={`Slide ${i + 1}`} />
              ))}
            </Flex>
            <Space size={4}>
              <Button size="small" icon={<LeftOutlined />} disabled={safeIdx === 0} onClick={() => moveSlide(-1)} />
              <Button size="small" icon={<RightOutlined />} disabled={safeIdx === block.slides.length - 1} onClick={() => moveSlide(1)} />
              <Button size="small" icon={<PlusOutlined />} onClick={addSlide}>Add slide</Button>
              <Button size="small" danger type="text" icon={<DeleteOutlined />} disabled={block.slides.length <= 1} onClick={deleteSlide} />
            </Space>
          </Flex>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 8, marginBottom: 8 }}>
            <div>
              <Input size="small" placeholder="Slide title" value={slide.title} status={slideErr('title') ? 'error' : undefined} onChange={(e) => updateSlide({ title: e.target.value })} />
              {slideErr('title') && <div className="dw-field-error">{slideErr('title')}</div>}
            </div>
            <Input size="small" placeholder="Caption (optional)" value={slide.caption} onChange={(e) => updateSlide({ caption: e.target.value })} />
            <div style={{ gridColumn: '1 / -1' }}>
              <Space.Compact style={{ width: '100%' }} size="small">
                <Input placeholder="/images/slide.jpg or https://…" value={slide.image} status={slideErr('image') ? 'error' : undefined} onChange={(e) => updateSlide({ image: e.target.value })} />
                {(ctx?.availableMedia.length || 0) > 0 && (
                  <Select size="small" style={{ width: 150 }} placeholder="Pick image…" value={undefined} onChange={(image: string) => updateSlide({ image })} options={mediaOptions(ctx!.availableMedia)} />
                )}
              </Space.Compact>
              {slideErr('image') && <div className="dw-field-error">{slideErr('image')}</div>}
            </div>
          </div>
          <TextArea autoSize={{ minRows: 2, maxRows: 8 }} placeholder="Slide content (Markdown)…" value={slide.content} onChange={(e) => updateSlide({ content: e.target.value })} />
        </div>
      )}
    </div>
  );
}

function QuizBlockView({ nodeKey, block, onChange, onRemove }: { nodeKey: NodeKey; block: QuizBlockInstance; onChange: (b: QuizBlockInstance) => void; onRemove: () => void }) {
  const ctx = useEditorContext();
  const [showRaw, setShowRaw] = useState(false);
  const [previewMode, setPreviewMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [submitted, setSubmitted] = useState(false);
  const issues = useMemo(() => validateBlockInstance(block), [block]);
  const issueFor = (path: string) => issues.find((i) => i.path === path)?.message;

  const updateOption = (idx: number, patch: Partial<QuizOptionItem>) => {
    const options = block.options.map((opt, i) => {
      if (i === idx) return { ...opt, ...patch };
      return patch.correct === true && !block.multiple ? { ...opt, correct: false } : opt;
    });
    onChange({ ...block, options });
  };
  const toggleMultiple = (multiple: boolean) => {
    let seen = false;
    const options = block.options.map((o) => {
      if (!multiple && o.correct) { if (seen) return { ...o, correct: false }; seen = true; }
      return o;
    });
    onChange({ ...block, multiple, options });
    setSelectedIds([]); setSubmitted(false);
  };
  const isCorrect = useMemo(() => {
    const expected = new Set(block.options.filter((o) => o.correct).map((o) => o.id));
    return expected.size === selectedIds.length && selectedIds.every((id) => expected.has(id));
  }, [block.options, selectedIds]);

  return (
    <div className={`dw-container-block ${issues.length > 0 ? 'has-error' : ''}`} contentEditable={false}>
      <ContainerHeader
        icon={<QuestionCircleOutlined style={{ color: 'var(--accent)', fontSize: 13 }} />}
        title="Multiple-Choice Quiz"
        meta={block.quizId}
        issues={issues}
        formatVariant={block.formatVariant}
        onFormatChange={(formatVariant) => onChange({ ...block, formatVariant })}
        showRaw={showRaw}
        onToggleRaw={() => setShowRaw((v) => !v)}
        onEditProps={ctx?.onEditBlockProperties ? () => ctx.onEditBlockProperties?.(nodeKey, block) : undefined}
        onRemove={onRemove}
        extraControls={
          <Segmented
            size="small" value={previewMode ? 'preview' : 'edit'}
            onChange={(v) => { setPreviewMode(v === 'preview'); setSubmitted(false); }}
            options={[{ label: 'Edit', value: 'edit' }, { label: 'Try it', value: 'preview' }]}
          />
        }
      />
      {showRaw ? <pre className="dw-container-raw">{serializeBlockInstance(block)}</pre> : previewMode ? (
        <div className="dw-container-body">
          <div style={{ fontWeight: 600, fontSize: 15, marginBottom: 12, color: 'var(--text-primary)' }}>{block.question}</div>
          <Space orientation="vertical" size={8} style={{ width: '100%' }}>
            {block.options.map((opt) => {
              const selected = selectedIds.includes(opt.id);
              return (
                <div
                  key={opt.id}
                  onClick={() => {
                    setSubmitted(false);
                    setSelectedIds((prev) => block.multiple ? (prev.includes(opt.id) ? prev.filter((id) => id !== opt.id) : [...prev, opt.id]) : [opt.id]);
                  }}
                  style={{ padding: '9px 12px', borderRadius: 7, border: `1px solid ${selected ? 'var(--accent)' : 'var(--border-hairline)'}`, background: selected ? 'var(--accent-soft)' : 'var(--bg-subdued)', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 10 }}
                >
                  {block.multiple ? <Checkbox checked={selected} /> : <Radio checked={selected} />}
                  <span style={{ flex: 1, fontSize: 14 }}>{opt.label || opt.id}</span>
                  {submitted && (opt.correct ? <CheckCircleOutlined style={{ color: '#059669' }} /> : selected ? <CloseCircleOutlined style={{ color: '#dc2626' }} /> : null)}
                </div>
              );
            })}
          </Space>
          <Flex align="center" gap={12} style={{ marginTop: 12 }} wrap>
            <Button size="small" type="primary" disabled={selectedIds.length === 0} onClick={() => setSubmitted(true)}>Check answer</Button>
            {submitted && <span style={{ fontSize: 13, fontWeight: 500, color: isCorrect ? '#059669' : '#dc2626' }}>{isCorrect ? 'Correct answer' : 'Not quite — review the highlighted choice'}</span>}
          </Flex>
          {submitted && block.explanation && (
            <div style={{ marginTop: 10, padding: '10px 12px', borderRadius: 7, background: 'var(--bg-subdued)', border: '1px solid var(--border-hairline)', fontSize: 13, color: 'var(--text-secondary)' }}>{block.explanation}</div>
          )}
        </div>
      ) : (
        <div className="dw-container-body">
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', gap: 10, alignItems: 'center', marginBottom: 10 }}>
            <div>
              <Input size="small" className="dw-mono" prefix="ID:" value={block.quizId} status={issueFor('quizId') ? 'error' : undefined} onChange={(e) => onChange({ ...block, quizId: e.target.value })} />
              {issueFor('quizId') && <div className="dw-field-error">{issueFor('quizId')}</div>}
            </div>
            <Flex align="center" gap={6}>
              <Text style={{ fontSize: 12, color: 'var(--text-secondary)' }}>Multiple correct</Text>
              <Switch size="small" checked={block.multiple} onChange={toggleMultiple} />
            </Flex>
          </div>
          <div style={{ marginBottom: 12 }}>
            <TextArea autoSize={{ minRows: 1, maxRows: 4 }} value={block.question} status={issueFor('question') ? 'error' : undefined} placeholder="Write your quiz question prompt…" onChange={(e) => onChange({ ...block, question: e.target.value })} />
            {issueFor('question') && <div className="dw-field-error">{issueFor('question')}</div>}
          </div>
          <Flex justify="space-between" align="center" style={{ marginBottom: 6 }}>
            <Text strong style={{ fontSize: 12 }}>Answer Options ({block.options.length})</Text>
            <Button size="small" type="dashed" icon={<PlusOutlined />} onClick={() => onChange({ ...block, options: [...block.options, { id: `opt-${block.options.length + 1}`, label: '', correct: false, score: 0 }] })}>Add option</Button>
          </Flex>
          {issueFor('options') && <div className="dw-field-error" style={{ marginBottom: 6 }}>{issueFor('options')}</div>}
          <Space orientation="vertical" size={6} style={{ width: '100%', marginBottom: 10 }}>
            {block.options.map((opt, idx) => {
              const rowErr = [issueFor(`options[${idx}].id`), issueFor(`options[${idx}].label`), issueFor(`options[${idx}].score`)].filter(Boolean).join(' ');
              return (
                <div key={`${idx}`}>
                  <Flex gap={6} align="center" wrap>
                    <button type="button" className={`dw-quiz-correct-toggle ${opt.correct ? 'is-correct' : ''}`} onClick={() => updateOption(idx, { correct: !opt.correct })}>{opt.correct ? 'Correct' : 'Wrong'}</button>
                    <Input size="small" className="dw-mono" style={{ width: 82 }} placeholder="id" value={opt.id} status={issueFor(`options[${idx}].id`) ? 'error' : undefined} onChange={(e) => updateOption(idx, { id: e.target.value })} />
                    <Input size="small" style={{ flex: 1, minWidth: 160 }} placeholder="Option label" value={opt.label} status={issueFor(`options[${idx}].label`) ? 'error' : undefined} onChange={(e) => updateOption(idx, { label: e.target.value })} />
                    <InputNumber size="small" style={{ width: 72 }} value={opt.score} status={issueFor(`options[${idx}].score`) ? 'error' : undefined} onChange={(v) => { if (v !== null && v !== undefined && !Number.isNaN(v)) updateOption(idx, { score: v }); }} />
                    <Button size="small" type="text" danger icon={<DeleteOutlined />} disabled={block.options.length <= 2} onClick={() => onChange({ ...block, options: block.options.filter((_, i) => i !== idx) })} />
                  </Flex>
                  {rowErr && <div className="dw-field-error">{rowErr}</div>}
                </div>
              );
            })}
          </Space>
          <Input size="small" placeholder="Optional explanation shown after answering…" value={block.explanation} onChange={(e) => onChange({ ...block, explanation: e.target.value })} />
        </div>
      )}
    </div>
  );
}

/* ==================== STANDARD & CUSTOM SHORTCODE BLOCK VIEW ==================== */

function renderSchemaFieldInput(field: SchemaField, val: PrimitiveFieldValue | undefined, onVal: (next: PrimitiveFieldValue) => void, onTrackOpen: (o: boolean) => void) {
  if (field.type === 'boolean') return <Switch size="small" checked={Boolean(val)} onChange={onVal} />;
  if (field.type === 'number') return <InputNumber size="small" style={{ width: '100%' }} value={typeof val === 'number' ? val : Number(val || 0)} onChange={(n) => onVal(n === null || Number.isNaN(n) ? 0 : n)} />;
  if (field.type === 'select') return <Select size="small" value={val !== undefined ? String(val) : undefined} onOpenChange={onTrackOpen} onChange={(v: string) => onVal(v)} options={field.options.map((o) => ({ label: o, value: o }))} />;
  if (field.type === 'text') return <TextArea rows={field.rows || 2} value={val !== undefined ? String(val) : ''} onChange={(e) => onVal(e.target.value)} />;
  const ph = field.type !== 'nested-blocks' ? field.placeholder || field.key : field.key;
  return <Input size="small" value={val !== undefined ? String(val) : ''} placeholder={ph} onChange={(e) => onVal(e.target.value)} />;
}

function StandardShortcodeView({ nodeKey, block, onChange, onRemove }: {
  nodeKey: NodeKey;
  block: CalloutBlockInstance | FigureBlockInstance | YouTubeBlockInstance | CustomBlockInstance;
  onChange: (next: BlockInstance) => void;
  onRemove: () => void;
}) {
  const ctx = useEditorContext();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [openMenus, setOpenMenus] = useState(0);
  const [rawMode, setRawMode] = useState(false);
  const [rawDraft, setRawDraft] = useState(() => serializeBlockInstance(block));
  const [imgFailed, setImgFailed] = useState(false);
  const [resolvedUrl, setResolvedUrl] = useState<string | null>(null);

  const compiled = useMemo(() => serializeBlockInstance(block), [block]);
  useEffect(() => { if (!rawMode) setRawDraft(compiled); }, [compiled, rawMode]);

  const issues = useMemo(() => validateBlockInstance(block, getBlockSchema), [block]);
  const issueFor = (p: string) => issues.find((i) => i.path === p)?.message;
  const isEditing = hovered || focused || openMenus > 0 || rawMode || issues.length > 0;
  const rawSrc = block.type === 'figure' ? block.src : '';
  const { matched: matchedMedia, src: baseSrc } = resolveSiteMediaUrl(rawSrc, ctx?.availableMedia || []);
  const displaySrc = resolvedUrl || baseSrc;
  useEffect(() => { setImgFailed(false); setResolvedUrl(null); }, [rawSrc, matchedMedia?.url]);
  const trackOpen = (o: boolean) => setOpenMenus((c) => (o ? c + 1 : Math.max(0, c - 1)));

  const renderResting = () => {
    if (block.type === 'youtube') {
      const thumb = block.videoId ? `https://i.ytimg.com/vi/${block.videoId}/hqdefault.jpg` : '';
      return (
        <div style={{ borderRadius: 8, overflow: 'hidden', border: '1px solid var(--border-hairline)', background: '#0f172a', color: '#f8fafc' }}>
          <div style={{ position: 'relative', aspectRatio: '16 / 9', maxHeight: 260, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
            {thumb && <img src={thumb} alt={block.title || 'YouTube'} referrerPolicy="no-referrer" style={{ width: '100%', height: '100%', objectFit: 'cover', opacity: 0.85 }} />}
            <PlayCircleFilled style={{ position: 'absolute', fontSize: 48, color: '#ffffff', opacity: 0.92 }} />
          </div>
          <Flex justify="space-between" align="center" style={{ padding: '8px 12px', background: 'var(--bg-subdued)', color: 'var(--text-secondary)', fontSize: 12 }}>
            <span>{block.title || `YouTube: ${block.videoId || 'Add ID'}`}</span>
            <span style={{ color: 'var(--text-muted)' }}>Hover to edit</span>
          </Flex>
        </div>
      );
    }
    if (block.type === 'callout') {
      const toneColor = block.tone === 'warning' ? '#d97706' : block.tone === 'danger' ? '#dc2626' : block.tone === 'tip' ? '#059669' : 'var(--accent)';
      const ToneIcon = block.tone === 'warning' ? <WarningOutlined /> : block.tone === 'danger' ? <ExclamationCircleOutlined /> : <InfoCircleOutlined />;
      return (
        <div style={{ borderRadius: 8, padding: '14px 16px', border: '1px solid var(--border-hairline)', background: 'var(--bg-subdued)' }}>
          <Flex align="center" gap={8} style={{ color: toneColor, fontWeight: 600, fontSize: 14, marginBottom: block.body ? 4 : 0 }}>
            {ToneIcon}<span>{block.title || block.tone.charAt(0).toUpperCase() + block.tone.slice(1)}</span>
          </Flex>
          {block.body && <div style={{ color: 'var(--text-primary)', fontSize: 14.5, lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>{block.body}</div>}
        </div>
      );
    }
    if (block.type === 'figure') {
      return (
        <div style={{ borderRadius: 8, border: '1px solid var(--border-hairline)', overflow: 'hidden', background: 'var(--bg-subdued)' }}>
          {displaySrc && !imgFailed ? (
            <img
              src={displaySrc} alt={block.alt || ''} referrerPolicy="no-referrer" style={{ width: '100%', maxHeight: 300, objectFit: 'contain', display: 'block' }}
              onError={async () => {
                if (!resolvedUrl && matchedMedia && ctx?.onResolveMedia) {
                  const url = await ctx.onResolveMedia(matchedMedia);
                  if (url) { setResolvedUrl(url); return; }
                }
                setImgFailed(true);
              }}
            />
          ) : (
            <Flex align="center" justify="center" style={{ height: 110, color: 'var(--text-muted)' }}>
              <Space><PictureOutlined /><span>{displaySrc ? 'Image preview unavailable' : 'Select an image'}</span></Space>
            </Flex>
          )}
          {(block.caption || block.src) && <div style={{ padding: '8px 12px', fontSize: 12.5, color: 'var(--text-secondary)' }}>{block.caption || block.src}</div>}
        </div>
      );
    }
    const schema = getBlockSchema(block.schemaType) || getBlockSchema(block.shortcodeName);
    return (
      <div style={{ borderRadius: 8, padding: '12px 14px', border: '1px solid var(--border-hairline)', background: 'var(--bg-subdued)' }}>
        <Flex justify="space-between" align="center">
          <Space size={8}><Text strong style={{ fontSize: 14 }}>{schema?.label || block.shortcodeName}</Text><span className="dw-container-meta dw-mono">{block.formatVariant}</span></Space>
          <Text type="secondary" style={{ fontSize: 12 }}>Hover to edit</Text>
        </Flex>
        {block.items.length > 0 ? <div style={{ marginTop: 8, fontSize: 13, color: 'var(--text-secondary)' }}>{block.items.length} sections: {block.items.map((it) => String(it.fields.title || it.id)).join(' · ')}</div>
          : block.body ? <div style={{ marginTop: 6, fontSize: 13.5, whiteSpace: 'pre-wrap' }}>{block.body}</div> : null}
      </div>
    );
  };

  const renderEditForm = () => {
    if (block.type === 'callout') {
      return (
        <Form layout="vertical" size="small">
          <div style={{ display: 'grid', gridTemplateColumns: '140px minmax(0, 1fr)', gap: 10 }}>
            <Form.Item label="Tone" style={{ marginBottom: 8 }}>
              <Select size="small" value={block.tone} onOpenChange={trackOpen} onChange={(tone: CalloutBlockInstance['tone']) => onChange({ ...block, tone })} options={['info', 'tip', 'warning', 'danger'].map((t) => ({ value: t, label: t }))} />
            </Form.Item>
            <Form.Item label="Heading" validateStatus={issueFor('title') ? 'error' : undefined} help={issueFor('title')} style={{ marginBottom: 8 }}>
              <Input value={block.title} onChange={(e) => onChange({ ...block, title: e.target.value })} />
            </Form.Item>
          </div>
          <Form.Item label="Body" required validateStatus={issueFor('body') ? 'error' : undefined} help={issueFor('body')} style={{ marginBottom: 0 }}>
            <TextArea autoSize={{ minRows: 2, maxRows: 8 }} value={block.body} onChange={(e) => onChange({ ...block, body: e.target.value })} />
          </Form.Item>
        </Form>
      );
    }
    if (block.type === 'figure') {
      return (
        <Form layout="vertical" size="small">
          <Form.Item label="Image Path" required validateStatus={issueFor('src') ? 'error' : undefined} help={issueFor('src')} style={{ marginBottom: 8 }}>
            <Space orientation="vertical" style={{ width: '100%' }} size={4}>
              <Input value={block.src} onChange={(e) => onChange({ ...block, src: e.target.value })} placeholder="/images/photo.png" />
              {(ctx?.availableMedia.length || 0) > 0 && <Select size="small" placeholder="Choose site image…" onOpenChange={trackOpen} onChange={(src: string) => onChange({ ...block, src })} options={mediaOptions(ctx!.availableMedia)} />}
            </Space>
          </Form.Item>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <Form.Item label="Alt text" style={{ marginBottom: 0 }}><Input value={block.alt} onChange={(e) => onChange({ ...block, alt: e.target.value })} /></Form.Item>
            <Form.Item label="Caption" style={{ marginBottom: 0 }}><Input value={block.caption} onChange={(e) => onChange({ ...block, caption: e.target.value })} /></Form.Item>
          </div>
        </Form>
      );
    }
    if (block.type === 'youtube') {
      return (
        <Form layout="vertical" size="small">
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <Form.Item label="Video ID" required validateStatus={issueFor('videoId') ? 'error' : undefined} help={issueFor('videoId')} style={{ marginBottom: 0 }}>
              <Input value={block.videoId} onChange={(e) => onChange({ ...block, videoId: e.target.value })} placeholder="dQw4w9WgXcQ" />
            </Form.Item>
            <Form.Item label="Title" style={{ marginBottom: 0 }}><Input value={block.title} onChange={(e) => onChange({ ...block, title: e.target.value })} /></Form.Item>
          </div>
        </Form>
      );
    }

    const schema = getBlockSchema(block.schemaType) || getBlockSchema(block.shortcodeName);
    const updateItem = (idx: number, patch: Partial<StructuredItemRecord>) =>
      onChange({ ...block, items: block.items.map((it, i) => (i === idx ? { ...it, ...patch } : it)) });

    return (
      <Form layout="vertical" size="small">
        {schema && schema.fields.length > 0 ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 8 }}>
            {schema.fields.filter((f) => f.type !== 'nested-blocks').map((f) => (
              <Form.Item key={f.key} label={f.label} required={f.validation?.required} validateStatus={issueFor(f.key) ? 'error' : undefined} help={issueFor(f.key) || f.description} style={{ marginBottom: 8 }}>
                {renderSchemaFieldInput(f, block.args[f.key], (next) => onChange({ ...block, args: { ...block.args, [f.key]: String(next) } }), trackOpen)}
              </Form.Item>
            ))}
          </div>
        ) : (
          <Form.Item label="Arguments" style={{ marginBottom: 8 }}>
            <Input
              className="dw-mono"
              value={Object.entries(block.args).map(([k, v]) => `${k}="${v}"`).join(' ')}
              onChange={(e) => {
                const parsed = parseShortcodeToBlock(`{{< ${block.shortcodeName} ${e.target.value} >}}${block.isPaired ? `\n${block.body}\n{{< /${block.shortcodeName} >}}` : ''}`);
                if (parsed.type === 'custom') onChange({ ...block, args: parsed.args });
              }}
            />
          </Form.Item>
        )}
        {schema && schema.bodyFormat.kind !== 'plain' && (
          <div style={{ marginTop: 8 }}>
            <Flex justify="space-between" align="center" style={{ marginBottom: 6 }}>
              <Text strong style={{ fontSize: 12 }}>Items ({block.items.length}) · {schema.bodyFormat.kind}</Text>
              <Button size="small" type="dashed" icon={<PlusOutlined />} onClick={() => {
                const fields: Record<string, PrimitiveFieldValue> = {};
                for (const cf of schema.childFields || []) fields[cf.key] = cf.type === 'boolean' ? false : cf.type === 'number' ? 0 : `Item ${block.items.length + 1}`;
                onChange({ ...block, items: [...block.items, { id: generateBlockId('item'), fields, body: '' }] });
              }}>Add item</Button>
            </Flex>
            <Space orientation="vertical" size={8} style={{ width: '100%' }}>
              {block.items.map((item, idx) => (
                <div key={item.id} style={{ padding: 10, borderRadius: 7, border: '1px solid var(--border-hairline)', background: 'var(--bg-subdued)' }}>
                  <Flex justify="space-between" align="center" style={{ marginBottom: 6 }}>
                    <Text strong style={{ fontSize: 12 }}>#{idx + 1}</Text>
                    <Button size="small" danger type="text" icon={<DeleteOutlined />} onClick={() => onChange({ ...block, items: block.items.filter((_, i) => i !== idx) })} />
                  </Flex>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 6 }}>
                    {(schema.childFields || []).map((cf) => (
                      <Form.Item key={cf.key} label={cf.label} required={cf.validation?.required} validateStatus={issueFor(`items[${idx}].${cf.key}`) ? 'error' : undefined} help={issueFor(`items[${idx}].${cf.key}`)} style={{ marginBottom: 8 }}>
                        {renderSchemaFieldInput(cf, item.fields[cf.key], (next) => updateItem(idx, { fields: { ...item.fields, [cf.key]: next } }), trackOpen)}
                      </Form.Item>
                    ))}
                  </div>
                  <TextArea autoSize={{ minRows: 2, maxRows: 6 }} value={item.body} placeholder="Section content…" onChange={(e) => updateItem(idx, { body: e.target.value })} />
                </div>
              ))}
            </Space>
          </div>
        )}
        {block.isPaired && (!schema || schema.bodyFormat.kind === 'plain') && (
          <Form.Item label="Body Content" style={{ marginBottom: 0 }}>
            <TextArea autoSize={{ minRows: 2, maxRows: 8 }} value={block.body} onChange={(e) => onChange({ ...block, body: e.target.value })} />
          </Form.Item>
        )}
      </Form>
    );
  };

  const titleLabel = block.type === 'custom' ? getBlockSchema(block.schemaType)?.label || block.shortcodeName : block.type.charAt(0).toUpperCase() + block.type.slice(1);

  return (
    <div
      className={`dw-hover-card ${issues.length > 0 ? 'has-error' : ''}`}
      contentEditable={false}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false); }}
    >
      {!isEditing ? <div className="dw-hover-preview-pane">{renderResting()}</div> : (
        <div className="dw-hover-form-pane">
          <Flex justify="space-between" align="center" style={{ marginBottom: 10 }} wrap gap={8}>
            <Space size={8}><Text strong>{titleLabel}</Text><BlockValidationBadge issues={issues} /></Space>
            <Space size={4}>
              <Button size="small" type={rawMode ? 'primary' : 'default'} icon={<CodeOutlined />} onClick={() => setRawMode((v) => !v)}>Raw</Button>
              {ctx?.onEditBlockProperties && <Button size="small" type="text" icon={<SettingOutlined />} onClick={() => ctx.onEditBlockProperties?.(nodeKey, block)} />}
              <Popconfirm title="Remove block?" onOpenChange={trackOpen} onConfirm={onRemove} okButtonProps={{ danger: true }}>
                <Button size="small" danger type="text" icon={<DeleteOutlined />} />
              </Popconfirm>
              <Button size="small" type="primary" icon={<CheckOutlined />} onClick={() => {
                if (rawMode) { onChange(parseShortcodeToBlock(rawDraft)); setRawMode(false); }
                setHovered(false); setFocused(false); setOpenMenus(0);
              }}>Done</Button>
            </Space>
          </Flex>
          {rawMode ? <TextArea value={rawDraft} onChange={(e) => setRawDraft(e.target.value)} autoSize={{ minRows: 3, maxRows: 12 }} className="dw-mono" style={{ fontSize: 12 }} /> : renderEditForm()}
        </div>
      )}
    </div>
  );
}

/* ==================== BLOCK PROPERTIES MODAL ==================== */

export const BlockConfigModal: React.FC<{
  readonly open: boolean;
  readonly block: BlockInstance | null;
  readonly onCancel: () => void;
  readonly onSave: (next: BlockInstance) => void;
}> = ({ open, block, onCancel, onSave }) => {
  const [draft, setDraft] = useState<BlockInstance | null>(block);
  useEffect(() => { setDraft(block); }, [block, open]);
  const issues = useMemo(() => (draft ? validateBlockInstance(draft, getBlockSchema) : []), [draft]);
  const issueFor = (path: string) => issues.find((i) => i.path === path)?.message;
  if (!draft) return null;

  const formatOpts = [
    { value: 'nested-shortcodes', label: 'Nested child shortcodes' },
    { value: 'indented-sections', label: 'Indented Markdown sections' }
  ];

  return (
    <Modal open={open} title={`Block Properties · ${draft.type}`} onCancel={onCancel} onOk={() => { if (issues.length === 0) onSave(draft); }} okText="Apply changes" okButtonProps={{ disabled: issues.length > 0 }} width={620}>
      <Space orientation="vertical" style={{ width: '100%' }} size={12}>
        {issues.length > 0 && <Alert type="error" showIcon title={`${issues.length} validation ${issues.length === 1 ? 'issue' : 'issues'} must be fixed before applying`} description={issues.map((i) => i.message).join(' ')} />}
        <Form layout="vertical" size="small">
          {draft.type === 'tabs' && (<>
            <Form.Item label="Group heading" validateStatus={issueFor('title') ? 'error' : undefined} help={issueFor('title')}><Input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></Form.Item>
            <Form.Item label="Default active tab index"><InputNumber min={0} max={Math.max(0, draft.tabs.length - 1)} value={draft.defaultTab} onChange={(v) => setDraft({ ...draft, defaultTab: v ?? 0 })} /></Form.Item>
            <Form.Item label="Body compilation format"><Select value={draft.formatVariant} onChange={(v: ContainerFormatVariant) => setDraft({ ...draft, formatVariant: v })} options={formatOpts} /></Form.Item>
          </>)}
          {draft.type === 'slides' && (<>
            <Form.Item label="Carousel title"><Input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></Form.Item>
            <Form.Item label="Autoplay"><Switch checked={draft.autoplay} onChange={(autoplay) => setDraft({ ...draft, autoplay })} /></Form.Item>
            <Form.Item label="Show dot indicators"><Switch checked={draft.showDots} onChange={(showDots) => setDraft({ ...draft, showDots })} /></Form.Item>
            <Form.Item label="Body compilation format"><Select value={draft.formatVariant} onChange={(v: ContainerFormatVariant) => setDraft({ ...draft, formatVariant: v })} options={formatOpts} /></Form.Item>
          </>)}
          {draft.type === 'quiz' && (<>
            <Form.Item label="Quiz ID" required validateStatus={issueFor('quizId') ? 'error' : undefined} help={issueFor('quizId')}><Input className="dw-mono" value={draft.quizId} onChange={(e) => setDraft({ ...draft, quizId: e.target.value })} /></Form.Item>
            <Form.Item label="Question" required validateStatus={issueFor('question') ? 'error' : undefined} help={issueFor('question')}><Input.TextArea rows={2} value={draft.question} onChange={(e) => setDraft({ ...draft, question: e.target.value })} /></Form.Item>
            <Form.Item label="Allow multiple correct answers"><Switch checked={draft.multiple} onChange={(multiple) => setDraft({ ...draft, multiple })} /></Form.Item>
            <Form.Item label="Body compilation format"><Select value={draft.formatVariant} onChange={(v: ContainerFormatVariant) => setDraft({ ...draft, formatVariant: v })} options={formatOpts} /></Form.Item>
          </>)}
          {draft.type === 'callout' && (<>
            <Form.Item label="Tone"><Select value={draft.tone} onChange={(tone) => setDraft({ ...draft, tone })} options={['info', 'tip', 'warning', 'danger'].map((t) => ({ value: t, label: t }))} /></Form.Item>
            <Form.Item label="Heading"><Input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></Form.Item>
          </>)}
          {draft.type === 'figure' && (<>
            <Form.Item label="Image Path" required validateStatus={issueFor('src') ? 'error' : undefined} help={issueFor('src')}><Input value={draft.src} onChange={(e) => setDraft({ ...draft, src: e.target.value })} /></Form.Item>
            <Form.Item label="Alt text"><Input value={draft.alt} onChange={(e) => setDraft({ ...draft, alt: e.target.value })} /></Form.Item>
            <Form.Item label="Caption"><Input value={draft.caption} onChange={(e) => setDraft({ ...draft, caption: e.target.value })} /></Form.Item>
          </>)}
          {draft.type === 'youtube' && (<>
            <Form.Item label="Video ID" required validateStatus={issueFor('videoId') ? 'error' : undefined} help={issueFor('videoId')}><Input value={draft.videoId} onChange={(e) => setDraft({ ...draft, videoId: e.target.value })} /></Form.Item>
            <Form.Item label="Title"><Input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></Form.Item>
          </>)}
        </Form>
        <div>
          <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 4 }}>Compiled Hugo Output Preview</div>
          <pre className="dw-container-raw" style={{ margin: 0, maxHeight: 180 }}>{serializeBlockInstance(draft)}</pre>
        </div>
      </Space>
    </Modal>
  );
};

/* ==================== LEXICAL DECORATOR NODES ==================== */

const HugoBlockDispatcher: React.FC<{ nodeKey: NodeKey; block: BlockInstance }> = ({ nodeKey, block }) => {
  const [editor] = useLexicalComposerContext();
  const handleUpdate = (next: BlockInstance) => editor.update(() => {
    const node = $getNodeByKey(nodeKey);
    if (node instanceof HugoBlockNode) node.setBlock(next);
  });
  const handleRemove = () => editor.update(() => {
    const node = $getNodeByKey(nodeKey);
    if (!node) return;
    const parent = node.getParent();
    node.remove();
    if (parent && parent.getChildrenSize() === 0) parent.append($createParagraphNode());
  });
  if (block.type === 'tabs') return <TabsBlockView nodeKey={nodeKey} block={block} onChange={handleUpdate} onRemove={handleRemove} />;
  if (block.type === 'slides') return <SlidesBlockView nodeKey={nodeKey} block={block} onChange={handleUpdate} onRemove={handleRemove} />;
  if (block.type === 'quiz') return <QuizBlockView nodeKey={nodeKey} block={block} onChange={handleUpdate} onRemove={handleRemove} />;
  return <StandardShortcodeView nodeKey={nodeKey} block={block} onChange={handleUpdate} onRemove={handleRemove} />;
};

export interface SerializedHugoBlockNode extends SerializedLexicalNode { block: BlockInstance; }

export class HugoBlockNode extends DecoratorNode<React.ReactNode> {
  __block: BlockInstance;
  static getType(): string { return 'hugo-block'; }
  static clone(node: HugoBlockNode): HugoBlockNode { return new HugoBlockNode(node.__block, node.__key); }
  static importJSON(serialized: SerializedLexicalNode & Record<string, unknown>): HugoBlockNode {
    const rawBlock = serialized.block;
    if (rawBlock && typeof rawBlock === 'object' && 'type' in rawBlock) return new HugoBlockNode(rawBlock as BlockInstance);
    return new HugoBlockNode({ type: 'callout', id: 'callout-fallback', tone: 'info', title: 'Note', body: '', delimiter: '<' });
  }
  exportJSON(): SerializedHugoBlockNode { return { type: 'hugo-block', version: 1, block: this.__block }; }
  constructor(block: BlockInstance, key?: NodeKey) { super(key); this.__block = block; }
  isInline(): boolean { return false; }
  createDOM(): HTMLElement { const div = document.createElement('div'); div.className = 'dw-hugo-block-host'; return div; }
  updateDOM(): boolean { return false; }
  getBlock(): BlockInstance { return this.__block; }
  setBlock(next: BlockInstance): void { this.getWritable().__block = next; }
  getRawShortcode(): string { return serializeBlockInstance(this.__block); }
  getTextContent(): string { return this.getRawShortcode(); }
  decorate(): React.ReactNode { return <HugoBlockDispatcher nodeKey={this.__key} block={this.__block} />; }
}

export const $createHugoBlockNode = (block: BlockInstance) => new HugoBlockNode(block);
export const $isHugoBlockNode = (node: unknown): node is HugoBlockNode => node instanceof HugoBlockNode;

const DataRefView: React.FC<{ nodeKey: NodeKey; raw: string }> = ({ nodeKey, raw }) => {
  const [editor] = useLexicalComposerContext();
  const ctx = useEditorContext();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [selectOpen, setSelectOpen] = useState(false);

  const keyPath = getDataRefKey(raw);
  const resolved = ctx ? resolveDataPath(keyPath, [...ctx.dataFiles], ctx.configRaw, ctx.configPath) : null;
  const allKeys = useMemo(() => (ctx ? listAllDataKeys([...ctx.dataFiles], ctx.configRaw, ctx.configPath) : []), [ctx]);
  const showForm = hovered || focused || selectOpen;

  const updateKey = (nextKey: string) => editor.update(() => {
    const node = $getNodeByKey(nodeKey);
    if (node instanceof HugoDataRefNode) node.setRaw(`{{< data "${nextKey.trim()}" >}}`);
  });

  return (
    <span
      className="dw-data-inline-wrap" contentEditable={false}
      onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}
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
            onChange={(val: string) => { updateKey(val); setSelectOpen(false); }}
            optionFilterProp="searchLabel"
            options={allKeys.map((entry) => ({
              value: entry.key, searchLabel: `${entry.key} ${entry.preview}`,
              label: <Flex justify="space-between" gap={12}><span className="dw-mono" style={{ fontSize: 11 }}>{entry.key}</span><Text type="secondary" ellipsis style={{ maxWidth: 130, fontSize: 11 }}>{entry.preview}</Text></Flex>
            }))}
          />
          <Button size="small" type="text" danger icon={<DeleteOutlined />} onClick={() => editor.update(() => $getNodeByKey(nodeKey)?.remove())} />
          <Button size="small" type="primary" icon={<CheckOutlined />} onClick={() => { setHovered(false); setFocused(false); setSelectOpen(false); }} />
        </span>
      )}
    </span>
  );
};

export interface SerializedHugoDataRefNode extends SerializedLexicalNode { raw: string; }

export class HugoDataRefNode extends DecoratorNode<React.ReactNode> {
  __raw: string;
  static getType(): string { return 'hugo-dataref'; }
  static clone(n: HugoDataRefNode): HugoDataRefNode { return new HugoDataRefNode(n.__raw, n.__key); }
  static importJSON(s: SerializedLexicalNode & Record<string, unknown>): HugoDataRefNode { return new HugoDataRefNode(typeof s.raw === 'string' ? s.raw : ''); }
  exportJSON(): SerializedHugoDataRefNode { return { type: 'hugo-dataref', version: 1, raw: this.__raw }; }
  constructor(raw: string, key?: NodeKey) { super(key); this.__raw = raw; }
  isInline(): boolean { return true; }
  createDOM(): HTMLElement { const span = document.createElement('span'); span.style.display = 'inline'; return span; }
  updateDOM(): boolean { return false; }
  setRaw(raw: string): void { this.getWritable().__raw = raw; }
  getRaw(): string { return this.__raw; }
  getTextContent(): string { return this.__raw; }
  decorate(): React.ReactNode { return <DataRefView nodeKey={this.__key} raw={this.__raw} />; }
}
