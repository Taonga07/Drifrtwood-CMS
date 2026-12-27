import { isLayout } from './schema'
// GitHub access, local drafts with base SHA tracking, and CMS config defaults
import yaml from 'js-yaml'
import * as toml from 'smol-toml'
import { isLocalSite, loadLocalRepo, readLocalBlob, writeLocalFiles } from './local'
import type {
  CmsConfig,
  DataFileSchema,
  DraftBucket,
  FrontmatterFormat,
  GitHubBranch,
  GitHubCommit,
  RepoState,
  TemplateSchema,
} from './types'

export const SCHEMA_PATH = '.driftwood/schemas.json'

const blobCache = new Map<string, string>()

export function get<T>(k: string, d: T): T {
  try {
    const raw = localStorage.getItem('dw.' + k)
    return raw == null ? d : (JSON.parse(raw) as T)
  } catch {
    return d
  }
}
export const set = (k: string, v: unknown) => localStorage.setItem('dw.' + k, JSON.stringify(v))

export function loadBucket(key: string): DraftBucket {
  const raw = get<Record<string, string> | DraftBucket>(`drafts.${key}`, {})
  if (
    raw &&
    typeof raw === 'object' &&
    'drafts' in raw &&
    typeof raw.drafts === 'object' &&
    raw.drafts !== null
  ) {
    const drafts = raw.drafts as Record<string, string>
    const staged = Array.isArray(raw.staged) ? raw.staged.filter((p) => p in drafts) : []
    return { drafts, baseShas: (raw.baseShas as Record<string, string | null>) || {}, staged }
  }
  const drafts = (raw as Record<string, string>) || {}
  return { drafts, baseShas: {}, staged: [] }
}

export function saveBucket(key: string, bucket: DraftBucket): DraftBucket {
  const clean: DraftBucket = {
    drafts: bucket.drafts,
    baseShas: Object.fromEntries(Object.entries(bucket.baseShas).filter(([p]) => p in bucket.drafts)),
    staged: bucket.staged.filter((p) => p in bucket.drafts),
  }
  set(`drafts.${key}`, clean)
  return clean
}

async function api<T = any>(
  site: string,
  path: string,
  body?: unknown,
  method = body ? 'POST' : 'GET',
): Promise<T> {
  const res = await fetch(`https://api.github.com/repos/${site}${path}`, {
    method,
    cache: 'no-store',
    headers: { Authorization: 'Bearer ' + get<string>('token', '') },
    body: body ? JSON.stringify(body) : undefined,
  })
  if (!res.ok) {
    let msg = res.statusText
    try {
      msg = (await res.json()).message || msg
    } catch {}
    throw Error(`GitHub ${res.status}: ${msg}`)
  }
  return res.json()
}

let active = 0
const waiting: (() => void)[] = []
// GitHub rate-limits bursts, and some screens ask for hundreds of files
async function queued<T>(task: () => Promise<T>) {
  while (active >= 8) await new Promise<void>((next) => waiting.push(next))
  active++
  try {
    return await task()
  } finally {
    active--
    waiting.shift()?.()
  }
}

export async function blob(site: string, sha: string): Promise<string> {
  if (isLocalSite(site)) return readLocalBlob(site, sha)
  const cacheKey = `${site}:${sha}`
  if (blobCache.has(cacheKey)) return blobCache.get(cacheKey)!
  const { content } = await queued(() => api<{ content: string }>(site, '/git/blobs/' + sha))
  const text = new TextDecoder().decode(
    Uint8Array.from(atob(content.replace(/\n/g, '')), (c) => c.charCodeAt(0)),
  )
  blobCache.set(cacheKey, text)
  return text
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
  const dashboardWidgets = input.dashboardWidgets?.length
    ? input.dashboardWidgets
    : collections.filter((c) => c.visible !== false).map((c) => ({ title: c.label, collectionId: c.id }))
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
      token: input.theme?.token || {},
      darkToken: input.theme?.darkToken || {},
      components: input.theme?.components || {},
    },
    collections,
    dataSchemas: input.dataSchemas || {},
    templateSchemas: input.templateSchemas || [],
    shortcodeSchemas: input.shortcodeSchemas || {},
    dashboardWidgets,
  }
}

