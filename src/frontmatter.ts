import yaml from 'js-yaml'
import * as toml from 'smol-toml'
import type { CmsConfig, FilterRule, FrontmatterFormat } from './types'

export const SCHEMA_PATH = '.driftwood/schemas.json'

export function isSafePath(path: string): boolean {
  if (!path || path.startsWith('/') || path.includes('\\') || path.includes('\0')) return false
  return !path.split('/').some((seg) => seg === '..' || seg === '')
}

/** Deep-clone plain data while safely unwrapping Svelte 5 $state proxies. */
export function clone<T>(value: T): T {
  if (value === null || typeof value !== 'object') return value
  if (value instanceof Date) return new Date(value.getTime()) as unknown as T
  if (Array.isArray(value)) return value.map((item) => clone(item)) as unknown as T
  const out: Record<string, any> = {}
  for (const key of Object.keys(value)) {
    out[key] = clone((value as Record<string, any>)[key])
  }
  return out as T
}

export function isSafeUrl(raw?: string): boolean {
  if (!raw) return false
  try {
    const u = new URL(raw, location.origin)
    return u.protocol === 'http:' || u.protocol === 'https:'
  } catch {
    return false
  }
}

export function slugify(text: string): string {
  return (
    text
      .toLowerCase()
      .trim()
      .replace(/[^\w\s-]/g, '')
      .replace(/[\s_-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'untitled'
  )
}

export function withDefaults(input: Partial<CmsConfig> = {}): CmsConfig {
  const contentPath = (input.contentPath || 'content').replace(/\/+$/, '') || 'content'
  const dataPath = (input.dataPath || 'data').replace(/\/+$/, '') || 'data'
  const layoutsPath = (input.layoutsPath || 'layouts').replace(/\/+$/, '') || 'layouts'
  const collections = input.collections?.length
    ? input.collections
    : [
        { id: 'content', label: 'Content', pathPrefix: contentPath, visible: true, fields: [] },
        { id: 'data', label: 'Data', pathPrefix: dataPath, visible: true, fields: [] },
      ]
  const widgets = input.widgets?.length
    ? input.widgets
    : collections
        .filter((c) => c.visible !== false)
        .map((c) => ({ title: c.label, collectionId: c.id }))
  return {
    siteName: input.siteName || '',
    contentPath,
    dataPath,
    layoutsPath,
    defaultFormat: input.defaultFormat || 'yaml',
    defaultEditorMode: input.defaultEditorMode || 'gui',
    autosave: input.autosave !== false,
    theme: {
      compact: !!input.theme?.compact,
      wireframe: !!input.theme?.wireframe,
      accent: input.theme?.accent || '',
      darkAccent: input.theme?.darkAccent || '',
      radius: input.theme?.radius,
      spacing: input.theme?.spacing,
      fontSize: input.theme?.fontSize,
      fontFamily: input.theme?.fontFamily || '',
      token: input.theme?.token || {},
      darkToken: input.theme?.darkToken || {},
    },
    collections,
    dataSchemas: input.dataSchemas || {},
    templateSchemas: input.templateSchemas || {},
    shortcodeSchemas: input.shortcodeSchemas || {},
    widgets,
  }
}

export function splitFrontmatter(
  source: string,
  fallback: FrontmatterFormat = 'yaml',
): { format: FrontmatterFormat; meta: Record<string, any>; body: string } {
  const yamlMatch = source.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/)
  if (yamlMatch) {
    let meta: Record<string, any> = {}
    try {
      const loaded = yaml.load(yamlMatch[1], { schema: yaml.JSON_SCHEMA })
      if (loaded && typeof loaded === 'object' && !Array.isArray(loaded)) meta = loaded as Record<string, any>
    } catch {}
    return { format: 'yaml', meta, body: source.slice(yamlMatch[0].length).trim() }
  }
  const tomlMatch = source.match(/^\+\+\+\r?\n([\s\S]*?)\r?\n\+\+\+\r?\n?/)
  if (tomlMatch) {
    let meta: Record<string, any> = {}
    try {
      const loaded = toml.parse(tomlMatch[1])
      if (loaded && typeof loaded === 'object' && !Array.isArray(loaded)) meta = loaded as Record<string, any>
    } catch {}
    return { format: 'toml', meta, body: source.slice(tomlMatch[0].length).trim() }
  }
  if (source.trimStart().startsWith('{')) {
    try {
      const m = source.match(/^\s*(\{[\s\S]*?\n\})\r?\n?/)
      if (m) {
        const parsed = JSON.parse(m[1])
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return { format: 'json', meta: parsed, body: source.slice(m[0].length).trim() }
        }
      }
    } catch {}
  }
  return { format: fallback, meta: {}, body: source.trim() }
}

