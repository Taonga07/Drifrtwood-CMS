import yaml from 'js-yaml';
import { parse as parseToml, stringify as stringifyToml } from 'smol-toml';
import {
  BlockSchemaDef, BodySegment, CollectionSchema, DataKeyEntry, HugoDataFile, HugoFile,
  HugoFrontmatter, HugoLayoutFile, HugoLayoutKind, HugoMediaItem, ParsedShortcode, SchemaFieldDef, SiteSchemaBundle
} from './types';

export const DRIFTWOOD_SCHEMA_PATH = '.driftwood/schemas.json';

export const STANDARD_FRONTMATTER_KEYS = new Set([
  'title', 'date', 'lastmod', 'draft', 'tags', 'categories', 'author',
  'description', 'summary', 'slug', 'image', 'weight', 'aliases', 'type', 'layout', 'url'
]);

export const normPath = (p: string) => (p || '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
export const getParentDir = (p: string) => { const parts = normPath(p).split('/'); parts.pop(); return parts.join('/'); };
export const formatBytes = (bytes: number) => !bytes || bytes < 1024 ? `${bytes || 0} B` : bytes < 1048576 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / 1048576).toFixed(1)} MB`;
export const slugify = (s: string) => (s || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'untitled';

export function isHugoConfigPath(path: string, configuredPath = 'hugo.toml'): boolean {
  const clean = normPath(path).toLowerCase();
  const base = clean.split('/').pop() || '';
  return clean === normPath(configuredPath).toLowerCase() || /^(hugo|config)\.(toml|yaml|yml|json)$/.test(base);
}

export function detectDataFormat(path: string): 'yaml' | 'json' | 'toml' {
  const lower = path.toLowerCase();
  return lower.endsWith('.json') ? 'json' : lower.endsWith('.toml') ? 'toml' : 'yaml';
}

export function parseDataContent(raw: string, format: 'yaml' | 'json' | 'toml'): any {
  const trimmed = (raw || '').trim();
  if (!trimmed) return {};
  try {
    if (format === 'json') return JSON.parse(trimmed);
    if (format === 'toml') return parseToml(trimmed);
    return yaml.load(trimmed) ?? {};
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
  return yaml.dump(value ?? {}, { lineWidth: 100, noRefs: true });
}

export function parseHugoFile(raw: string, path: string, sha = 'local'): HugoFile {
  const cleanPath = normPath(path);
  const name = cleanPath.split('/').pop() || cleanPath;
  const parts = cleanPath.split('/');
  const section = parts[0] === 'content' && parts.length > 2 ? parts[1] : parts[0] || 'pages';
  let format: 'yaml' | 'toml' | 'json' = 'yaml';
  let frontmatter: HugoFrontmatter = {};
  let content = raw;

  const yamlMatch = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  const tomlMatch = raw.match(/^\+\+\+\r?\n([\s\S]*?)\r?\n\+\+\+\r?\n?([\s\S]*)$/);
  const jsonMatch = raw.trimStart().startsWith('{') ? raw.match(/^\s*(\{[\s\S]*?\})\s*\r?\n?([\s\S]*)$/) : null;

  if (yamlMatch) {
    frontmatter = (parseDataContent(yamlMatch[1], 'yaml') as HugoFrontmatter) || {};
    content = yamlMatch[2] || '';
  } else if (tomlMatch) {
    format = 'toml';
    frontmatter = (parseDataContent(tomlMatch[1], 'toml') as HugoFrontmatter) || {};
    content = tomlMatch[2] || '';
  } else if (jsonMatch) {
    try {
      frontmatter = JSON.parse(jsonMatch[1]);
      format = 'json';
      content = jsonMatch[2] || '';
    } catch { /* keep raw */ }
  }

  const isPost = section === 'posts' || section === 'blog' || section === 'articles';
  const type: HugoFile['type'] = cleanPath.startsWith('archetypes/') ? 'archetype' : isPost ? 'post' : 'page';
  return { name, path: cleanPath, sha, size: raw.length, type, section, frontmatter, content, raw, format };
}

export function serializeHugoFile(frontmatter: HugoFrontmatter, content: string, format: 'yaml' | 'toml' | 'json' = 'yaml'): string {
  const cleanFm = Object.fromEntries(Object.entries(frontmatter || {}).filter(([, v]) => v !== undefined));
  const body = (content || '').replace(/^\r?\n/, '');
  if (format === 'toml') return `+++\n${stringifyToml(cleanFm).trim()}\n+++\n\n${body}`;
  if (format === 'json') return `${JSON.stringify(cleanFm, null, 2)}\n\n${body}`;
  return `---\n${yaml.dump(cleanFm, { lineWidth: 100, noRefs: true }).trim()}\n---\n\n${body}`;
}

export function parseDataFile(path: string, raw: string, sha = 'local', siteSchema?: SiteSchemaBundle): HugoDataFile {
  const clean = normPath(path);
  const format = detectDataFormat(clean);
  const parsed = parseDataContent(raw, format);
  let schema: BlockSchemaDef | undefined = parsed?._schema || siteSchema?.dataSchemas?.[clean];
  let schemaError: string | undefined;

  if (format !== 'json' && !schema) {
    const commentMatch = raw.match(/^\s*#\s*@schema\s*(\{[\s\S]*?\})\s*(?:\r?\n|$)/);
    if (commentMatch) {
      try { schema = JSON.parse(commentMatch[1]); } catch (e: any) { schemaError = e?.message || 'Invalid @schema JSON'; }
    }
  }
  if (!schema && isHugoConfigPath(clean, siteSchema?.configPath) && siteSchema?.configFields?.length) {
    schema = { label: 'Site Configuration', description: 'Core Hugo site settings & parameters', mode: 'object', params: siteSchema.configFields };
  }
  return { name: clean.split('/').pop() || clean, path: clean, sha, size: raw.length, format, parsed, raw, hasSchema: Boolean(schema), schema, schemaError };
}

export function stripSchemaMeta(parsed: any): any {
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && '_schema' in parsed) {
    const { _schema, ...rest } = parsed;
    return rest;
  }
  return parsed;
}

export function writeDataWithSchema(raw: string, path: string, schema: BlockSchemaDef): string {
  const fmt = detectDataFormat(path);
  const parsed = stripSchemaMeta(parseDataContent(raw, fmt));
  if (fmt === 'json') {
    const obj = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? { _schema: schema, ...parsed } : { _schema: schema, items: parsed };
    return JSON.stringify(obj, null, 2) + '\n';
  }
  return `# @schema ${JSON.stringify(schema)}\n${raw.replace(/^\s*#\s*@schema\s*\{[\s\S]*?\}\s*\r?\n?/, '')}`;
}