export async function load(site: string, branch?: string, at?: string): Promise<RepoState> {
  if (isLocalSite(site)) {
    return loadLocalRepo(site, (raw) => {
      try {
        return withDefaults(raw ? JSON.parse(raw) : {})
      } catch {
        return withDefaults({})
      }
    })
  }
  const branches = await api<GitHubBranch[]>(site, '/branches?per_page=100')
  if (!branch || !branches.some((b) => b.name === branch)) {
    const info = await api<{ default_branch: string }>(site, '')
    branch = info.default_branch
  }
  const [commits, { tree }] = await Promise.all([
    api<GitHubCommit[]>(site, '/commits?per_page=20&sha=' + encodeURIComponent(branch)),
    api<{ tree: { path: string; type: string; sha: string; size?: number }[] }>(
      site,
      `/git/trees/${encodeURIComponent(at || branch)}?recursive=1`,
    ),
  ])
  const files: Record<string, string> = {}
  const sizes: Record<string, number> = {}
  for (const f of tree) {
    if (f.type === 'blob') {
      files[f.path] = f.sha
      if (typeof f.size === 'number') sizes[f.path] = f.size
    }
  }
  const fileSha = files[SCHEMA_PATH]
  let schema: Partial<CmsConfig> = {}
  if (fileSha) {
    try {
      schema = JSON.parse(await blob(site, fileSha))
    } catch {}
  }
  const layouts = Object.fromEntries(
    await Promise.all(
      Object.keys(files)
        .filter(isLayout)
        .map(async (p) => [p, await blob(site, files[p])]),
    ),
  )
  return { site, branch, at, branches, commits, files, sizes, layouts, schema: withDefaults(schema) }
}

export async function commit(
  repo: Pick<RepoState, 'site' | 'branch'>,
  drafts: Record<string, string>,
  paths: string[],
  message: string,
): Promise<string> {
  if (isLocalSite(repo.site)) {
    await writeLocalFiles(repo.site, drafts, paths)
    return 'local'
  }
  const { object } = await api<{ object: { sha: string } }>(
    repo.site,
    '/git/ref/heads/' + encodeURIComponent(repo.branch),
  )
  const parent = await api<{ tree: { sha: string } }>(repo.site, '/git/commits/' + object.sha)
  const tree = await api<{ sha: string }>(repo.site, '/git/trees', {
    base_tree: parent.tree.sha,
    tree: paths.map((path) => ({ path, mode: '100644', type: 'blob', content: drafts[path] })),
  })
  const next = await api<{ sha: string }>(repo.site, '/git/commits', {
    message,
    tree: tree.sha,
    parents: [object.sha],
  })
  await api(repo.site, '/git/refs/heads/' + encodeURIComponent(repo.branch), { sha: next.sha }, 'PATCH')
  return next.sha
}