export function joinFrontmatter(
  meta: Record<string, any>,
  body: string,
  format: FrontmatterFormat = 'yaml',
): string {
  const cleanMeta = Object.fromEntries(Object.entries(meta).filter(([, v]) => v !== undefined))
  const cleanBody = body.trim()
  if (format === 'toml') {
    const raw = toml.stringify(cleanMeta).trim()
    return `+++\n${raw}\n+++\n${cleanBody ? `\n${cleanBody}\n` : ''}`
  }
  if (format === 'json') {
    return `${JSON.stringify(cleanMeta, null, 2)}\n${cleanBody ? `\n${cleanBody}\n` : ''}`
  }
  const raw = yaml.dump(cleanMeta, { lineWidth: -1 }).trim()
  return `---\n${raw}\n---\n${cleanBody ? `\n${cleanBody}\n` : ''}`
}

export function detectDataFormat(path: string): FrontmatterFormat | null {
  if (/\.ya?ml$/i.test(path)) return 'yaml'
  if (/\.toml$/i.test(path)) return 'toml'
  if (/\.json$/i.test(path)) return 'json'
  return null
}

export function parseDataFile(
  source: string,
  format: FrontmatterFormat,
): { value: any; error: string | null } {
  if (!source.trim()) return { value: {}, error: null }
  try {
    if (format === 'json') return { value: JSON.parse(source), error: null }
    if (format === 'toml') return { value: toml.parse(source), error: null }
    const parsed = yaml.load(source, { schema: yaml.JSON_SCHEMA })
    return { value: parsed === undefined ? {} : parsed, error: null }
  } catch (e: any) {
    return { value: null, error: e?.message || 'Invalid syntax' }
  }
}

export function stringifyDataFile(value: any, format: FrontmatterFormat): string {
  if (format === 'json') return JSON.stringify(value ?? {}, null, 2) + '\n'
  if (format === 'toml') {
    const obj = value && typeof value === 'object' && !Array.isArray(value) ? value : { items: value }
    return toml.stringify(obj).trim() + '\n'
  }
  return yaml.dump(value ?? {}, { lineWidth: -1 }).trim() + '\n'
}

export function pageStatus(meta: Record<string, any>): 'draft' | 'scheduled' | 'published' {
  if (meta.draft === true || String(meta.draft).toLowerCase() === 'true') return 'draft'
  if (meta.date) {
    const d = new Date(meta.date)
    if (!Number.isNaN(d.getTime()) && d.getTime() > Date.now()) return 'scheduled'
  }
  return 'published'
}

export function liveUrlForPage(baseUrl: string | undefined, contentPath: string, path: string): string | null {
  if (!baseUrl || !isSafeUrl(baseUrl) || !path.endsWith('.md')) return null
  const prefix = contentPath.replace(/\/+$/, '') + '/'
  if (!path.startsWith(prefix)) return null
  let rel = path.slice(prefix.length)
  if (rel.endsWith('_index.md')) rel = rel.slice(0, -'_index.md'.length)
  else if (rel.endsWith('index.md')) rel = rel.slice(0, -'index.md'.length)
  else rel = rel.replace(/\.md$/i, '/')
  return baseUrl.replace(/\/+$/, '') + '/' + rel.replace(/^\/+/, '')
}

export function globMatch(path: string, pattern: string): boolean {
  const clean = pattern.trim()
  if (!clean) return false
  const escaped = clean.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')
  return new RegExp(`(^|/)${escaped}($|/)`).test(path) || new RegExp(`^${escaped}$`).test(path)
}

