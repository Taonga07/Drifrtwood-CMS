import { dump as dumpYaml, load as loadYaml } from 'js-yaml';
import { parse as parseToml, stringify as stringifyToml } from 'smol-toml';
import {
  BlockInstance,
  BlockSchemaDef,
  BlockSchemaDefinition,
  BodySegment,
  CollectionSchema,
  CompileResult,
  ContainerFormatVariant,
  CustomBlockInstance,
  DataKeyEntry,
  DEFAULT_FRONTMATTER_SCHEMA,
  DocumentSegment,
  FieldValidationRule,
  FieldValue,
  FrontmatterFieldSchema,
  FrontmatterMap,
  FrontmatterValue,
  HugoDataFile,
  HugoFile,
  HugoFrontmatter,
  HugoLayoutFile,
  HugoLayoutKind,
  HugoMediaItem,
  ParsedHugoDocument,
  ParsedShortcode,
  PrimitiveFieldValue,
  QuizOptionItem,
  SchemaField,
  SchemaFieldDef,
  ShortcodeAstNode,
  ShortcodeDelimiter,
  SiteSchemaBundle,
  SlideItem,
  StructuredItemRecord,
  TabItem,
  ValidationIssue
} from './types';

/* ==================== BASIC PATH, FORMAT & DATA HELPERS ==================== */

export const DRIFTWOOD_SCHEMA_PATH = '.driftwood/schemas.json';

export const STANDARD_FRONTMATTER_KEYS = new Set([
  'title', 'date', 'lastmod', 'draft', 'tags', 'categories', 'author',
  'description', 'summary', 'slug', 'image', 'weight', 'aliases', 'type', 'layout', 'url'
]);

const CUSTOM_REGISTRY_LS_KEY = 'driftwood_custom_block_schemas_v1';
const DATA_SCHEMA_COMMENT_CAPTURE_RE = /^(?:\uFEFF)?[ \t]*#[ \t]*@schema[ \t]+(\{[^\r\n]*\})[ \t]*(?:\r?\n|$)/;
const DATA_SCHEMA_COMMENT_STRIP_RE = /^(?:\uFEFF)?[ \t]*#[ \t]*@schema[ \t]*[^\r\n]*(?:\r?\n)?/;
const SHORTCODE_TAG_RE = /\{\{([<%])\s*(\/?)\s*([a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*)([\s\S]*?)\s*(\/?)[>%]\}\}/g;

export const normPath = (p: string) => (p || '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
export const getParentDir = (p: string) => { const parts = normPath(p).split('/'); parts.pop(); return parts.join('/'); };
export const formatBytes = (bytes: number) => !bytes || bytes < 1024 ? `${bytes || 0} B` : bytes < 1048576 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / 1048576).toFixed(1)} MB`;
export const slugify = (s: string) => (s || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'untitled';
export const generateBlockId = (prefix = 'blk') => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const escapeAttr = (val: string) => val.replace(/\\/g, '\\\\').replace(/"/g, '\\"');

export function isHugoConfigPath(path: string, configuredPath = 'hugo.toml'): boolean {
  const clean = normPath(path).toLowerCase();
  const base = clean.split('/').pop() || '';
  return clean === normPath(configuredPath).toLowerCase() || /^(hugo|config)\.(toml|yaml|yml|json)$/.test(base);
}

export function detectDataFormat(path: string): 'yaml' | 'json' | 'toml' {
  const lower = path.toLowerCase();
  if (lower.endsWith('.json')) return 'json';
  if (lower.endsWith('.toml')) return 'toml';
  return 'yaml';
}

export function parseDataContent(raw: string, format: 'yaml' | 'json' | 'toml'): any {
  const trimmed = (raw || '').trim();
  if (!trimmed) return {};
  try {
    if (format === 'json') return JSON.parse(trimmed);
    if (format === 'toml') return parseToml(trimmed);
    return loadYaml(trimmed) ?? {};
  } catch {
    return {};
  }
}

export function serializeDataContent(value: any, format: 'yaml' | 'json' | 'toml'): string {
  if (format === 'json') return JSON.stringify(value ?? {}, null, 2) + '\n';
  if (format === 'toml') {
    const clean = value && typeof value === 'object' && !Array.isArray(value) ? value : { items: value };
    return stringifyToml(clean as Record<string, any>);
  }
  return dumpYaml(value ?? {}, { lineWidth: 100, noRefs: true });
}

export function parseHugoFile(raw: string, path: string, sha = 'local'): HugoFile {
  const cleanPath = normPath(path);
  const name = cleanPath.split('/').pop() || cleanPath;
  const parts = cleanPath.split('/');
  const section = parts[0] === 'content' && parts.length > 2 ? parts[1] : parts[0] || 'pages';
  const extracted = extractFrontmatter(raw);
  const isPost = section === 'posts' || section === 'blog' || section === 'articles';
  const type: HugoFile['type'] = cleanPath.startsWith('archetypes/') ? 'archetype' : isPost ? 'post' : 'page';
  return {
    name,
    path: cleanPath,
    sha,
    size: raw.length,
    type,
    section,
    frontmatter: extracted.frontmatter as HugoFrontmatter,
    content: extracted.body,
    raw,
    format: extracted.format
  };
}

export function serializeHugoFile(frontmatter: HugoFrontmatter, content: string, format: 'yaml' | 'toml' | 'json' = 'yaml'): string {
  return serializeHugoDocument(frontmatter as FrontmatterMap, content, format);
}

export function extractDataSchemaComment(raw: string): string | null {
  const m = (raw || '').match(DATA_SCHEMA_COMMENT_CAPTURE_RE);
  return m ? `# @schema ${m[1]}\n` : null;
}

export function stripDataSchemaComment(raw: string): string {
  return (raw || '').replace(DATA_SCHEMA_COMMENT_STRIP_RE, '');
}

export function stripSchemaMeta(parsed: any): any {
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && '_schema' in parsed) {
    const { _schema, ...rest } = parsed;
    return rest;
  }
  return parsed;
}

export function parseDataFile(path: string, raw: string, sha = 'local', siteSchema?: SiteSchemaBundle): HugoDataFile {
  const clean = normPath(path);
  const format = detectDataFormat(clean);
  const parsed = parseDataContent(format === 'json' ? raw : stripDataSchemaComment(raw), format);
  let schema: BlockSchemaDef | undefined = parsed?._schema;
  let schemaError: string | undefined;

  if (format !== 'json' && !schema) {
    const commentMatch = raw.match(DATA_SCHEMA_COMMENT_CAPTURE_RE);
    if (commentMatch) {
      try { schema = JSON.parse(commentMatch[1]); } catch (e: any) { schemaError = e?.message || 'Invalid @schema JSON'; }
    }
  }
  if (!schema && siteSchema?.dataSchemas?.[clean]) schema = siteSchema.dataSchemas[clean];
  if (!schema && isHugoConfigPath(clean, siteSchema?.configPath) && siteSchema?.configFields?.length) {
    schema = { label: 'Site Configuration', description: 'Core Hugo site settings & parameters', mode: 'object', params: siteSchema.configFields };
  }
  return { name: clean.split('/').pop() || clean, path: clean, sha, size: raw.length, format, parsed, raw, hasSchema: Boolean(schema), schema, schemaError };
}

export function writeDataWithSchema(raw: string, path: string, schema: BlockSchemaDef): string {
  const fmt = detectDataFormat(path);
  const bodyWithoutSchema = fmt === 'json' ? raw : stripDataSchemaComment(raw);
  const parsed = stripSchemaMeta(parseDataContent(bodyWithoutSchema, fmt));
  if (fmt === 'json') {
    const obj = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? { _schema: schema, ...parsed } : { _schema: schema, items: parsed };
    return JSON.stringify(obj, null, 2) + '\n';
  }
  return `# @schema ${JSON.stringify(schema)}\n${bodyWithoutSchema}`;
}

function inferSchemaField(k: string, v: any): SchemaFieldDef {
  const label = k.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  if (typeof v === 'boolean') return { key: k, label, type: 'boolean', defaultValue: v };
  if (typeof v === 'number') return { key: k, label, type: 'number', defaultValue: v };
  if (Array.isArray(v)) return { key: k, label, type: 'list', defaultValue: [] };
  if (typeof v === 'string') {
    if (/\.(png|jpe?g|webp|gif|svg)$/i.test(v) || /image|logo|avatar|src|cover/i.test(k)) return { key: k, label, type: 'media' };
    if (/^https?:\/\//i.test(v) || /url|link|href/i.test(k)) return { key: k, label, type: 'url' };
    if (v.length > 80 || /bio|description|summary|body|intro/i.test(k)) return { key: k, label, type: 'text' };
  }
  return { key: k, label, type: 'string' };
}

export function inferDataSchema(parsed: any, path: string): BlockSchemaDef {
  const data = stripSchemaMeta(parsed);
  const baseName = normPath(path).split('/').pop()?.replace(/\.[^.]+$/, '') || 'Data';
  if (Array.isArray(data)) {
    const sample = data.find((item) => item && typeof item === 'object') || {};
    return { label: baseName.replace(/\b\w/g, (c) => c.toUpperCase()), mode: 'list', params: Object.entries(sample).map(([k, v]) => inferSchemaField(k, v)) };
  }
  const obj = data && typeof data === 'object' ? data : {};
  if (Array.isArray(obj.items) && Object.keys(obj).length === 1) return inferDataSchema(obj.items, path);
  const params: SchemaFieldDef[] = [];
  for (const [k, v] of Object.entries(obj)) {
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      for (const [ck, cv] of Object.entries(v)) params.push({ ...inferSchemaField(ck, cv), key: `${k}.${ck}`, section: k });
    } else {
      params.push(inferSchemaField(k, v));
    }
  }
  return { label: baseName.replace(/\b\w/g, (c) => c.toUpperCase()), mode: 'object', params };
}

