// Infer collections, frontmatter fields, and shortcode schemas from the repo
import { splitFrontmatter } from './store'
import { params, parse } from './shortcodes'
import type { CmsConfig, FieldSchema, ShortcodeNode, ShortcodeSchema } from './types'

const label = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).replace(/[-_]/g, ' ')

function guessField(key: string, values: any[]): FieldSchema {
  const all = (test: (v: any) => boolean) => values.every(test)
  const out: FieldSchema = { key, label: label(key), type: 'string' }
  if (all((v) => /^(true|false)$/.test(String(v)))) out.type = 'boolean'
  else if (all((v) => typeof v === 'number')) out.type = 'number'
  else if (all(Array.isArray)) out.type = 'list'
  else if (all((v) => v instanceof Date || /^\d{4}-\d\d-\d\d/.test(String(v)))) out.type = 'date'
  else if (all((v) => /^#[0-9a-fA-F]{6}$/.test(String(v)))) out.type = 'color'
  else if (all((v) => String(v).length > 80)) out.type = 'text'
  else if (values.length >= 6 && new Set(values.map(String)).size <= 4) {
    out.type = 'select'
    out.options = [...new Set(values.map(String))]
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
  const paths = Object.keys(files)
  const root = schema.contentPath
  const pages = paths.filter((p) => p.startsWith(root + '/') && p.endsWith('.md'))
  const folders = [
    ...new Set(
      pages
        .map((p) => p.slice(root.length + 1).split('/'))
        .filter((s) => s.length > 1)
        .map((s) => s[0]),
    ),
  ]
  const foundCols = folders.map((f) => ({
    id: f,
    label: label(f),
    pathPrefix: `${root}/${f}`,
    visible: true,
    fields: [],
  }))
  const collections = merge(schema.collections, foundCols, 'pathPrefix')

  const usage: Record<string, Record<string, any[]>> = {}
  const visit = (nodes: (string | ShortcodeNode)[]) =>
    nodes.forEach((n) => {
      if (typeof n === 'string') return
      usage[n.name] ||= {}
      Object.entries(params(n)).forEach(([k, v]) => add(usage[n.name], k, v))
      visit(n.kids)
    })

  const sample = pages.slice(0, 100)
  const sources = await Promise.all(sample.map((p) => read(files[p])))
  sources.forEach((s) => visit(parse(s)))

  const updatedCollections = collections.map((c) => {
    const seen: Record<string, any[]> = {}
    sample.forEach((p, i) => {
      if (p.startsWith(c.pathPrefix + '/')) {
        Object.entries(splitFrontmatter(sources[i]).meta).forEach(([k, v]) => add(seen, k, v))
      }
    })
    const guessed = Object.entries(seen).map(([k, v]) => guessField(k, v))
    return { ...c, fields: merge(c.fields, guessed, 'key') }
  })

  const shortcodes: Record<string, ShortcodeSchema> = { ...schema.shortcodeSchemas }
  const layoutRegex = new RegExp(
    `^${schema.layoutsPath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/_?shortcodes/(.+)\\.html$`,
  )
  for (const path of paths) {
    const name = path.match(layoutRegex)?.[1]
    if (!name) continue
    const template = await read(files[path])
    usage[name] ||= {}
    for (const m of template.matchAll(/(?:\.Get\s+"|\.Params\.)([\w-]+)/g)) usage[name][m[1]] ||= []
    shortcodes[name] = { selfClosing: !/\.Inner\b/.test(template), ...shortcodes[name] }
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
    shortcodeSchemas: shortcodes,
    dashboardWidgets: widgets,
  }
}
