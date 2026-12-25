import { load as yamlLoad, dump as yamlDump } from 'js-yaml';
import {
  BlockSchemaDef,
  HugoLayoutFile,
  HugoLayoutKind,
  LexicalBlockOptions,
  LocalChangeItem,
  ShortcodeSchema
} from '../types';

export const DEFAULT_BLOCK_OPTIONS: LexicalBlockOptions = {
  editable: true,
  allowRawToggle: true,
  allowDuplicate: true,
  allowDelete: true,
  allowInsertBelow: true,
  allowCopy: true,
  allowBodyEdit: true,
  previewMedia: true,
  collapsedByDefault: false
};

export function resolveBlockOptions(partial?: Partial<LexicalBlockOptions>): LexicalBlockOptions {
  return {
    ...DEFAULT_BLOCK_OPTIONS,
    ...(partial || {})
  };
}

export function classifyLayoutFile(filePath: string): HugoLayoutKind | null {
  const lower = filePath.toLowerCase();
  if (lower.startsWith('layouts/shortcodes/') && /\.(html|htm)$/i.test(lower)) {
    return 'shortcode';
  }
  if (lower.startsWith('layouts/partials/') && /\.(html|htm)$/i.test(lower)) {
    return 'partial';
  }
  if (lower.startsWith('layouts/') && /\.(html|htm)$/i.test(lower)) {
    return 'template';
  }
  if (lower.startsWith('archetypes/') && /\.(md|markdown)$/i.test(lower)) {
    return 'archetype';
  }
  return null;
}

const HTML_SCHEMA_REGEX = /^\s*\{\{\/\*\s*---\s*\r?\n([\s\S]*?)\r?\n---\s*\*\/\}\}\s*/;

export function parseSchemaFromFileContent(
  raw: string,
  filePath: string
): { hasSchema: boolean; schema?: BlockSchemaDef; schemaError?: string } {
  const kind = classifyLayoutFile(filePath);
  const text = raw || '';

  if (kind === 'archetype' || /\.(md|markdown)$/i.test(filePath)) {
    const trimmed = text.trimStart();
    if (!trimmed.startsWith('---')) {
      return { hasSchema: false };
    }
    const endIdx = trimmed.indexOf('---', 3);
    if (endIdx === -1) return { hasSchema: false };
    const yamlStr = trimmed.slice(3, endIdx).trim();
    try {
      const parsed = yamlLoad(yamlStr) as Record<string, any> | null;
      if (parsed && typeof parsed === 'object' && parsed.schema && typeof parsed.schema === 'object') {
        return { hasSchema: true, schema: parsed.schema as BlockSchemaDef };
      }
      return { hasSchema: false };
    } catch (e: any) {
      return { hasSchema: false, schemaError: e.message || 'Invalid YAML frontmatter' };
    }
  }

  // HTML shortcode / partial / template: look for {{/* --- ... --- */}} header
  const match = text.match(HTML_SCHEMA_REGEX);
  if (!match) {
    return { hasSchema: false };
  }
  try {
    const parsed = yamlLoad(match[1].trim());
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return { hasSchema: true, schema: parsed as BlockSchemaDef };
    }
    return { hasSchema: false, schemaError: 'Schema header must be a YAML object' };
  } catch (e: any) {
    return { hasSchema: false, schemaError: e.message || 'Invalid YAML in schema header' };
  }
}

export function buildLayoutFile(
  filePath: string,
  raw: string,
  sha = '',
  size?: number
): HugoLayoutFile {
  const kind = classifyLayoutFile(filePath) || 'template';
  const name = filePath
    .split('/')
    .pop()
    ?.replace(/\.(html|htm|md|markdown)$/i, '') || filePath;
  const { hasSchema, schema, schemaError } = parseSchemaFromFileContent(raw, filePath);

  return {
    path: filePath,
    name,
    kind,
    sha,
    size: size ?? new Blob([raw]).size,
    raw,
    hasSchema,
    schema,
    schemaError
  };
}