export function classifyLayoutKind(path: string): HugoLayoutKind | null {
  const clean = normPath(path).toLowerCase();
  if (clean.startsWith('archetypes/') && clean.endsWith('.md')) return 'archetype';
  if (!clean.startsWith('layouts/') && !/\/layouts\//.test(clean)) return null;
  if (/\/shortcodes\//.test(clean)) return 'shortcode';
  if (/\/partials\//.test(clean)) return 'partial';
  return /\.(html|htm)$/i.test(clean) ? 'template' : null;
}

export function parseLayoutFile(path: string, raw: string, sha = 'local', siteSchema?: SiteSchemaBundle): HugoLayoutFile {
  const clean = normPath(path);
  const kind = classifyLayoutKind(clean) || 'template';
  const name = (clean.split('/').pop() || clean).replace(/\.(html|htm|md)$/i, '');
  let schema: BlockSchemaDef | undefined = kind === 'shortcode' ? siteSchema?.shortcodeSchemas?.[name] : siteSchema?.templateSchemas?.[clean];
  let schemaError: string | undefined;
  const blockMatch = raw.match(/^\s*<!--\s*schema\s*([\s\S]*?)-->\s*(?:\r?\n|$)/i);
  if (blockMatch) {
    try {
      const text = blockMatch[1].trim();
      schema = text.startsWith('{') ? JSON.parse(text) : (loadYaml(text) as BlockSchemaDef);
    } catch (e: any) { schemaError = e?.message || 'Invalid schema comment'; }
  }
  return { path: clean, name, kind, sha, size: raw.length, raw, hasSchema: Boolean(schema), schema, schemaError };
}

export function writeSchemaToLayout(raw: string, schema: BlockSchemaDef): string {
  const stripped = raw.replace(/^\s*<!--\s*schema[\s\S]*?-->\s*\r?\n?/i, '');
  return `<!-- schema\n${dumpYaml(schema, { lineWidth: 100, noRefs: true }).trim()}\n-->\n${stripped}`;
}

export function inferShortcodeSchema(file: HugoLayoutFile): BlockSchemaDef {
  const keys = new Set<string>();
  const getRegex = /[$]?\.Get\s+["']([a-zA-Z0-9_-]+)["']/g;
  let m: RegExpExecArray | null;
  while ((m = getRegex.exec(file.raw)) !== null) keys.add(m[1]);
  const hasInner = /\.Inner\b/.test(file.raw);
  const params: SchemaFieldDef[] = Array.from(keys).map((k) => {
    const isSelect = /type|style|variant/i.test(k);
    const isMedia = /src|image|img|thumb|poster/i.test(k);
    return {
      key: k,
      label: k.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
      type: isMedia ? 'media' : isSelect ? 'select' : 'string',
      ...(isSelect ? { options: ['info', 'tip', 'warning', 'danger'] } : {})
    };
  });
  return {
    label: file.name.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
    selfClosing: !hasInner,
    display: file.name === 'youtube' || file.name === 'figure' ? 'media' : hasInner ? 'callout' : 'card',
    options: { editable: true, allowRawToggle: true },
    params
  };
}

export function parseShortcodeAttributes(rawArgs: string): { args: Record<string, string>; positionalArgs: string[] } {
  const args: Record<string, string> = {};
  const positionalArgs: string[] = [];
  const tokenRegex = /([a-zA-Z0-9_-]+)\s*=\s*(?:"((?:\\.|[^"\\])*)"|'([^']*)'|([^\s]+))|"((?:\\.|[^"\\])*)"|'([^']*)'|([^\s]+)/g;
  let match: RegExpExecArray | null;
  while ((match = tokenRegex.exec(rawArgs)) !== null) {
    if (match[1]) {
      args[match[1]] = (match[2] ?? match[3] ?? match[4] ?? '').replace(/\\"/g, '"');
      continue;
    }
    const pos = match[5] ?? match[6] ?? match[7];
    if (pos !== undefined && pos !== '/') positionalArgs.push(pos.replace(/\\"/g, '"'));
  }
  return { args, positionalArgs };
}

export const parseShortcodeArgs = parseShortcodeAttributes;

export function parseHugoShortcode(raw: string): ParsedShortcode {
  const trimmed = (raw || '').trim();
  const openMatch = trimmed.match(/^\{\{([<%])\s*([a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*)([\s\S]*?)[>%]\}\}/);
  const name = openMatch?.[2] || 'shortcode';
  const delimiter: ShortcodeDelimiter = openMatch?.[1] === '%' ? '%' : '<';
  const rawArgs = (openMatch?.[3] || '').replace(/\/\s*$/, '').trim();
  const { args, positionalArgs } = parseShortcodeAttributes(rawArgs);
  const closeTagRe = new RegExp(`\\{\\{[${delimiter}]\\s*/\\s*${escapeRe(name)}\\s*[>%]\\}\\}\\s*$`);
  const isPaired = Boolean(openMatch && trimmed.length > openMatch[0].length && closeTagRe.test(trimmed));
  const body = isPaired && openMatch ? trimmed.slice(openMatch[0].length).replace(closeTagRe, '').replace(/^\r?\n|\r?\n$/g, '') : '';
  return { raw: trimmed, name, isPaired, delimiter, rawArgs, args, positionalArgs, body, hasNestedShortcodes: /\{\{[<%]\s*[a-zA-Z0-9_-]+/.test(body) };
}

export function buildHugoShortcode(opts: { name: string; isPaired?: boolean; delimiter?: ShortcodeDelimiter; args?: Record<string, string>; positionalArgs?: string[]; rawArgs?: string; body?: string }): string {
  const del = opts.delimiter || '<';
  const closeDel = del === '%' ? '%' : '>';
  let argStr = opts.rawArgs?.trim() || '';
  if (!argStr) {
    const pos = (opts.positionalArgs || []).filter(Boolean).map((v) => `"${escapeAttr(v)}"`);
    const named = Object.entries(opts.args || {}).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => `${k}="${escapeAttr(String(v))}"`);
    argStr = [...pos, ...named].join(' ');
  }
  const open = `{{${del} ${opts.name}${argStr ? ` ${argStr}` : ''} ${closeDel}}}`;
  if (!opts.isPaired) return open;
  return `${open}\n${opts.body || ''}\n{{${del} /${opts.name} ${closeDel}}}`;
}

export function isInlineDataShortcode(raw: string): boolean {
  const p = parseHugoShortcode(raw);
  return (p.name === 'data' || p.name === 'param') && !p.isPaired;
}

export function getDataRefKey(raw: string): string {
  const p = parseHugoShortcode(raw);
  return p.args.key || p.args.path || p.positionalArgs[0] || '';
}

export function listAllDataKeys(dataFiles: HugoDataFile[], configRaw = '', configPath = 'hugo.toml'): DataKeyEntry[] {
  const out: DataKeyEntry[] = [];
  const walk = (prefix: string, source: string, val: any) => {
    if (val === null || val === undefined) return;
    if (typeof val !== 'object') { out.push({ key: prefix, source, value: val, preview: String(val) }); return; }
    if (Array.isArray(val)) { val.forEach((item, idx) => walk(`${prefix}.${idx}`, source, item)); return; }
    for (const [k, v] of Object.entries(val)) if (k !== '_schema') walk(prefix ? `${prefix}.${k}` : k, source, v);
  };
  for (const df of dataFiles) if (!isHugoConfigPath(df.path, configPath)) walk(df.name.replace(/\.[^.]+$/, ''), df.path, stripSchemaMeta(df.parsed));
  if (configRaw.trim()) walk('site', configPath, parseDataContent(configRaw, detectDataFormat(configPath)));
  return out;
}

export function resolveDataPath(keyPath: string, dataFiles: HugoDataFile[], configRaw = '', configPath = 'hugo.toml'): string | null {
  const clean = (keyPath || '').trim().replace(/^["']|["']$/g, '');
  if (!clean) return null;
  const all = listAllDataKeys(dataFiles, configRaw, configPath);
  const found = all.find((k) => k.key === clean) || all.find((k) => k.key === `site.${clean}`);
  return found ? found.preview : null;
}

export function splitBodySegments(markdown: string): BodySegment[] {
  const segs = parseDocumentSegments(markdown);
  return segs.map((s) => s.kind === 'markdown' ? { kind: 'text', value: s.content } : { kind: 'shortcode', raw: s.raw, name: s.block.type === 'custom' ? s.block.shortcodeName : s.block.type });
}

export function createDefaultSiteSchema(configPath = 'hugo.toml'): SiteSchemaBundle {
  const collections: CollectionSchema[] = [
    { id: 'pages', label: 'Pages', icon: 'file', visible: true, pathPrefix: 'content', excludePaths: 'content/posts, content/blog', extensions: '.md, .markdown', statusFilter: 'all', slugPattern: '{{slug}}.md', fields: [{ key: 'title', label: 'Title', type: 'string', required: true }, { key: 'description', label: 'Description', type: 'text' }, { key: 'draft', label: 'Draft', type: 'boolean', defaultValue: false }] },
    { id: 'blog', label: 'Blog', icon: 'markdown', visible: true, pathPrefix: 'content/posts', extensions: '.md, .markdown', statusFilter: 'all', archetype: 'post', slugPattern: '{{slug}}.md', fields: [{ key: 'title', label: 'Title', type: 'string', required: true }, { key: 'date', label: 'Publish Date', type: 'date' }, { key: 'author', label: 'Author', type: 'string' }, { key: 'tags', label: 'Tags', type: 'list' }] },
    { id: 'media', label: 'Media', icon: 'picture', visible: true, pathPrefix: 'static/images' },
    { id: 'data', label: 'Data & Config', icon: 'database', visible: true, pathPrefix: 'data', formatFilter: 'all' }
  ];
  return {
    version: 2, mediaPath: 'static/images', contentPath: 'content', dataPath: 'data', configPath,
    layoutsPath: 'layouts', shortcodesPath: 'layouts/shortcodes', partialsPath: 'layouts/partials', archetypesPath: 'archetypes',
    dashboardWidgets: [
      { id: 'w-pages', title: 'Total Pages', kind: 'stat', metric: 'pages' },
      { id: 'w-media', title: 'Media Assets', kind: 'stat', metric: 'media' },
      { id: 'w-data', title: 'Data & Config', kind: 'stat', metric: 'data' },
      { id: 'w-shortcodes', title: 'Shortcodes', kind: 'stat', metric: 'shortcodes' },
      { id: 'w-schemas', title: 'Missing Schemas', kind: 'stat', metric: 'missingSchemas' },
      { id: 'w-changes', title: 'Local Changes', kind: 'stat', metric: 'localChanges' }
    ],
    collections,
    configFields: [
      { key: 'title', label: 'Site Title', type: 'string', required: true, section: 'General' },
      { key: 'baseURL', label: 'Base URL', type: 'url', required: true, section: 'General' },
      { key: 'languageCode', label: 'Language Code', type: 'string', defaultValue: 'en-us', section: 'General' },
      { key: 'theme', label: 'Hugo Theme', type: 'string', section: 'General' },
      { key: 'params.description', label: 'Meta Description', type: 'text', section: 'Parameters' },
      { key: 'params.author', label: 'Default Author', type: 'string', section: 'Parameters' }
    ],
    dataSchemas: {}, templateSchemas: {},
    shortcodeSchemas: {
      youtube: { label: 'YouTube Video', description: 'Embed a YouTube video', selfClosing: true, display: 'media', params: [{ key: 'id', label: 'Video ID', type: 'string', required: true }, { key: 'title', label: 'Caption / Title', type: 'string' }] },
      callout: { label: 'Editorial Callout', description: 'Highlighted notice or tip box', selfClosing: false, display: 'callout', params: [{ key: 'type', label: 'Style', type: 'select', options: ['info', 'tip', 'warning', 'danger'], defaultValue: 'info' }, { key: 'title', label: 'Heading', type: 'string' }] },
      figure: { label: 'Image Figure', description: 'Responsive image with caption', selfClosing: true, display: 'media', params: [{ key: 'src', label: 'Image Path', type: 'media', required: true }, { key: 'alt', label: 'Alt Text', type: 'string' }, { key: 'caption', label: 'Caption', type: 'string' }] }
    }
  };
}

export function validateFieldValue(field: SchemaFieldDef, value: any): string | null {
  const empty = value === undefined || value === null || value === '' || (Array.isArray(value) && value.length === 0);
  if (field.required && empty) return `${field.label} is required`;
  if (!empty && field.pattern && isValidRegexPattern(field.pattern)) {
    if (!new RegExp(field.pattern).test(String(value))) return field.patternMessage || `Does not match /${field.pattern}/`;
  }
  return null;
}

export function matchesCollectionPath(path: string, col: CollectionSchema, allowConfig = false): boolean {
  const clean = normPath(path).toLowerCase();
  const prefix = normPath(col.pathPrefix).toLowerCase();
  if (!allowConfig && prefix && !(clean === prefix || clean.startsWith(`${prefix}/`))) return false;
  if (col.excludePaths?.trim()) {
    const ex = col.excludePaths.split(',').map((s) => normPath(s).toLowerCase()).filter(Boolean);
    if (ex.some((p) => clean === p || clean.startsWith(`${p}/`))) return false;
  }
  if (col.extensions?.trim()) {
    const exts = col.extensions.split(',').map((s) => s.trim().toLowerCase().replace(/^\*\./, '.')).filter(Boolean);
    if (exts.length > 0 && !exts.some((ext) => clean.endsWith(ext))) return false;
  }
  if (col.pathRegex?.trim() && isValidRegexPattern(col.pathRegex.trim())) {
    if (!new RegExp(col.pathRegex.trim(), 'i').test(path)) return false;
  }
  return true;
}

export function filterCollectionItems(col: CollectionSchema, files: HugoFile[], media: HugoMediaItem[], data: HugoDataFile[], layouts: HugoLayoutFile[], configPath = 'hugo.toml') {
  const pages = files.filter((f) => {
    if (!matchesCollectionPath(f.path, col)) return false;
    if (col.statusFilter === 'draft' && !f.frontmatter?.draft) return false;
    if (col.statusFilter === 'published' && f.frontmatter?.draft) return false;
    if (!col.tagFilter?.trim()) return true;
    const want = col.tagFilter.trim().toLowerCase();
    const tags = Array.isArray(f.frontmatter?.tags) ? f.frontmatter.tags.map((t) => String(t).toLowerCase()) : [];
    return tags.some((t) => t.includes(want));
  });
  const hasPageOnly = Boolean((col.statusFilter && col.statusFilter !== 'all') || col.tagFilter?.trim());
  const dataFiltered = hasPageOnly ? [] : data.filter((d) => {
    const isCfg = isHugoConfigPath(d.path, configPath) && (col.id === 'data' || normPath(col.pathPrefix) === 'data');
    if (!matchesCollectionPath(d.path, col, isCfg)) return false;
    return !(col.formatFilter && col.formatFilter !== 'all' && d.format !== col.formatFilter);
  });
  return {
    pages,
    media: hasPageOnly ? [] : media.filter((m) => matchesCollectionPath(m.path, col)),
    data: dataFiltered,
    layouts: hasPageOnly ? [] : layouts.filter((l) => matchesCollectionPath(l.path, col))
  };
}

/* ==================== VALIDATION ENGINE (PROCEDURAL) ==================== */

export function isValidRegexPattern(pattern: string): boolean {
  try { new RegExp(pattern); return true; } catch { return false; }
}

export function validatePrimitiveValue(
  fieldKey: string,
  fieldLabel: string,
  value: FieldValue | undefined | null,
  rule?: FieldValidationRule,
  pathPrefix = ''
): ValidationIssue | null {
  const path = pathPrefix ? `${pathPrefix}.${fieldKey}` : fieldKey;
  if (!rule) return null;
  const isArray = Array.isArray(value);
  const isEmpty = value === undefined || value === null || value === '' || (isArray && value.length === 0);
  if (rule.required && isEmpty) return { path, field: fieldKey, message: `${fieldLabel} is required.` };
  if (isEmpty) return null;

  if (typeof value === 'number') {
    if (Number.isNaN(value)) return { path, field: fieldKey, message: `${fieldLabel} must be a valid number.` };
    if (rule.min !== undefined && value < rule.min) return { path, field: fieldKey, message: `${fieldLabel} must be at least ${rule.min}.` };
    if (rule.max !== undefined && value > rule.max) return { path, field: fieldKey, message: `${fieldLabel} must be at most ${rule.max}.` };
    if (rule.pattern && isValidRegexPattern(rule.pattern) && !new RegExp(rule.pattern).test(String(value))) {
      return { path, field: fieldKey, message: rule.patternMessage || `${fieldLabel} does not match /${rule.pattern}/.` };
    }
    return null;
  }

  if (typeof value === 'string') {
    if (rule.minLength !== undefined && value.length < rule.minLength) return { path, field: fieldKey, message: `${fieldLabel} must be at least ${rule.minLength} characters.` };
    if (rule.maxLength !== undefined && value.length > rule.maxLength) return { path, field: fieldKey, message: `${fieldLabel} must be at most ${rule.maxLength} characters.` };
    if (!rule.pattern) return null;
    if (!isValidRegexPattern(rule.pattern)) return { path, field: fieldKey, message: `Invalid regex rule configured for ${fieldLabel}.` };
    if (!new RegExp(rule.pattern).test(value)) return { path, field: fieldKey, message: rule.patternMessage || `${fieldLabel} does not match /${rule.pattern}/.` };
    return null;
  }

  if (isArray && rule.pattern && isValidRegexPattern(rule.pattern)) {
    const re = new RegExp(rule.pattern);
    for (let i = 0; i < value.length; i++) {
      const entry = value[i];
      if (typeof entry === 'string' && !re.test(entry)) {
        return { path: `${path}[${i}]`, field: fieldKey, message: rule.patternMessage || `${fieldLabel} item "${entry}" does not match /${rule.pattern}/.` };
      }
    }
  }
  return null;
}

function validateCustomItems(items: readonly StructuredItemRecord[], fields: readonly SchemaField[], prefix: string, push: (i: ValidationIssue | null) => void): void {
  items.forEach((item, idx) => {
    for (const cf of fields) push(validatePrimitiveValue(cf.key, cf.label, item.fields[cf.key], cf.validation, `${prefix}[${idx}]`));
  });
}

export function validateBlockInstance(
  block: BlockInstance,
  schemaLookup?: (typeOrShortcode: string) => BlockSchemaDefinition | undefined
): readonly ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const push = (issue: ValidationIssue | null) => { if (issue) issues.push(issue); };

  if (block.type === 'tabs') {
    push(validatePrimitiveValue('title', 'Tabs heading', block.title, { maxLength: 100 }));
    if (block.tabs.length === 0) issues.push({ path: 'tabs', field: 'tabs', message: 'Add at least one tab.' });
    block.tabs.forEach((tab, idx) => push(validatePrimitiveValue('title', `Tab ${idx + 1} title`, tab.title, { required: true, pattern: '^[^"\\n]{1,60}$', patternMessage: 'Tab title must be 1–60 characters without quotes or newlines.' }, `tabs[${idx}]`)));
    if (block.defaultTab < 0 || block.defaultTab >= Math.max(1, block.tabs.length)) issues.push({ path: 'defaultTab', field: 'defaultTab', message: 'Default tab index is out of range.' });
    return issues;
  }

  if (block.type === 'slides') {
    push(validatePrimitiveValue('title', 'Carousel title', block.title, { maxLength: 100 }));
    if (block.slides.length === 0) issues.push({ path: 'slides', field: 'slides', message: 'Add at least one slide.' });
    block.slides.forEach((s, idx) => {
      push(validatePrimitiveValue('title', `Slide ${idx + 1} title`, s.title, { required: true, pattern: '^[^"\\n]{1,80}$', patternMessage: 'Slide title must be 1–80 characters without quotes.' }, `slides[${idx}]`));
      if (s.image) push(validatePrimitiveValue('image', `Slide ${idx + 1} image`, s.image, { pattern: '^(?:https?://|/|data:image/).+$', patternMessage: 'Image must start with /, http(s)://, or data:image/.' }, `slides[${idx}]`));
    });
    return issues;
  }

  if (block.type === 'quiz') {
    push(validatePrimitiveValue('quizId', 'Quiz ID', block.quizId, { required: true, pattern: '^[a-zA-Z0-9_-]{2,48}$', patternMessage: 'Quiz ID must be 2–48 chars (letters, numbers, _ or -).' }));
    push(validatePrimitiveValue('question', 'Question prompt', block.question, { required: true, minLength: 4, maxLength: 300 }));
    if (block.options.length < 2) issues.push({ path: 'options', field: 'options', message: 'Include at least 2 answer options.' });
    const seen = new Set<string>();
    block.options.forEach((opt, idx) => {
      push(validatePrimitiveValue('id', `Option ${idx + 1} ID`, opt.id, { required: true, pattern: '^[a-zA-Z0-9_-]{1,24}$', patternMessage: 'Option ID must match ^[a-zA-Z0-9_-]{1,24}$.' }, `options[${idx}]`));
      if (opt.id && seen.has(opt.id)) issues.push({ path: `options[${idx}].id`, field: 'id', message: `Duplicate option ID "${opt.id}".` });
      seen.add(opt.id);
      push(validatePrimitiveValue('label', `Option ${idx + 1} text`, opt.label, { required: true, minLength: 1, maxLength: 200 }, `options[${idx}]`));
      push(validatePrimitiveValue('score', `Option ${idx + 1} score`, opt.score, { min: -100, max: 100 }, `options[${idx}]`));
    });
    const correctCount = block.options.filter((o) => o.correct).length;
    if (correctCount === 0) issues.push({ path: 'options', field: 'correct', message: 'Mark at least one option as correct.' });
    else if (!block.multiple && correctCount > 1) issues.push({ path: 'options', field: 'correct', message: 'Single-choice quizzes can only have one correct option.' });
    return issues;
  }

  if (block.type === 'callout') {
    push(validatePrimitiveValue('title', 'Heading', block.title, { maxLength: 120 }));
    push(validatePrimitiveValue('body', 'Callout body', block.body, { required: true, minLength: 1 }));
    return issues;
  }

  if (block.type === 'figure') {
    push(validatePrimitiveValue('src', 'Image path', block.src, { required: true, pattern: '^(?:https?://|/|data:image/).+$', patternMessage: 'Image path must start with /, http(s)://, or data:image/.' }));
    push(validatePrimitiveValue('alt', 'Alt text', block.alt, { maxLength: 180 }));
    return issues;
  }

  if (block.type === 'youtube') {
    push(validatePrimitiveValue('videoId', 'YouTube video ID', block.videoId, { required: true, pattern: '^[a-zA-Z0-9_-]{6,20}$', patternMessage: 'Enter a valid YouTube ID (e.g. dQw4w9WgXcQ).' }));
    return issues;
  }

  const schema = schemaLookup?.(block.schemaType) || schemaLookup?.(block.shortcodeName);
  if (!schema) return issues;
  for (const field of schema.fields) {
    if (field.type === 'nested-blocks') {
      if (field.validation?.required && block.items.length === 0) issues.push({ path: field.key, field: field.key, message: `Add at least one ${field.itemLabel.toLowerCase()}.` });
      validateCustomItems(block.items, field.childFields, field.key, push);
      continue;
    }
    const rawArg = block.args[field.key];
    const typed: PrimitiveFieldValue | undefined =
      field.type === 'number' ? (rawArg === undefined || rawArg === '' ? undefined : Number(rawArg))
        : field.type === 'boolean' ? rawArg === 'true' : rawArg;
    push(validatePrimitiveValue(field.key, field.label, typed, field.validation));
  }
  if (schema.childFields?.length) validateCustomItems(block.items, schema.childFields, 'items', push);
  return issues;
}

export function validateFrontmatterValues(
  frontmatter: Readonly<Record<string, unknown>>,
  schema: readonly FrontmatterFieldSchema[] = DEFAULT_FRONTMATTER_SCHEMA
): readonly ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  for (const field of schema) {
    const raw = frontmatter[field.key];
    let normalized: FieldValue | undefined;
    if (typeof raw === 'string' || typeof raw === 'number' || typeof raw === 'boolean') normalized = raw;
    else if (Array.isArray(raw) && raw.every((v) => typeof v === 'string')) normalized = raw;
    const issue = validatePrimitiveValue(field.key, field.label, normalized, field.validation, 'frontmatter');
    if (issue) issues.push(issue);
  }
  return issues;
}

/* ==================== BUILT-IN BLOCK SCHEMAS & REGISTRY ==================== */

export const BUILT_IN_BLOCK_SCHEMAS: readonly BlockSchemaDefinition[] = [
  {
    type: 'tabs', shortcodeName: 'tabs', label: 'Tabs Container', icon: 'tabs', category: 'Interactive',
    description: 'Interactive tabbed sections compiling to nested {{< tab >}} or indented sections.',
    selfClosing: false, delimiter: '<',
    bodyFormat: { kind: 'nested-shortcodes', childShortcode: 'tab', indent: '  ', supportsIndentedFallback: true },
    fields: [
      { key: 'title', label: 'Group heading', type: 'string', placeholder: 'Optional section heading', validation: { maxLength: 100 } },
      { key: 'defaultTab', label: 'Default tab index', type: 'number', validation: { min: 0, max: 20 } },
      { key: 'formatVariant', label: 'Body compilation format', type: 'select', options: ['nested-shortcodes', 'indented-sections'] }
    ],
    childFields: [{ key: 'title', label: 'Tab title', type: 'string', placeholder: 'Overview', validation: { required: true, pattern: '^[^"\\n]{1,60}$', patternMessage: 'Use 1–60 characters without quotes or newlines.' } }],
    defaults: { props: { title: '', defaultTab: 0, formatVariant: 'nested-shortcodes' }, items: [{ id: 'tab-1', fields: { title: 'Overview' }, body: 'Summarize the key concept for readers.' }, { id: 'tab-2', fields: { title: 'Examples' }, body: 'Add concrete usage examples or snippets here.' }] }
  },
  {
    type: 'slides', shortcodeName: 'slides', label: 'Slides / Carousel', icon: 'slides', category: 'Interactive',
    description: 'Multi-slide deck container with navigation arrows, dots, and editable slides.',
    selfClosing: false, delimiter: '<',
    bodyFormat: { kind: 'nested-shortcodes', childShortcode: 'slide', indent: '  ', supportsIndentedFallback: true },
    fields: [
      { key: 'title', label: 'Carousel title', type: 'string', placeholder: 'Optional deck title', validation: { maxLength: 100 } },
      { key: 'autoplay', label: 'Autoplay', type: 'boolean' },
      { key: 'showDots', label: 'Show dot indicators', type: 'boolean' },
      { key: 'formatVariant', label: 'Body compilation format', type: 'select', options: ['nested-shortcodes', 'indented-sections'] }
    ],
    childFields: [
      { key: 'title', label: 'Slide title', type: 'string', validation: { required: true, pattern: '^[^"\\n]{1,80}$', patternMessage: 'Use 1–80 characters without quotes.' } },
      { key: 'image', label: 'Image URL / path', type: 'media', validation: { pattern: '^(?:https?://|/|data:image/).+$', patternMessage: 'Must start with /, http(s)://, or data:image/.' } },
      { key: 'caption', label: 'Caption', type: 'string' }
    ],
    defaults: { props: { title: '', autoplay: false, showDots: true, formatVariant: 'nested-shortcodes' }, items: [{ id: 'slide-1', fields: { title: 'Step 1: Set up', image: '', caption: 'Start with a clean page structure.' }, body: 'Outline your goal in one or two crisp sentences.' }, { id: 'slide-2', fields: { title: 'Step 2: Author', image: '', caption: 'Add prose, tabs, or quizzes.' }, body: 'Drag blocks using the left handle to rearrange sections.' }] }
  },
  {
    type: 'quiz', shortcodeName: 'quiz', label: 'Multiple-Choice Quiz', icon: 'quiz', category: 'Interactive',
    description: 'Interactive poll or quiz with regex-validated option IDs, scores, and explanation.',
    selfClosing: false, delimiter: '<',
    bodyFormat: { kind: 'nested-shortcodes', childShortcode: 'option', indent: '  ', supportsIndentedFallback: true },
    fields: [
      { key: 'quizId', label: 'Quiz ID', type: 'string', placeholder: 'intro-check-1', validation: { required: true, pattern: '^[a-zA-Z0-9_-]{2,48}$', patternMessage: 'Use 2–48 chars (letters, numbers, _ or -).' } },
      { key: 'question', label: 'Question prompt', type: 'text', validation: { required: true, minLength: 4, maxLength: 300 } },
      { key: 'multiple', label: 'Allow multiple correct answers', type: 'boolean' },
      { key: 'explanation', label: 'Explanation (optional)', type: 'text', placeholder: 'Shown after checking the answer' },
      { key: 'formatVariant', label: 'Body compilation format', type: 'select', options: ['nested-shortcodes', 'indented-sections'] }
    ],
    childFields: [
      { key: 'id', label: 'Option ID', type: 'string', validation: { required: true, pattern: '^[a-zA-Z0-9_-]{1,24}$', patternMessage: 'Use 1–24 alphanumeric chars, _ or -.' } },
      { key: 'correct', label: 'Correct answer', type: 'boolean' },
      { key: 'score', label: 'Score', type: 'number', validation: { min: -100, max: 100 } }
    ],
    defaults: {
      props: { quizId: 'quiz-1', question: 'Which Hugo delimiter preserves Markdown rendering inside a shortcode?', multiple: false, explanation: 'Using {{% shortcode %}} renders inner content as Markdown before template output.', formatVariant: 'nested-shortcodes' },
      items: [{ id: 'a', fields: { id: 'a', correct: true, score: 10 }, body: '{{% name %}} ... {{% /name %}}' }, { id: 'b', fields: { id: 'b', correct: false, score: 0 }, body: '{{< name >}} ... {{< /name >}}' }]
    }
  },
  {
    type: 'callout', shortcodeName: 'callout', label: 'Callout', icon: 'callout', category: 'Content',
    description: 'Highlighted info, tip, warning, or danger notice box.',
    selfClosing: false, delimiter: '<', bodyFormat: { kind: 'plain', contentType: 'markdown' },
    fields: [
      { key: 'tone', label: 'Tone', type: 'select', options: ['info', 'tip', 'warning', 'danger'] },
      { key: 'title', label: 'Heading', type: 'string', placeholder: 'Note', validation: { maxLength: 120 } }
    ],
    defaults: { props: { tone: 'info', title: 'Note' }, body: 'Write your callout content here.' }
  },
  {
    type: 'figure', shortcodeName: 'figure', label: 'Image Figure', icon: 'figure', category: 'Media',
    description: 'Responsive image embed with alt text and caption.',
    selfClosing: true, delimiter: '<', bodyFormat: { kind: 'plain', contentType: 'text' },
    fields: [
      { key: 'src', label: 'Image path', type: 'media', placeholder: '/images/photo.jpg', validation: { required: true, pattern: '^(?:https?://|/|data:image/).+$', patternMessage: 'Enter a site path (/images/...) or http(s) URL.' } },
      { key: 'alt', label: 'Alt text', type: 'string', placeholder: 'Describe the image for accessibility' },
      { key: 'caption', label: 'Caption', type: 'string', placeholder: 'Optional caption' }
    ],
    defaults: { props: { src: '/images/hero-studio.svg', alt: 'Illustration', caption: '' } }
  },
  {
    type: 'youtube', shortcodeName: 'youtube', label: 'YouTube Video', icon: 'video', category: 'Media',
    description: 'Embed a YouTube video by video ID.',
    selfClosing: true, delimiter: '<', bodyFormat: { kind: 'plain', contentType: 'text' },
    fields: [
      { key: 'videoId', label: 'Video ID', type: 'string', placeholder: 'dQw4w9WgXcQ', validation: { required: true, pattern: '^[a-zA-Z0-9_-]{6,20}$', patternMessage: 'Enter a valid YouTube ID (6–20 chars).' } },
      { key: 'title', label: 'Caption / Title', type: 'string', placeholder: 'Video overview' }
    ],
    defaults: { props: { videoId: 'dQw4w9WgXcQ', title: 'Video preview' } }
  }
];

function isBlockSchemaDefinition(val: unknown): val is BlockSchemaDefinition {
  if (!val || typeof val !== 'object') return false;
  const c = val as Record<string, unknown>;
  return typeof c.type === 'string' && typeof c.shortcodeName === 'string' && typeof c.label === 'string' && typeof c.bodyFormat === 'object' && c.bodyFormat !== null && Array.isArray(c.fields) && typeof c.defaults === 'object' && c.defaults !== null;
}

const registryByType = new Map<string, BlockSchemaDefinition>();
const registryByShortcode = new Map<string, BlockSchemaDefinition>();
const registryListeners = new Set<() => void>();

const isBuiltInSchema = (type: string) => BUILT_IN_BLOCK_SCHEMAS.some((d) => d.type === type);
const emitRegistry = () => registryListeners.forEach((fn) => fn());

function persistCustomSchemas(): void {
  if (typeof window === 'undefined') return;
  try {
    const customs = Array.from(registryByType.values()).filter((d) => !isBuiltInSchema(d.type));
    window.localStorage.setItem(CUSTOM_REGISTRY_LS_KEY, JSON.stringify(customs));
  } catch { /* ignore storage quota errors */ }
}

function initBlockSchemaRegistry(): void {
  for (const def of BUILT_IN_BLOCK_SCHEMAS) {
    registryByType.set(def.type, def);
    registryByShortcode.set(def.shortcodeName.toLowerCase(), def);
  }
  if (typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(CUSTOM_REGISTRY_LS_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (!Array.isArray(parsed)) return;
    for (const item of parsed) {
      if (isBlockSchemaDefinition(item) && !isBuiltInSchema(item.type)) {
        registryByType.set(item.type, item);
        registryByShortcode.set(item.shortcodeName.toLowerCase(), item);
      }
    }
  } catch { /* ignore corrupt localStorage */ }
}

initBlockSchemaRegistry();

export function registerBlockSchema(schema: BlockSchemaDefinition): void {
  registryByType.set(schema.type, schema);
  registryByShortcode.set(schema.shortcodeName.toLowerCase(), schema);
  persistCustomSchemas();
  emitRegistry();
}

export function unregisterBlockSchema(type: string): void {
  if (isBuiltInSchema(type)) return;
  const existing = registryByType.get(type);
  if (!existing) return;
  registryByType.delete(type);
  registryByShortcode.delete(existing.shortcodeName.toLowerCase());
  persistCustomSchemas();
  emitRegistry();
}

export function getBlockSchema(typeOrShortcode: string): BlockSchemaDefinition | undefined {
  return registryByType.get(typeOrShortcode) || registryByShortcode.get(typeOrShortcode.toLowerCase());
}

export function listBlockSchemas(): readonly BlockSchemaDefinition[] {
  return Array.from(registryByType.values());
}

export const blockSchemaRegistry = {
  isBuiltIn: isBuiltInSchema,
  register: (s: BlockSchemaDefinition, persist = true) => {
    registryByType.set(s.type, s);
    registryByShortcode.set(s.shortcodeName.toLowerCase(), s);
    if (persist) persistCustomSchemas();
    emitRegistry();
  },
  unregister: unregisterBlockSchema,
  getByType: (t: string) => registryByType.get(t),
  getByShortcode: (n: string) => registryByShortcode.get(n.toLowerCase()),
  lookup: getBlockSchema,
  listAll: listBlockSchemas,
  listCustom: () => listBlockSchemas().filter((d) => !isBuiltInSchema(d.type)),
  subscribe: (listener: () => void) => {
    registryListeners.add(listener);
    return () => { registryListeners.delete(listener); };
  }
};

export function createDefaultBlockInstance(type: string, formatOverride?: ContainerFormatVariant): BlockInstance {
  const id = generateBlockId(type);
  if (type === 'tabs') {
    return { type: 'tabs', id, title: '', defaultTab: 0, formatVariant: formatOverride || 'nested-shortcodes', delimiter: '<', tabs: [{ id: generateBlockId('tab'), title: 'Overview', content: 'Summarize the key concept for readers.' }, { id: generateBlockId('tab'), title: 'Examples', content: 'Add concrete usage examples or snippets here.' }] };
  }
  if (type === 'slides') {
    return { type: 'slides', id, title: '', autoplay: false, showDots: true, formatVariant: formatOverride || 'nested-shortcodes', delimiter: '<', slides: [{ id: generateBlockId('slide'), title: 'Step 1: Set up', caption: 'Start with a clean page structure.', image: '', content: 'Outline your goal in one or two crisp sentences.' }, { id: generateBlockId('slide'), title: 'Step 2: Author', caption: 'Combine prose, tabs, and quizzes.', image: '', content: 'Use the left handle to drag blocks into place.' }] };
  }
  if (type === 'quiz') {
    return { type: 'quiz', id, quizId: `quiz-${Math.random().toString(36).slice(2, 6)}`, question: 'Which Hugo delimiter renders inner content as Markdown?', multiple: false, explanation: 'Use {{% shortcode %}} when you want Hugo to process Markdown inside the block.', formatVariant: formatOverride || 'nested-shortcodes', delimiter: '<', options: [{ id: 'a', label: '{{% name %}} ... {{% /name %}}', correct: true, score: 10 }, { id: 'b', label: '{{< name >}} ... {{< /name >}}', correct: false, score: 0 }] };
  }
  if (type === 'callout') return { type: 'callout', id, tone: 'info', title: 'Note', body: 'Write your callout content here.', delimiter: '<' };
  if (type === 'figure') return { type: 'figure', id, src: '/images/hero-studio.svg', alt: 'Illustration', caption: '', delimiter: '<' };
  if (type === 'youtube') return { type: 'youtube', id, videoId: 'dQw4w9WgXcQ', title: 'Video preview', delimiter: '<' };

  const schema = getBlockSchema(type);
  const args: Record<string, string> = {};
  if (schema) for (const [k, v] of Object.entries(schema.defaults.props)) args[k] = String(v);
  const items: readonly StructuredItemRecord[] = (schema?.defaults.items || []).map((it) => ({ id: generateBlockId('item'), fields: { ...it.fields }, body: it.body }));
  const custom: CustomBlockInstance = {
    type: 'custom', id, schemaType: schema?.type || type, shortcodeName: schema?.shortcodeName || type,
    delimiter: schema?.delimiter || '<', isPaired: schema ? schema.selfClosing !== true : false,
    formatVariant: schema?.bodyFormat.kind || 'plain', args, positionalArgs: [], body: schema?.defaults.body || '', items, children: []
  };
  return custom;
}

export function createExampleNestedContainerSchema(): BlockSchemaDefinition {
  return {
    type: 'accordion', shortcodeName: 'accordion', label: 'Accordion', icon: 'container', category: 'Custom',
    description: 'Collapsible FAQ panels compiled as nested {{< panel >}} shortcodes.',
    selfClosing: false, delimiter: '<', bodyFormat: { kind: 'nested-shortcodes', childShortcode: 'panel', indent: '  ' },
    fields: [{ key: 'id', label: 'Accordion ID', type: 'string', validation: { required: true, pattern: '^[a-z0-9-]+$', patternMessage: 'Lowercase letters, numbers, and hyphens only.' } }],
    childFields: [{ key: 'title', label: 'Panel title', type: 'string', validation: { required: true, pattern: '^[^"\\n]{1,80}$' } }],
    defaults: { props: { id: 'faq-main' }, items: [{ id: 'panel-1', fields: { title: 'First question' }, body: 'Write the answer here.' }] }
  };
}

export function createExampleIndentedContainerSchema(): BlockSchemaDefinition {
  return {
    type: 'timeline', shortcodeName: 'timeline', label: 'Timeline', icon: 'container', category: 'Custom',
    description: 'Chronological milestones compiled as indented Markdown subsections.',
    selfClosing: false, delimiter: '<', bodyFormat: { kind: 'indented-sections', sectionPrefix: '### ', indent: '  ' },
    fields: [{ key: 'title', label: 'Timeline title', type: 'string', validation: { required: true, minLength: 2 } }],
    childFields: [{ key: 'title', label: 'Milestone heading', type: 'string', validation: { required: true } }],
    defaults: { props: { title: 'Project Roadmap' }, items: [{ id: 'm1', fields: { title: 'Q1 — Kickoff' }, body: 'Finalize architecture and schemas.' }, { id: 'm2', fields: { title: 'Q2 — Launch' }, body: 'Publish documentation and starter kit.' }] }
  };
}

export function coercePrimitiveValue(raw: string | undefined, type: SchemaField['type']): PrimitiveFieldValue {
  if (type === 'boolean') return raw === 'true' || raw === '1';
  if (type === 'number') { const n = Number(raw); return Number.isNaN(n) ? 0 : n; }
  return raw ?? '';
}

/* ==================== RECURSIVE HUGO COMPILER: PARSER ==================== */

function toFrontmatterValue(val: unknown): FrontmatterValue {
  if (val === null || val === undefined) return null;
  if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') return val;
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  if (Array.isArray(val)) return val.map(toFrontmatterValue);
  if (typeof val === 'object') {
    const out: Record<string, FrontmatterValue> = {};
    for (const [k, v] of Object.entries(val)) if (v !== undefined) out[k] = toFrontmatterValue(v);
    return out;
  }
  return String(val);
}

function toFrontmatterMap(val: unknown): FrontmatterMap {
  if (!val || typeof val !== 'object' || Array.isArray(val)) return {};
  const out: FrontmatterMap = {};
  for (const [k, v] of Object.entries(val)) if (v !== undefined) out[k] = toFrontmatterValue(v);
  return out;
}

export function extractFrontmatter(raw: string): { format: 'yaml' | 'toml' | 'json'; frontmatter: FrontmatterMap; body: string } {
  const normalized = (raw || '').replace(/^\uFEFF/, '');
  const yamlMatch = normalized.match(/^---\r?\n(?:([\s\S]*?)\r?\n)?---\r?\n?([\s\S]*)$/);
  if (yamlMatch) {
    try { return { format: 'yaml', frontmatter: toFrontmatterMap(yamlMatch[1]?.trim() ? loadYaml(yamlMatch[1]) : {}), body: yamlMatch[2] || '' }; }
    catch { return { format: 'yaml', frontmatter: {}, body: yamlMatch[2] || '' }; }
  }
  const tomlMatch = normalized.match(/^\+\+\+\r?\n(?:([\s\S]*?)\r?\n)?\+\+\+\r?\n?([\s\S]*)$/);
  if (tomlMatch) {
    try { return { format: 'toml', frontmatter: toFrontmatterMap(tomlMatch[1]?.trim() ? parseToml(tomlMatch[1]) : {}), body: tomlMatch[2] || '' }; }
    catch { return { format: 'toml', frontmatter: {}, body: tomlMatch[2] || '' }; }
  }
  if (normalized.trimStart().startsWith('{')) {
    const jsonMatch = normalized.match(/^\s*(\{[\s\S]*?\})\s*\r?\n?([\s\S]*)$/);
    if (jsonMatch) {
      try { return { format: 'json', frontmatter: toFrontmatterMap(JSON.parse(jsonMatch[1])), body: jsonMatch[2] || '' }; }
      catch { /* fall through */ }
    }
  }
  return { format: 'yaml', frontmatter: {}, body: normalized };
}

interface RawTagToken {
  readonly start: number;
  readonly end: number;
  readonly full: string;
  readonly delimiter: ShortcodeDelimiter;
  readonly isClosing: boolean;
  readonly isSelfClosing: boolean;
  readonly name: string;
  readonly rawArgs: string;
}

function tokenizeShortcodeTags(input: string): RawTagToken[] {
  const tokens: RawTagToken[] = [];
  SHORTCODE_TAG_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = SHORTCODE_TAG_RE.exec(input)) !== null) {
    let rawArgs = (m[4] || '').trim();
    let selfClosing = m[5] === '/';
    if (!selfClosing && rawArgs.endsWith('/')) { selfClosing = true; rawArgs = rawArgs.slice(0, -1).trim(); }
    tokens.push({ start: m.index, end: m.index + m[0].length, full: m[0], delimiter: m[1] === '%' ? '%' : '<', isClosing: m[2] === '/', isSelfClosing: selfClosing, name: m[3], rawArgs });
  }
  return tokens;
}

function findMatchingCloseIndex(tokens: readonly RawTagToken[], openIdx: number): number {
  const open = tokens[openIdx];
  if (open.isClosing || open.isSelfClosing) return -1;
  const target = open.name.toLowerCase();
  let depth = 1;
  for (let i = openIdx + 1; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.name.toLowerCase() !== target || t.delimiter !== open.delimiter || t.isSelfClosing) continue;
    depth += t.isClosing ? -1 : 1;
    if (depth === 0) return i;
  }
  return -1;
}

function dedentLines(text: string): string {
  const lines = text.replace(/^\r?\n/, '').replace(/\r?\n$/, '').split('\n');
  let minIndent = Infinity;
  for (const line of lines) {
    if (!line.trim()) continue;
    const lead = line.match(/^[ \t]*/)?.[0].length ?? 0;
    if (lead < minIndent) minIndent = lead;
  }
  if (!Number.isFinite(minIndent) || minIndent === 0) return lines.join('\n').trim();
  return lines.map((l) => (l.length >= minIndent ? l.slice(minIndent) : l.trimStart())).join('\n').trim();
}

export function parseShortcodeAstNodes(input: string): {
  nodes: ShortcodeAstNode[];
  spans: Array<{ start: number; end: number; node: ShortcodeAstNode }>;
} {
  const tokens = tokenizeShortcodeTags(input);
  const nodes: ShortcodeAstNode[] = [];
  const spans: Array<{ start: number; end: number; node: ShortcodeAstNode }> = [];
  let i = 0;
  while (i < tokens.length) {
    const open = tokens[i];
    const lower = open.name.toLowerCase();
    if (open.isClosing || lower === 'data' || lower === 'param') { i++; continue; }
    const closeIdx = findMatchingCloseIndex(tokens, i);
    const { args, positionalArgs } = parseShortcodeAttributes(open.rawArgs);
    if (closeIdx === -1) {
      const node: ShortcodeAstNode = { raw: open.full, name: open.name, delimiter: open.delimiter, args, positionalArgs, isPaired: false, body: '', children: [] };
      nodes.push(node);
      spans.push({ start: open.start, end: open.end, node });
      i++;
      continue;
    }
    const close = tokens[closeIdx];
    const innerRaw = input.slice(open.end, close.start);
    const node: ShortcodeAstNode = { raw: input.slice(open.start, close.end), name: open.name, delimiter: open.delimiter, args, positionalArgs, isPaired: true, body: dedentLines(innerRaw), children: parseShortcodeAstNodes(innerRaw).nodes };
    nodes.push(node);
    spans.push({ start: open.start, end: close.end, node });
    i = closeIdx + 1;
  }
  return { nodes, spans };
}

interface ParsedSection { readonly heading: string; readonly meta: Record<string, string>; readonly body: string; }

export function parseIndentedSections(body: string, prefix = '### '): readonly ParsedSection[] {
  const clean = dedentLines(body);
  if (!clean) return [];
  const sections: ParsedSection[] = [];
  let heading: string | null = null;
  let meta: Record<string, string> = {};
  let buf: string[] = [];
  const flush = () => {
    if (heading === null) return;
    sections.push({ heading, meta, body: dedentLines(buf.join('\n')) });
    heading = null; meta = {}; buf = [];
  };
  for (const line of clean.split('\n')) {
    const trimmed = line.trimStart();
    const isHead = (trimmed.startsWith(prefix) || /^##+\s+/.test(trimmed)) && !/^(\s{2,})/.test(line);
    if (isHead) {
      flush();
      const rawHead = trimmed.startsWith(prefix) ? trimmed.slice(prefix.length).trim() : trimmed.replace(/^##+\s+/, '').trim();
      const attrMatch = rawHead.match(/^(.*?)\s*\{([^}]*)\}\s*$/);
      heading = attrMatch ? attrMatch[1].trim() : rawHead;
      meta = attrMatch ? parseShortcodeAttributes(attrMatch[2]).args : {};
      continue;
    }
    if (heading === null) continue;
    const kv = buf.length === 0 && /^\s{0,2}(?:image|caption|id|correct|score):\s+/i.test(line) ? trimmed.match(/^([a-zA-Z0-9_-]+):\s*(.*)$/) : null;
    if (kv) { meta[kv[1].toLowerCase()] = kv[2].trim(); continue; }
    buf.push(line);
  }
  flush();
  return sections;
}

function parseQuizIndentedOptions(body: string): readonly QuizOptionItem[] {
  const clean = dedentLines(body);
  if (!clean) return [];
  const options: QuizOptionItem[] = [];
  clean.split('\n').forEach((rawLine, i) => {
    const m = rawLine.trim().match(/^[-*]\s*\[([ xX])\]\s*(?:\(([^)]*)\)\s*)?(.*)$/);
    if (!m) return;
    const checked = m[1].toLowerCase() === 'x';
    const meta = m[2] ? parseShortcodeAttributes(m[2]).args : {};
    const score = meta.score !== undefined && !Number.isNaN(Number(meta.score)) ? Number(meta.score) : checked ? 10 : 0;
    options.push({ id: meta.id || String.fromCharCode(97 + (i % 26)), label: (m[3] || '').trim(), correct: checked || meta.correct === 'true', score });
  });
  return options;
}

const pickFormat = (arg: string | undefined, fallback: ContainerFormatVariant): ContainerFormatVariant =>
  arg === 'indented-sections' || arg === 'nested-shortcodes' ? arg : fallback;

export function astNodeToBlockInstance(node: ShortcodeAstNode): BlockInstance {
  const lower = node.name.toLowerCase();

  if (lower === 'tabs') {
    const children = node.children.filter((c) => c.name.toLowerCase() === 'tab');
    let tabs: TabItem[] = [];
    let variant: ContainerFormatVariant = 'nested-shortcodes';
    if (children.length > 0) {
      tabs = children.map((c, i) => ({ id: generateBlockId('tab'), title: c.args.title || c.positionalArgs[0] || `Tab ${i + 1}`, content: c.body }));
    } else {
      const secs = parseIndentedSections(node.body, '### ');
      variant = secs.length > 0 || node.body.trim() ? 'indented-sections' : 'nested-shortcodes';
      tabs = secs.length > 0 ? secs.map((s) => ({ id: generateBlockId('tab'), title: s.heading, content: s.body })) : node.body.trim() ? [{ id: generateBlockId('tab'), title: 'Tab 1', content: node.body.trim() }] : [];
    }
    const defIdx = node.args.default !== undefined ? Number(node.args.default) : 0;
    return { type: 'tabs', id: generateBlockId('tabs'), title: node.args.title || '', defaultTab: Number.isNaN(defIdx) ? 0 : Math.max(0, defIdx), formatVariant: pickFormat(node.args.format, variant), delimiter: node.delimiter, tabs: tabs.length ? tabs : [{ id: generateBlockId('tab'), title: 'Tab 1', content: '' }] };
  }

  if (lower === 'slides' || lower === 'carousel') {
    const children = node.children.filter((c) => c.name.toLowerCase() === 'slide');
    let slides: SlideItem[] = [];
    let variant: ContainerFormatVariant = 'nested-shortcodes';
    if (children.length > 0) {
      slides = children.map((c, i) => ({ id: generateBlockId('slide'), title: c.args.title || c.positionalArgs[0] || `Slide ${i + 1}`, caption: c.args.caption || '', image: c.args.image || c.args.src || '', content: c.body }));
    } else {
      const secs = parseIndentedSections(node.body, '### ');
      if (secs.length > 0) { variant = 'indented-sections'; slides = secs.map((s) => ({ id: generateBlockId('slide'), title: s.heading, caption: s.meta.caption || '', image: s.meta.image || s.meta.src || '', content: s.body })); }
    }
    return { type: 'slides', id: generateBlockId('slides'), title: node.args.title || '', autoplay: node.args.autoplay === 'true', showDots: node.args.dots !== 'false', formatVariant: pickFormat(node.args.format, variant), delimiter: node.delimiter, slides: slides.length ? slides : [{ id: generateBlockId('slide'), title: 'Slide 1', caption: '', image: '', content: '' }] };
  }

  if (lower === 'quiz' || lower === 'poll') {
    const children = node.children.filter((c) => c.name.toLowerCase() === 'option');
    let options: QuizOptionItem[] = [];
    let variant: ContainerFormatVariant = 'nested-shortcodes';
    if (children.length > 0) {
      options = children.map((c, i) => {
        const correct = c.args.correct === 'true';
        const score = c.args.score !== undefined ? Number(c.args.score) : correct ? 10 : 0;
        return { id: c.args.id || String.fromCharCode(97 + (i % 26)), label: c.body || c.args.label || `Option ${i + 1}`, correct, score: Number.isNaN(score) ? 0 : score };
      });
    } else {
      const parsed = parseQuizIndentedOptions(node.body);
      if (parsed.length > 0) { variant = 'indented-sections'; options = [...parsed]; }
    }
    return { type: 'quiz', id: generateBlockId('quiz'), quizId: node.args.id || 'quiz-1', question: node.args.question || node.args.prompt || 'Untitled question', multiple: node.args.multiple === 'true', explanation: node.args.explanation || '', formatVariant: pickFormat(node.args.format, variant), delimiter: node.delimiter, options: options.length ? options : [{ id: 'a', label: 'Option A', correct: true, score: 10 }, { id: 'b', label: 'Option B', correct: false, score: 0 }] };
  }

  if (lower === 'callout') {
    const toneRaw = (node.args.type || node.args.tone || 'info').toLowerCase();
    const tone = toneRaw === 'tip' || toneRaw === 'warning' || toneRaw === 'danger' ? toneRaw : 'info';
    return { type: 'callout', id: generateBlockId('callout'), tone, title: node.args.title || '', body: node.body, delimiter: node.delimiter };
  }

  if (lower === 'figure') return { type: 'figure', id: generateBlockId('figure'), src: node.args.src || node.positionalArgs[0] || '', alt: node.args.alt || '', caption: node.args.caption || '', delimiter: node.delimiter };
  if (lower === 'youtube') return { type: 'youtube', id: generateBlockId('youtube'), videoId: node.args.id || node.positionalArgs[0] || '', title: node.args.title || '', delimiter: node.delimiter };

  const reg = getBlockSchema(lower);
  const items: StructuredItemRecord[] = [];
  if (reg?.bodyFormat.kind === 'nested-shortcodes') {
    const cname = reg.bodyFormat.childShortcode.toLowerCase();
    for (const ch of node.children.filter((c) => c.name.toLowerCase() === cname)) {
      const fields: Record<string, PrimitiveFieldValue> = {};
      for (const [k, v] of Object.entries(ch.args)) fields[k] = v === 'true' ? true : v === 'false' ? false : v;
      items.push({ id: generateBlockId('item'), fields, body: ch.body });
    }
  } else if (reg?.bodyFormat.kind === 'indented-sections') {
    for (const sec of parseIndentedSections(node.body, reg.bodyFormat.sectionPrefix)) {
      const fields: Record<string, PrimitiveFieldValue> = { title: sec.heading };
      for (const [k, v] of Object.entries(sec.meta)) fields[k] = v === 'true' ? true : v === 'false' ? false : v;
      items.push({ id: generateBlockId('item'), fields, body: sec.body });
    }
  }
  return {
    type: 'custom', id: generateBlockId('custom'), schemaType: reg?.type || node.name, shortcodeName: node.name,
    delimiter: node.delimiter, isPaired: node.isPaired,
    formatVariant: reg?.bodyFormat.kind || (node.children.length > 0 ? 'nested-shortcodes' : 'plain'),
    args: node.args, positionalArgs: node.positionalArgs, body: node.body, items, children: node.children
  };
}

export function parseDocumentSegments(body: string): readonly DocumentSegment[] {
  const src = body || '';
  const { spans } = parseShortcodeAstNodes(src);
  if (spans.length === 0) return src.trim() ? [{ kind: 'markdown', content: src }] : [];
  const segments: DocumentSegment[] = [];
  let cursor = 0;
  for (const span of spans) {
    if (((src.slice(0, span.start).match(/^```/gm) || []).length) % 2 === 1) continue;
    if (span.start > cursor) {
      const chunk = src.slice(cursor, span.start);
      if (chunk.trim()) segments.push({ kind: 'markdown', content: chunk.replace(/^\r?\n+|\r?\n+$/g, '') });
    }
    segments.push({ kind: 'block', block: astNodeToBlockInstance(span.node), raw: span.node.raw });
    cursor = span.end;
  }
  if (cursor < src.length) {
    const tail = src.slice(cursor);
    if (tail.trim()) segments.push({ kind: 'markdown', content: tail.replace(/^\r?\n+|\r?\n+$/g, '') });
  }
  return segments;
}

export function parseHugoDocument(raw: string): ParsedHugoDocument {
  const { format, frontmatter, body } = extractFrontmatter(raw);
  return { format, frontmatter, body, segments: parseDocumentSegments(body) };
}

export function parseShortcodeToBlock(raw: string): BlockInstance {
  const { nodes } = parseShortcodeAstNodes((raw || '').trim());
  if (nodes.length > 0) return astNodeToBlockInstance(nodes[0]);
  return { type: 'custom', id: generateBlockId('custom'), schemaType: 'shortcode', shortcodeName: 'shortcode', delimiter: '<', isPaired: false, formatVariant: 'plain', args: {}, positionalArgs: [], body: raw, items: [], children: [] };
}

/* ==================== BIDIRECTIONAL SERIALIZER ==================== */

function formatAttrs(args: Readonly<Record<string, string | number | boolean | undefined>>): string {
  const parts: string[] = [];
  for (const [k, v] of Object.entries(args)) if (v !== undefined && v !== '') parts.push(`${k}="${escapeAttr(String(v))}"`);
  return parts.join(' ');
}

const openTag = (name: string, del: ShortcodeDelimiter, argStr: string) => `{{${del} ${name}${argStr ? ` ${argStr}` : ''} ${del === '%' ? '%' : '>'}}}`;
const closeTag = (name: string, del: ShortcodeDelimiter) => `{{${del} /${name} ${del === '%' ? '%' : '>'}}}`;

function indentBlock(text: string, indent: string): string {
  if (!text.trim()) return '';
  return text.replace(/^\r?\n+|\r?\n+$/g, '').split('\n').map((l) => (l.trim() ? `${indent}${l}` : '')).join('\n');
}

export function serializeBlockInstance(block: BlockInstance, baseIndent = '  '): string {
  if (block.type === 'tabs') {
    const open = openTag('tabs', block.delimiter, formatAttrs({ title: block.title || undefined, default: block.defaultTab > 0 ? block.defaultTab : undefined, format: block.formatVariant === 'indented-sections' ? 'indented-sections' : undefined }));
    const close = closeTag('tabs', block.delimiter);
    if (block.formatVariant === 'indented-sections') {
      const body = block.tabs.map((t) => { const inner = indentBlock(t.content, baseIndent); return inner ? `### ${t.title}\n${inner}` : `### ${t.title}`; }).join('\n\n');
      return `${open}\n${body}\n${close}`;
    }
    const body = block.tabs.map((t) => {
      const inner = indentBlock(t.content, baseIndent + baseIndent);
      const tOpen = openTag('tab', block.delimiter, formatAttrs({ title: t.title }));
      const tClose = closeTag('tab', block.delimiter);
      return inner ? `${baseIndent}${tOpen}\n${inner}\n${baseIndent}${tClose}` : `${baseIndent}${tOpen}\n${baseIndent}${tClose}`;
    }).join('\n');
    return `${open}\n${body}\n${close}`;
  }

  if (block.type === 'slides') {
    const open = openTag('slides', block.delimiter, formatAttrs({ title: block.title || undefined, autoplay: block.autoplay ? 'true' : undefined, dots: block.showDots ? undefined : 'false', format: block.formatVariant === 'indented-sections' ? 'indented-sections' : undefined }));
    const close = closeTag('slides', block.delimiter);
    if (block.formatVariant === 'indented-sections') {
      const body = block.slides.map((s) => [`### ${s.title}`, ...(s.image ? [`${baseIndent}image: ${s.image}`] : []), ...(s.caption ? [`${baseIndent}caption: ${s.caption}`] : []), ...(s.content.trim() ? [indentBlock(s.content, baseIndent)] : [])].join('\n')).join('\n\n');
      return `${open}\n${body}\n${close}`;
    }
    const body = block.slides.map((s) => {
      const inner = indentBlock(s.content, baseIndent + baseIndent);
      const sOpen = openTag('slide', block.delimiter, formatAttrs({ title: s.title, image: s.image || undefined, caption: s.caption || undefined }));
      const sClose = closeTag('slide', block.delimiter);
      return inner ? `${baseIndent}${sOpen}\n${inner}\n${baseIndent}${sClose}` : `${baseIndent}${sOpen}\n${baseIndent}${sClose}`;
    }).join('\n');
    return `${open}\n${body}\n${close}`;
  }

  if (block.type === 'quiz') {
    const open = openTag('quiz', block.delimiter, formatAttrs({ id: block.quizId, question: block.question, multiple: block.multiple ? 'true' : undefined, explanation: block.explanation || undefined, format: block.formatVariant === 'indented-sections' ? 'indented-sections' : undefined }));
    const close = closeTag('quiz', block.delimiter);
    if (block.formatVariant === 'indented-sections') {
      return `${open}\n${block.options.map((o) => `${baseIndent}- [${o.correct ? 'x' : ' '}] (${formatAttrs({ id: o.id, score: o.score })}) ${o.label}`).join('\n')}\n${close}`;
    }
    const body = block.options.map((o) => `${baseIndent}${openTag('option', block.delimiter, formatAttrs({ id: o.id, correct: o.correct ? 'true' : 'false', score: o.score }))}${o.label}${closeTag('option', block.delimiter)}`).join('\n');
    return `${open}\n${body}\n${close}`;
  }

  if (block.type === 'callout') return `${openTag('callout', block.delimiter, formatAttrs({ type: block.tone, title: block.title || undefined }))}\n${block.body}\n${closeTag('callout', block.delimiter)}`;
  if (block.type === 'figure') return openTag('figure', block.delimiter, formatAttrs({ src: block.src, alt: block.alt || undefined, caption: block.caption || undefined }));
  if (block.type === 'youtube') return openTag('youtube', block.delimiter, formatAttrs({ id: block.videoId, title: block.title || undefined }));

  const schema = getBlockSchema(block.schemaType) || getBlockSchema(block.shortcodeName);
  const pos = block.positionalArgs.filter(Boolean).map((p) => `"${escapeAttr(p)}"`);
  const named = formatAttrs(block.args);
  const open = openTag(block.shortcodeName, block.delimiter, [...pos, ...(named ? [named] : [])].join(' '));
  if (!block.isPaired) return open;
  const close = closeTag(block.shortcodeName, block.delimiter);

  if (schema?.bodyFormat.kind === 'nested-shortcodes' && block.items.length > 0) {
    const ind = schema.bodyFormat.indent || baseIndent;
    const cname = schema.bodyFormat.childShortcode;
    const body = block.items.map((item) => {
      const inner = indentBlock(item.body, ind + ind);
      const cOpen = openTag(cname, block.delimiter, formatAttrs(item.fields));
      const cClose = closeTag(cname, block.delimiter);
      return inner ? `${ind}${cOpen}\n${inner}\n${ind}${cClose}` : `${ind}${cOpen}\n${ind}${cClose}`;
    }).join('\n');
    return `${open}\n${body}\n${close}`;
  }
  if (schema?.bodyFormat.kind === 'indented-sections' && block.items.length > 0) {
    const prefix = schema.bodyFormat.sectionPrefix || '### ';
    const ind = schema.bodyFormat.indent || baseIndent;
    const body = block.items.map((item) => {
      const heading = String(item.fields.title ?? item.id);
      const extra = Object.entries(item.fields).filter(([k]) => k !== 'title').map(([k, v]) => `${ind}${k}: ${String(v)}`);
      const inner = indentBlock(item.body, ind);
      return [`${prefix}${heading}`, ...extra, ...(inner ? [inner] : [])].join('\n');
    }).join('\n\n');
    return `${open}\n${body}\n${close}`;
  }
  return `${open}\n${block.body}\n${close}`;
}

export function serializeFrontmatter(frontmatter: FrontmatterMap, format: 'yaml' | 'toml' | 'json' = 'yaml'): string {
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(frontmatter)) if (v !== undefined) clean[k] = v;
  if (format === 'toml') return `+++\n${stringifyToml(clean).trim()}\n+++`;
  if (format === 'json') return JSON.stringify(clean, null, 2);
  return `---\n${dumpYaml(clean, { lineWidth: 100, noRefs: true }).trim()}\n---`;
}

export function serializeHugoDocument(frontmatter: FrontmatterMap, body: string, format: 'yaml' | 'toml' | 'json' = 'yaml'): string {
  const fm = serializeFrontmatter(frontmatter, format);
  const cleanBody = (body || '').replace(/^\r?\n+/, '').replace(/\n{3,}/g, '\n\n');
  return `${fm}\n\n${cleanBody.endsWith('\n') ? cleanBody : `${cleanBody}\n`}`;
}

export function serializeSegmentsToMarkdown(segments: readonly DocumentSegment[]): string {
  return segments.map((seg) => (seg.kind === 'markdown' ? seg.content.trim() : serializeBlockInstance(seg.block))).filter(Boolean).join('\n\n').concat('\n');
}

export function validateAndCompileDocument(
  frontmatter: FrontmatterMap,
  blocks: readonly BlockInstance[],
  bodyMarkdown: string,
  format: 'yaml' | 'toml' | 'json' = 'yaml'
): CompileResult {
  const issues: ValidationIssue[] = [...validateFrontmatterValues(frontmatter)];
  blocks.forEach((blk, i) => {
    for (const iss of validateBlockInstance(blk, getBlockSchema)) {
      issues.push({ path: `blocks[${i}].${iss.path}`, field: iss.field, message: `[${blk.type}] ${iss.message}` });
    }
  });
  return { valid: issues.length === 0, markdown: serializeHugoDocument(frontmatter, bodyMarkdown, format), issues };
}
