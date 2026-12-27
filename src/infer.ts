// Infer collections, data file schemas, template schemas, and shortcode schemas from the repo
import { detectDataFormat, parseDataFile, splitFrontmatter } from './store'
import { params, parse } from './shortcodes'
import type {
  CmsConfig,
  DataFileSchema,
  FieldSchema,
  ShortcodeNode,
  ShortcodeSchema,
  TemplateSchema,
} from './types'

const label = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).replace(/[-_]/g, ' ')
const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const isPlainObject = (v: unknown): v is Record<string, any> =>
  v !== null && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date)

function guessField(key: string, values: any[]): FieldSchema {
  const out: FieldSchema = { key, label: label(key), type: 'string' }
  if (!values.length) return out
  const all = (test: (v: any) => boolean) => values.every(test)
  if (all((v) => typeof v === 'boolean' || (typeof v === 'string' && /^(true|false)$/i.test(v)))) {
    out.type = 'boolean'
  } else if (all((v) => typeof v === 'number' && Number.isFinite(v))) {
    out.type = 'number'
  } else if (all(Array.isArray)) {
    out.type = 'list'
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
      out.options = uniq
    }
  }
  return out
}

const merge = <T extends Record<string, any>>(old: T[] = [], found: T[], id: keyof T): T[] => [
  ...old,
  ...found.filter((f) => !old.some((o) => o[id] === f[id])),
]

const add = (map: Record<string, any[]>, key: string, value: any) => {
  if (value != null) (map[key] ||= []).push(value)
}