export function writeSchemaToFileContent(
  raw: string,
  filePath: string,
  schema: BlockSchemaDef
): string {
  const kind = classifyLayoutFile(filePath);
  const cleanSchema: Record<string, any> = {};
  if (schema.label) cleanSchema.label = schema.label;
  if (schema.description) cleanSchema.description = schema.description;
  if (schema.display) cleanSchema.display = schema.display;
  if (schema.accent) cleanSchema.accent = schema.accent;
  if (schema.selfClosing !== undefined) cleanSchema.selfClosing = schema.selfClosing;
  if (schema.defaultLayout) cleanSchema.defaultLayout = schema.defaultLayout;
  if (schema.allowedTemplates?.length) cleanSchema.allowedTemplates = schema.allowedTemplates;
  if (schema.allowedShortcodes?.length) cleanSchema.allowedShortcodes = schema.allowedShortcodes;
  if (schema.allowedPartials?.length) cleanSchema.allowedPartials = schema.allowedPartials;
  if (schema.options) cleanSchema.options = schema.options;
  if (schema.params) cleanSchema.params = schema.params;

  if (kind === 'archetype' || /\.(md|markdown)$/i.test(filePath)) {
    const trimmed = (raw || '').trimStart();
    if (trimmed.startsWith('---')) {
      const endIdx = trimmed.indexOf('---', 3);
      if (endIdx !== -1) {
        const yamlStr = trimmed.slice(3, endIdx).trim();
        const body = trimmed.slice(endIdx + 3).replace(/^\r?\n/, '');
        let existing: Record<string, any> = {};
        try {
          const parsed = yamlLoad(yamlStr);
          if (parsed && typeof parsed === 'object') existing = parsed as Record<string, any>;
        } catch {
          // overwrite broken frontmatter only if needed
        }
        existing.schema = cleanSchema;
        const nextYaml = yamlDump(existing, { indent: 2, lineWidth: -1, noRefs: true }).trim();
        return `---\n${nextYaml}\n---\n\n${body}`;
      }
    }
    const nextYaml = yamlDump({ schema: cleanSchema }, { indent: 2, lineWidth: -1, noRefs: true }).trim();
    return `---\n${nextYaml}\n---\n\n${raw || ''}`;
  }

  const schemaYaml = yamlDump(cleanSchema, { indent: 2, lineWidth: -1, noRefs: true }).trim();
  const block = `{{/* ---\n${schemaYaml}\n--- */}}\n`;

  if (HTML_SCHEMA_REGEX.test(raw || '')) {
    return (raw || '').replace(HTML_SCHEMA_REGEX, block);
  }
  return block + (raw || '');
}

export function layoutFileToShortcodeSchema(file: HugoLayoutFile): ShortcodeSchema {
  const hasBody =
    file.schema?.selfClosing === false || Boolean(file.schema?.allowedShortcodes?.length);
  return {
    id: file.path,
    name: file.name,
    label: file.schema?.label || file.name,
    description: file.schema?.description,
    selfClosing: !hasBody,
    params: file.schema?.params || []
  };
}

// Inline schema headers for Hugo data files (YAML/TOML comment block, JSON _schema object key)
const HASH_SCHEMA_REGEX = /^\s*#\s*---\s*schema\s*\r?\n((?:\s*#[^\r\n]*\r?\n)*?)\s*#\s*---\s*\/schema\s*(?:\r?\n|$)/i;

export function extractDataSchemaHeader(raw: string, filePath: string): string | null {
  if (/\.json$/i.test(filePath)) return null;
  const match = (raw || '').match(HASH_SCHEMA_REGEX);
  return match ? match[0] : null;
}

export function stripJsonSchemaKey(parsed: any): any {
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && '_schema' in parsed) {
    const copy = { ...parsed };
    delete copy._schema;
    return copy;
  }
  return parsed;
}

export function parseDataSchemaFromFileContent(
  raw: string,
  filePath: string
): { hasSchema: boolean; schema?: BlockSchemaDef; schemaError?: string; supportsInline: boolean } {
  const text = raw || '';

  if (/\.json$/i.test(filePath)) {
    try {
      const parsed = JSON.parse(text || '{}');
      if (Array.isArray(parsed)) {
        return { hasSchema: false, supportsInline: false };
      }
      if (parsed && typeof parsed === 'object' && parsed._schema && typeof parsed._schema === 'object') {
        return { hasSchema: true, schema: parsed._schema as BlockSchemaDef, supportsInline: true };
      }
      return { hasSchema: false, supportsInline: true };
    } catch (e: any) {
      return { hasSchema: false, schemaError: e.message || 'Invalid JSON', supportsInline: true };
    }
  }

  const match = text.match(HASH_SCHEMA_REGEX);
  if (!match) {
    return { hasSchema: false, supportsInline: true };
  }

  const yamlLines = match[1]
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*#\s?/, ''))
    .join('\n')
    .trim();

  if (!yamlLines) {
    return { hasSchema: false, supportsInline: true };
  }

  try {
    const parsed = yamlLoad(yamlLines);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return { hasSchema: true, schema: parsed as BlockSchemaDef, supportsInline: true };
    }
    return { hasSchema: false, schemaError: 'Schema header must be a YAML object', supportsInline: true };
  } catch (e: any) {
    return { hasSchema: false, schemaError: e.message || 'Invalid YAML in schema header', supportsInline: true };
  }
}

