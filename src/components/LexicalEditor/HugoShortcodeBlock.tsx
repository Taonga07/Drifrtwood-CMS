import React, { useState, useEffect, useMemo } from 'react';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { $getNodeByKey, $createParagraphNode } from 'lexical';
import {
  Tooltip,
  Button,
  Input,
  InputNumber,
  Segmented,
  Switch,
  Select,
  Popconfirm,
  App
} from 'antd';
import {
  ArrowDownOutlined,
  ArrowUpOutlined,
  CodeOutlined,
  DeleteOutlined,
  CopyOutlined,
  EnterOutlined,
  EditOutlined,
  EyeOutlined,
  CheckOutlined,
  WarningOutlined,
  PictureOutlined,
  AppstoreOutlined,
  DownOutlined,
  RightOutlined,
  PlusOutlined,
  HolderOutlined
} from '@ant-design/icons';
import {
  parseHugoShortcode,
  buildHugoShortcode,
  splitBodySegments,
  ParsedHugoShortcode,
  ShortcodeSegment
} from './HugoShortcodeParser';
import { $createHugoShortcodeNode, $isHugoShortcodeNode } from './HugoShortcodeNode';
import { LEXICAL_BLOCK_DRAG_MIME } from './LexicalBlockGutterPlugin';
import { useLexicalSchemas, LexicalMediaEntry } from './LexicalSchemaContext';
import { ShortcodeVisualRenderer, isRichVisualShortcode } from './ShortcodeVisualRenderer';
import { useUserSettings } from '../../context/UserSettingsContext';
import { HugoLayoutFile, SchemaFieldDef } from '../../types';
import { validateFieldValue } from '../../utils/validation';
import { findMatchingMedia, resolveMediaSrc } from '../../utils/path';

const { TextArea } = Input;

interface HugoShortcodeBlockProps {
  nodeKey?: string;
  raw: string;
  depth?: number;
  onRawChange?: (nextRaw: string) => void;
  onDeleteNested?: () => void;
  onDuplicateNested?: () => void;
  onMoveUpNested?: () => void;
  onMoveDownNested?: () => void;
}

function reassembleSegments(segments: ShortcodeSegment[]): string {
  return segments.map((s) => (s.kind === 'text' ? s.value : s.raw)).join('');
}

function isMediaValue(key: string, value: string): boolean {
  if (!value) return false;
  if (/\.(png|jpe?g|webp|gif|svg|avif|ico)(\?.*)?$/i.test(value)) return true;
  const lower = key.toLowerCase();
  return /(^|_)(src|image|img|avatar|photo|banner|cover|thumb|thumbnail|logo|poster)($|_)/.test(
    lower
  );
}

const MediaChipThumb: React.FC<{
  item: LexicalMediaEntry;
  onResolveMediaUrl?: (item: LexicalMediaEntry) => Promise<string | null>;
}> = ({ item, onResolveMediaUrl }) => {
  const [src, setSrc] = useState(item.url);
  const [tried, setTried] = useState(false);
  const [broken, setBroken] = useState(false);

  useEffect(() => {
    setSrc(item.url);
    setTried(false);
    setBroken(false);
  }, [item.url]);

  if (!src || broken) {
    return <PictureOutlined className="text-[10px] text-slate-400 shrink-0" />;
  }

  return (
    <img
      src={src}
      alt=""
      className="w-4 h-4 rounded-sm object-cover shrink-0 bg-slate-200 dark:bg-slate-700"
      onError={async () => {
        if (!tried && onResolveMediaUrl) {
          setTried(true);
          const resolved = await onResolveMediaUrl(item);
          if (resolved && resolved !== src) {
            setSrc(resolved);
            return;
          }
        }
        setBroken(true);
      }}
    />
  );
};

