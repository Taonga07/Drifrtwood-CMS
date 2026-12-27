// Schemas live inside a Hugo comment at the top of existing layout files:
//   {{- /*
//   ---
//   display: tabs
//   ---
//   */ -}}
// Hugo strips comments so the built site is unaffected.
// Never create a layout file solely to hold a schema.
import yaml from 'js-yaml'
import { SCHEMA_PATH, clone } from './frontmatter'
import type { CmsConfig } from './types'

const HEADER = /^\{\{-?\s*\/\*\s*---\r?\n([\s\S]*?)\r?\n---\s*\*\/\s*-?\}\}\r?\n?/
const SHORTCODE = /^layouts\/_?shortcodes\/(.+)\.html$/
const SECTION = /^layouts\/([^_/][^/]*)\/(single|list)\.html$/
const TEMPLATE = /^layouts\/(?!_?shortcodes\/).+\.html$/

export const isLayout = (path: string) => SHORTCODE.test(path) || TEMPLATE.test(path)
export const isAnyTemplate = (path: string) =>
  TEMPLATE.test(path) || /^themes\/[^/]+\/layouts\/(?!_?shortcodes\/).+\.html$/.test(path)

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
    const scName = path.match(SHORTCODE)?.[1]
    if (scName) {
      next.shortcodeSchemas[scName] = { ...next.shortcodeSchemas[scName], ...data }
    } else {
      const colId = path.match(SECTION)?.[1]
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
    const path = paths.find((p) => p.match(SHORTCODE)?.[1] === name)
    if (!path) continue
    await put(path, data)
    delete json.shortcodeSchemas[name]
  }
  for (const [path, data] of Object.entries(json.templateSchemas || {})) {
    if (!(path in files) || !TEMPLATE.test(path)) continue
    await put(path, data)
    delete json.templateSchemas![path]
  }
  for (const col of json.collections) {
    const found = paths
      .filter((p) => p.match(SECTION)?.[1] === col.id)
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
