// Schemas live as front matter in a Hugo comment at the top of each layout:
//   {{/* ---\nfields: ...\n--- */}}
// Hugo strips comments, so the built site is unaffected.
import yaml from 'js-yaml'
import { SCHEMA_PATH } from './store'

const HEADER = /^\{\{-?\s*\/\*\s*---\n([\s\S]*?)\n---\s*\*\/\s*-?\}\}\n?/
const SHORTCODE = /^layouts\/_?shortcodes\/(.+)\.html$/
const SECTION = /^layouts\/([^_/][^/]*)\/(single|list)\.html$/
export const isLayout = (path: string) => SHORTCODE.test(path) || SECTION.test(path)

const readHeader = (text: string): any => {
  try {
    const m = text.match(HEADER)
    return m && yaml.load(m[1])
  } catch {
    return null
  }
}
const writeHeader = (text: string, data: object) =>
  `{{- /*\n---\n${yaml.dump(data).trim()}\n---\n*/ -}}\n` + text.replace(HEADER, '')

export function applyLayouts(schema: any, texts: Record<string, string>) {
  const next = structuredClone(schema)
  for (const [path, text] of Object.entries(texts)) {
    if (!isLayout(path)) continue
    const data = readHeader(text)
    if (!data) continue
    const name = path.match(SHORTCODE)?.[1]
    if (name) (next.shortcodeSchemas ||= {})[name] = data
    else {
      const collection = next.collections.find((c) => c.id === path.match(SECTION)[1])
      if (collection) Object.assign(collection, data)
    }
  }
  return next
}

// Returns the files to change. Anything without a layout stays in schemas.json:
// creating a layout just to hold a schema would override the theme's template.
export async function layoutChanges(schema: any, files: object, read: (path: string) => Promise<string>) {
  const json = structuredClone(schema)
  const changes: Record<string, string> = {}
  const paths = Object.keys(files)
  const put = async (path: string, data: object) => {
    const before = await read(path)
    const after = writeHeader(before, data)
    if (after !== before) changes[path] = after
  }
  for (const [name, data] of Object.entries<any>(json.shortcodeSchemas || {})) {
    const path = paths.find((p) => p.match(SHORTCODE)?.[1] === name)
    if (!path) continue
    await put(path, data)
    delete json.shortcodeSchemas[name]
  }
  for (const collection of json.collections) {
    const found = paths
      .filter((p) => p.match(SECTION)?.[1] === collection.id)
      .sort()
      .reverse() // single first
    if (!found.length || !collection.fields) continue
    await put(found[0], { fields: collection.fields })
    delete collection.fields
  }
  changes[SCHEMA_PATH] = JSON.stringify(json, null, 2) + '\n'
  return changes
}
