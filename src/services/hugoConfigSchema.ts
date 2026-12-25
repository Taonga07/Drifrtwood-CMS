import { HugoDataFile } from '../types';
import { inferDataFormat, parseDataFileContent } from './dataParser';
import { parseDataSchemaFromFileContent } from './fileSchemaParser';

export const HUGO_SCHEMA_URL = 'https://www.schemastore.org/hugo.json';
const CACHE_KEY = 'driftwood_schemastore_hugo_v1';
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

const HUGO_CONFIG_FILENAMES = new Set([
  'hugo.toml',
  'hugo.yaml',
  'hugo.yml',
  'hugo.json',
  'config.toml',
  'config.yaml',
  'config.yml',
  'config.json'
]);

export function isHugoConfigPath(filePath: string, activeConfigPath?: string): boolean {
  const norm = filePath.replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase();
  if (
    activeConfigPath &&
    norm === activeConfigPath.replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase()
  ) {
    return true;
  }
  const base = norm.split('/').pop() || '';
  return (
    HUGO_CONFIG_FILENAMES.has(base) ||
    /^config\/_default\/(hugo|config|params|menus|languages|markup)\.(toml|ya?ml|json)$/.test(norm)
  );
}

export function buildHugoConfigDataFile(configPath = 'hugo.toml', configRaw = ''): HugoDataFile {
  const format = inferDataFormat(configPath);
  const parsedRes = parseDataFileContent(configRaw || '', format);
  const inlineMeta = parseDataSchemaFromFileContent(configRaw || '', configPath);

  return {
    name: configPath.split('/').pop() || configPath,
    path: configPath,
    sha: 'hugo-config',
    size: configRaw.length,
    format,
    parsed: parsedRes.parsed ?? {},
    raw: configRaw || '',
    hasSchema: inlineMeta.hasSchema,
    schema: inlineMeta.hasSchema ? inlineMeta.schema : undefined,
    schemaError: inlineMeta.schemaError
  };
}

export interface JsonSchemaNode {
  $ref?: string;
  title?: string;
  description?: string;
  type?: string | string[];
  default?: any;
  enum?: any[];
  examples?: any[];
  deprecated?: boolean;
  properties?: Record<string, JsonSchemaNode>;
  patternProperties?: Record<string, JsonSchemaNode>;
  additionalProperties?: boolean | JsonSchemaNode;
  items?: JsonSchemaNode | JsonSchemaNode[];
  oneOf?: JsonSchemaNode[];
  anyOf?: JsonSchemaNode[];
  allOf?: JsonSchemaNode[];
  definitions?: Record<string, JsonSchemaNode>;
  [key: string]: any;
}

export interface ResolvedHugoProperty {
  type: 'string' | 'boolean' | 'integer' | 'number' | 'array' | 'object' | 'stringOrArray' | 'any';
  title?: string;
  description?: string;
  docUrl?: string;
  defaultValue?: any;
  enumValues?: any[];
  examples?: any[];
  deprecated?: boolean;
  itemsType?: 'string' | 'boolean' | 'integer' | 'number' | 'object' | 'any';
  hasKnownProperties: boolean;
  rawNode: JsonSchemaNode;
}

export interface HugoSchemaOption {
  path: string;
  label: string;
  group: string;
  type: ResolvedHugoProperty['type'];
  description?: string;
  docUrl?: string;
  defaultValue?: any;
  enumValues?: any[];
  deprecated?: boolean;
  defaultStarter: any;
}

let memorySchemaCache: JsonSchemaNode | null = null;
let inflightPromise: Promise<JsonSchemaNode> | null = null;

function readLocalCache(): { schema: JsonSchemaNode; fetchedAt: number } | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && parsed.schema && typeof parsed.fetchedAt === 'number') {
      return parsed;
    }
  } catch {
    // Ignore malformed cache
  }
  return null;
}

function writeLocalCache(schema: JsonSchemaNode): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ schema, fetchedAt: Date.now() }));
  } catch {
    // Ignore storage quota errors
  }
}