export function inferDataSchema(parsed: any, path: string): BlockSchemaDef {
  const data = stripSchemaMeta(parsed);
  const baseName = normPath(path).split('/').pop()?.replace(/\.[^.]+$/, '') || 'Data';
  const inferField = (k: string, v: any): SchemaFieldDef => {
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
  };

  if (Array.isArray(data)) {
    const sample = data.find((item) => item && typeof item === 'object') || {};
    return { label: baseName.replace(/\b\w/g, (c) => c.toUpperCase()), mode: 'list', params: Object.entries(sample).map(([k, v]) => inferField(k, v)) };
  }
  const obj = data && typeof data === 'object' ? data : {};
  if (Array.isArray(obj.items) && Object.keys(obj).length === 1) return inferDataSchema(obj.items, path);
  const params: SchemaFieldDef[] = [];
  for (const [k, v] of Object.entries(obj)) {
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      for (const [ck, cv] of Object.entries(v)) params.push({ ...inferField(ck, cv), key: `${k}.${ck}`, section: k });
    } else params.push(inferField(k, v));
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
      schema = text.startsWith('{') ? JSON.parse(text) : (yaml.load(text) as BlockSchemaDef);
    } catch (e: any) { schemaError = e?.message || 'Invalid schema comment'; }
  }
  return { path: clean, name, kind, sha, size: raw.length, raw, hasSchema: Boolean(schema), schema, schemaError };
}

export function writeSchemaToLayout(raw: string, schema: BlockSchemaDef): string {
  const stripped = raw.replace(/^\s*<!--\s*schema[\s\S]*?-->\s*\r?\n?/i, '');
  return `<!-- schema\n${yaml.dump(schema, { lineWidth: 100, noRefs: true }).trim()}\n-->\n${stripped}`;
}

export function inferShortcodeSchema(file: HugoLayoutFile): BlockSchemaDef {
  const keys = new Set<string>();
  const getRegex = /\.Get\s+["']([a-zA-Z0-9_-]+)["']/g;
  let m: RegExpExecArray | null;
  while ((m = getRegex.exec(file.raw)) !== null) keys.add(m[1]);
  const hasInner = /\.Inner\b/.test(file.raw);
  const params: SchemaFieldDef[] = Array.from(keys).map((k) => ({
    key: k,
    label: k.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
    type: /src|image|img|thumb|poster/i.test(k) ? 'media' : /type|style|variant/i.test(k) ? 'select' : 'string',
    options: /type|style|variant/i.test(k) ? ['info', 'tip', 'warning', 'danger'] : undefined
  }));
  return {
    label: file.name.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
    selfClosing: !hasInner,
    display: file.name === 'youtube' || file.name === 'figure' ? 'media' : hasInner ? 'callout' : 'card',
    options: { editable: true, allowRawToggle: true },
    params
  };
}

export function parseShortcodeArgs(rawArgs: string): { args: Record<string, string>; positionalArgs: string[] } {
  const args: Record<string, string> = {};
  const positionalArgs: string[] = [];
  const tokenRegex = /([a-zA-Z0-9_-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s]+))|"([^"]*)"|'([^']*)'|([^\s]+)/g;
  let match: RegExpExecArray | null;
  while ((match = tokenRegex.exec(rawArgs)) !== null) {
    if (match[1]) args[match[1]] = match[2] ?? match[3] ?? match[4] ?? '';
    else if (match[5] ?? match[6] ?? match[7]) positionalArgs.push(match[5] ?? match[6] ?? match[7]);
  }
  return { args, positionalArgs };
}