export function writeDataSchemaToFileContent(
  raw: string,
  filePath: string,
  schema: BlockSchemaDef
): string {
  const cleanSchema: Record<string, any> = {};
  if (schema.label) cleanSchema.label = schema.label;
  if (schema.description) cleanSchema.description = schema.description;
  if (schema.mode) cleanSchema.mode = schema.mode;
  if (schema.params) cleanSchema.params = schema.params;

  if (/\.json$/i.test(filePath)) {
    try {
      const parsed = JSON.parse(raw || '{}');
      if (Array.isArray(parsed)) {
        return raw;
      }
      const next = { _schema: cleanSchema, ...stripJsonSchemaKey(parsed) };
      return JSON.stringify(next, null, 2) + '\n';
    } catch {
      return JSON.stringify({ _schema: cleanSchema }, null, 2) + '\n';
    }
  }

  const schemaYaml = yamlDump(cleanSchema, { indent: 2, lineWidth: -1, noRefs: true }).trim();
  const commentedLines = schemaYaml
    .split('\n')
    .map((line) => `# ${line}`)
    .join('\n');
  const block = `# --- schema\n${commentedLines}\n# --- /schema\n`;

  if (HASH_SCHEMA_REGEX.test(raw || '')) {
    return (raw || '').replace(HASH_SCHEMA_REGEX, block);
  }
  return block + (raw || '');
}

export function dataSchemaBlockToDataSchema(
  filePath: string,
  parsed: any,
  block?: BlockSchemaDef
): import('../types').DataSchema | undefined {
  if (!block) return undefined;
  const cleanName = filePath.split('/').pop()?.replace(/\.(ya?ml|json|toml)$/i, '') || 'dataset';
  return {
    id: filePath,
    name: cleanName,
    label: block.label || cleanName,
    description: block.description,
    pathPattern: filePath,
    mode: block.mode || (Array.isArray(parsed) ? 'list' : 'object'),
    fields: block.params || []
  };
}

const HUGO_BUILTIN_KEYS = new Set([
  'params', 'site', 'page', 'pages', 'regularpages', 'data', 'resources', 'file',
  'inner', 'innerdefer', 'get', 'position', 'scratch', 'store', 'ordinal', 'name',
  'kind', 'type', 'section', 'layout', 'lang', 'language', 'translations',
  'alltranslations', 'outputformats', 'permalink', 'relpermalink', 'title',
  'linktitle', 'content', 'summary', 'plain', 'plainwords', 'rawcontent',
  'tableofcontents', 'readingtime', 'wordcount', 'fuzzywordcount', 'date',
  'publishdate', 'expirydate', 'lastmod', 'draft', 'weight', 'aliases', 'slug',
  'ispage', 'issection', 'isnode', 'ishome', 'isnamedparams', 'parent',
  'currentsection', 'firstsection', 'ancestors', 'next', 'prev', 'nextinsection',
  'previnsection', 'bundle', 'eq', 'ne', 'gt', 'ge', 'lt', 'le', 'and', 'or', 'not',
  'index', 'len', 'range', 'end', 'with', 'if', 'else', 'define', 'block', 'template',
  'partial', 'partialcached', 'dict', 'slice', 'append', 'printf', 'print', 'println',
  'safehtml', 'safecss', 'safejs', 'safeurl', 'markdownify', 'plainify', 'truncate',
  'lower', 'upper', 'replace', 'replacere', 'split', 'join', 'trim', 'default', 'cond',
  'now', 'time', 'dateformat', 'hugo', 'math', 'strings', 'urls', 'collections', 'os',
  'cast', 'fmt', 'reflect', 'crypto', 'encoding', 'images', 'templates', 'transform',
  'try', 'warnf', 'errorf', 'debug', 'relref', 'ref', 'absurl', 'relurl', 'absLangURL',
  'relLangURL', 'i18n', 'context', 'this'
]);