export async function fetchHugoJsonSchema(forceRefresh = false): Promise<JsonSchemaNode> {
  if (!forceRefresh && memorySchemaCache) {
    return memorySchemaCache;
  }

  if (!forceRefresh) {
    const cached = readLocalCache();
    if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
      memorySchemaCache = cached.schema;
      return cached.schema;
    }
  }

  if (!forceRefresh && inflightPromise) {
    return inflightPromise;
  }

  const request = fetch(HUGO_SCHEMA_URL)
    .then(async (res) => {
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} loading Hugo schema`);
      }
      const data = (await res.json()) as JsonSchemaNode;
      memorySchemaCache = data;
      writeLocalCache(data);
      return data;
    })
    .catch((err) => {
      const stale = readLocalCache();
      if (stale?.schema) {
        memorySchemaCache = stale.schema;
        return stale.schema;
      }
      throw err;
    })
    .finally(() => {
      inflightPromise = null;
    });

  inflightPromise = request;
  return request;
}

function followRef(root: JsonSchemaNode, ref: string): JsonSchemaNode | null {
  if (!ref.startsWith('#/')) return null;
  const parts = ref.slice(2).split('/').map((s) => s.replace(/~1/g, '/').replace(/~0/g, '~'));
  let curr: any = root;
  for (const part of parts) {
    if (!curr || typeof curr !== 'object') return null;
    curr = curr[part];
  }
  return curr && typeof curr === 'object' ? (curr as JsonSchemaNode) : null;
}

function derefNode(root: JsonSchemaNode, node: JsonSchemaNode | null | undefined, seen = new Set<string>()): JsonSchemaNode | null {
  if (!node || typeof node !== 'object') return null;
  if (!node.$ref) return node;
  if (seen.has(node.$ref)) return null;
  seen.add(node.$ref);
  const target = followRef(root, node.$ref);
  if (!target) return null;
  const resolvedTarget = derefNode(root, target, seen);
  if (!resolvedTarget) return null;
  // Preserve sibling annotations (description/default/title) over referenced def
  const { $ref: _ignored, ...rest } = node;
  return { ...resolvedTarget, ...rest };
}

function splitDescriptionAndUrl(raw?: string): { description?: string; docUrl?: string } {
  if (!raw) return {};
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  let docUrl: string | undefined;
  const descLines: string[] = [];
  for (const line of lines) {
    if (!docUrl && /^https?:\/\/\S+$/i.test(line)) {
      docUrl = line;
    } else {
      descLines.push(line);
    }
  }
  const description = descLines.join(' ').trim() || undefined;
  return { description, docUrl };
}

function normalizePrimaryType(node: JsonSchemaNode): ResolvedHugoProperty['type'] {
  const t = node.type;
  if (Array.isArray(t)) {
    const nonNull = t.filter((x) => x !== 'null');
    if (nonNull.includes('string') && nonNull.includes('array')) return 'stringOrArray';
    const first = nonNull[0];
    if (first === 'boolean' || first === 'integer' || first === 'number' || first === 'array' || first === 'object' || first === 'string') {
      return first;
    }
    return 'any';
  }
  if (t === 'boolean' || t === 'integer' || t === 'number' || t === 'array' || t === 'object' || t === 'string') {
    return t;
  }
  if (node.properties && typeof node.properties === 'object') return 'object';
  if (Array.isArray(node.enum)) {
    if (node.enum.every((v) => typeof v === 'boolean')) return 'boolean';
    if (node.enum.every((v) => typeof v === 'number')) return 'number';
    return 'string';
  }
  return 'any';
}

export function resolveHugoSchemaNode(
  root: JsonSchemaNode,
  rawNode: JsonSchemaNode | null | undefined
): ResolvedHugoProperty | null {
  const node = derefNode(root, rawNode);
  if (!node) return null;

  let resolvedType = normalizePrimaryType(node);
  let enumValues = Array.isArray(node.enum) ? node.enum : undefined;
  let itemsNode = node.items && !Array.isArray(node.items) ? derefNode(root, node.items) : null;
  let hasKnownProperties = Boolean(node.properties && Object.keys(node.properties).length > 0);
  let effectiveNode = node;

  const branches = node.oneOf || node.anyOf;
  if (Array.isArray(branches) && branches.length > 0) {
    const derefBranches = branches
      .map((b) => derefNode(root, b))
      .filter((b): b is JsonSchemaNode => Boolean(b && b.type !== 'null'));
    const types = new Set(derefBranches.map((b) => normalizePrimaryType(b)));
    if (types.has('string') && types.has('array')) {
      resolvedType = 'stringOrArray';
      const arrBranch = derefBranches.find((b) => normalizePrimaryType(b) === 'array');
      if (arrBranch?.items && !Array.isArray(arrBranch.items)) {
        itemsNode = derefNode(root, arrBranch.items);
      }
    } else if (resolvedType === 'any' && derefBranches.length > 0) {
      effectiveNode = { ...derefBranches[0], ...node, oneOf: undefined, anyOf: undefined };
      resolvedType = normalizePrimaryType(effectiveNode);
      if (!enumValues && Array.isArray(effectiveNode.enum)) {
        enumValues = effectiveNode.enum;
      }
      if (!itemsNode && effectiveNode.items && !Array.isArray(effectiveNode.items)) {
        itemsNode = derefNode(root, effectiveNode.items);
      }
      if (!hasKnownProperties && effectiveNode.properties) {
        hasKnownProperties = Object.keys(effectiveNode.properties).length > 0;
      }
    }
    if (!enumValues) {
      const enumBranch = derefBranches.find((b) => Array.isArray(b.enum));
      if (enumBranch) enumValues = enumBranch.enum;
    }
  }

  let itemsType: ResolvedHugoProperty['itemsType'];
  if (itemsNode) {
    const it = normalizePrimaryType(itemsNode);
    itemsType = it === 'stringOrArray' ? 'string' : it === 'array' ? 'any' : it;
  }

  const { description, docUrl } = splitDescriptionAndUrl(node.description || effectiveNode.description);

  return {
    type: resolvedType,
    title: node.title || effectiveNode.title,
    description,
    docUrl,
    defaultValue: node.default !== undefined ? node.default : effectiveNode.default,
    enumValues,
    examples: Array.isArray(node.examples) ? node.examples : undefined,
    deprecated: Boolean(node.deprecated || /deprecated/i.test(description || '')),
    itemsType,
    hasKnownProperties,
    rawNode: effectiveNode
  };
}

export function getHugoSchemaForPath(
  root: JsonSchemaNode | null,
  dotPath: string
): ResolvedHugoProperty | null {
  if (!root || !dotPath) return null;
  const parts = dotPath.split('.').filter(Boolean);
  if (parts.length === 0) return null;

  let current: JsonSchemaNode | null = root;
  for (const part of parts) {
    current = derefNode(root, current);
    if (!current) return null;

    if (current.properties && Object.prototype.hasOwnProperty.call(current.properties, part)) {
      current = current.properties[part];
      continue;
    }

    // Check case-insensitive match for Hugo keys
    if (current.properties) {
      const ciKey = Object.keys(current.properties).find((k) => k.toLowerCase() === part.toLowerCase());
      if (ciKey) {
        current = current.properties[ciKey];
        continue;
      }
    }

    // Check patternProperties
    if (current.patternProperties) {
      let matched: JsonSchemaNode | null = null;
      for (const [pattern, sub] of Object.entries(current.patternProperties)) {
        try {
          if (new RegExp(pattern).test(part)) {
            matched = sub;
            break;
          }
        } catch {
          // Skip invalid regex
        }
      }
      if (matched) {
        current = matched;
        continue;
      }
    }

    // Check additionalProperties
    if (current.additionalProperties && typeof current.additionalProperties === 'object') {
      current = current.additionalProperties;
      continue;
    }

    return null;
  }

  return resolveHugoSchemaNode(root, current);
}

export function getHugoArrayItemProperties(
  root: JsonSchemaNode | null,
  dotPath: string
): Record<string, ResolvedHugoProperty> {
  if (!root || !dotPath) return {};
  const arrSchema = getHugoSchemaForPath(root, dotPath);
  if (!arrSchema) return {};
  const rawItems = arrSchema.rawNode.items;
  if (!rawItems || Array.isArray(rawItems)) return {};
  const itemNode = derefNode(root, rawItems);
  if (!itemNode?.properties || typeof itemNode.properties !== 'object') return {};
  const result: Record<string, ResolvedHugoProperty> = {};
  for (const [k, rawProp] of Object.entries(itemNode.properties)) {
    const resolved = resolveHugoSchemaNode(root, rawProp);
    if (resolved) result[k] = resolved;
  }
  return result;
}

export function getStarterValueForSchema(resolved: ResolvedHugoProperty): any {
  if (resolved.defaultValue !== undefined) {
    return typeof resolved.defaultValue === 'object'
      ? JSON.parse(JSON.stringify(resolved.defaultValue))
      : resolved.defaultValue;
  }
  if (resolved.enumValues && resolved.enumValues.length > 0) {
    return resolved.enumValues[0];
  }
  switch (resolved.type) {
    case 'boolean':
      return false;
    case 'integer':
    case 'number':
      return 0;
    case 'array':
      return [];
    case 'object':
      return {};
    case 'stringOrArray':
      return '';
    default:
      return '';
  }
}

export function flattenAvailableHugoKeys(root: JsonSchemaNode | null): HugoSchemaOption[] {
  if (!root?.properties) return [];
  const results: HugoSchemaOption[] = [];

  const visit = (
    props: Record<string, JsonSchemaNode>,
    prefix: string,
    group: string,
    depth: number
  ) => {
    for (const [key, rawChild] of Object.entries(props)) {
      const path = prefix ? `${prefix}.${key}` : key;
      const nextGroup = prefix ? group : key;
      const resolved = resolveHugoSchemaNode(root, rawChild);
      if (!resolved) continue;

      const childProps = resolved.rawNode.properties;
      const hasChildren =
        resolved.type === 'object' &&
        childProps &&
        Object.keys(childProps).length > 0 &&
        depth < 4;

      if (hasChildren) {
        visit(childProps, path, nextGroup, depth + 1);
      } else {
        results.push({
          path,
          label: resolved.title || key,
          group: prefix ? group : 'General',
          type: resolved.type,
          description: resolved.description,
          docUrl: resolved.docUrl,
          defaultValue: resolved.defaultValue,
          enumValues: resolved.enumValues,
          deprecated: resolved.deprecated,
          defaultStarter: getStarterValueForSchema(resolved)
        });
      }
    }
  };

  visit(root.properties, '', 'General', 0);

  return results.sort((a, b) => a.path.localeCompare(b.path));
}