export function parseHugoShortcode(raw: string): ParsedShortcode {
  const trimmed = (raw || '').trim();
  const openMatch = trimmed.match(/^\{\{([<%])\s*([a-zA-Z0-9_/-]+)([\s\S]*?)[>%]\}\}/);
  const name = openMatch?.[2] || 'shortcode';
  const delimiter: '<' | '%' = openMatch?.[1] === '%' ? '%' : '<';
  const rawArgs = (openMatch?.[3] || '').replace(/\/\s*$/, '').trim();
  const { args, positionalArgs } = parseShortcodeArgs(rawArgs);
  const closeTagRe = new RegExp(`\\{\\{[${delimiter}]\\s*/\\s*${name}\\s*[>%]\\}\\}\\s*$`);
  const isPaired = Boolean(openMatch && trimmed.length > openMatch[0].length && closeTagRe.test(trimmed));
  const body = isPaired && openMatch ? trimmed.slice(openMatch[0].length).replace(closeTagRe, '').replace(/^\r?\n|\r?\n$/g, '') : '';
  return { raw: trimmed, name, isPaired, delimiter, rawArgs, args, positionalArgs, body, hasNestedShortcodes: /\{\{[<%]\s*[a-zA-Z0-9_/-]+/.test(body) };
}

export function buildHugoShortcode(opts: { name: string; isPaired?: boolean; delimiter?: '<' | '%'; args?: Record<string, string>; positionalArgs?: string[]; rawArgs?: string; body?: string }): string {
  const del = opts.delimiter || '<';
  const closeDel = del === '%' ? '%' : '>';
  let argStr = opts.rawArgs?.trim() || '';
  if (!argStr) {
    const pos = (opts.positionalArgs || []).filter(Boolean).map((v) => `"${v.replace(/"/g, '\\"')}"`);
    const named = Object.entries(opts.args || {}).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => `${k}="${String(v).replace(/"/g, '\\"')}"`);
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
  const lines = (markdown || '').split('\n');
  const segments: BodySegment[] = [];
  let textBuf: string[] = [];
  const flushText = () => { if (textBuf.length > 0) { segments.push({ kind: 'text', value: textBuf.join('\n') }); textBuf = []; } };
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();
    const standalone = trimmed.match(/^\{\{([<%])\s*([a-zA-Z0-9_/-]+)([^}]*)[>%]\}\}$/);
    if (standalone && !isInlineDataShortcode(trimmed)) {
      const del = standalone[1], name = standalone[2];
      const closeRe = new RegExp(`^\\{\\{[${del}]\\s*/\\s*${name}\\s*[>%]\\}\\}$`);
      let endIdx = -1;
      for (let j = i + 1; j < lines.length; j++) if (closeRe.test(lines[j].trim())) { endIdx = j; break; }
      flushText();
      if (endIdx !== -1) { segments.push({ kind: 'shortcode', raw: lines.slice(i, endIdx + 1).join('\n'), name }); i = endIdx + 1; continue; }
      segments.push({ kind: 'shortcode', raw: trimmed, name }); i++; continue;
    }
    textBuf.push(line); i++;
  }
  flushText();
  return segments;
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
  if (!empty && field.pattern) {
    try { if (!new RegExp(field.pattern).test(String(value))) return field.patternMessage || `Does not match /${field.pattern}/`; } catch { /* ignore */ }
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
  if (col.pathRegex?.trim()) {
    try { if (!new RegExp(col.pathRegex.trim(), 'i').test(path)) return false; } catch { /* ignore */ }
  }
  return true;
}

export function filterCollectionItems(col: CollectionSchema, files: HugoFile[], media: HugoMediaItem[], data: HugoDataFile[], layouts: HugoLayoutFile[], configPath = 'hugo.toml') {
  const pages = files.filter((f) => {
    if (!matchesCollectionPath(f.path, col)) return false;
    if (col.statusFilter === 'draft' && !f.frontmatter?.draft) return false;
    if (col.statusFilter === 'published' && f.frontmatter?.draft) return false;
    if (col.tagFilter?.trim()) {
      const want = col.tagFilter.trim().toLowerCase();
      const tags = Array.isArray(f.frontmatter?.tags) ? f.frontmatter.tags.map((t) => String(t).toLowerCase()) : [];
      if (!tags.some((t) => t.includes(want))) return false;
    }
    return true;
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
