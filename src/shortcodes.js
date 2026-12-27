// Lossless tree of (nested) Hugo shortcodes: a node is { name, open, kids, close }
const TOKEN = /(```[\s\S]*?```)|(\{\{[<%][\s\S]*?[%>]\}\})/g
const PARAM = /([\w-]+)=("(?:[^"\\]|\\.)*"|`[^`]*`|[^\s>%/]+)/g

export function parse(text) {
  const root = { kids: [] },
    stack = [root]
  let last = 0
  const push = (item) => item && stack.at(-1).kids.push(item)
  for (const m of text.matchAll(TOKEN)) {
    if (m[1]) continue
    push(text.slice(last, m.index))
    last = m.index + m[0].length
    const [, closing, name] = m[0].match(/^\{\{[<%]\s*(\/?)\s*([\w./-]+)/) || []
    if (!name) push(m[0])
    else if (closing) {
      const i = stack.findLastIndex((n) => n.name === name)
      if (i < 1) {
        push(m[0])
        continue
      }
      while (stack.length > i + 1) unwrap(stack)
      stack.pop().close = m[0]
    } else {
      const node = { name, open: m[0], kids: [], close: '' }
      push(node)
      if (!/\/\s*[%>]\}\}$/.test(m[0])) stack.push(node)
    }
  }
  push(text.slice(last))
  while (stack.length > 1) unwrap(stack)
  return root.kids
}
// a tag that never closed has no body: hand its children back to the parent
function unwrap(stack) {
  const node = stack.pop()
  stack.at(-1).kids.push(...node.kids.splice(0))
}

export const print = (n) => (typeof n === 'string' ? n : n.open + n.kids.map(print).join('') + n.close)
export const params = (n) =>
  Object.fromEntries(
    [...n.open.matchAll(PARAM)].map((m) => [m[1], m[2].replace(/^["`]|["`]$/g, '').replace(/\\"/g, '"')]),
  )
export function setParams(node, values) {
  const d = node.open[2],
    end = d === '<' ? '>' : '%'
  const attrs = Object.entries(values)
    .filter(([, v]) => v !== '' && v != null)
    .map(([k, v]) => ` ${k}=${JSON.stringify(String(v))}`)
    .join('')
  node.open = `{{${d} ${node.name}${attrs}${/\/\s*[%>]\}\}$/.test(node.open) ? ' /' : ''} ${end}}}`
}
export const create = (name, schema) => {
  const node = {
    name,
    open: `{{< ${name} >}}`,
    kids: [],
    close: schema?.selfClosing === false ? `{{< /${name} >}}` : '',
  }
  setParams(node, Object.fromEntries((schema?.params || []).map((p) => [p.key, p.defaultValue])))
  return node
}
