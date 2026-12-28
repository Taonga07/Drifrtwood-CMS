// Driftwood consolidated core: types, frontmatter, shortcodes, schemas, inference,
// Web Crypto auth, IndexedDB handles, GitHub API & Local Git adapters, and block markdown codec.
import yaml from 'js-yaml'
import * as toml from 'smol-toml'

// ============================================================================
// Types
// ============================================================================
export type FieldType =
  | 'string'
  | 'text'
  | 'number'
  | 'boolean'
  | 'date'
  | 'list'
  | 'select'
  | 'color'
  | 'object'

export const FIELD_TYPES: FieldType[] = [
  'string',
  'text',
  'number',
  'boolean',
  'date',
  'list',
  'select',
  'color',
  'object',
]

export type FrontmatterFormat = 'yaml' | 'toml' | 'json'
export type EditorMode = 'gui' | 'raw'
export type NavDisplayMode =
  | 'list'
  | 'tabs'
  | 'collapse'
  | 'steps'
  | 'menu'
  | 'segmented'
  | 'carousel'

export const NAV_MODES: NavDisplayMode[] = [
  'list',
  'tabs',
  'collapse',
  'steps',
  'menu',
  'segmented',
  'carousel',
]

export const NAV_MODE_LABELS: Record<NavDisplayMode, string> = {
  list: 'List',
  tabs: 'Tabs',
  collapse: 'Collapse',
  steps: 'Steps',
  menu: 'Menu',
  segmented: 'Segmented',
  carousel: 'Carousel / Slides',
}

export type IconName =
  | 'sites'
  | 'dashboard'
  | 'folder'
  | 'folder-plus'
  | 'file'
  | 'file-plus'
  | 'files'
  | 'branch'
  | 'commit'
  | 'github'
  | 'search'
  | 'refresh'
  | 'sun'
  | 'moon'
  | 'settings'
  | 'layers'
  | 'lock'
  | 'logout'
  | 'menu'
  | 'more'
  | 'chevron-down'
  | 'chevron-left'
  | 'chevron-right'
  | 'plus'
  | 'trash'
  | 'edit'
  | 'code'
  | 'copy'
  | 'external'
  | 'back'
  | 'undo'
  | 'redo'
  | 'filter'
  | 'diff'
  | 'revert'
  | 'check'
  | 'x'
  | 'move'
  | 'arrow-up'
  | 'arrow-down'
  | 'sparkles'
  | 'save'
  | 'eye'
  | 'eye-off'
  | 'layout'
  | 'palette'
  | 'sliders'
  | 'braces'
  | 'alert'
  | 'globe'
  | 'upload'

export interface FieldSchema {
  key: string
  label?: string
  type?: FieldType
  display?: NavDisplayMode
  choices?: string[]
  default?: string | number | boolean | any[] | Record<string, any>
  placeholder?: string
  pattern?: string
  required?: boolean
  fields?: FieldSchema[]
}

export type FilterOp = 'contains' | 'equals' | 'not_equals' | 'regex' | 'exists'
export type FilterTarget = 'path' | 'title' | 'ext' | 'status' | 'frontmatter'

export interface FilterRule {
  id: string
  mode: 'include' | 'exclude'
  target: FilterTarget
  field?: string
  op: FilterOp
  value: string
  isRegex?: boolean
}

export interface CollectionSchema {
  id: string
  label: string
  group?: string
  visible?: boolean
  pathPrefix: string
  newFilePath?: string
  exclude?: string[]
  filters?: FilterRule[]
  filterLogic?: 'AND' | 'OR'
  description?: string
  display?: NavDisplayMode
  fields?: FieldSchema[]
}

export interface ShortcodeSchema {
  selfClosing?: boolean
  display?: NavDisplayMode
  description?: string
  params?: FieldSchema[]
}

export interface DataFileSchema {
  label?: string
  description?: string
  display?: NavDisplayMode
  fields?: FieldSchema[]
}

export interface TemplateSchema {
  label?: string
  description?: string
  display?: NavDisplayMode
  fields?: FieldSchema[]
}

export interface DashboardWidget {
  title: string
  collectionId?: string
}

export interface CmsThemeConfig {
  compact?: boolean
  wireframe?: boolean
  accent?: string
  darkAccent?: string
  radius?: number
  spacing?: number
  fontSize?: number
  fontFamily?: string
  token?: Record<string, string | number>
  darkToken?: Record<string, string | number>
}

export interface CmsConfig {
  siteName?: string
  contentPath: string
  dataPath: string
  layoutsPath: string
  defaultFormat: FrontmatterFormat
  defaultEditorMode: EditorMode
  autosave: boolean
  theme?: CmsThemeConfig
  collections: CollectionSchema[]
  dataSchemas?: Record<string, DataFileSchema>
  templateSchemas?: Record<string, TemplateSchema>
  shortcodeSchemas: Record<string, ShortcodeSchema>
  widgets: DashboardWidget[]
}

export interface SiteConfig {
  id: string
  mode: 'github' | 'local'
  repo: string
  url?: string
  branch?: string
  hasGit?: boolean
}

export interface BranchInfo {
  name: string
  sha?: string
}

export interface CommitInfo {
  sha: string
  message: string
  author?: string
  date?: string
}

export interface GitHubRepoInfo {
  id: number
  full_name: string
  name: string
  owner: string
  private: boolean
  default_branch: string
  description?: string | null
  homepage?: string | null
  updated_at?: string | null
  permissions?: {
    admin?: boolean
    push?: boolean
    pull?: boolean
  }
}

export type DraftKind = 'edit' | 'create' | 'delete' | 'move'

export interface DraftEntry {
  kind: DraftKind
  content?: string
  base64?: boolean
  baseSha: string | null
  fromPath?: string
  updatedAt: number
}

export interface DraftBucket {
  drafts: Record<string, DraftEntry>
  staged: string[]
}

export interface RepoState {
  site: SiteConfig
  branch: string
  at?: string
  branches: BranchInfo[]
  commits: CommitInfo[]
  files: Record<string, string>
  sizes: Record<string, number>
  layouts: Record<string, string>
  hasGit?: boolean
  readonly?: boolean
  schema: CmsConfig
  hugoBaseUrl?: string
  hugoConfigPath?: string
}

export interface RepoAdapter {
  readonly mode: 'github' | 'local'
  readFile(path: string, sha?: string): Promise<string>
  writeFile(path: string, content: string, base64?: boolean): Promise<void>
  deleteFile(path: string): Promise<void>
  listTree(branch?: string, at?: string): Promise<{
    branch: string
    branches: BranchInfo[]
    commits: CommitInfo[]
    files: Record<string, string>
    sizes: Record<string, number>
    hasGit?: boolean
    readonly?: boolean
  }>
  commit(drafts: Record<string, DraftEntry>, staged: string[], message: string): Promise<string>
  history(branch: string): Promise<CommitInfo[]>
}

export interface ShortcodeNode {
  id: string
  name: string
  open: string
  kids: (string | ShortcodeNode)[]
  close: string
}

export type BlockType =
  | 'text'
  | 'h1'
  | 'h2'
  | 'h3'
  | 'ul'
  | 'ol'
  | 'quote'
  | 'code'
  | 'table'
  | 'divider'
  | 'html'
  | 'shortcode'
  | 'data'

export interface EditorBlock {
  id: string
  type: BlockType
  content: string
  lang?: string
}

export interface FileMeta {
  title?: string
  date?: string
  draft?: boolean
  [key: string]: any
}

// ============================================================================
// Frontmatter, Data & Path Utilities
// ============================================================================
export const SCHEMA_PATH = '.driftwood/schemas.json'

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

// ============================================================================
// Hugo Shortcode AST Parser & Printer
// ============================================================================
const SC_TOKEN = /(```[\s\S]*?```)|(\{\{[<%][\s\S]*?[%>]\}\})/g
const SC_PARAM = /([\w-]+)=("(?:[^"\\]|\\.)*"|`[^`]*`|[^\s>%/]+)/g

let scSeq = 0
export const uid = () => `sc_${++scSeq}_${Math.random().toString(36).slice(2, 6)}`

let blkSeq = 0
export const blockId = () => `blk_${++blkSeq}_${Math.random().toString(36).slice(2, 6)}`

function unwrapSc(stack: { kids: (string | ShortcodeNode)[] }[]) {
  const node = stack.pop()!
  stack[stack.length - 1].kids.push(...node.kids.splice(0))
}