export async function infer(
  files: Record<string, string>,
  schema: CmsConfig,
  read: (sha: string) => Promise<string>,
): Promise<CmsConfig> {
  const readSafe = async (sha?: string): Promise<string | null> => {
    if (!sha) return null
    try {
      return await read(sha)
    } catch {
      return null
    }
  }

  const paths = Object.keys(files)
  const contentRoot = (schema.contentPath || 'content').replace(/\/+$/, '')
  const dataRoot = (schema.dataPath || 'data').replace(/\/+$/, '')
  const layoutsRoot = (schema.layoutsPath || 'layouts').replace(/\/+$/, '')

  const pages = paths.filter((p) => p.startsWith(contentRoot + '/') && p.endsWith('.md'))
  const folders = [
    ...new Set(
      pages
        .map((p) => p.slice(contentRoot.length + 1).split('/'))
        .filter((s) => s.length > 1)
        .map((s) => s[0]),
    ),
  ]

  const foundCols = folders.map((f) => ({
    id: f,
    label: label(f),
    pathPrefix: `${contentRoot}/${f}`,
    visible: true,
    fields: [] as FieldSchema[],
  }))
  const collections = merge(schema.collections, foundCols, 'pathPrefix')

  // Sample up to 20 pages per subfolder collection + up to 50 standalone top-level pages
  const byFolder = new Map<string, string[]>()
  const standalonePages: string[] = []
  for (const p of pages) {
    const parts = p.slice(contentRoot.length + 1).split('/')
    if (parts.length === 1) {
      if (standalonePages.length < 50) standalonePages.push(p)
    } else {
      const list = byFolder.get(parts[0]) || []
      if (list.length < 20) {
        list.push(p)
        byFolder.set(parts[0], list)
      }
    }
  }
  const samplePaths = [...standalonePages, ...[...byFolder.values()].flat()]
  const parsedPages = await Promise.all(
    samplePaths.map(async (p) => {
      const src = await readSafe(files[p])
      if (src == null) return null
      const split = splitFrontmatter(src, schema.defaultFormat)
      return { path: p, meta: isPlainObject(split.meta) ? split.meta : {}, body: split.body }
    }),
  )

  // Collect shortcode usage from Markdown bodies
  const usage: Record<string, Record<string, any[]>> = {}
  const visit = (nodes: (string | ShortcodeNode)[]) =>
    nodes.forEach((n) => {
      if (typeof n === 'string') return
      usage[n.name] ||= {}
      Object.entries(params(n)).forEach(([k, v]) => add(usage[n.name], k, v))
      visit(n.kids)
    })

  // Match each page to its most specific non-root collection
  const ownerCollection = (p: string) =>
    collections
      .filter((c) => c.pathPrefix !== contentRoot && p.startsWith(c.pathPrefix + '/'))
      .sort((a, b) => b.pathPrefix.length - a.pathPrefix.length)[0]

  const colSeen = new Map<string, Record<string, any[]>>()
  const tplSeen = new Map<string, { id: string; label: string; match: string; seen: Record<string, any[]> }>()

  for (const item of parsedPages) {
    if (!item) continue
    visit(parse(item.body))
    const col = ownerCollection(item.path)
    if (col) {
      const seen = colSeen.get(col.pathPrefix) || {}
      Object.entries(item.meta).forEach(([k, v]) => add(seen, k, v))
      colSeen.set(col.pathPrefix, seen)
    } else {
      const rel = item.path.slice(contentRoot.length + 1)
      const stem = rel.replace(/\.md$/i, '')
      const layoutName = typeof item.meta.layout === 'string' && item.meta.layout.trim()
      const tplId = layoutName || (stem === '_index' ? 'home' : stem.replace(/[^\w-]+/g, '-'))
      const tplLabel = layoutName ? label(layoutName) : stem === '_index' ? 'Home' : label(stem)
      const entry = tplSeen.get(tplId) || { id: tplId, label: tplLabel, match: item.path, seen: {} }
      Object.entries(item.meta).forEach(([k, v]) => add(entry.seen, k, v))
      tplSeen.set(tplId, entry)
    }
  }

  const updatedCollections = collections.map((c) => {
    const seen = colSeen.get(c.pathPrefix)
    if (!seen) return c
    const guessed = Object.entries(seen).map(([k, v]) => guessField(k, v))
    return { ...c, fields: merge(c.fields, guessed, 'key') }
  })

  // Infer template schemas for standalone Markdown files not in subfolder collections
  const foundTemplates: TemplateSchema[] = [...tplSeen.values()].map((t) => ({
    id: t.id,
    label: t.label,
    match: t.match,
    fields: Object.entries(t.seen).map(([k, v]) => guessField(k, v)),
  }))
  const templateSchemas = (schema.templateSchemas || []).map((existing) => {
    const hit = foundTemplates.find((t) => t.id === existing.id || t.match === existing.match)
    return hit ? { ...existing, fields: merge(existing.fields, hit.fields || [], 'key') } : existing
  })
  for (const t of foundTemplates) {
    if (!templateSchemas.some((e) => e.id === t.id || e.match === t.match)) templateSchemas.push(t)
  }

  // Infer data file schemas from files under dataPath
  const dataSchemas: Record<string, DataFileSchema> = { ...(schema.dataSchemas || {}) }
  const dataPaths = paths
    .filter((p) => p.startsWith(dataRoot + '/') && detectDataFormat(p))
    .slice(0, 50)
  await Promise.all(
    dataPaths.map(async (p) => {
      const format = detectDataFormat(p)!
      const src = await readSafe(files[p])
      if (src == null) return
      const parsed = parseDataFile(src, format)
      if (parsed.error || !isPlainObject(parsed.value)) return
      const rel = p.slice(dataRoot.length + 1)
      const stem = rel.replace(/\.(ya?ml|toml|json)$/i, '')
      const existingKey = dataSchemas[rel] ? rel : dataSchemas[p] ? p : dataSchemas[stem] ? stem : rel
      const existing = dataSchemas[existingKey]
      const seen: Record<string, any[]> = {}
      Object.entries(parsed.value).forEach(([k, v]) => add(seen, k, v))
      const guessed = Object.entries(seen).map(([k, v]) => guessField(k, v))
      dataSchemas[existingKey] = {
        label: existing?.label || label(stem.split('/').pop() || stem),
        ...existing,
        fields: merge(existing?.fields, guessed, 'key'),
      }
    }),
  )

  // Infer shortcode schemas from site layouts (and themes/*/layouts if present) + usage in content
  const shortcodes: Record<string, ShortcodeSchema> = { ...schema.shortcodeSchemas }
  const siteScRe = new RegExp(`^${escRe(layoutsRoot)}/_?shortcodes/(.+)\\.html$`)
  const themeScRe = /^themes\/[^/]+\/layouts\/_?shortcodes\/(.+)\.html$/
  const scPaths = paths.filter((p) => siteScRe.test(p) || themeScRe.test(p))
  for (const path of scPaths) {
    const name = path.match(siteScRe)?.[1] || path.match(themeScRe)?.[1]
    if (!name) continue
    const template = await readSafe(files[path])
    if (template == null) continue
    usage[name] ||= {}
    for (const m of template.matchAll(/(?:\.Get\s+["']|\.Params\.)([\w-]+)/g)) {
      usage[name][m[1]] ||= []
    }
    const existing = shortcodes[name]
    shortcodes[name] = {
      ...existing,
      selfClosing: existing?.selfClosing ?? !/\.Inner\b/.test(template),
    }
  }
  for (const [name, seen] of Object.entries(usage)) {
    const guessed = Object.entries(seen).map(([k, v]) =>
      v.length ? guessField(k, v) : { key: k, label: label(k), type: 'string' as const },
    )
    shortcodes[name] = { ...shortcodes[name], params: merge(shortcodes[name]?.params, guessed, 'key') }
  }

  const widgets = merge(
    schema.dashboardWidgets,
    updatedCollections
      .filter((c) => c.visible !== false)
      .map((c) => ({ title: c.label, collectionId: c.id })),
    'collectionId',
  )

  return {
    ...schema,
    collections: updatedCollections,
    dataSchemas,
    templateSchemas,
    shortcodeSchemas: shortcodes,
    dashboardWidgets: widgets,
  }
}