function inferFieldTypeFromKey(
  key: string,
  sampleValue?: any
): import('../types').SchemaFieldType {
  if (sampleValue !== undefined && sampleValue !== null) {
    if (typeof sampleValue === 'boolean') return 'boolean';
    if (typeof sampleValue === 'number') return 'number';
    if (Array.isArray(sampleValue)) return 'list';
    if (typeof sampleValue === 'string') {
      if (/^https?:\/\//i.test(sampleValue)) return 'url';
      if (/\.(png|jpe?g|webp|gif|svg)$/i.test(sampleValue)) return 'media';
      if (/^\d{4}-\d{2}-\d{2}/.test(sampleValue)) return 'date';
      if (sampleValue.length > 80) return 'text';
    }
  }

  const lower = key.split('.').pop()?.toLowerCase() || key.toLowerCase();
  if (/(^|_)(img|image|src|avatar|photo|banner|cover|icon|thumb|thumbnail|logo|poster)($|_)/.test(lower)) {
    return 'media';
  }
  if (/(^|_)(url|href|link|website|source)($|_)/.test(lower)) {
    return 'url';
  }
  if (/(^|_)(date|published|updated|lastmod|deadline)($|_)/.test(lower)) {
    return 'date';
  }
  if (/^(is_|has_|show_|enable_|hide_|disable_|auto)/.test(lower) || /^(open|autoplay|loop|muted|draft|featured|external|blank|controls|linenos|required|active)$/.test(lower)) {
    return 'boolean';
  }
  if (/(^|_)(count|limit|width|height|size|weight|cols|columns|order|index|price|amount|rating|zoom|level|depth|paginate)($|_)/.test(lower)) {
    return 'number';
  }
  if (/(^|_)(tags|categories|items|list|links|authors|aliases|keywords|classes)($|_)/.test(lower)) {
    return 'list';
  }
  if (/(^|_)(body|content|description|summary|bio|quote|caption|note|text|message|excerpt|alt)($|_)/.test(lower)) {
    return 'text';
  }
  return 'string';
}

function keyToLabel(key: string): string {
  const leaf = key.split('.').pop() || key;
  return leaf
    .replace(/[-_]+/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function inferSchemaFromLayoutFile(file: HugoLayoutFile): {
  params: import('../types').SchemaFieldDef[];
  selfClosing?: boolean;
  suggestedDisplay?: import('../types').LexicalBlockDisplay;
} {
  const raw = file.raw || '';

  if (file.kind === 'archetype' || /\.(md|markdown)$/i.test(file.path)) {
    const trimmed = raw.trimStart();
    if (!trimmed.startsWith('---')) return { params: [] };
    const endIdx = trimmed.indexOf('---', 3);
    if (endIdx === -1) return { params: [] };
    try {
      const parsed = yamlLoad(trimmed.slice(3, endIdx).trim());
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { params: [] };
      const params = Object.entries(parsed as Record<string, any>)
        .filter(([key]) => key !== 'schema')
        .map(([key, val]) => ({
          key,
          label: keyToLabel(key),
          type: inferFieldTypeFromKey(key, val)
        }));
      return { params };
    } catch {
      return { params: [] };
    }
  }

  // Strip schema comment header before scanning template code
  const body = raw.replace(HTML_SCHEMA_REGEX, '');
  const foundKeys = new Set<string>();
  const addKey = (k: string | undefined) => {
    if (!k) return;
    const clean = k.trim();
    if (!clean) return;
    const root = clean.split('.')[0].toLowerCase();
    if (HUGO_BUILTIN_KEYS.has(root)) return;
    foundKeys.add(clean);
  };

  let selfClosing: boolean | undefined;

  if (file.kind === 'shortcode') {
    selfClosing = !/\.Inner(?:Defer)?\b/.test(body);

    const namedGetRe = /\.Get\s+["']([a-zA-Z0-9_-]+)["']/g;
    for (const m of body.matchAll(namedGetRe)) {
      if (m[1]) foundKeys.add(m[1]);
    }

    const posGetRe = /\.Get\s+(\d+)\b/g;
    for (const m of body.matchAll(posGetRe)) {
      if (m[1] !== undefined) foundKeys.add(`arg${m[1]}`);
    }

    const paramRe = /\.Params\.([a-zA-Z][a-zA-Z0-9_.-]*)/g;
    for (const m of body.matchAll(paramRe)) {
      if (m[1]) foundKeys.add(m[1]);
    }
  } else if (file.kind === 'partial') {
    const paramRe = /\.Params\.([a-zA-Z][a-zA-Z0-9_.-]*)/g;
    for (const m of body.matchAll(paramRe)) {
      if (m[1]) foundKeys.add(m[1]);
    }

    const ctxRe = /\{\{[-~\s]*(?:if|with|range|printf|print|default|eq|ne)?[^}]*?\.([a-zA-Z][a-zA-Z0-9_]*)\b/g;
    for (const m of body.matchAll(ctxRe)) {
      addKey(m[1]);
    }

    const directDotRe = /\$\.([a-zA-Z][a-zA-Z0-9_]*)\b|(?<![a-zA-Z0-9_$.])\.([a-zA-Z][a-zA-Z0-9_]*)\b/g;
    for (const m of body.matchAll(directDotRe)) {
      addKey(m[1] || m[2]);
    }
  } else {
    // template
    const paramRe = /\.Params\.([a-zA-Z][a-zA-Z0-9_.-]*)/g;
    for (const m of body.matchAll(paramRe)) {
      if (m[1]) foundKeys.add(m[1]);
    }

    const paramFnRe = /\.Param\s+["']([a-zA-Z0-9_.-]+)["']/g;
    for (const m of body.matchAll(paramFnRe)) {
      if (m[1]) foundKeys.add(m[1]);
    }
  }

  const params: import('../types').SchemaFieldDef[] = Array.from(foundKeys).map((key) => ({
    key,
    label: keyToLabel(key),
    type: inferFieldTypeFromKey(key)
  }));

  const lowerName = file.name.toLowerCase();
  let suggestedDisplay: import('../types').LexicalBlockDisplay | undefined;
  if (/(highlight|code|gist|prism|snippet)/.test(lowerName)) suggestedDisplay = 'code';
  else if (/(notice|callout|alert|tip|warning|note|admonition)/.test(lowerName)) suggestedDisplay = 'callout';
  else if (/(figure|image|img|gallery|video|youtube|vimeo|media)/.test(lowerName) || params.some((p) => p.type === 'media')) {
    suggestedDisplay = 'media';
  }

  return { params, selfClosing, suggestedDisplay };
}

export function buildUnifiedDiff(
  previousContent: string,
  currentContent: string
): { additions: number; deletions: number; patch: string } {
  const prevLines = (previousContent || '').replace(/\r\n/g, '\n').split('\n');
  const currLines = (currentContent || '').replace(/\r\n/g, '\n').split('\n');

  let prefix = 0;
  while (
    prefix < prevLines.length &&
    prefix < currLines.length &&
    prevLines[prefix] === currLines[prefix]
  ) {
    prefix++;
  }

  let suffix = 0;
  while (
    suffix < prevLines.length - prefix &&
    suffix < currLines.length - prefix &&
    prevLines[prevLines.length - 1 - suffix] === currLines[currLines.length - 1 - suffix]
  ) {
    suffix++;
  }

  const removed = prevLines.slice(prefix, prevLines.length - suffix);
  const added = currLines.slice(prefix, currLines.length - suffix);
  const contextStart = Math.max(0, prefix - 2);
  const contextBefore = prevLines.slice(contextStart, prefix);
  const contextAfter = prevLines.slice(
    prevLines.length - suffix,
    Math.min(prevLines.length, prevLines.length - suffix + 2)
  );

  const patchLines = [
    `@@ -${contextStart + 1},${contextBefore.length + removed.length + contextAfter.length} +${contextStart + 1},${contextBefore.length + added.length + contextAfter.length} @@`
  ];
  contextBefore.forEach((l) => patchLines.push(` ${l}`));
  removed.forEach((l) => patchLines.push(`-${l}`));
  added.forEach((l) => patchLines.push(`+${l}`));
  contextAfter.forEach((l) => patchLines.push(` ${l}`));

  return {
    additions: added.length,
    deletions: removed.length,
    patch: patchLines.join('\n')
  };
}

export function computeLocalChanges(
  baseline: Map<string, { raw: string; kind: LocalChangeItem['kind'] }>,
  current: Map<string, { raw: string; kind: LocalChangeItem['kind'] }>
): LocalChangeItem[] {
  const changes: LocalChangeItem[] = [];
  const allPaths = new Set<string>([...baseline.keys(), ...current.keys()]);

  for (const path of allPaths) {
    const base = baseline.get(path);
    const curr = current.get(path);
    if (base && curr) {
      if (base.raw !== curr.raw) {
        const diff = buildUnifiedDiff(base.raw, curr.raw);
        changes.push({
          path,
          kind: curr.kind,
          status: 'modified',
          previousContent: base.raw,
          currentContent: curr.raw,
          ...diff
        });
      }
    } else if (!base && curr) {
      const diff = buildUnifiedDiff('', curr.raw);
      changes.push({
        path,
        kind: curr.kind,
        status: 'added',
        previousContent: '',
        currentContent: curr.raw,
        ...diff
      });
    } else if (base && !curr) {
      const diff = buildUnifiedDiff(base.raw, '');
      changes.push({
        path,
        kind: base.kind,
        status: 'deleted',
        previousContent: base.raw,
        currentContent: '',
        ...diff
      });
    }
  }

  return changes.sort((a, b) => a.path.localeCompare(b.path));
}