export function parseSc(text: string): (string | ShortcodeNode)[] {
  const root: { kids: (string | ShortcodeNode)[] } = { kids: [] }
  const stack: ({ name?: string; kids: (string | ShortcodeNode)[]; close?: string } | ShortcodeNode)[] = [
    root,
  ]
  let last = 0
  const push = (item: string | ShortcodeNode) => {
    if (item) stack[stack.length - 1].kids.push(item)
  }
  for (const m of text.matchAll(SC_TOKEN)) {
    if (m[1]) continue
    const idx = m.index ?? 0
    push(text.slice(last, idx))
    last = idx + m[0].length
    const [, closing, name] = m[0].match(/^\{\{[<%]\s*(\/?)\s*([\w./-]+)/) || []
    if (!name) push(m[0])
    else if (closing) {
      let i = -1
      for (let k = stack.length - 1; k >= 1; k--) {
        if (stack[k].name === name) {
          i = k
          break
        }
      }
      if (i < 1) {
        push(m[0])
        continue
      }
      while (stack.length > i + 1) unwrapSc(stack)
      ;(stack.pop() as ShortcodeNode).close = m[0]
    } else {
      const node: ShortcodeNode = { id: uid(), name, open: m[0], kids: [], close: '' }
      push(node)
      if (!/\/\s*[%>]\}\}$/.test(m[0])) stack.push(node)
    }
  }
  push(text.slice(last))
  while (stack.length > 1) unwrapSc(stack)
  return root.kids
}

export const printSc = (n: string | ShortcodeNode): string =>
  typeof n === 'string' ? n : n.open + n.kids.map(printSc).join('') + n.close

export const scParams = (n: ShortcodeNode): Record<string, string> =>
  Object.fromEntries(
    [...n.open.matchAll(SC_PARAM)].map((m) => [m[1], m[2].replace(/^["`]|["`]$/g, '').replace(/\\"/g, '"')]),
  )

export function setScParams(node: ShortcodeNode, values: Record<string, unknown>) {
  const d = node.open[2] === '%' ? '%' : '<'
  const end = d === '<' ? '>' : '%'
  const attrs = Object.entries(values)
    .filter(([, v]) => v !== '' && v != null && !(Array.isArray(v) && v.length === 0))
    .map(([k, v]) => ` ${k}=${JSON.stringify(Array.isArray(v) ? v.join(',') : String(v))}`)
    .join('')
  node.open = `{{${d} ${node.name}${attrs}${/\/\s*[%>]\}\}$/.test(node.open) ? ' /' : ''} ${end}}}`
}

export function createSc(name: string, schema?: ShortcodeSchema): ShortcodeNode {
  const selfClosing = schema?.selfClosing !== false
  const node: ShortcodeNode = {
    id: uid(),
    name,
    open: `{{< ${name} >}}`,
    kids: selfClosing ? [] : ['\n'],
    close: selfClosing ? '' : `{{< /${name} >}}`,
  }
  const init = Object.fromEntries((schema?.params || []).map((p) => [p.key, p.default ?? '']))
  setScParams(node, init)
  return node
}

// ============================================================================
// Lossless Markdown <-> EditorBlock[] Codec (Zero Tiptap)
// ============================================================================
function chunkMarkdownToBlocks(text: string): EditorBlock[] {
  const out: EditorBlock[] = []
  const lines = text.split(/\r?\n/)
  let i = 0

  while (i < lines.length) {
    const line = lines[i]
    if (!line.trim()) {
      i++
      continue
    }

    // Fenced code block
    const fence = line.match(/^```([\w-]*)\s*$/)
    if (fence) {
      const lang = fence[1] || ''
      const buf: string[] = []
      i++
      while (i < lines.length && !/^```\s*$/.test(lines[i])) {
        buf.push(lines[i])
        i++
      }
      if (i < lines.length) i++
      out.push({ id: blockId(), type: 'code', lang, content: buf.join('\n') })
      continue
    }

    // Horizontal rule
    if (/^\s*([-*_])\s*\1\s*\1[\s\-*_]*$/.test(line)) {
      out.push({ id: blockId(), type: 'divider', content: '---' })
      i++
      continue
    }

    // Headings
    const hMatch = line.match(/^(#{1,3})\s+(.*)$/)
    if (hMatch) {
      const level = hMatch[1].length
      out.push({
        id: blockId(),
        type: level === 1 ? 'h1' : level === 2 ? 'h2' : 'h3',
        content: hMatch[2],
      })
      i++
      continue
    }

    // Raw HTML block or comment
    if (/^\s*<!--/.test(line) || /^\s*<\/?[a-zA-Z][\w-]*(?:\s|>|\/)/.test(line)) {
      const buf: string[] = [line]
      i++
      if (/^\s*<!--/.test(line)) {
        while (i < lines.length && !/-->/.test(buf[buf.length - 1])) {
          buf.push(lines[i++])
        }
      } else {
        while (i < lines.length && lines[i].trim() !== '') {
          buf.push(lines[i++])
        }
      }
      out.push({ id: blockId(), type: 'html', content: buf.join('\n') })
      continue
    }

    // Markdown table
    if (/^\s*\|/.test(line) && i + 1 < lines.length && /^\s*\|[\s:|-]+\|/.test(lines[i + 1])) {
      const buf: string[] = [line, lines[i + 1]]
      i += 2
      while (i < lines.length && /^\s*\|/.test(lines[i])) {
        buf.push(lines[i++])
      }
      out.push({ id: blockId(), type: 'table', content: buf.join('\n') })
      continue
    }

    // Blockquote
    if (/^\s*>\s?/.test(line)) {
      const buf: string[] = []
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        buf.push(lines[i].replace(/^\s*>\s?/, ''))
        i++
      }
      out.push({ id: blockId(), type: 'quote', content: buf.join('\n') })
      continue
    }

    // Unordered list
    if (/^\s*[-*+]\s+/.test(line)) {
      const buf: string[] = []
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        buf.push(lines[i].replace(/^\s*[-*+]\s+/, ''))
        i++
      }
      out.push({ id: blockId(), type: 'ul', content: buf.join('\n') })
      continue
    }

    // Ordered list
    if (/^\s*\d+\.\s+/.test(line)) {
      const buf: string[] = []
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        buf.push(lines[i].replace(/^\s*\d+\.\s+/, ''))
        i++
      }
      out.push({ id: blockId(), type: 'ol', content: buf.join('\n') })
      continue
    }

    // Paragraph (stop before another block starter)
    const buf: string[] = [line]
    i++
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^```/.test(lines[i]) &&
      !/^#{1,3}\s+/.test(lines[i]) &&
      !/^\s*[-*+]\s+/.test(lines[i]) &&
      !/^\s*\d+\.\s+/.test(lines[i]) &&
      !/^\s*>\s?/.test(lines[i]) &&
      !/^\s*<!--/.test(lines[i]) &&
      !/^\s*([-*_])\s*\1\s*\1[\s\-*_]*$/.test(lines[i]) &&
      !(/^\s*\|/.test(lines[i]) && i + 1 < lines.length && /^\s*\|[\s:|-]+\|/.test(lines[i + 1]))
    ) {
      buf.push(lines[i++])
    }
    out.push({ id: blockId(), type: 'text', content: buf.join('\n') })
  }

  return out
}

export function markdownToBlocks(md: string): EditorBlock[] {
  const source = (md || '').trim()
  if (!source) return [{ id: blockId(), type: 'text', content: '' }]
  const nodes = parseSc(source)
  const blocks: EditorBlock[] = []
  for (const n of nodes) {
    if (typeof n === 'string') {
      blocks.push(...chunkMarkdownToBlocks(n))
    } else {
      blocks.push({
        id: blockId(),
        type: n.name === 'data' ? 'data' : 'shortcode',
        content: printSc(n),
      })
    }
  }
  return blocks.length ? blocks : [{ id: blockId(), type: 'text', content: '' }]
}

export function blocksToMarkdown(blocks: EditorBlock[]): string {
  return blocks
    .map((b) => {
      switch (b.type) {
        case 'h1':
          return `# ${b.content}`
        case 'h2':
          return `## ${b.content}`
        case 'h3':
          return `### ${b.content}`
        case 'ul':
          return b.content
            .split(/\r?\n/)
            .map((l) => (l.trim() ? `- ${l}` : ''))
            .filter(Boolean)
            .join('\n')
        case 'ol':
          return b.content
            .split(/\r?\n/)
            .filter((l) => l.trim())
            .map((l, idx) => `${idx + 1}. ${l}`)
            .join('\n')
        case 'quote':
          return b.content
            .split(/\r?\n/)
            .map((l) => `> ${l}`)
            .join('\n')
        case 'code':
          return `\`\`\`${b.lang || ''}\n${b.content}\n\`\`\``
        case 'divider':
          return '---'
        case 'table':
        case 'html':
        case 'shortcode':
        case 'data':
        case 'text':
        default:
          return b.content
      }
    })
    .filter((s) => s.trim() !== '')
    .join('\n\n')
}

// ============================================================================
// Hugo Layout Header Schema Sync
// ============================================================================
const HEADER = /^\{\{-?\s*\/\*\s*---\r?\n([\s\S]*?)\r?\n---\s*\*\/\s*-?\}\}\r?\n?/
const SHORTCODE_RE = /^layouts\/_?shortcodes\/(.+)\.html$/
const SECTION_RE = /^layouts\/([^_/][^/]*)\/(single|list)\.html$/
const TEMPLATE_RE = /^layouts\/(?!_?shortcodes\/).+\.html$/

export const isLayout = (path: string) => SHORTCODE_RE.test(path) || TEMPLATE_RE.test(path)
export const isAnyTemplate = (path: string) =>
  TEMPLATE_RE.test(path) || /^themes\/[^/]+\/layouts\/(?!_?shortcodes\/).+\.html$/.test(path)

function readHeader(text: string): Record<string, any> | null {
  try {
    const m = text.match(HEADER)
    if (!m) return null
    const parsed = yaml.load(m[1], { schema: yaml.JSON_SCHEMA })
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, any>)
      : null
  } catch {
    return null
  }
}