export function splitFrontmatter(
  source: string,
  fallback: FrontmatterFormat = 'yaml',
): {
  format: FrontmatterFormat
  meta: Record<string, any>
  body: string
} {
  const yamlMatch = source.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/)
  if (yamlMatch) {
    let meta: Record<string, any> = {}
    try {
      meta = (yaml.load(yamlMatch[1], { schema: yaml.JSON_SCHEMA }) as Record<string, any>) || {}
    } catch {}
    return { format: 'yaml', meta, body: source.slice(yamlMatch[0].length).trim() }
  }
  const tomlMatch = source.match(/^\+\+\+\r?\n([\s\S]*?)\r?\n\+\+\+\r?\n?/)
  if (tomlMatch) {
    let meta: Record<string, any> = {}
    try {
      meta = (toml.parse(tomlMatch[1]) as Record<string, any>) || {}
    } catch {}
    return { format: 'toml', meta, body: source.slice(tomlMatch[0].length).trim() }
  }
  if (source.trimStart().startsWith('{')) {
    try {
      const m = source.match(/^\s*(\{[\s\S]*?\n\})\r?\n?/)
      if (m) return { format: 'json', meta: JSON.parse(m[1]), body: source.slice(m[0].length).trim() }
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
  if (format === 'toml') {
    const raw = toml.stringify(cleanMeta).trim()
    return `+++\n${raw}\n+++\n\n${body.trim()}\n`
  }
  if (format === 'json') {
    return `${JSON.stringify(cleanMeta, null, 2)}\n\n${body.trim()}\n`
  }
  const raw = yaml.dump(cleanMeta, { lineWidth: -1 }).trim()
  return `---\n${raw}\n---\n\n${body.trim()}\n`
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
  if (!source.trim()) return { value: format === 'toml' ? {} : {}, error: null }
  try {
    if (format === 'json') return { value: JSON.parse(source), error: null }
    if (format === 'toml') return { value: toml.parse(source), error: null }
    const parsed = yaml.load(source, { schema: yaml.JSON_SCHEMA })
    return { value: parsed === undefined ? {} : parsed, error: null }
  } catch (e: any) {
    return { value: null, error: e.message || 'Invalid syntax' }
  }
}

export function stringifyDataFile(value: any, format: FrontmatterFormat): string {
  if (format === 'json') return JSON.stringify(value ?? {}, null, 2) + '\n'
  if (format === 'toml')
    return (
      toml
        .stringify(value && typeof value === 'object' && !Array.isArray(value) ? value : { items: value })
        .trim() + '\n'
    )
  return yaml.dump(value ?? {}, { lineWidth: -1 }).trim() + '\n'
}

export const HUGO_CONFIG_CANDIDATES = [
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

export function findHugoConfigs(paths: string[]): string[] {
  const set = new Set(paths)
  return HUGO_CONFIG_CANDIDATES.filter((p) => set.has(p))
}

function matchesPattern(path: string, rawPattern: string): boolean {
  const pattern = rawPattern.trim()
  if (!pattern) return false
  if (pattern.startsWith('/') && pattern.lastIndexOf('/') > 0) {
    const last = pattern.lastIndexOf('/')
    try {
      return new RegExp(pattern.slice(1, last), pattern.slice(last + 1)).test(path)
    } catch {
      return false
    }
  }
  if (path === pattern) return true
  if (pattern.includes('*')) {
    const re = new RegExp('^' + pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$')
    return re.test(path)
  }
  if (/[\^$()[\]|+?]/.test(pattern)) {
    try {
      return new RegExp(pattern).test(path)
    } catch {
      return false
    }
  }
  return path.startsWith(pattern.replace(/\/+$/, '') + '/') || path.endsWith('/' + pattern)
}

export function matchDataSchema(
  path: string,
  schema: CmsConfig,
): { key: string; schema: DataFileSchema } | null {
  const entries = Object.entries(schema.dataSchemas || {})
  if (!entries.length) return null
  const prefix = (schema.dataPath || 'data').replace(/\/+$/, '') + '/'
  const rel = path.startsWith(prefix) ? path.slice(prefix.length) : path
  const stem = rel.replace(/\.(ya?ml|toml|json)$/i, '')
  const exact = entries.find(([k]) => k === path || k === rel || k === stem)
  if (exact) return { key: exact[0], schema: exact[1] }
  const matched = entries.find(([k]) => matchesPattern(path, k) || matchesPattern(rel, k))
  return matched ? { key: matched[0], schema: matched[1] } : null
}

export function matchTemplateSchema(path: string, schema: CmsConfig): TemplateSchema | null {
  const templates = schema.templateSchemas || []
  return templates.find((t) => t.match && matchesPattern(path, t.match)) || null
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