export function matchesRule(
  path: string,
  meta: Record<string, any>,
  status: string,
  isModified: boolean,
  isStaged: boolean,
  rule: FilterRule,
): boolean {
  const valStr = rule.value ?? ''
  let targetVal = ''
  if (rule.target === 'path') targetVal = path
  else if (rule.target === 'title') targetVal = String(meta.title ?? '')
  else if (rule.target === 'ext') targetVal = (path.split('.').pop() || '').toLowerCase()
  else if (rule.target === 'status') {
    if (valStr === 'modified') return isModified
    if (valStr === 'staged') return isStaged
    targetVal = status
  } else if (rule.target === 'frontmatter') {
    const raw = rule.field ? meta[rule.field] : undefined
    if (rule.op === 'exists') return raw !== undefined && raw !== null && raw !== ''
    targetVal = raw == null ? '' : Array.isArray(raw) ? raw.join(', ') : String(raw)
  }
  const op = rule.isRegex ? 'regex' : rule.op
  if (op === 'exists') return targetVal.length > 0
  if (op === 'regex') {
    try {
      return new RegExp(valStr, 'i').test(targetVal)
    } catch {
      return false
    }
  }
  const low = targetVal.toLowerCase()
  const q = valStr.toLowerCase()
  if (op === 'equals') return low === q
  if (op === 'not_equals') return low !== q
  return low.includes(q)
}

export function evaluateFilters(
  path: string,
  meta: Record<string, any>,
  isModified: boolean,
  isStaged: boolean,
  rules: FilterRule[],
  logic: 'AND' | 'OR' = 'AND',
): boolean {
  if (!rules.length) return true
  const status = pageStatus(meta)
  const includes = rules.filter((r) => r.mode === 'include')
  const excludes = rules.filter((r) => r.mode === 'exclude')
  if (excludes.some((r) => matchesRule(path, meta, status, isModified, isStaged, r))) return false
  if (!includes.length) return true
  return logic === 'OR'
    ? includes.some((r) => matchesRule(path, meta, status, isModified, isStaged, r))
    : includes.every((r) => matchesRule(path, meta, status, isModified, isStaged, r))
}

export function diffLines(before: string, after: string): { type: 'same' | 'add' | 'del'; text: string }[] {
  const a = before.split(/\r?\n/)
  const b = after.split(/\r?\n/)
  const out: { type: 'same' | 'add' | 'del'; text: string }[] = []
  let i = 0
  let j = 0
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      out.push({ type: 'same', text: a[i] })
      i++
      j++
    } else if (j < b.length && a[i] !== b[j] && (i >= a.length || b.slice(j + 1, j + 4).includes(a[i]))) {
      out.push({ type: 'add', text: b[j++] })
    } else if (i < a.length) {
      out.push({ type: 'del', text: a[i++] })
    } else {
      out.push({ type: 'add', text: b[j++] })
    }
  }
  return out
}

export const HUGO_CONFIG_FILES = [
  'hugo.toml',
  'hugo.yaml',
  'hugo.yml',
  'hugo.json',
  'config.toml',
  'config.yaml',
  'config.yml',
  'config.json',
  'config/_default/hugo.toml',
  'config/_default/hugo.yaml',
  'config/_default/hugo.yml',
  'config/_default/hugo.json',
  'config/_default/config.toml',
  'config/_default/config.yaml',
  'config/_default/config.yml',
  'config/_default/config.json',
]

export function extractHugoBaseUrl(source: string, path: string): string | null {
  const fmt = detectDataFormat(path)
  if (!fmt) return null
  const { value, error } = parseDataFile(source, fmt)
  if (error || !value || typeof value !== 'object' || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  const key = Object.keys(record).find((k) => {
    const low = k.toLowerCase()
    return low === 'baseurl' || low === 'base_url'
  })
  if (!key) return null
  const raw = record[key]
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim()
  return /^https?:\/\//i.test(trimmed) ? trimmed : null
}