function writeHeader(text: string, data: object): string {
  return `{{- /*\n---\n${yaml.dump(data, { skipInvalid: true, lineWidth: -1 }).trim()}\n---\n*/ -}}\n` + text.replace(HEADER, '')
}

export function applyLayouts(schema: CmsConfig, texts: Record<string, string>): CmsConfig {
  const next = clone(schema)
  if (!next.templateSchemas) next.templateSchemas = {}
  for (const [path, text] of Object.entries(texts)) {
    if (!isLayout(path)) continue
    const data = readHeader(text)
    if (!data) continue
    const scName = path.match(SHORTCODE_RE)?.[1]
    if (scName) {
      next.shortcodeSchemas[scName] = { ...next.shortcodeSchemas[scName], ...data }
    } else {
      const colId = path.match(SECTION_RE)?.[1]
      const col = colId ? next.collections.find((c) => c.id === colId) : undefined
      if (col) Object.assign(col, data)
      next.templateSchemas[path] = { ...next.templateSchemas[path], ...data }
    }
  }
  return next
}

export async function layoutChanges(
  schema: CmsConfig,
  files: Record<string, string>,
  read: (path: string) => Promise<string>,
): Promise<Record<string, string>> {
  const json = clone(schema)
  const changes: Record<string, string> = {}
  const paths = Object.keys(files)
  const put = async (path: string, data: object) => {
    const before = await read(path)
    const after = writeHeader(before, data)
    if (after !== before) changes[path] = after
  }
  for (const [name, data] of Object.entries(json.shortcodeSchemas || {})) {
    const path = paths.find((p) => p.match(SHORTCODE_RE)?.[1] === name)
    if (!path) continue
    await put(path, data)
    delete json.shortcodeSchemas[name]
  }
  for (const [path, data] of Object.entries(json.templateSchemas || {})) {
    if (!(path in files) || !TEMPLATE_RE.test(path)) continue
    await put(path, data)
    delete json.templateSchemas![path]
  }
  for (const col of json.collections) {
    const found = paths
      .filter((p) => p.match(SECTION_RE)?.[1] === col.id)
      .sort()
      .reverse()
    if (!found.length || !col.fields?.length) continue
    if (changes[found[0]] === undefined) {
      await put(found[0], { fields: col.fields })
    }
    delete col.fields
  }
  changes[SCHEMA_PATH] = JSON.stringify(json, null, 2) + '\n'
  return changes
}

// ============================================================================
// Schema Inference
// ============================================================================
const labelize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).replace(/[-_]/g, ' ')
const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const isPlainObject = (v: unknown): v is Record<string, any> =>
  v !== null && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date)

function inferFieldsFromObjects(objects: Record<string, any>[], depth: number): FieldSchema[] {
  const seen: Record<string, any[]> = {}
  for (const obj of objects) {
    for (const [k, v] of Object.entries(obj)) {
      seen[k] ||= []
      if (v != null) seen[k].push(v)
    }
  }
  return Object.entries(seen).map(([k, vals]) => guessField(k, vals, depth))
}

function guessField(key: string, values: any[], depth = 0): FieldSchema {
  const out: FieldSchema = { key, label: labelize(key), type: 'string', display: 'list' }
  if (!values.length) return out
  const all = (test: (v: any) => boolean) => values.every(test)
  if (all((v) => typeof v === 'boolean' || (typeof v === 'string' && /^(true|false)$/i.test(v)))) {
    out.type = 'boolean'
  } else if (all((v) => typeof v === 'number' && Number.isFinite(v))) {
    out.type = 'number'
  } else if (all(isPlainObject)) {
    out.type = 'object'
    if (depth < 6) out.fields = inferFieldsFromObjects(values, depth + 1)
  } else if (all(Array.isArray)) {
    out.type = 'list'
    if (depth < 6) {
      const itemObjs = values.flat().filter(isPlainObject)
      if (itemObjs.length) out.fields = inferFieldsFromObjects(itemObjs, depth + 1)
    }
  } else if (all((v) => v instanceof Date || (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v)))) {
    out.type = 'date'
  } else if (all((v) => typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v))) {
    out.type = 'color'
  } else if (all((v) => typeof v === 'string' && v.length > 80)) {
    out.type = 'text'
  } else if (values.length >= 6 && all((v) => typeof v === 'string' || typeof v === 'number')) {
    const uniq = [...new Set(values.map(String).filter(Boolean))]
    if (uniq.length > 0 && uniq.length <= 4) {
      out.type = 'select'
      out.choices = uniq
    }
  }
  return out
}

const mergeArr = <T extends Record<string, any>>(old: T[] = [], found: T[], id: keyof T): T[] => [
  ...old,
  ...found.filter((f) => !old.some((o) => o[id] === f[id])),
]

function mergeNestedFields(base: FieldSchema[] = [], incoming: FieldSchema[]): FieldSchema[] {
  const out = base.map((f) => ({
    ...f,
    ...(f.fields ? { fields: f.fields.map((c) => ({ ...c })) } : {}),
  }))
  for (const inf of incoming) {
    const idx = out.findIndex((f) => f.key === inf.key)
    if (idx === -1) {
      out.push(inf)
    } else {
      const cur = out[idx]
      const nextFields = inf.fields?.length ? mergeNestedFields(cur.fields, inf.fields) : cur.fields
      out[idx] = {
        ...cur,
        display: cur.display || inf.display || 'list',
        type:
          cur.type === 'object' || cur.type === 'list'
            ? cur.type
            : inf.type === 'list' || inf.type === 'object'
              ? inf.type
              : cur.type || inf.type,
        ...(nextFields ? { fields: nextFields } : {}),
      }
    }
  }
  return out
}

const pushSeen = (map: Record<string, any[]>, key: string, value: any) => {
  map[key] ||= []
  if (value != null) map[key].push(value)
}

function extractBlockBody(tpl: string, startIdx: number): string {
  const tokenRe = /\{\{-?\s*(if|with|range|block|define|end)\b[\s\S]*?-?\}\}/g
  tokenRe.lastIndex = startIdx
  let depth = 1
  let m: RegExpExecArray | null
  while ((m = tokenRe.exec(tpl)) !== null) {
    if (m[1] === 'end') {
      depth--
      if (depth === 0) return tpl.slice(startIdx, m.index)
    } else {
      depth++
    }
  }
  return tpl.slice(startIdx, Math.min(tpl.length, startIdx + 1200))
}