const ShortcodeMediaPreview: React.FC<{
  src: string;
  alt: string;
  availableMedia: LexicalMediaEntry[];
  currentFilePath?: string;
  onResolveMediaUrl?: (item: LexicalMediaEntry) => Promise<string | null>;
  onResolveMediaPath?: (rawSrc: string, currentFilePath?: string) => Promise<string | null>;
}> = ({ src, alt, availableMedia, currentFilePath, onResolveMediaUrl, onResolveMediaPath }) => {
  const initialUrl = useMemo(
    () => resolveMediaSrc(src, availableMedia),
    [src, availableMedia]
  );
  const [activeSrc, setActiveSrc] = useState(initialUrl);
  const [triedFallback, setTriedFallback] = useState(false);
  const [failed, setFailed] = useState(false);
  const [resolving, setResolving] = useState(false);

  useEffect(() => {
    setActiveSrc(initialUrl);
    setTriedFallback(false);
    setFailed(false);
  }, [initialUrl, src]);

  const tryAuthenticatedFallback = async (): Promise<boolean> => {
    const cleaned = src.trim().replace(/^["']|["']$/g, '');
    if (!cleaned || /^(data:|blob:)/i.test(cleaned)) return false;

    setResolving(true);
    try {
      const matched = findMatchingMedia(cleaned, availableMedia);
      if (matched && onResolveMediaUrl) {
        const resolved = await onResolveMediaUrl(matched);
        if (resolved && resolved !== activeSrc) {
          setActiveSrc(resolved);
          setFailed(false);
          return true;
        }
      }
      if (onResolveMediaPath && !/^(https?:|\/\/)/i.test(cleaned)) {
        const resolvedByPath = await onResolveMediaPath(cleaned, currentFilePath);
        if (resolvedByPath && resolvedByPath !== activeSrc) {
          setActiveSrc(resolvedByPath);
          setFailed(false);
          return true;
        }
      }
      return false;
    } catch {
      return false;
    } finally {
      setResolving(false);
    }
  };

  useEffect(() => {
    // Proactively resolve relative paths that don't match an absolute URL in availableMedia
    const cleaned = src.trim().replace(/^["']|["']$/g, '');
    if (!cleaned || !initialUrl) return;
    const isRelative = !/^(https?:|data:|blob:|\/\/)/i.test(initialUrl);
    if (isRelative && !triedFallback && onResolveMediaPath) {
      setTriedFallback(true);
      void tryAuthenticatedFallback().then((ok) => {
        if (!ok) setFailed(true);
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialUrl, src, currentFilePath, onResolveMediaPath]);

  if (!src.trim()) return null;

  if (resolving) {
    return (
      <div className="px-2.5 py-4 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 flex items-center justify-center gap-1.5 text-[11px] text-slate-500">
        <PictureOutlined />
        <span>Loading preview…</span>
      </div>
    );
  }

  if (!activeSrc || failed) {
    return (
      <div className="px-2.5 py-3 rounded border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
        <span className="inline-flex items-center gap-1.5 min-w-0">
          <PictureOutlined className="shrink-0" />
          <span className="truncate">Preview unavailable: {src}</span>
        </span>
        {(onResolveMediaUrl || onResolveMediaPath) && (
          <Button
            size="small"
            type="link"
            className="h-auto p-0 text-[11px] shrink-0"
            onClick={() => {
              setFailed(false);
              setTriedFallback(true);
              void tryAuthenticatedFallback().then((ok) => {
                if (!ok) setFailed(true);
              });
            }}
          >
            Retry
          </Button>
        )}
      </div>
    );
  }

  return (
    <div className="max-h-56 overflow-hidden rounded border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-950 flex items-center justify-center">
      <img
        src={activeSrc}
        alt={alt}
        className="max-h-56 max-w-full object-contain"
        onError={async () => {
          if (!triedFallback) {
            setTriedFallback(true);
            const ok = await tryAuthenticatedFallback();
            if (ok) return;
          }
          setFailed(true);
        }}
      />
    </div>
  );
};

function buildStarterSubShortcode(name: string, file?: HugoLayoutFile): string {
  const schema = file?.hasSchema ? file.schema : undefined;
  const isPaired =
    schema?.selfClosing === false || Boolean(schema?.allowedShortcodes?.length);
  const args: Record<string, string> = {};
  for (const p of schema?.params || []) {
    if (p.defaultValue !== undefined && p.defaultValue !== '') {
      args[p.key] = String(p.defaultValue);
    }
  }
  return buildHugoShortcode({
    name,
    isPaired,
    delimiter: '<',
    args,
    body: ''
  });
}

export const HugoShortcodeBlock: React.FC<HugoShortcodeBlockProps> = ({
  nodeKey,
  raw,
  depth = 0,
  onRawChange,
  onDeleteNested,
  onDuplicateNested,
  onMoveUpNested,
  onMoveDownNested
}) => {
  const [editor] = useLexicalComposerContext();
  const { message } = App.useApp();
  const {
    layoutFiles,
    dataFiles,
    availableMedia,
    currentFilePath,
    onResolveMediaUrl,
    onResolveMediaPath
  } = useLexicalSchemas();
  const { isDark } = useUserSettings();

  const isNested = depth > 0 || Boolean(onRawChange);
  const [parsed, setParsed] = useState<ParsedHugoShortcode>(() => parseHugoShortcode(raw));
  const [blockMode, setBlockMode] = useState<'preview' | 'edit' | 'raw'>(() =>
    isRichVisualShortcode(parseHugoShortcode(raw).name) ? 'preview' : 'edit'
  );
  const isRawMode = blockMode === 'raw';
  const isPreviewMode = blockMode === 'preview';
  const [rawInput, setRawInput] = useState(raw);
  const [copied, setCopied] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  const findShortcodeFile = (scName: string) => {
    const target = scName.toLowerCase().replace(/^\/+|\/+$/g, '');
    return layoutFiles.find((f) => {
      if (f.kind !== 'shortcode') return false;
      const rel = f.path
        .toLowerCase()
        .replace(/^.*\/shortcodes\//, '')
        .replace(/\.(html|htm)$/i, '');
      return rel === target || f.name.toLowerCase() === target;
    });
  };

  const matchedFile = useMemo(
    () => findShortcodeFile(parsed.name),
    [layoutFiles, parsed.name]
  );

  const schema = matchedFile?.hasSchema ? matchedFile.schema : undefined;
  const subShortcodeNames = schema?.allowedShortcodes || [];
  const subShortcodesOnly = subShortcodeNames.length > 0;
  const isEditable = schema ? schema.options?.editable !== false : true;

  const hasBody = schema
    ? schema.selfClosing === false || subShortcodesOnly
    : parsed.isPaired;

  const schemaParams = useMemo(
    () => (schema?.params || []).filter((p) => p.key !== 'body'),
    [schema?.params]
  );

  const paramCount = schema
    ? schemaParams.length
    : Object.keys(parsed.args).length + parsed.positionalArgs.length;

  const isNameOnly = !hasBody && paramCount === 0 && !parsed.body.trim();
  const missingSchema = Boolean(matchedFile && !matchedFile.hasSchema);

  const bodySegments = useMemo(
    () => (hasBody && (parsed.hasNestedShortcodes || subShortcodesOnly) ? splitBodySegments(parsed.body) : []),
    [hasBody, parsed.hasNestedShortcodes, subShortcodesOnly, parsed.body]
  );

  const subShortcodeSegments = useMemo(
    () => bodySegments.filter((s): s is Extract<ShortcodeSegment, { kind: 'shortcode' }> => s.kind === 'shortcode'),
    [bodySegments]
  );

  useEffect(() => {
    setParsed(parseHugoShortcode(raw));
    setRawInput(raw);
  }, [raw]);

  const borderColor = isDark ? '#334155' : '#e2e8f0';
  const headerBg = isDark ? 'rgba(30, 41, 59, 0.75)' : '#f8fafc';
  const cardBg = isDark ? '#0f172a' : '#ffffff';
  const titleColor = isDark ? '#e2e8f0' : '#334155';

  const persistRaw = (nextRaw: string) => {
    const clean = nextRaw.trim();
    if (onRawChange) {
      onRawChange(clean);
      return;
    }
    if (!nodeKey) return;
    editor.update(() => {
      const node = $getNodeByKey(nodeKey);
      if ($isHugoShortcodeNode(node)) node.setRaw(clean);
    });
  };

  const commitStructuredUpdate = (
    updates: Partial<ParsedHugoShortcode>,
    useExplicitRawArgs = false
  ) => {
    const next = { ...parsed, ...updates };
    if (hasBody) {
      next.isPaired = true;
    }
    setParsed(next);
    const nextRaw = buildHugoShortcode({
      name: next.name,
      isPaired: next.isPaired,
      delimiter: next.delimiter,
      rawArgs: useExplicitRawArgs ? next.rawArgs : undefined,
      args: useExplicitRawArgs ? undefined : next.args,
      positionalArgs: useExplicitRawArgs ? undefined : next.positionalArgs,
      body: next.body
    });
    setRawInput(nextRaw);
    persistRaw(nextRaw);
  };

  const updateBodySegment = (index: number, nextSegment: ShortcodeSegment) => {
    const nextSegments = bodySegments.map((seg, i) => (i === index ? nextSegment : seg));
    commitStructuredUpdate({ body: reassembleSegments(nextSegments), isPaired: true });
  };

  const deleteBodySegment = (index: number) => {
    const nextSegments = bodySegments.filter((_, i) => i !== index);
    commitStructuredUpdate({ body: reassembleSegments(nextSegments), isPaired: true });
  };

  const duplicateBodySegment = (index: number) => {
    const target = bodySegments[index];
    if (!target || target.kind !== 'shortcode') return;
    const nextSegments = [...bodySegments];
    nextSegments.splice(index + 1, 0, { kind: 'text', value: '\n' }, { ...target });
    commitStructuredUpdate({ body: reassembleSegments(nextSegments), isPaired: true });
  };

  const updateSubShortcodeAt = (subIdx: number, nextRaw: string) => {
    const nextSubs = subShortcodeSegments.map((s, i) => (i === subIdx ? { ...s, raw: nextRaw } : s));
    commitStructuredUpdate({
      isPaired: true,
      body: nextSubs.map((s) => s.raw).join('\n')
    });
  };

  const deleteSubShortcodeAt = (subIdx: number) => {
    const nextSubs = subShortcodeSegments.filter((_, i) => i !== subIdx);
    commitStructuredUpdate({
      isPaired: true,
      body: nextSubs.map((s) => s.raw).join('\n')
    });
  };

  const duplicateSubShortcodeAt = (subIdx: number) => {
    const target = subShortcodeSegments[subIdx];
    if (!target) return;
    const nextSubs = [...subShortcodeSegments];
    nextSubs.splice(subIdx + 1, 0, { ...target });
    commitStructuredUpdate({
      isPaired: true,
      body: nextSubs.map((s) => s.raw).join('\n')
    });
  };

  const moveSubShortcodeAt = (subIdx: number, delta: -1 | 1) => {
    const target = subIdx + delta;
    if (target < 0 || target >= subShortcodeSegments.length) return;
    const nextSubs = [...subShortcodeSegments];
    const [moved] = nextSubs.splice(subIdx, 1);
    nextSubs.splice(target, 0, moved);
    commitStructuredUpdate({
      isPaired: true,
      body: nextSubs.map((s) => s.raw).join('\n')
    });
  };

  const handleAddSubShortcode = (subName: string) => {
    const subFile = findShortcodeFile(subName);
    const starter = buildStarterSubShortcode(subName, subFile);
    const nextBody = [...subShortcodeSegments.map((s) => s.raw), starter].join('\n');
    commitStructuredUpdate({ isPaired: true, body: nextBody });
  };

  const handleRawApply = () => {
    persistRaw(rawInput);
    const nextParsed = parseHugoShortcode(rawInput);
    setParsed(nextParsed);
    setBlockMode(isRichVisualShortcode(nextParsed.name) ? 'preview' : 'edit');
    message.success('Block updated');
  };

  const handleMoveUp = () => {
    if (onMoveUpNested) return onMoveUpNested();
    if (!nodeKey) return;
    editor.update(() => {
      const node = $getNodeByKey(nodeKey);
      if (!node) return;
      const prev = node.getPreviousSibling();
      if (prev) prev.insertBefore(node);
    });
  };

  const handleMoveDown = () => {
    if (onMoveDownNested) return onMoveDownNested();
    if (!nodeKey) return;
    editor.update(() => {
      const node = $getNodeByKey(nodeKey);
      if (!node) return;
      const next = node.getNextSibling();
      if (next) next.insertAfter(node);
    });
  };

  const handleCardDragStart = (e: React.DragEvent) => {
    if (!nodeKey || isNested) return;
    e.dataTransfer.setData(LEXICAL_BLOCK_DRAG_MIME, nodeKey);
    e.dataTransfer.setData('text/plain', nodeKey);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDelete = () => {
    if (onDeleteNested) return onDeleteNested();
    if (!nodeKey) return;
    editor.update(() => {
      const node = $getNodeByKey(nodeKey);
      if (!node) return;
      const parent = node.getParent();
      node.remove();
      if (parent && parent.getChildrenSize() === 0) {
        const p = $createParagraphNode();
        parent.append(p);
        p.select();
      }
    });
  };

  const handleDuplicate = () => {
    if (onDuplicateNested) return onDuplicateNested();
    if (!nodeKey) return;
    editor.update(() => {
      const node = $getNodeByKey(nodeKey);
      if ($isHugoShortcodeNode(node)) {
        node.insertAfter($createHugoShortcodeNode(node.getRaw()));
      }
    });
  };

  const handleInsertBelow = () => {
    if (!nodeKey || isNested) return;
    editor.update(() => {
      const node = $getNodeByKey(nodeKey);
      if (!node) return;
      const p = $createParagraphNode();
      node.insertAfter(p);
      p.select();
    });
  };

  const handleCopySnippet = () => {
    navigator.clipboard.writeText(raw);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
    message.success('Copied');
  };

  const renderMediaPreview = (src: string, alt: string) => {
    if (!src) return null;
    return (
      <ShortcodeMediaPreview
        src={src}
        alt={alt}
        availableMedia={availableMedia}
        currentFilePath={currentFilePath}
        onResolveMediaUrl={onResolveMediaUrl}
        onResolveMediaPath={onResolveMediaPath}
      />
    );
  };

  const renderSchemaParam = (param: SchemaFieldDef) => {
    const currentVal = parsed.args[param.key] !== undefined ? parsed.args[param.key] : param.defaultValue;
    const validationError = validateFieldValue(param, currentVal);
    const setParam = (val: any) => {
      const nextArgs = { ...parsed.args };
      if (val === '' || val === undefined || val === null) delete nextArgs[param.key];
      else nextArgs[param.key] = String(val);
      commitStructuredUpdate({ args: nextArgs });
    };

    const errorFooter = validationError ? (
      <div className="text-[10px] text-rose-500 mt-0.5">{validationError}</div>
    ) : param.pattern ? (
      <div className="text-[10px] text-slate-400 font-mono mt-0.5">/{param.pattern}/</div>
    ) : null;

    if (param.type === 'boolean') {
      return (
        <div key={param.key} className="flex items-center justify-between gap-2 py-1">
          <span className="text-xs text-slate-600 dark:text-slate-300">
            {param.label}
            {param.required && <span className="text-rose-500 ml-0.5">*</span>}
          </span>
          <Switch
            size="small"
            checked={currentVal === true || currentVal === 'true'}
            onChange={(checked) => setParam(checked ? 'true' : 'false')}
          />
        </div>
      );
    }

    if (param.type === 'number') {
      return (
        <div key={param.key}>
          <label className="block text-[11px] font-medium text-slate-500 mb-0.5">
            {param.label}
            {param.required && <span className="text-rose-500 ml-0.5">*</span>}
          </label>
          <InputNumber
            size="small"
            className="w-full"
            status={validationError ? 'error' : undefined}
            value={currentVal !== undefined && currentVal !== '' ? Number(currentVal) : undefined}
            onChange={(val) => setParam(val ?? '')}
          />
          {errorFooter}
        </div>
      );
    }

    if (param.type === 'select') {
      return (
        <div key={param.key}>
          <label className="block text-[11px] font-medium text-slate-500 mb-0.5">
            {param.label}
            {param.required && <span className="text-rose-500 ml-0.5">*</span>}
          </label>
          <Select
            size="small"
            className="w-full"
            allowClear
            status={validationError ? 'error' : undefined}
            value={currentVal !== undefined ? String(currentVal) : undefined}
            onChange={(val) => setParam(val || '')}
            options={(param.options || []).map((o) => ({ label: o, value: o }))}
          />
          {errorFooter}
        </div>
      );
    }

    if (param.type === 'text') {
      return (
        <div key={param.key} className="sm:col-span-2">
          <label className="block text-[11px] font-medium text-slate-500 mb-0.5">
            {param.label}
            {param.required && <span className="text-rose-500 ml-0.5">*</span>}
          </label>
          <TextArea
            rows={2}
            status={validationError ? 'error' : undefined}
            value={currentVal !== undefined ? String(currentVal) : ''}
            onChange={(e) => setParam(e.target.value)}
            placeholder={param.description || param.key}
            className="text-xs"
          />
          {errorFooter}
        </div>
      );
    }

    if (param.type === 'media') {
      const mediaStr = currentVal !== undefined ? String(currentVal) : '';
      return (
        <div key={param.key} className="sm:col-span-2 space-y-1.5">
          <label className="block text-[11px] font-medium text-slate-500">
            {param.label}
            {param.required && <span className="text-rose-500 ml-0.5">*</span>}
          </label>
          <Input
            size="small"
            status={validationError ? 'error' : undefined}
            prefix={<PictureOutlined className="text-slate-400" />}
            value={mediaStr}
            onChange={(e) => setParam(e.target.value)}
            placeholder="/images/photo.png"
            className="font-mono text-xs"
          />
          {errorFooter}
          {renderMediaPreview(mediaStr, param.label)}
          {availableMedia.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {availableMedia.slice(0, 8).map((m) => (
                <button
                  key={m.path}
                  type="button"
                  onClick={() => setParam('/' + m.path.replace(/^(static|assets)\//, ''))}
                  className="inline-flex items-center gap-1.5 px-1.5 py-0.5 text-[10px] rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer hover:border-blue-500"
                >
                  <MediaChipThumb item={m} onResolveMediaUrl={onResolveMediaUrl} />
                  <span className="truncate max-w-[120px]">{m.name}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      );
    }

    const strVal = currentVal !== undefined ? String(currentVal) : '';
    return (
      <div key={param.key}>
        <label className="block text-[11px] font-medium text-slate-500 mb-0.5">
          {param.label}
          {param.required && <span className="text-rose-500 ml-0.5">*</span>}
        </label>
        <Input
          size="small"
          status={validationError ? 'error' : undefined}
          value={strVal}
          onChange={(e) => setParam(e.target.value)}
          placeholder={param.description || param.key}
          className="text-xs"
        />
        {errorFooter}
        {isMediaValue(param.key, strVal) && <div className="mt-1.5">{renderMediaPreview(strVal, param.label)}</div>}
      </div>
    );
  };

  const renderSubShortcodesOnlyBody = () => {
    const addControls = isEditable && (
      <div className="flex flex-wrap items-center gap-1.5 pt-1">
        {subShortcodeNames.length <= 4 ? (
          subShortcodeNames.map((subName) => {
            const subFile = findShortcodeFile(subName);
            return (
              <Button
                key={subName}
                size="small"
                type="dashed"
                icon={<PlusOutlined />}
                onClick={() => handleAddSubShortcode(subName)}
              >
                Add {subFile?.schema?.label || subName}
              </Button>
            );
          })
        ) : (
          <Select
            size="small"
            placeholder="Add sub-shortcode…"
            style={{ minWidth: 180 }}
            value={null as any}
            onChange={(val) => {
              if (val) handleAddSubShortcode(val);
            }}
            options={subShortcodeNames.map((subName) => {
              const subFile = findShortcodeFile(subName);
              return {
                value: subName,
                label: subFile?.schema?.label ? `${subFile.schema.label} (${subName})` : subName
              };
            })}
          />
        )}
      </div>
    );

    return (
      <div className="space-y-2">
        <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
          <span>Sub-shortcodes</span>
          <span className="font-mono text-[10px] text-slate-400">
            {subShortcodeSegments.length} item{subShortcodeSegments.length === 1 ? '' : 's'}
          </span>
        </div>
        {subShortcodeSegments.length > 0 && (
          <div className="space-y-2 pl-2 border-l-2 border-slate-200 dark:border-slate-700">
            {subShortcodeSegments.map((seg, subIdx) => (
              <HugoShortcodeBlock
                key={`${subIdx}-${seg.name}`}
                raw={seg.raw}
                depth={depth + 1}
                onRawChange={isEditable ? (nextRaw) => updateSubShortcodeAt(subIdx, nextRaw) : undefined}
                onDeleteNested={isEditable ? () => deleteSubShortcodeAt(subIdx) : undefined}
                onDuplicateNested={isEditable ? () => duplicateSubShortcodeAt(subIdx) : undefined}
                onMoveUpNested={isEditable && subIdx > 0 ? () => moveSubShortcodeAt(subIdx, -1) : undefined}
                onMoveDownNested={
                  isEditable && subIdx < subShortcodeSegments.length - 1
                    ? () => moveSubShortcodeAt(subIdx, 1)
                    : undefined
                }
              />
            ))}
          </div>
        )}
        {addControls}
      </div>
    );
  };

  const renderNestedOrPlainBody = () => {
    if (!hasBody) return null;

    if (subShortcodesOnly) {
      return renderSubShortcodesOnlyBody();
    }

    if (!isEditable) {
      if (!parsed.body) return null;
      return (
        <div>
          <label className="block text-[11px] font-medium text-slate-500 mb-0.5">
            Body (read-only)
          </label>
          <div className="text-xs whitespace-pre-wrap rounded px-2.5 py-2 border bg-slate-50/60 dark:bg-slate-800/40 text-slate-600 dark:text-slate-300 border-slate-200/70 dark:border-slate-700/70">
            {parsed.body}
          </div>
        </div>
      );
    }

    if (parsed.hasNestedShortcodes && bodySegments.length > 0) {
      return (
        <div className="space-y-2">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
            <span>Content</span>
            <span className="font-mono text-[10px] text-slate-400">
              {bodySegments.filter((s) => s.kind === 'shortcode').length} block(s)
            </span>
          </div>
          <div className="space-y-2 pl-2 border-l-2 border-slate-200 dark:border-slate-700">
            {bodySegments.map((seg, idx) => {
              if (seg.kind === 'shortcode') {
                return (
                  <HugoShortcodeBlock
                    key={`${idx}-${seg.name}`}
                    raw={seg.raw}
                    depth={depth + 1}
                    onRawChange={(nextRaw) => updateBodySegment(idx, { ...seg, raw: nextRaw })}
                    onDeleteNested={() => deleteBodySegment(idx)}
                    onDuplicateNested={() => duplicateBodySegment(idx)}
                  />
                );
              }
              if (!seg.value.trim() && bodySegments.length > 1) return null;
              return (
                <TextArea
                  key={`txt-${idx}`}
                  value={seg.value}
                  onChange={(e) => updateBodySegment(idx, { kind: 'text', value: e.target.value })}
                  autoSize={{ minRows: 1, maxRows: 10 }}
                  className="text-xs font-mono"
                />
              );
            })}
          </div>
        </div>
      );
    }

    return (
      <div>
        <label className="block text-[11px] font-medium text-slate-500 mb-0.5">Body</label>
        <TextArea
          value={parsed.body}
          onChange={(e) => commitStructuredUpdate({ body: e.target.value, isPaired: true })}
          autoSize={{ minRows: 2, maxRows: 12 }}
          className="text-xs font-mono"
        />
      </div>
    );
  };

  const renderBodyContent = () => {
    if (isRawMode) {
      return (
        <div className="space-y-2">
          <TextArea
            value={rawInput}
            onChange={(e) => setRawInput(e.target.value)}
            autoSize={{ minRows: 3, maxRows: 16 }}
            className="font-mono text-xs bg-slate-950 text-slate-100 border-slate-700 resize-y"
            spellCheck={false}
          />
          <div className="flex justify-end gap-2">
            <Button size="small" onClick={() => setBlockMode('edit')}>
              Cancel
            </Button>
            <Button size="small" type="primary" onClick={handleRawApply}>
              Apply
            </Button>
          </div>
        </div>
      );
    }

    if (isPreviewMode) {
      return (
        <div className="select-text">
          <ShortcodeVisualRenderer
            name={parsed.name}
            args={parsed.args}
            positionalArgs={parsed.positionalArgs}
            body={parsed.body}
            dataFiles={dataFiles}
            availableMedia={availableMedia}
            isDark={isDark}
          />
        </div>
      );
    }

    if (!isEditable) {
      const paramEntries = schemaParams.length
        ? schemaParams.map((p) => ({
            key: p.key,
            label: p.label || p.key,
            value:
              parsed.args[p.key] !== undefined
                ? String(parsed.args[p.key])
                : p.defaultValue !== undefined
                ? String(p.defaultValue)
                : '',
            type: p.type
          }))
        : Object.entries(parsed.args).map(([k, v]) => ({
            key: k,
            label: k,
            value: String(v),
            type: isMediaValue(k, String(v)) ? 'media' : 'string'
          }));

      return (
        <div className="space-y-2.5">
          {paramEntries.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {paramEntries.map((entry) => (
                <div
                  key={entry.key}
                  className={`px-2.5 py-1.5 rounded bg-slate-50/80 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700/70 ${
                    entry.type === 'media' ? 'sm:col-span-2' : ''
                  }`}
                >
                  <div className="text-[10px] font-medium text-slate-500 uppercase tracking-wide">
                    {entry.label}
                  </div>
                  <div className="text-xs text-slate-700 dark:text-slate-200 break-words">
                    {entry.value || '—'}
                  </div>
                  {entry.type === 'media' && entry.value && (
                    <div className="mt-1.5">{renderMediaPreview(entry.value, entry.label)}</div>
                  )}
                </div>
              ))}
            </div>
          )}
          {renderNestedOrPlainBody()}
        </div>
      );
    }

    if (schemaParams.length > 0) {
      return (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {schemaParams.map(renderSchemaParam)}
          </div>
          {renderNestedOrPlainBody()}
        </div>
      );
    }

    return (
      <div className="space-y-2.5">
        {!schema && (
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-0.5">Arguments</label>
            <Input
              size="small"
              value={parsed.rawArgs}
              onChange={(e) => commitStructuredUpdate({ rawArgs: e.target.value }, true)}
              placeholder='key="value"'
              className="font-mono text-xs"
            />
          </div>
        )}
        {renderNestedOrPlainBody()}
      </div>
    );
  };

  if (isNameOnly && !isRawMode) {
    return (
      <div
        contentEditable={false}
        style={{
          border: `1px solid ${borderColor}`,
          backgroundColor: headerBg,
          color: titleColor
        }}
        className="my-1.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs select-none"
      >
        {!isNested && (
          <span
            draggable
            onDragStart={handleCardDragStart}
            title="Drag to reorder"
            className="cursor-grab active:cursor-grabbing inline-flex items-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
          >
            <HolderOutlined />
          </span>
        )}
        <AppstoreOutlined style={{ color: titleColor }} />
        <span className="font-semibold" style={{ color: titleColor }}>
          {schema?.label || parsed.name}
        </span>
        {missingSchema && (
          <Tooltip title={`No schema in ${matchedFile?.path}`}>
            <WarningOutlined className="text-amber-500 text-xs" />
          </Tooltip>
        )}
        <Button
          size="small"
          type="text"
          icon={<ArrowUpOutlined className="text-[10px]" />}
          onClick={handleMoveUp}
          disabled={isNested && !onMoveUpNested}
          className="h-5 w-5 min-w-0 p-0 text-slate-400"
          aria-label="Move up"
        />
        <Button
          size="small"
          type="text"
          icon={<ArrowDownOutlined className="text-[10px]" />}
          onClick={handleMoveDown}
          disabled={isNested && !onMoveDownNested}
          className="h-5 w-5 min-w-0 p-0 text-slate-400"
          aria-label="Move down"
        />
        <Popconfirm title="Delete block?" onConfirm={handleDelete} okButtonProps={{ danger: true }}>
          <Button
            size="small"
            type="text"
            danger
            icon={<DeleteOutlined className="text-[11px]" />}
            className="h-5 w-5 min-w-0 p-0"
          />
        </Popconfirm>
      </div>
    );
  }

  return (
    <div
      contentEditable={false}
      style={{
        borderRadius: 10,
        border: `1px solid ${borderColor}`,
        backgroundColor: cardBg
      }}
      className={`${isNested ? 'my-1' : 'my-3'} max-w-full min-w-0 overflow-hidden select-none transition-colors`}
    >
      <div
        style={{
          backgroundColor: headerBg,
          borderBottom: collapsed ? 'none' : `1px solid ${borderColor}`
        }}
        className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 text-xs"
      >
        <div className="flex items-center gap-1.5 min-w-0">
          {!isNested && (
            <span
              draggable
              onDragStart={handleCardDragStart}
              title="Drag to reorder"
              className="cursor-grab active:cursor-grabbing inline-flex items-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 px-0.5"
            >
              <HolderOutlined />
            </span>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="flex items-center gap-2 bg-transparent border-0 p-0 cursor-pointer text-left min-w-0"
          >
            {collapsed ? (
              <RightOutlined className="text-[10px]" style={{ color: titleColor }} />
            ) : (
              <DownOutlined className="text-[10px]" style={{ color: titleColor }} />
            )}
            <AppstoreOutlined style={{ color: titleColor }} />
            <span className="font-semibold" style={{ color: titleColor }}>
              {schema?.label || parsed.name}
            </span>
            <span className="font-mono text-[10px] text-slate-400">{parsed.name}</span>
            {missingSchema && (
              <Tooltip title={`Missing schema frontmatter in ${matchedFile?.path}`}>
                <span className="inline-flex items-center gap-1 text-[10px] text-amber-600 dark:text-amber-400 font-medium">
                  <WarningOutlined /> No schema
                </span>
              </Tooltip>
            )}
          </button>
        </div>

        <div className="flex items-center gap-0.5">
          <Tooltip title="Move up">
            <Button
              size="small"
              type="text"
              icon={<ArrowUpOutlined />}
              onClick={handleMoveUp}
              disabled={isNested && !onMoveUpNested}
              className="text-xs h-6 px-1.5 text-slate-500"
              aria-label="Move shortcode up"
            />
          </Tooltip>
          <Tooltip title="Move down">
            <Button
              size="small"
              type="text"
              icon={<ArrowDownOutlined />}
              onClick={handleMoveDown}
              disabled={isNested && !onMoveDownNested}
              className="text-xs h-6 px-1.5 text-slate-500"
              aria-label="Move shortcode down"
            />
          </Tooltip>
          <Segmented
            size="small"
            value={blockMode}
            onChange={(val) => setBlockMode(val as 'preview' | 'edit' | 'raw')}
            options={[
              { value: 'preview', icon: <EyeOutlined />, title: 'Preview' },
              { value: 'edit', icon: <EditOutlined />, title: 'Edit fields' },
              { value: 'raw', icon: <CodeOutlined />, title: 'Raw syntax' }
            ]}
            className="mr-1"
          />
          <Tooltip title="Copy snippet">
            <Button
              size="small"
              type="text"
              icon={copied ? <CheckOutlined className="text-emerald-500" /> : <CopyOutlined />}
              onClick={handleCopySnippet}
              className="text-xs h-6 px-1.5"
            />
          </Tooltip>
          <Tooltip title="Duplicate">
            <Button
              size="small"
              type="text"
              onClick={handleDuplicate}
              className="text-[11px] h-6 px-1.5 text-slate-500"
            >
              Dup
            </Button>
          </Tooltip>
          {!isNested && (
            <Tooltip title="Insert line below">
              <Button
                size="small"
                type="text"
                icon={<EnterOutlined />}
                onClick={handleInsertBelow}
                className="text-xs h-6 px-1.5 text-slate-500"
              />
            </Tooltip>
          )}
          <Popconfirm
            title="Delete this block?"
            okText="Delete"
            okButtonProps={{ danger: true }}
            onConfirm={handleDelete}
          >
            <Button
              size="small"
              type="text"
              danger
              icon={<DeleteOutlined />}
              className="text-xs h-6 px-1.5"
            />
          </Popconfirm>
        </div>
      </div>

      {!collapsed && (
        <div className="p-3 select-text space-y-2.5">
          {schema?.description && !isRawMode && (
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              {schema.description}
            </div>
          )}
          {renderBodyContent()}
        </div>
      )}
    </div>
  );
};
