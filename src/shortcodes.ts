// Lossless nested Hugo shortcode AST parser & printer
import type { ShortcodeNode, ShortcodeSchema } from './types'

const TOKEN = /(```[\s\S]*?```)|(\{\{[<%][\s\S]*?[%>]\}\})/g
const PARAM = /([\w-]+)=("(?:[^"\\]|\\.)*"|`[^`]*`|[^\s>%/]+)/g

let seq = 0
export const uid = () => `sc_${++seq}_${Math.random().toString(36).slice(2, 6)}`

export function parse(text: string): (string | ShortcodeNode)[] {
  const root: { kids: (string | ShortcodeNode)[] } = { kids: [] }
  const stack: ({ name?: string; kids: (string | ShortcodeNode)[]; close?: string } | ShortcodeNode)[] = [
    root,
  ]
  let last = 0
  const push = (item: string | ShortcodeNode) => {
    if (item) stack[stack.length - 1].kids.push(item)
  }
  for (const m of text.matchAll(TOKEN)) {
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
      while (stack.length > i + 1) unwrap(stack)
      ;(stack.pop() as ShortcodeNode).close = m[0]
    } else {
      const node: ShortcodeNode = { id: uid(), name, open: m[0], kids: [], close: '' }
      push(node)
      if (!/\/\s*[%>]\}\}$/.test(m[0])) stack.push(node)
    }
  }
  push(text.slice(last))
  while (stack.length > 1) unwrap(stack)
  return root.kids
}

function unwrap(stack: { kids: (string | ShortcodeNode)[] }[]) {
  const node = stack.pop()!
  stack[stack.length - 1].kids.push(...node.kids.splice(0))
}

export const print = (n: string | ShortcodeNode): string =>
  typeof n === 'string' ? n : n.open + n.kids.map(print).join('') + n.close

export const params = (n: ShortcodeNode): Record<string, string> =>
  Object.fromEntries(
    [...n.open.matchAll(PARAM)].map((m) => [m[1], m[2].replace(/^["`]|["`]$/g, '').replace(/\\"/g, '"')]),
  )

export function setParams(node: ShortcodeNode, values: Record<string, unknown>) {
  const d = node.open[2] === '%' ? '%' : '<'
  const end = d === '<' ? '>' : '%'
  const attrs = Object.entries(values)
    .filter(([, v]) => v !== '' && v != null && !(Array.isArray(v) && v.length === 0))
    .map(([k, v]) => ` ${k}=${JSON.stringify(Array.isArray(v) ? v.join(',') : String(v))}`)
    .join('')
  node.open = `{{${d} ${node.name}${attrs}${/\/\s*[%>]\}\}$/.test(node.open) ? ' /' : ''} ${end}}}`
}

export function create(name: string, schema?: ShortcodeSchema): ShortcodeNode {
  const selfClosing = schema?.selfClosing !== false
  const node: ShortcodeNode = {
    id: uid(),
    name,
    open: `{{< ${name} >}}`,
    kids: selfClosing ? [] : ['\n'],
    close: selfClosing ? '' : `{{< /${name} >}}`,
  }
  const init = Object.fromEntries((schema?.params || []).map((p) => [p.key, p.defaultValue ?? '']))
  setParams(node, init)
  return node
}