function extractDirectSubkeys(blockBody: string): string[] {
  const keys = new Set<string>()
  const stripped = blockBody.replace(/\{\{-?\s*(?:with|range)\b[\s\S]*?\{\{-?\s*end\s*-?\}\}/g, '')
  for (const m of stripped.matchAll(/(?:^|[\s({|])\.([a-z][\w-]*)(?:\.([a-z][\w-]*))?/g)) {
    const k = m[1]
    if (['site', 'page', 'params', 'data', 'scratch', 'store'].includes(k)) continue
    keys.add(m[2] ? `${k}.${m[2]}` : k)
  }
  return [...keys]
}

const KNOWN_PAGE_FIELDS: [RegExp, string, FieldSchema['type']][] = [
  [/(?:^|[\s({|])\.Title\b/, 'title', 'string'],
  [/(?:^|[\s({|])\.Description\b/, 'description', 'text'],
  [/(?:^|[\s({|])\.Summary\b/, 'summary', 'text'],
  [/(?:^|[\s({|])\.Date\b/, 'date', 'date'],
  [/(?:^|[\s({|])\.Draft\b/, 'draft', 'boolean'],
  [/(?:^|[\s({|])\.Tags\b/, 'tags', 'list'],
  [/(?:^|[\s({|])\.Categories\b/, 'categories', 'list'],
  [/(?:^|[\s({|])\.Slug\b/, 'slug', 'string'],
  [/(?:^|[\s({|])\.Weight\b/, 'weight', 'number'],
]

function addTemplatePath(target: FieldSchema[], parts: string[], inferredType?: FieldSchema['type']) {
  const clean = parts.map((p) => p.trim()).filter(Boolean)
  if (!clean.length) return
  const [head, ...rest] = clean
  let existing = target.find((f) => f.key === head)
  if (!existing) {
    existing = { key: head, label: labelize(head), type: rest.length ? 'object' : inferredType || 'string', display: 'list' }
    target.push(existing)
  }
  if (rest.length) {
    if (existing.type !== 'list') existing.type = 'object'
    existing.fields ||= []
    addTemplatePath(existing.fields, rest, inferredType)
  } else if (inferredType && existing.type === 'string') {
    existing.type = inferredType
  }
}

function inferTemplateFields(rawTpl: string): FieldSchema[] {
  const tpl = rawTpl.replace(/\{\{-?\s*\/\*[\s\S]*?\*\/\s*-?\}\}/g, '').replace(/<!--[\s\S]*?-->/g, '')
  const inferred: FieldSchema[] = []
  for (const [re, key, type] of KNOWN_PAGE_FIELDS) {
    if (re.test(tpl)) addTemplatePath(inferred, [key], type)
  }
  const rangeRe = /\{\{-?\s*range\s+(?:(?:\$\w+\s*(?:,\s*\$\w+\s*)?:=\s*))?(?:\$|\.(?:Page))?\.Params\.([\w-]+(?:\.[\w-]+)*)[\s\S]*?-?\}\}/g
  for (const m of tpl.matchAll(rangeRe)) {
    const parts = m[1].split('.')
    addTemplatePath(inferred, parts, 'list')
    const body = extractBlockBody(tpl, (m.index ?? 0) + m[0].length)
    for (const sub of extractDirectSubkeys(body)) addTemplatePath(inferred, [...parts, ...sub.split('.')])
  }
  const withRe = /\{\{-?\s*with\s+(?:\$\w+\s*:=\s*)?(?:\$|\.(?:Page))?\.Params\.([\w-]+(?:\.[\w-]+)*)[\s\S]*?-?\}\}/g
  for (const m of tpl.matchAll(withRe)) {
    const parts = m[1].split('.')
    const body = extractBlockBody(tpl, (m.index ?? 0) + m[0].length)
    const subs = extractDirectSubkeys(body)
    if (subs.length) {
      addTemplatePath(inferred, parts, 'object')
      for (const sub of subs) addTemplatePath(inferred, [...parts, ...sub.split('.')])
    } else {
      addTemplatePath(inferred, parts)
    }
  }
  for (const m of tpl.matchAll(/(?:\$|\.Page)?\.Params\.([\w-]+(?:\.[\w-]+)*)/g)) {
    if (m[1].toLowerCase() !== 'get') addTemplatePath(inferred, m[1].split('.'))
  }
  for (const m of tpl.matchAll(/(?:(?:\.Page)?\.Param\s+|\.Params\.Get\s+|(?:index|isset)\s+(?:\$|\.Page)?\.Params\s+)["']([\w.-]+)["']/g)) {
    addTemplatePath(inferred, m[1].split('.'))
  }
  const siteParamsSeen: string[] = []
  for (const m of tpl.matchAll(/(?:(?:\$)?\.Site|site)\.Params\.([\w-]+(?:\.[\w-]+)*)/g)) {
    if (m[1].toLowerCase() !== 'get') siteParamsSeen.push(m[1])
  }
  for (const m of tpl.matchAll(/(?:(?:(?:\$)?\.Site|site)\.Param\s+|(?:index|isset)\s+(?:(?:\$)?\.Site|site)\.Params\s+)["']([\w.-]+)["']/g)) {
    siteParamsSeen.push(m[1])
  }
  for (const sp of siteParamsSeen) addTemplatePath(inferred, ['siteParams', ...sp.split('.')])
  return inferred
}

export async function inferSchemas(
  files: Record<string, string>,
  schema: CmsConfig,
  read: (path: string, sha?: string) => Promise<string>,
): Promise<CmsConfig> {
  const readSafe = async (path: string): Promise<string | null> => {
    try { return await read(path, files[path]) } catch { return null }
  }
  const paths = Object.keys(files)
  const contentRoot = (schema.contentPath || 'content').replace(/^\/+|\/+$/g, '')
  const dataRoot = (schema.dataPath || 'data').replace(/^\/+|\/+$/g, '')
  const layoutsRoot = (schema.layoutsPath || 'layouts').replace(/^\/+|\/+$/g, '')

  const pages = paths.filter((p) => p.startsWith(contentRoot + '/') && p.endsWith('.md'))
  const folders = [
    ...new Set(pages.map((p) => p.slice(contentRoot.length + 1).split('/')).filter((s) => s.length > 1).map((s) => s[0])),
  ]
  const foundCols = folders.map((f) => ({
    id: f, label: labelize(f), pathPrefix: `${contentRoot}/${f}`, newFilePath: `${contentRoot}/${f}`, visible: true, fields: [] as FieldSchema[],
  }))
  const collections = mergeArr(schema.collections, foundCols, 'pathPrefix')

  const byFolder = new Map<string, string[]>()
  const standalone: string[] = []
  for (const p of pages) {
    const parts = p.slice(contentRoot.length + 1).split('/')
    if (parts.length === 1) {
      if (standalone.length < 30) standalone.push(p)
    } else {
      const list = byFolder.get(parts[0]) || []
      if (list.length < 20) { list.push(p); byFolder.set(parts[0], list) }
    }
  }

  const sample = [...standalone, ...[...byFolder.values()].flat()]
  const parsedPages = await Promise.all(
    sample.map(async (p) => {
      const src = await readSafe(p)
      if (src == null) return null
      const split = splitFrontmatter(src, schema.defaultFormat)
      return { path: p, meta: isPlainObject(split.meta) ? split.meta : {}, body: split.body }
    }),
  )

  const usage: Record<string, Record<string, any[]>> = {}
  const visit = (nodes: (string | ShortcodeNode)[]) =>
    nodes.forEach((n) => {
      if (typeof n === 'string') return
      usage[n.name] ||= {}
      Object.entries(scParams(n)).forEach(([k, v]) => pushSeen(usage[n.name], k, v))
      visit(n.kids)
    })

  const ownerCollection = (p: string) =>
    collections.filter((c) => p.startsWith(c.pathPrefix + '/')).sort((a, b) => b.pathPrefix.length - a.pathPrefix.length)[0]

  const colSeen = new Map<string, Record<string, any[]>>()
  for (const item of parsedPages) {
    if (!item) continue
    visit(parseSc(item.body))
    const col = ownerCollection(item.path)
    if (!col) continue
    const seen = colSeen.get(col.pathPrefix) || {}
    Object.entries(item.meta).forEach(([k, v]) => pushSeen(seen, k, v))
    colSeen.set(col.pathPrefix, seen)
  }

  const updatedCollections = collections.map((c) => {
    const seen = colSeen.get(c.pathPrefix)
    if (!seen) return c
    return { ...c, fields: mergeNestedFields(c.fields, Object.entries(seen).map(([k, v]) => guessField(k, v))) }
  })

  const dataSchemas: Record<string, DataFileSchema> = { ...(schema.dataSchemas || {}) }
  const dataPaths = paths.filter((p) => p.startsWith(dataRoot + '/') && detectDataFormat(p)).slice(0, 200)
  await Promise.all(
    dataPaths.map(async (p) => {
      const format = detectDataFormat(p)!
      const src = await readSafe(p)
      if (src == null) return
      const parsed = parseDataFile(src, format)
      if (parsed.error) return
      const rel = p.slice(dataRoot.length + 1)
      const stem = rel.replace(/\.(ya?ml|toml|json)$/i, '')
      const key = p in dataSchemas ? p : rel in dataSchemas ? rel : stem in dataSchemas ? stem : p
      const existing = dataSchemas[key]
      let guessedFields: FieldSchema[] = []
      if (isPlainObject(parsed.value)) {
        const seen: Record<string, any[]> = {}
        Object.entries(parsed.value).forEach(([k, v]) => pushSeen(seen, k, v))
        guessedFields = Object.entries(seen).map(([k, v]) => guessField(k, v))
      } else if (Array.isArray(parsed.value)) {
        const itemObjs = parsed.value.filter(isPlainObject)
        if (itemObjs.length) guessedFields = inferFieldsFromObjects(itemObjs, 0)
      } else {
        return
      }
      dataSchemas[key] = {
        label: existing?.label || labelize(stem.split('/').pop() || stem),
        display: existing?.display || 'list',
        description: existing?.description || '',
        ...existing,
        fields: mergeNestedFields(existing?.fields, guessedFields),
      }
    }),
  )

  const templateSchemas: Record<string, TemplateSchema> = { ...(schema.templateSchemas || {}) }
  const siteTplRe = new RegExp(`^${escRe(layoutsRoot)}/(?!_?shortcodes/).+\\.html$`)
  const themeTplRe = /^themes\/[^/]+\/layouts\/(?!_?shortcodes\/).+\.html$/
  const templatePaths = paths.filter((p) => siteTplRe.test(p) || themeTplRe.test(p)).slice(0, 200)
  await Promise.all(
    templatePaths.map(async (path) => {
      const rawTpl = await readSafe(path)
      if (rawTpl == null) return
      const inferred = inferTemplateFields(rawTpl)
      const existing = templateSchemas[path]
      const cleanRel = path.replace(new RegExp(`^${escRe(layoutsRoot)}/`), '').replace(/^themes\/[^/]+\/layouts\//, '').replace(/\.html$/i, '')
      templateSchemas[path] = {
        label: existing?.label || cleanRel,
        display: existing?.display || 'list',
        description: existing?.description || '',
        ...existing,
        fields: mergeNestedFields(existing?.fields, inferred),
      }
    }),
  )

  const shortcodes: Record<string, ShortcodeSchema> = { ...schema.shortcodeSchemas }
  const siteScRe = new RegExp(`^${escRe(layoutsRoot)}/_?shortcodes/(.+)\\.html$`)
  const themeScRe = /^themes\/[^/]+\/layouts\/_?shortcodes\/(.+)\.html$/
  for (const path of paths.filter((p) => siteScRe.test(p) || themeScRe.test(p))) {
    const name = path.match(siteScRe)?.[1] || path.match(themeScRe)?.[1]
    if (!name) continue
    const template = await readSafe(path)
    if (template == null) continue
    usage[name] ||= {}
    for (const m of template.matchAll(/(?:\.Get\s+["']|\.Params\.)([\w-]+)/g)) usage[name][m[1]] ||= []
    const existing = shortcodes[name]
    shortcodes[name] = { ...existing, selfClosing: existing?.selfClosing ?? !/\.Inner\b/.test(template) }
  }
  for (const [name, seen] of Object.entries(usage)) {
    const guessed = Object.entries(seen).map(([k, v]) =>
      v.length ? guessField(k, v) : { key: k, label: labelize(k), type: 'string' as const, display: 'list' as const },
    )
    shortcodes[name] = { ...shortcodes[name], params: mergeArr(shortcodes[name]?.params, guessed, 'key') }
  }

  const widgets = mergeArr(
    schema.widgets,
    updatedCollections.filter((c) => c.visible !== false).map((c) => ({ title: c.label, collectionId: c.id })),
    'collectionId',
  )

  return { ...schema, collections: updatedCollections, dataSchemas, templateSchemas, shortcodeSchemas: shortcodes, widgets }
}

// ============================================================================
// Web Crypto Auth & Encrypted PAT Storage
// ============================================================================
const LEGACY_PAT_KEY = 'dw.pat.enc'
const LEGACY_ACCOUNT_KEY = 'dw.account'
const ACCOUNTS_KEY = 'dw.accounts'
const PBKDF2_ITERS = 310_000

interface EncryptedBlob { v: 1; ciphertext: string; iv: string; salt: string }
interface StoredAccount { v: 1; username: string; salt: string; hash: string; pat?: EncryptedBlob }

let memoryToken = ''
let memoryUser = ''
let memoryPass = ''

const toB64 = (buf: ArrayBuffer | Uint8Array): string => {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf)
  let s = ''
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i])
  return btoa(s)
}

const fromB64 = (b64: string): Uint8Array<ArrayBuffer> => {
  const bin = atob(b64)
  const buf = new ArrayBuffer(bin.length)
  const out = new Uint8Array(buf)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i]
  return diff === 0
}

const normalizeUserKey = (username: string) => username.trim().toLowerCase()

async function deriveHash(password: string, salt: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits'])
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: PBKDF2_ITERS, hash: 'SHA-256' }, base, 256))
}

async function deriveKey(passphrase: string, salt: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: PBKDF2_ITERS, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}

const isValidBlob = (v: unknown): v is EncryptedBlob =>
  !!v && typeof v === 'object' && (v as any).v === 1 && typeof (v as any).ciphertext === 'string' && typeof (v as any).iv === 'string' && typeof (v as any).salt === 'string'

const isValidAccount = (v: unknown): v is StoredAccount =>
  !!v && typeof v === 'object' && (v as any).v === 1 && typeof (v as any).username === 'string' && typeof (v as any).salt === 'string' && typeof (v as any).hash === 'string' && ((v as any).pat === undefined || isValidBlob((v as any).pat))

function readAccounts(): Record<string, StoredAccount> {
  try {
    const raw = localStorage.getItem(ACCOUNTS_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const out: Record<string, StoredAccount> = {}
        for (const [k, v] of Object.entries(parsed)) if (isValidAccount(v)) out[k] = v
        return out
      }
    }
    const legacyRaw = localStorage.getItem(LEGACY_ACCOUNT_KEY)
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw)
      if (isValidAccount(legacy)) {
        let pat: EncryptedBlob | undefined
        try {
          const patRaw = localStorage.getItem(LEGACY_PAT_KEY)
          if (patRaw) { const parsedPat = JSON.parse(patRaw); if (isValidBlob(parsedPat)) pat = parsedPat }
        } catch {}
        const migrated: Record<string, StoredAccount> = { [normalizeUserKey(legacy.username)]: { ...legacy, ...(pat ? { pat } : {}) } }
        localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(migrated))
        localStorage.removeItem(LEGACY_ACCOUNT_KEY)
        if (pat) localStorage.removeItem(LEGACY_PAT_KEY)
        return migrated
      }
    }
  } catch {}
  return {}
}

const writeAccounts = (map: Record<string, StoredAccount>) => localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(map))

function readActiveBlob(): EncryptedBlob | null {
  if (memoryUser) return readAccounts()[normalizeUserKey(memoryUser)]?.pat || null
  try {
    const raw = localStorage.getItem(LEGACY_PAT_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    return isValidBlob(parsed) ? parsed : null
  } catch { return null }
}

export const listAccounts = (): string[] => Object.values(readAccounts()).map((a) => a.username).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }))
export const hasAccount = () => listAccounts().length > 0
export const getStoredUsername = () => listAccounts()[0] || null
export const getSessionUser = () => memoryUser || null
export const getSessionPassword = () => memoryPass
export const getToken = () => memoryToken
export const hasStoredEncryptedToken = () => !!readActiveBlob()
export const setSessionToken = (token: string) => { memoryToken = token.trim() }
export const lockToken = () => { memoryToken = '' }

export async function createLocalAccount(username: string, password: string): Promise<string> {
  const cleanUser = username.trim()
  if (!cleanUser) throw new Error('Enter a username.')
  if (cleanUser.length > 64) throw new Error('Username must be 64 characters or fewer.')
  if (!password || password.length < 6) throw new Error('Password must be at least 6 characters.')
  const map = readAccounts()
  const key = normalizeUserKey(cleanUser)
  if (map[key]) throw new Error(`Account "${cleanUser}" already exists. Sign in instead.`)
  const salt = new Uint8Array(new ArrayBuffer(16))
  crypto.getRandomValues(salt)
  const hash = await deriveHash(password, salt)
  map[key] = { v: 1, username: cleanUser, salt: toB64(salt), hash: toB64(hash) }
  writeAccounts(map)
  memoryUser = cleanUser; memoryPass = password; memoryToken = ''
  return cleanUser
}

export async function verifyLocalAccount(username: string, password: string): Promise<{ username: string; unlockedGitHub: boolean }> {
  const cleanUser = username.trim()
  if (!cleanUser || !password) throw new Error('Enter your username and password.')
  const stored = readAccounts()[normalizeUserKey(cleanUser)]
  if (!stored) throw new Error('Incorrect username or password.')
  if (!timingSafeEqual(await deriveHash(password, fromB64(stored.salt)), fromB64(stored.hash))) throw new Error('Incorrect username or password.')
  memoryUser = stored.username; memoryPass = password; memoryToken = ''
  let unlockedGitHub = false
  if (stored.pat) {
    try { await unlockToken(password); unlockedGitHub = true } catch {}
  }
  return { username: stored.username, unlockedGitHub }
}

export async function deleteCurrentAccount(password: string): Promise<string> {
  if (!memoryUser) throw new Error('No active account session.')
  if (!password) throw new Error('Enter your password to confirm account deletion.')
  const map = readAccounts()
  const key = normalizeUserKey(memoryUser)
  const stored = map[key]
  if (!stored) throw new Error('Account not found.')
  if (!timingSafeEqual(await deriveHash(password, fromB64(stored.salt)), fromB64(stored.hash))) throw new Error('Incorrect password.')
  delete map[key]
  writeAccounts(map)
  memoryUser = ''; memoryPass = ''; memoryToken = ''
  return stored.username
}

export function lockUserSession() { memoryUser = ''; memoryPass = ''; lockToken() }

export async function rememberEncryptedToken(token: string, passphrase: string): Promise<void> {
  const clean = token.trim()
  if (!clean) throw new Error('Enter a personal access token.')
  if (!passphrase || passphrase.length < 6) throw new Error('Passphrase must be at least 6 characters.')
  const salt = new Uint8Array(new ArrayBuffer(16)); crypto.getRandomValues(salt)
  const iv = new Uint8Array(new ArrayBuffer(12)); crypto.getRandomValues(iv)
  const key = await deriveKey(passphrase, salt)
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(clean))
  const payload: EncryptedBlob = { v: 1, ciphertext: toB64(ciphertext), iv: toB64(iv), salt: toB64(salt) }
  if (memoryUser) {
    const map = readAccounts()
    const acctKey = normalizeUserKey(memoryUser)
    if (map[acctKey]) { map[acctKey].pat = payload; writeAccounts(map) }
    else localStorage.setItem(LEGACY_PAT_KEY, JSON.stringify(payload))
  } else {
    localStorage.setItem(LEGACY_PAT_KEY, JSON.stringify(payload))
  }
  setSessionToken(clean)
}

export async function unlockToken(passphrase: string): Promise<string> {
  const parsed = readActiveBlob()
  if (!parsed) throw new Error('No saved encrypted token found.')
  try {
    const key = await deriveKey(passphrase, fromB64(parsed.salt))
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(parsed.iv) }, key, fromB64(parsed.ciphertext))
    const token = new TextDecoder().decode(plain)
    if (!token) throw new Error('empty')
    setSessionToken(token)
    return token
  } catch { throw new Error('Incorrect passphrase.') }
}

export function clearToken() {
  lockToken()
  if (memoryUser) {
    const map = readAccounts()
    const acctKey = normalizeUserKey(memoryUser)
    if (map[acctKey]?.pat) { delete map[acctKey].pat; writeAccounts(map) }
    return
  }
  try { localStorage.removeItem(LEGACY_PAT_KEY) } catch {}
}

// ============================================================================
// IndexedDB Handle Persistence
// ============================================================================
const IDB_NAME = 'driftwood-handles'
const IDB_STORE = 'handles'

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1)
    req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(IDB_STORE)) req.result.createObjectStore(IDB_STORE) }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

export async function saveHandle(id: string, handle: FileSystemDirectoryHandle): Promise<void> {
  try {
    const db = await openDb()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite')
      tx.objectStore(IDB_STORE).put(handle, id)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
  } catch {}
}

export async function loadHandle(id: string): Promise<FileSystemDirectoryHandle | null> {
  try {
    const db = await openDb()
    return await new Promise((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readonly')
      const req = tx.objectStore(IDB_STORE).get(id)
      req.onsuccess = () => resolve((req.result as FileSystemDirectoryHandle) || null)
      req.onerror = () => resolve(null)
    })
  } catch { return null }
}

export async function deleteHandle(id: string): Promise<void> {
  try {
    const db = await openDb()
    await new Promise<void>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readwrite')
      tx.objectStore(IDB_STORE).delete(id)
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
    })
  } catch {}
}

// ============================================================================
// GitHub REST API Adapter
// ============================================================================
const blobCache = new Map<string, string>()
let ghActive = 0
const ghWaiting: (() => void)[] = []

async function ghQueued<T>(task: () => Promise<T>): Promise<T> {
  while (ghActive >= 8) await new Promise<void>((next) => ghWaiting.push(next))
  ghActive++
  try { return await task() } finally { ghActive--; ghWaiting.shift()?.() }
}

const encodeRefPath = (ref: string) => ref.split('/').map(encodeURIComponent).join('/')

async function ghFetch<T = any>(url: string, body?: unknown, method = body ? 'POST' : 'GET'): Promise<{ data: T; link: string | null }> {
  const token = getToken()
  if (!token) throw new Error('GitHub token is locked or missing. Unlock to continue.')
  const res = await fetch(url, {
    method,
    cache: 'no-store',
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json' },
    body: body ? JSON.stringify(body) : undefined,
  })
  if (!res.ok) {
    let msg = res.statusText || 'Request failed'
    try { const json = await res.json(); if (json?.message) msg = String(json.message) } catch {}
    throw new Error(`GitHub ${res.status}: ${msg.replace(token, '[redacted]')}`)
  }
  return { data: (await res.json()) as T, link: res.headers.get('link') }
}

function parseNextLink(link: string | null): string | null {
  const next = link?.match(/<([^>]+)>;\s*rel="next"/)?.[1] || null
  return next && !next.startsWith('https://api.github.com/') ? null : next
}

export async function listAccessibleRepos(maxPages = 5): Promise<GitHubRepoInfo[]> {
  const seen = new Set<number>()
  const out: GitHubRepoInfo[] = []
  let url: string | null = 'https://api.github.com/user/repos?per_page=100&sort=updated&affiliation=owner,collaborator,organization_member'
  for (let page = 0; page < maxPages && url; page++) {
    const { data, link } = await ghFetch<any[]>(url)
    for (const r of data) {
      if (!r || typeof r.id !== 'number' || !r.full_name || seen.has(r.id)) continue
      seen.add(r.id)
      out.push({
        id: r.id,
        full_name: r.full_name,
        name: r.name || r.full_name.split('/')[1] || r.full_name,
        owner: r.owner?.login || r.full_name.split('/')[0] || '',
        private: !!r.private,
        default_branch: r.default_branch || 'main',
        description: r.description ?? null,
        homepage: r.homepage ?? null,
        updated_at: r.updated_at ?? null,
        permissions: r.permissions ? { admin: !!r.permissions.admin, push: !!r.permissions.push, pull: !!r.permissions.pull } : undefined,
      })
    }
    url = parseNextLink(link)
  }
  return out
}

export function createGitHubAdapter(repo: string, initialBranch?: string): RepoAdapter {
  let currentBranch = initialBranch || ''
  async function api<T = any>(path: string, body?: unknown, method = body ? 'POST' : 'GET'): Promise<T> {
    return (await ghFetch<T>(`https://api.github.com/repos/${repo}${path}`, body, method)).data
  }
  return {
    mode: 'github',
    async readFile(_path: string, sha?: string) {
      if (!sha) return ''
      const cacheKey = `${repo}:${sha}`
      if (blobCache.has(cacheKey)) return blobCache.get(cacheKey)!
      const { content } = await ghQueued(() => api<{ content: string }>('/git/blobs/' + encodeURIComponent(sha)))
      const text = new TextDecoder().decode(Uint8Array.from(atob((content || '').replace(/\n/g, '')), (c) => c.charCodeAt(0)))
      blobCache.set(cacheKey, text)
      return text
    },
    async writeFile() { throw new Error('Use commit() to write changes to GitHub.') },
    async deleteFile() { throw new Error('Use commit() to delete files on GitHub.') },
    async history(branch: string) {
      try {
        const commits = await api<any[]>(`/commits?per_page=20&sha=${encodeURIComponent(branch)}`)
        return commits.map((c) => ({ sha: c.sha, message: c.commit?.message || '', author: c.commit?.author?.name, date: c.commit?.author?.date }))
      } catch (e: any) {
        if (/GitHub 409/i.test(e?.message || '')) return []
        throw e
      }
    },
    async listTree(branch?: string, at?: string) {
      const branches: BranchInfo[] = (await api<any[]>('/branches?per_page=100')).map((b) => ({ name: b.name, sha: b.commit?.sha }))
      if (!branches.length) throw new Error('This repository is empty (no commits yet). Push an initial commit on GitHub before opening it.')
      if (!branch || !branches.some((b) => b.name === branch)) {
        const info = await api<{ default_branch: string }>('')
        branch = branches.some((b) => b.name === info.default_branch) ? info.default_branch : branches[0].name
      }
      currentBranch = branch
      const refTarget = at || branch
      let treeRes: { tree: { path: string; type: string; sha: string; size?: number }[] }
      let commits: CommitInfo[]
      try {
        ;[commits, treeRes] = await Promise.all([
          this.history(branch),
          api(`/git/trees/${encodeRefPath(refTarget)}?recursive=1`),
        ])
      } catch (e: any) {
        if (/GitHub 409/i.test(e?.message || '')) throw new Error('This repository is empty (no commits yet). Push an initial commit on GitHub before opening it.')
        throw e
      }
      const files: Record<string, string> = {}
      const sizes: Record<string, number> = {}
      for (const f of treeRes.tree) {
        if (f.type === 'blob') { files[f.path] = f.sha; if (typeof f.size === 'number') sizes[f.path] = f.size }
      }
      return { branch, branches, commits, files, sizes, readonly: !!at }
    },
    async commit(drafts, staged, message) {
      if (!currentBranch) throw new Error('No active branch selected.')
      const refPath = encodeRefPath(currentBranch)
      const { object } = await api<{ object: { sha: string } }>(`/git/ref/heads/${refPath}`)
      const parent = await api<{ tree: { sha: string } }>(`/git/commits/${object.sha}`)
      const treeEntries: any[] = []
      for (const path of staged) {
        const entry = drafts[path]
        if (!entry || !isSafePath(path)) continue
        if (entry.kind === 'delete') treeEntries.push({ path, mode: '100644', type: 'blob', sha: null })
        else if (entry.base64) {
          const blobRes = await api<{ sha: string }>('/git/blobs', { content: entry.content || '', encoding: 'base64' })
          treeEntries.push({ path, mode: '100644', type: 'blob', sha: blobRes.sha })
        } else {
          treeEntries.push({ path, mode: '100644', type: 'blob', content: entry.content ?? '' })
          if (entry.kind === 'move' && entry.fromPath && isSafePath(entry.fromPath) && entry.fromPath !== path) {
            treeEntries.push({ path: entry.fromPath, mode: '100644', type: 'blob', sha: null })
          }
        }
      }
      if (!treeEntries.length) throw new Error('No staged changes to commit.')
      const tree = await api<{ sha: string }>('/git/trees', { base_tree: parent.tree.sha, tree: treeEntries })
      const next = await api<{ sha: string }>('/git/commits', { message: message.trim() || `Update ${staged.length} file(s)`, tree: tree.sha, parents: [object.sha] })
      await api(`/git/refs/heads/${refPath}`, { sha: next.sha }, 'PATCH')
      return next.sha
    },
  }
}

// ============================================================================
// Local Folder & isomorphic-git Adapter
// ============================================================================
const IGNORED = new Set(['.git', 'node_modules', 'public', 'resources', '.DS_Store'])
const handleCache = new Map<string, FileSystemDirectoryHandle>()
const snapshotCache = new Map<string, Map<string, string>>()
const snapshotMeta = new Map<string, { sizes: Record<string, number> }>()

async function hashText(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

function normParts(path: string): string[] {
  const clean = path.replace(/^\/+/, '').replace(/\/+$/, '')
  if (!clean) return []
  const parts = clean.split('/').filter(Boolean)
  if (parts.some((p) => p === '..' || p.includes('\0') || p.includes('\\'))) throw new Error('Invalid local path.')
  return parts
}

async function getDirHandle(root: FileSystemDirectoryHandle, parts: string[], create = false): Promise<FileSystemDirectoryHandle> {
  let dir = root
  for (const seg of parts) dir = await dir.getDirectoryHandle(seg, { create })
  return dir
}

function makeFs(root: FileSystemDirectoryHandle) {
  const enoent = (p: string) => Object.assign(new Error(`ENOENT: ${p}`), { code: 'ENOENT' })
  const eexist = (p: string) => Object.assign(new Error(`EEXIST: ${p}`), { code: 'EEXIST' })
  const resolveFile = async (p: string, create = false) => {
    const parts = normParts(p)
    const name = parts.pop()
    if (!name) throw enoent(p)
    return (await getDirHandle(root, parts, create)).getFileHandle(name, { create })
  }
  return {
    promises: {
      async readFile(p: string, opts?: any) {
        try {
          const file = await (await resolveFile(p, false)).getFile()
          return opts === 'utf8' || opts?.encoding === 'utf8' ? await file.text() : new Uint8Array(await file.arrayBuffer())
        } catch (e: any) { if (e?.name === 'NotFoundError' || e?.name === 'TypeMismatchError') throw enoent(p); throw e }
      },
      async writeFile(p: string, data: any) {
        const w = await (await resolveFile(p, true)).createWritable()
        await w.write(typeof data === 'string' ? data : data instanceof Uint8Array ? data : new Uint8Array(data))
        await w.close()
      },
      async unlink(p: string) {
        try {
          const parts = normParts(p); const name = parts.pop(); if (!name) throw enoent(p)
          await (await getDirHandle(root, parts, false)).removeEntry(name)
        } catch (e: any) { if (e?.name === 'NotFoundError') throw enoent(p); throw e }
      },
      async readdir(p: string) {
        try {
          const dir = await getDirHandle(root, normParts(p), false)
          const out: string[] = []
          for await (const [name] of (dir as any).entries()) out.push(name)
          return out
        } catch (e: any) { if (e?.name === 'NotFoundError' || e?.name === 'TypeMismatchError') throw enoent(p); throw e }
      },
      async mkdir(p: string) {
        const parts = normParts(p); if (!parts.length) return
        try { await getDirHandle(root, parts, true) } catch (e: any) { if (e?.name === 'InvalidModificationError') throw eexist(p); throw e }
      },
      async rmdir(p: string) {
        try {
          const parts = normParts(p); const name = parts.pop(); if (!name) return
          await (await getDirHandle(root, parts, false)).removeEntry(name, { recursive: true })
        } catch (e: any) { if (e?.name === 'NotFoundError') throw enoent(p); throw e }
      },
      async stat(p: string) {
        const parts = normParts(p)
        if (!parts.length) return { isFile: () => false, isDirectory: () => true, isSymbolicLink: () => false, size: 0, mtimeMs: Date.now(), ctimeMs: Date.now(), mode: 0o40755, type: 'dir' }
        const name = parts.pop()!
        let parent: FileSystemDirectoryHandle
        try { parent = await getDirHandle(root, parts, false) } catch { throw enoent(p) }
        try {
          const file = await (await parent.getFileHandle(name, { create: false })).getFile()
          return { isFile: () => true, isDirectory: () => false, isSymbolicLink: () => false, size: file.size, mtimeMs: file.lastModified, ctimeMs: file.lastModified, mode: 0o100644, type: 'file' }
        } catch {
          try {
            await parent.getDirectoryHandle(name, { create: false })
            return { isFile: () => false, isDirectory: () => true, isSymbolicLink: () => false, size: 0, mtimeMs: Date.now(), ctimeMs: Date.now(), mode: 0o40755, type: 'dir' }
          } catch { throw enoent(p) }
        }
      },
      async lstat(p: string) { return this.stat(p) },
      async readlink(p: string) { throw enoent(p) },
      async symlink() { throw new Error('Symlinks are not supported in browser local mode.') },
    },
  }
}

async function loadGit() {
  const { Buffer } = await import('buffer')
  if (!(globalThis as any).Buffer) (globalThis as any).Buffer = Buffer
  const git = await import('isomorphic-git')
  return git.default || git
}

async function hasGitDir(root: FileSystemDirectoryHandle): Promise<boolean> {
  try { await root.getDirectoryHandle('.git', { create: false }); return true } catch { return false }
}

async function walkFolder(dir: FileSystemDirectoryHandle, prefix: string, files: Record<string, string>, sizes: Record<string, number>) {
  for await (const [name, entry] of (dir as any).entries()) {
    if (IGNORED.has(name)) continue
    const path = prefix ? `${prefix}/${name}` : name
    if (entry.kind === 'directory') await walkFolder(entry, path, files, sizes)
    else if (entry.kind === 'file') {
      const f: File = await entry.getFile()
      sizes[path] = f.size
      if (f.size < 250_000 && /\.(md|ya?ml|toml|json|html|css|js|ts|txt|xml|svg)$/i.test(name)) files[path] = await hashText(await f.text())
      else files[path] = `${f.size}:${f.lastModified}`
    }
  }
}

function b64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64)
  const buf = new ArrayBuffer(bin.length)
  const out = new Uint8Array(buf)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

function isTopFrame(): boolean {
  try { return window.self === window.top } catch { return false }
}

export const canPickDirectory = () => isTopFrame() && typeof (window as any).showDirectoryPicker === 'function'

export async function pickLocalFolder(): Promise<{ id: string; name: string; hasGit: boolean; readonly: boolean } | null> {
  if (canPickDirectory()) {
    try {
      const handle: FileSystemDirectoryHandle = await (window as any).showDirectoryPicker({ mode: 'readwrite' })
      const id = `local:${handle.name}`
      handleCache.set(id, handle)
      await saveHandle(id, handle)
      return { id, name: handle.name, hasGit: await hasGitDir(handle), readonly: false }
    } catch (e: any) {
      if (e?.name === 'AbortError') return null
      return pickSnapshotFallback()
    }
  }
  return pickSnapshotFallback()
}

function pickSnapshotFallback(): Promise<{ id: string; name: string; hasGit: boolean; readonly: boolean } | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'; (input as any).webkitdirectory = true; input.multiple = true
    input.style.cssText = 'position:fixed;left:-9999px;opacity:0;pointer-events:none'
    let settled = false
    const done = (res: { id: string; name: string; hasGit: boolean; readonly: boolean } | null) => {
      if (settled) return; settled = true; input.remove(); resolve(res)
    }
    input.addEventListener('cancel', () => done(null), { once: true })
    input.addEventListener('change', async () => {
      const list = Array.from(input.files || [])
      if (!list.length) return done(null)
      const rootName = (list[0].webkitRelativePath || list[0].name).split('/')[0] || 'local-site'
      const id = `local:${rootName}`
      const map = new Map<string, string>()
      const sizes: Record<string, number> = {}
      let hasGit = false
      const textFiles: { rel: string; file: File }[] = []
      for (const file of list) {
        const rel = file.webkitRelativePath.split('/').slice(1).join('/')
        if (rel === '.git' || rel.startsWith('.git/')) hasGit = true
        if (!rel || rel.split('/').some((seg) => IGNORED.has(seg))) continue
        sizes[rel] = file.size
        if (file.size < 500_000 && /\.(md|ya?ml|toml|json|html|css|js|ts|txt|xml|svg)$/i.test(file.name)) textFiles.push({ rel, file })
      }
      for (let i = 0; i < textFiles.length; i += 16) {
        await Promise.all(textFiles.slice(i, i + 16).map(async ({ rel, file }) => { try { map.set(rel, await file.text()) } catch {} }))
      }
      snapshotCache.set(id, map); snapshotMeta.set(id, { sizes })
      done({ id, name: rootName, hasGit, readonly: true })
    }, { once: true })
    document.body.appendChild(input)
    input.click()
  })
}

export async function reconnectLocalFolder(id: string): Promise<FileSystemDirectoryHandle | null> {
  if (handleCache.has(id)) return handleCache.get(id)!
  const stored = await loadHandle(id)
  if (!stored) return null
  try {
    if ((await (stored as any).queryPermission?.({ mode: 'readwrite' })) === 'granted') { handleCache.set(id, stored); return stored }
    if ((await (stored as any).requestPermission?.({ mode: 'readwrite' })) === 'granted') { handleCache.set(id, stored); return stored }
  } catch {}
  return null
}

export async function initLocalGit(id: string, initialCommit = true): Promise<void> {
  const handle = handleCache.get(id) || (await reconnectLocalFolder(id))
  if (!handle) throw new Error('Reopen the local folder to initialize Git.')
  const git = await loadGit()
  const fs = makeFs(handle)
  await git.init({ fs, dir: '/', defaultBranch: 'main' })
  if (initialCommit) {
    const files: Record<string, string> = {}
    const sizes: Record<string, number> = {}
    await walkFolder(handle, '', files, sizes)
    for (const p of Object.keys(files)) { try { await git.add({ fs, dir: '/', filepath: p }) } catch {} }
    await git.commit({ fs, dir: '/', message: 'Initial commit', author: { name: 'Driftwood User', email: 'local@driftwood.cms' } })
  }
}

export function createLocalAdapter(id: string): RepoAdapter {
  const getHandle = () => handleCache.get(id) || null
  return {
    mode: 'local',
    async readFile(path: string) {
      if (!isSafePath(path)) throw new Error('Invalid file path.')
      const handle = getHandle()
      if (!handle) return snapshotCache.get(id)?.get(path) ?? ''
      return (await makeFs(handle).promises.readFile(path, 'utf8')) as string
    },
    async writeFile(path: string, content: string, base64 = false) {
      if (!isSafePath(path)) throw new Error('Invalid file path.')
      const handle = getHandle()
      if (!handle) throw new Error('Read-only local snapshot. Reopen folder with direct write access.')
      await makeFs(handle).promises.writeFile(path, base64 ? b64ToBytes(content) : content)
    },
    async deleteFile(path: string) {
      if (!isSafePath(path)) throw new Error('Invalid file path.')
      const handle = getHandle()
      if (!handle) throw new Error('Read-only local snapshot.')
      await makeFs(handle).promises.unlink(path)
    },
    async history(branch: string) {
      const handle = getHandle()
      if (!handle || !(await hasGitDir(handle))) return []
      try {
        const git = await loadGit()
        const logs = await git.log({ fs: makeFs(handle), dir: '/', ref: branch || 'HEAD', depth: 20 })
        return logs.map((c: any) => ({
          sha: c.oid,
          message: c.commit.message || '',
          author: c.commit.author?.name,
          date: c.commit.author?.timestamp ? new Date(c.commit.author.timestamp * 1000).toISOString() : undefined,
        }))
      } catch { return [] }
    },
    async listTree(branch?: string, at?: string) {
      const handle = getHandle()
      if (!handle) {
        const snap = snapshotCache.get(id)
        if (!snap) throw new Error('Folder access expired. Click Reconnect to reopen your folder.')
        const files: Record<string, string> = {}
        for (const [p, text] of snap.entries()) files[p] = await hashText(text)
        return { branch: 'local', branches: [{ name: 'local' }], commits: [], files, sizes: snapshotMeta.get(id)?.sizes || {}, hasGit: false, readonly: true }
      }
      const gitPresent = await hasGitDir(handle)
      let branches: BranchInfo[] = [{ name: 'main' }]
      let activeBranch = branch || 'main'
      let commits: CommitInfo[] = []
      if (gitPresent) {
        try {
          const git = await loadGit()
          const fs = makeFs(handle)
          const list = await git.listBranches({ fs, dir: '/' })
          if (list.length) branches = list.map((name: string) => ({ name }))
          const head = await git.currentBranch({ fs, dir: '/', fullname: false })
          if (branch && list.includes(branch) && branch !== head && !at) {
            await git.checkout({ fs, dir: '/', ref: branch }); activeBranch = branch
          } else activeBranch = head || branches[0]?.name || 'main'
          commits = await this.history(at || activeBranch)
        } catch {}
      }
      const files: Record<string, string> = {}
      const sizes: Record<string, number> = {}
      await walkFolder(handle, '', files, sizes)
      return { branch: activeBranch, branches, commits, files, sizes, hasGit: gitPresent, readonly: !!at }
    },
    async commit(drafts, staged, message) {
      const handle = getHandle()
      if (!handle) {
        for (const path of staged) {
          const e = drafts[path]; if (!e || e.kind === 'delete') continue
          const blob = new Blob([e.base64 ? b64ToBytes(e.content || '') : e.content ?? ''], { type: 'application/octet-stream' })
          const url = URL.createObjectURL(blob)
          const a = document.createElement('a'); a.href = url; a.download = path.split('/').pop() || 'file'; a.click()
          URL.revokeObjectURL(url)
        }
        return 'download'
      }
      const fs = makeFs(handle)
      const git = (await hasGitDir(handle)) ? await loadGit() : null
      for (const path of staged) {
        const entry = drafts[path]; if (!entry || !isSafePath(path)) continue
        if (entry.kind === 'delete') {
          try { await fs.promises.unlink(path) } catch {}
          if (git) { try { await git.remove({ fs, dir: '/', filepath: path }) } catch {} }
        } else {
          await fs.promises.writeFile(path, entry.base64 ? b64ToBytes(entry.content || '') : entry.content ?? '')
          if (git) await git.add({ fs, dir: '/', filepath: path })
          if (entry.kind === 'move' && entry.fromPath && isSafePath(entry.fromPath) && entry.fromPath !== path) {
            try { await fs.promises.unlink(entry.fromPath) } catch {}
            if (git) { try { await git.remove({ fs, dir: '/', filepath: entry.fromPath }) } catch {} }
          }
        }
      }
      if (git) {
        return await git.commit({ fs, dir: '/', message: message.trim() || `Update ${staged.length} file(s)`, author: { name: 'Driftwood User', email: 'local@driftwood.cms' } })
      }
      return 'local'
    },
  }
}
