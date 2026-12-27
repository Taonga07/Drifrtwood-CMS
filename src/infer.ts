// Infer collections, data file schemas, template schemas, and shortcode schemas from repository files
import { detectDataFormat, parseDataFile, splitFrontmatter } from './frontmatter'
import { params, parse } from './shortcodes'
import type { CmsConfig, DataFileSchema, FieldSchema, ShortcodeNode, ShortcodeSchema, TemplateSchema } from './types'

const label = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).replace(/[-_]/g, ' ')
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
  const out: FieldSchema = { key, label: label(key), type: 'string', display: 'list' }
  if (!values.length) return out
  const all = (test: (v: any) => boolean) => values.every(test)
  if (all((v) => typeof v === 'boolean' || (typeof v === 'string' && /^(true|false)$/i.test(v)))) {
    out.type = 'boolean'
  } else if (all((v) => typeof v === 'number' && Number.isFinite(v))) {
    out.type = 'number'
  } else if (all(isPlainObject)) {
    out.type = 'object'
    if (depth < 6) {
      out.fields = inferFieldsFromObjects(values, depth + 1)
    }
  } else if (all(Array.isArray)) {
    out.type = 'list'
    if (depth < 6) {
      const itemObjs = values.flat().filter(isPlainObject)
      if (itemObjs.length) {
        out.fields = inferFieldsFromObjects(itemObjs, depth + 1)
      }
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

const merge = <T extends Record<string, any>>(old: T[] = [], found: T[], id: keyof T): T[] => [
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
      const nextFields = inf.fields?.length
        ? mergeNestedFields(cur.fields, inf.fields)
        : cur.fields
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

const add = (map: Record<string, any[]>, key: string, value: any) => {
  map[key] ||= []
  if (value != null) map[key].push(value)
}

/** Extract the body of a single Go template block starting right after `{{ with/range ... }}`. */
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

/** Collect direct `.field` accesses (lowercase keys) inside a `with`/`range` block body. */
function extractDirectSubkeys(blockBody: string): string[] {
  const keys = new Set<string>()
  // Ignore nested block scopes so inner keys aren't attributed to the outer object
  const stripped = blockBody.replace(/\{\{-?\s*(?:with|range)\b[\s\S]*?\{\{-?\s*end\s*-?\}\}/g, '')
  for (const m of stripped.matchAll(/(?:^|[\s({|])\.([a-z][\w-]*)(?:\.([a-z][\w-]*))?/g)) {
    const k = m[1]
    if (k === 'site' || k === 'page' || k === 'params' || k === 'data' || k === 'scratch' || k === 'store') {
      continue
    }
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
    existing = {
      key: head,
      label: label(head),
      type: rest.length ? 'object' : inferredType || 'string',
      display: 'list',
    }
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
  // Strip Go template comments (including our own schema header) and HTML comments
  const tpl = rawTpl
    .replace(/\{\{-?\s*\/\*[\s\S]*?\*\/\s*-?\}\}/g, '')
    .replace(/<!--[\s\S]*?-->/g, '')
  const inferred: FieldSchema[] = []

  // Page-level standard fields (avoiding .Site.Title / .Params.Title)
  for (const [re, key, type] of KNOWN_PAGE_FIELDS) {
    if (re.test(tpl)) addTemplatePath(inferred, [key], type)
  }

  // `range .Params.a.b` -> list field + nested item fields
  const rangeRe = /\{\{-?\s*range\s+(?:(?:\$\w+\s*(?:,\s*\$\w+\s*)?:=\s*))?(?:\$|\.(?:Page))?\.Params\.([\w-]+(?:\.[\w-]+)*)[\s\S]*?-?\}\}/g
  for (const m of tpl.matchAll(rangeRe)) {
    const parts = m[1].split('.')
    addTemplatePath(inferred, parts, 'list')
    const body = extractBlockBody(tpl, (m.index ?? 0) + m[0].length)
    for (const sub of extractDirectSubkeys(body)) {
      addTemplatePath(inferred, [...parts, ...sub.split('.')])
    }
  }

  // `with .Params.a.b` -> object field + nested child fields
  const withRe = /\{\{-?\s*with\s+(?:\$\w+\s*:=\s*)?(?:\$|\.(?:Page))?\.Params\.([\w-]+(?:\.[\w-]+)*)[\s\S]*?-?\}\}/g
  for (const m of tpl.matchAll(withRe)) {
    const parts = m[1].split('.')
    const body = extractBlockBody(tpl, (m.index ?? 0) + m[0].length)
    const subs = extractDirectSubkeys(body)
    if (subs.length) {
      addTemplatePath(inferred, parts, 'object')
      for (const sub of subs) {
        addTemplatePath(inferred, [...parts, ...sub.split('.')])
      }
    } else {
      addTemplatePath(inferred, parts)
    }
  }

  // Direct dotted .Params.a.b.c (and $.Params / .Page.Params) references
  for (const m of tpl.matchAll(/(?:\$|\.Page)?\.Params\.([\w-]+(?:\.[\w-]+)*)/g)) {
    const full = m[1]
    if (full.toLowerCase() === 'get') continue
    addTemplatePath(inferred, full.split('.'))
  }

  // String-keyed .Param "x", .Page.Param "x", .Params.Get "x", index .Params "x", isset .Params "x"
  for (const m of tpl.matchAll(/(?:(?:\.Page)?\.Param\s+|\.Params\.Get\s+|(?:index|isset)\s+(?:\$|\.Page)?\.Params\s+)["']([\w.-]+)["']/g)) {
    addTemplatePath(inferred, m[1].split('.'))
  }

  // .Site.Params.* / site.Params.* grouped neatly under `siteParams`
  const siteParamsSeen: string[] = []
  for (const m of tpl.matchAll(/(?:(?:\$)?\.Site|site)\.Params\.([\w-]+(?:\.[\w-]+)*)/g)) {
    if (m[1].toLowerCase() === 'get') continue
    siteParamsSeen.push(m[1])
  }
  for (const m of tpl.matchAll(/(?:(?:(?:\$)?\.Site|site)\.Param\s+|(?:index|isset)\s+(?:(?:\$)?\.Site|site)\.Params\s+)["']([\w.-]+)["']/g)) {
    siteParamsSeen.push(m[1])
  }
  for (const sp of siteParamsSeen) {
    addTemplatePath(inferred, ['siteParams', ...sp.split('.')])
  }

  return inferred
}

export async function inferSchemas(
  files: Record<string, string>,
  schema: CmsConfig,
  read: (path: string, sha?: string) => Promise<string>,
): Promise<CmsConfig> {
  const readSafe = async (path: string): Promise<string | null> => {
    try {
      return await read(path, files[path])
    } catch {
      return null
    }
  }

  const paths = Object.keys(files)
  const contentRoot = (schema.contentPath || 'content').replace(/^\/+|\/+$/g, '')
  const dataRoot = (schema.dataPath || 'data').replace(/^\/+|\/+$/g, '')
  const layoutsRoot = (schema.layoutsPath || 'layouts').replace(/^\/+|\/+$/g, '')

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
    newFilePath: `${contentRoot}/${f}`,
    visible: true,
    fields: [] as FieldSchema[],
  }))
  const collections = merge(schema.collections, foundCols, 'pathPrefix')

  const byFolder = new Map<string, string[]>()
  const standalone: string[] = []
  for (const p of pages) {
    const parts = p.slice(contentRoot.length + 1).split('/')
    if (parts.length === 1) {
      if (standalone.length < 30) standalone.push(p)
    } else {
      const list = byFolder.get(parts[0]) || []
      if (list.length < 20) {
        list.push(p)
        byFolder.set(parts[0], list)
      }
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
      Object.entries(params(n)).forEach(([k, v]) => add(usage[n.name], k, v))
      visit(n.kids)
    })

  const ownerCollection = (p: string) =>
    collections
      .filter((c) => p.startsWith(c.pathPrefix + '/'))
      .sort((a, b) => b.pathPrefix.length - a.pathPrefix.length)[0]

  const colSeen = new Map<string, Record<string, any[]>>()
  for (const item of parsedPages) {
    if (!item) continue
    visit(parse(item.body))
    const col = ownerCollection(item.path)
    if (!col) continue
    const seen = colSeen.get(col.pathPrefix) || {}
    Object.entries(item.meta).forEach(([k, v]) => add(seen, k, v))
    colSeen.set(col.pathPrefix, seen)
  }

  const updatedCollections = collections.map((c) => {
    const seen = colSeen.get(c.pathPrefix)
    if (!seen) return c
    const guessed = Object.entries(seen).map(([k, v]) => guessField(k, v))
    return { ...c, fields: mergeNestedFields(c.fields, guessed) }
  })

  // Infer data file schemas (objects AND top-level arrays), matching full path keys first
  const dataSchemas: Record<string, DataFileSchema> = { ...(schema.dataSchemas || {}) }
  const dataPaths = paths
    .filter((p) => p.startsWith(dataRoot + '/') && detectDataFormat(p))
    .slice(0, 200)
  await Promise.all(
    dataPaths.map(async (p) => {
      const format = detectDataFormat(p)!
      const src = await readSafe(p)
      if (src == null) return
      const parsed = parseDataFile(src, format)
      if (parsed.error) return
      const rel = p.slice(dataRoot.length + 1)
      const stem = rel.replace(/\.(ya?ml|toml|json)$/i, '')
      // Prefer existing key matching full path, relative path, or stem; default to full path to match Schemas UI
      const key =
        p in dataSchemas
          ? p
          : rel in dataSchemas
            ? rel
            : stem in dataSchemas
              ? stem
              : p
      const existing = dataSchemas[key]
      let guessedFields: FieldSchema[] = []
      if (isPlainObject(parsed.value)) {
        const seen: Record<string, any[]> = {}
        Object.entries(parsed.value).forEach(([k, v]) => add(seen, k, v))
        guessedFields = Object.entries(seen).map(([k, v]) => guessField(k, v))
      } else if (Array.isArray(parsed.value)) {
        const itemObjs = parsed.value.filter(isPlainObject)
        if (itemObjs.length) {
          guessedFields = inferFieldsFromObjects(itemObjs, 0)
        }
      } else {
        return
      }
      dataSchemas[key] = {
        label: existing?.label || label(stem.split('/').pop() || stem),
        display: existing?.display || 'list',
        description: existing?.description || '',
        ...existing,
        fields: mergeNestedFields(existing?.fields, guessedFields),
      }
    }),
  )

  // Infer template schemas from site layouts AND theme layouts (excluding shortcodes)
  const templateSchemas: Record<string, TemplateSchema> = { ...(schema.templateSchemas || {}) }
  const siteTplRe = new RegExp(`^${escRe(layoutsRoot)}/(?!_?shortcodes/).+\\.html$`)
  const themeTplRe = /^themes\/[^/]+\/layouts\/(?!_?shortcodes\/).+\.html$/
  const templatePaths = paths
    .filter((p) => siteTplRe.test(p) || themeTplRe.test(p))
    .slice(0, 200)
  await Promise.all(
    templatePaths.map(async (path) => {
      const rawTpl = await readSafe(path)
      if (rawTpl == null) return
      const inferred = inferTemplateFields(rawTpl)
      const existing = templateSchemas[path]
      const cleanRel = path
        .replace(new RegExp(`^${escRe(layoutsRoot)}/`), '')
        .replace(/^themes\/[^/]+\/layouts\//, '')
        .replace(/\.html$/i, '')
      templateSchemas[path] = {
        label: existing?.label || cleanRel,
        display: existing?.display || 'list',
        description: existing?.description || '',
        ...existing,
        fields: mergeNestedFields(existing?.fields, inferred),
      }
    }),
  )

  // Infer shortcode schemas from layouts and theme layouts
  const shortcodes: Record<string, ShortcodeSchema> = { ...schema.shortcodeSchemas }
  const siteScRe = new RegExp(`^${escRe(layoutsRoot)}/_?shortcodes/(.+)\\.html$`)
  const themeScRe = /^themes\/[^/]+\/layouts\/_?shortcodes\/(.+)\.html$/
  for (const path of paths.filter((p) => siteScRe.test(p) || themeScRe.test(p))) {
    const name = path.match(siteScRe)?.[1] || path.match(themeScRe)?.[1]
    if (!name) continue
    const template = await readSafe(path)
    if (template == null) continue
    usage[name] ||= {}
    for (const m of template.matchAll(/(?:\.Get\s+["']|\.Params\.)([\w-]+)/g)) {
      usage[name][m[1]] ||= []
    }
    const existing = shortcodes[name]
    shortcodes[name] = { ...existing, selfClosing: existing?.selfClosing ?? !/\.Inner\b/.test(template) }
  }
  for (const [name, seen] of Object.entries(usage)) {
    const guessed = Object.entries(seen).map(([k, v]) =>
      v.length ? guessField(k, v) : { key: k, label: label(k), type: 'string' as const, display: 'list' as const },
    )
    shortcodes[name] = { ...shortcodes[name], params: merge(shortcodes[name]?.params, guessed, 'key') }
  }

  const widgets = merge(
    schema.widgets,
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
    widgets,
  }
}
