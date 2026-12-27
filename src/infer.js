// Guess schemas from the repo. Anything already defined wins, so re-running is safe.
import yaml from 'js-yaml'
import * as toml from 'smol-toml'
import { params, parse } from './shortcodes'

export function frontMatter(source) {
  const m = source.match(/^(---|\+\+\+)\r?\n([\s\S]*?)\r?\n\1/)
  try {
    return (m && (m[1] === '+++' ? toml.parse(m[2]) : yaml.load(m[2]))) || {}
  } catch {
    return {}
  }
}

const label = (s) => s.charAt(0).toUpperCase() + s.slice(1).replace(/[-_]/g, ' ')

function field(key, values) {
  const all = (test) => values.every(test)
  const out = { key, label: label(key), type: 'string' }
  if (all((v) => /^(true|false)$/.test(v))) out.type = 'boolean'
  else if (all((v) => typeof v === 'number')) out.type = 'number'
  else if (all(Array.isArray)) out.type = 'list'
  else if (all((v) => v instanceof Date || /^\d{4}-\d\d-\d\d/.test(v))) out.type = 'date'
  else if (all((v) => String(v).length > 80)) out.type = 'text'
  else if (values.length >= 6 && new Set(values).size <= 4) Object.assign(out, { type: 'select', options: [...new Set(values)] })
  return out
}
// keep what exists, append only unseen keys
const merge = (old = [], found, id) => [...old, ...found.filter((f) => !old.some((o) => o[id] === f[id]))]
const add = (map, key, value) => value != null && (map[key] ||= []).push(value)

export async function infer(files, schema, read) {
  const paths = Object.keys(files)
  const root = schema.contentPath
  const pages = paths.filter((p) => p.startsWith(root + '/') && p.endsWith('.md'))
  const folders = [...new Set(pages.map((p) => p.slice(root.length + 1).split('/')).filter((s) => s.length > 1).map((s) => s[0]))]
  const found = folders.map((f) => ({ id: f, label: label(f), pathPrefix: `${root}/${f}` }))
  const collections = merge(schema.collections, found, 'pathPrefix')

  const usage = {} // shortcode name -> param -> values seen
  const visit = (nodes) =>
    nodes.forEach((n) => {
      if (typeof n === 'string') return
      usage[n.name] ||= {}
      Object.entries(params(n)).forEach(([k, v]) => add(usage[n.name], k, v))
      visit(n.kids)
    })
  const sample = pages.slice(0, 100)
  const sources = await Promise.all(sample.map((p) => read(files[p])))
  sources.forEach((s) => visit(parse(s)))

  for (const c of collections) {
    const seen = {}
    sample.forEach((p, i) => {
      if (p.startsWith(c.pathPrefix + '/')) Object.entries(frontMatter(sources[i])).forEach(([k, v]) => add(seen, k, v))
    })
    c.fields = merge(c.fields, Object.entries(seen).map(([k, v]) => field(k, v)), 'key')
  }

  const shortcodes = { ...schema.shortcodeSchemas }
  for (const path of paths) {
    const name = path.match(/layouts\/_?shortcodes\/(.+)\.html$/)?.[1]
    if (!name) continue
    const template = await read(files[path])
    usage[name] ||= {}
    for (const m of template.matchAll(/(?:\.Get\s+"|\.Params\.)([\w-]+)/g)) usage[name][m[1]] ||= []
    shortcodes[name] = { selfClosing: !/\.Inner\b/.test(template), ...shortcodes[name] }
  }
  for (const [name, seen] of Object.entries(usage)) {
    const guessed = Object.entries(seen).map(([k, v]) => (v.length ? field(k, v) : { key: k, label: label(k), type: 'string' }))
    shortcodes[name] = { ...shortcodes[name], params: merge(shortcodes[name]?.params, guessed, 'key') }
  }

  const widgets = merge(schema.dashboardWidgets, collections.map((c) => ({ title: c.label, collectionId: c.id })), 'collectionId')
  return { ...schema, collections, shortcodeSchemas: shortcodes, dashboardWidgets: widgets }
}
