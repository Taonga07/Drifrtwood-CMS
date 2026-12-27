import { createContext, useContext, useState } from 'react'
import {
  Button,
  Dropdown,
  Input,
  InputNumber,
  Select,
  Switch,
  Collapse,
  Menu,
  Segmented,
  Steps,
  Tabs,
} from 'antd'
import {
  $createParagraphNode,
  $getNodeByKey,
  DecoratorNode,
  type LexicalNode,
  type NodeKey,
  type SerializedLexicalNode,
} from 'lexical'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { create, params, parse, print, setParams } from './shortcodes'
import type { FieldSchema, ShortcodeNode, ShortcodeSchema } from './types'

export const Schemas = createContext<Record<string, ShortcodeSchema>>({})

export function Field({
  field,
  value,
  onChange,
  disabled,
}: {
  field: FieldSchema
  value?: any
  onChange?: (val: any) => void
  disabled?: boolean
}) {
  if (field.type === 'boolean') {
    return (
      <Switch
        size="small"
        disabled={disabled}
        checked={value === true || String(value) === 'true'}
        onChange={(checked) => onChange?.(checked)}
      />
    )
  }
  if (field.type === 'select') {
    return (
      <Select
        disabled={disabled}
        value={value || undefined}
        allowClear
        placeholder={field.placeholder || 'Select'}
        options={(field.options || []).map((v) => ({ value: v, label: v }))}
        onChange={(v) => onChange?.(v ?? '')}
        style={{ width: '100%' }}
      />
    )
  }
  if (field.type === 'number') {
    return (
      <InputNumber
        disabled={disabled}
        value={value === '' || value == null ? null : Number(value)}
        placeholder={field.placeholder}
        onChange={(v) => onChange?.(v ?? '')}
        style={{ width: '100%' }}
      />
    )
  }
  if (field.type === 'list') {
    const arr = Array.isArray(value)
      ? value
      : typeof value === 'string' && value
        ? value.split(',').map((s) => s.trim())
        : []
    return (
      <Select
        mode="tags"
        disabled={disabled}
        value={arr}
        placeholder={field.placeholder || 'Add values'}
        onChange={(v) => onChange?.(v)}
        style={{ width: '100%' }}
      />
    )
  }
  if (field.type === 'color') {
    return (
      <div className="color-input">
        <input
          type="color"
          disabled={disabled}
          value={/^#[0-9a-fA-F]{6}$/.test(String(value || '')) ? String(value) : '#1f6f78'}
          onChange={(e) => onChange?.(e.target.value)}
        />
        <Input
          disabled={disabled}
          value={value ?? ''}
          placeholder="#1f6f78"
          onChange={(e) => onChange?.(e.target.value)}
        />
      </div>
    )
  }
  if (field.type === 'date') {
    return (
      <Input
        type="date"
        disabled={disabled}
        value={typeof value === 'string' ? value.slice(0, 10) : ''}
        onChange={(e) => onChange?.(e.target.value)}
      />
    )
  }
  if (field.type === 'text') {
    return (
      <Input.TextArea
        autoSize={{ minRows: 2 }}
        disabled={disabled}
        value={value ?? ''}
        placeholder={field.placeholder}
        onChange={(e) => onChange?.(e.target.value)}
      />
    )
  }
  return (
    <Input
      disabled={disabled}
      value={value ?? ''}
      placeholder={field.placeholder}
      onChange={(e) => onChange?.(e.target.value)}
    />
  )
}

function validatePattern(field: FieldSchema, val: any): string | null {
  const str = val == null ? '' : String(val)
  if (field.required && !str.trim()) return 'Required'
  if (field.pattern && str) {
    try {
      if (!new RegExp(field.pattern).test(str)) return `Must match /${field.pattern}/`
    } catch {
      return 'Invalid regex in schema'
    }
  }
  return null
}

const wrap = (kid: any, i: number, children: React.ReactNode) =>
  children && {
    key: typeof kid === 'string' ? `text-${i}` : kid.id,
    label: typeof kid === 'string' ? 'Text' : params(kid).title || kid.name,
    children,
  }

function Children({ layout = 'list', items }: { layout?: string; items: any[] }) {
  const [active, setActive] = useState<string>()
  const current = items.find((i) => i.key === active) || items[0]
  if (layout === 'tabs') return <Tabs items={items} />
  if (layout === 'collapse') return <Collapse items={items} />
  if (layout === 'list' || !current)
    return (
      <>
        {items.map((i) => (
          <div key={i.key}>{i.children}</div>
        ))}
      </>
    )
  const options = items.map((i) => ({ key: i.key, value: i.key, label: i.label }))
  return (
    <>
      {layout === 'steps' && (
        <Steps
          size="small"
          current={items.indexOf(current)}
          items={items.map((i) => ({ title: i.label }))}
          onChange={(n) => setActive(items[n].key)}
        />
      )}
      {layout === 'menu' && (
        <Menu
          mode="horizontal"
          items={options}
          selectedKeys={[current.key]}
          onClick={(e) => setActive(e.key)}
        />
      )}
      {layout === 'segmented' && <Segmented options={options} value={current.key} onChange={setActive} />}
      <div key={current.key}>{current.children}</div>
    </>
  )
}

function InlineShortcodeForm({
  node,
  schemas,
  readOnly,
  onMutate,
  onRemove,
  onMove,
  nested,
}: {
  node: ShortcodeNode
  schemas: Record<string, ShortcodeSchema>
  readOnly: boolean
  onMutate: () => void
  onRemove?: () => void
  onMove?: (dir: -1 | 1) => void
  nested?: boolean
}) {
  const [open, setOpen] = useState(!nested)
  const [newKey, setNewKey] = useState('')
  const currentParams = params(node)
  const known = schemas[node.name]?.params || []
  const fields: FieldSchema[] = [
    ...known,
    ...Object.keys(currentParams)
      .filter((k) => !known.some((f) => f.key === k))
      .map((key) => ({ key, label: key, type: 'string' as const })),
  ]
  const updateParam = (key: string, val: any) => {
    const next = { ...params(node), [key]: val }
    setParams(node, next)
    onMutate()
  }
  const addParam = () => {
    const k = newKey.trim().replace(/[^\w-]/g, '')
    if (!k) return
    updateParam(k, '')
    setNewKey('')
  }
  const moveKid = (i: number, dir: -1 | 1) => {
    const j = i + dir
    if (j < 0 || j >= node.kids.length) return
    const copy = node.kids[i]
    node.kids[i] = node.kids[j]
    node.kids[j] = copy
    onMutate()
  }
  const summary = Object.entries(currentParams)
    .map(([k, v]) => `${k}: ${v}`)
    .join(' · ')

  return (
    <div className={nested ? 'sc-nested' : ''}>
      {nested && (
        <div className="sc-nested-head">
          <button type="button" className="sc-toggle" onClick={() => setOpen(!open)}>
            {open ? '▾' : '▸'} <span className="mono">{node.name}</span>
            {!open && summary && <span className="muted"> · {summary}</span>}
          </button>
          {!readOnly && (
            <div className="block-actions">
              {onMove && (
                <>
                  <Button type="text" size="small" title="Move up" onClick={() => onMove(-1)}>
                    ↑
                  </Button>
                  <Button type="text" size="small" title="Move down" onClick={() => onMove(1)}>
                    ↓
                  </Button>
                </>
              )}
              {onRemove && (
                <Button type="text" size="small" danger title="Remove" onClick={onRemove}>
                  ×
                </Button>
              )}
            </div>
          )}
        </div>
      )}
      {open && (
        <div className="sc-body">
          {fields.length > 0 && (
            <div className="sc-grid">
              {fields.map((f) => {
                const val = currentParams[f.key] ?? f.defaultValue ?? ''
                const err = validatePattern(f, val)
                return (
                  <label className="sc-field" key={f.key}>
                    <span className="sc-field-label">
                      {f.label || f.key}
                      {f.required && ' *'}
                    </span>
                    <Field
                      field={f}
                      value={val}
                      disabled={readOnly}
                      onChange={(v) => updateParam(f.key, v)}
                    />
                    {err && <span className="sc-err">{err}</span>}
                  </label>
                )
              })}
            </div>
          )}
          {!readOnly && (
            <div className="sc-add-param">
              <Input
                size="small"
                placeholder="Add param name..."
                value={newKey}
                onChange={(e) => setNewKey(e.target.value)}
                onPressEnter={addParam}
                style={{ width: 160 }}
              />
              <Button size="small" onClick={addParam} disabled={!newKey.trim()}>
                + Param
              </Button>
            </div>
          )}
          {node.close && (
            <div className="sc-kids">
              <div className="nested-label">Inner content</div>
              <Children
                layout={schemas[node.name]?.display}
                items={node.kids
                  .map((kid, i) =>
                    wrap(
                      kid,
                      i,
                      typeof kid === 'string' ? (
                        kid.trim() === '' && node.kids.length > 1 ? null : (
                          <div className="sc-kid-row" key={i}>
                            <Input.TextArea
                              autoSize={{ minRows: 1 }}
                              value={kid}
                              readOnly={readOnly}
                              placeholder="Markdown or text inside shortcode"
                              onChange={(e) => {
                                node.kids[i] = e.target.value
                                onMutate()
                              }}
                            />
                            {!readOnly && (
                              <div className="block-actions">
                                <Button
                                  type="text"
                                  size="small"
                                  title="Move up"
                                  onClick={() => moveKid(i, -1)}
                                >
                                  ↑
                                </Button>
                                <Button
                                  type="text"
                                  size="small"
                                  title="Move down"
                                  onClick={() => moveKid(i, 1)}
                                >
                                  ↓
                                </Button>
                                <Button
                                  type="text"
                                  size="small"
                                  danger
                                  title="Remove"
                                  onClick={() => {
                                    node.kids.splice(i, 1)
                                    onMutate()
                                  }}
                                >
                                  ×
                                </Button>
                              </div>
                            )}
                          </div>
                        )
                      ) : (
                        <InlineShortcodeForm
                          key={kid.id}
                          node={kid}
                          schemas={schemas}
                          readOnly={readOnly}
                          nested
                          onMutate={onMutate}
                          onMove={(dir) => moveKid(i, dir)}
                          onRemove={() => {
                            node.kids.splice(i, 1)
                            onMutate()
                          }}
                        />
                      ),
                    ),
                  )
                  .filter(Boolean)}
              />
              {!readOnly && (
                <Dropdown
                  trigger={['click']}
                  menu={{
                    items: [
                      { key: '__text', label: 'Text block' },
                      ...Object.keys(schemas).map((k) => ({ key: k, label: k })),
                    ],
                    onClick: ({ key }) => {
                      node.kids.push(
                        '\n',
                        key === '__text' ? 'Content here' : create(key, schemas[key]),
                        '\n',
                      )
                      onMutate()
                    },
                  }}
                >
                  <Button size="small" style={{ marginTop: 6 }}>
                    + Add inside
                  </Button>
                </Dropdown>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function Block({ source, nodeKey }: { source: string; nodeKey: NodeKey }) {
  const [editor] = useLexicalComposerContext()
  const schemas = useContext(Schemas)
  const [root, setRoot] = useState(() => ({ kids: parse(source) }))
  const [rawMode, setRawMode] = useState(false)
  const [expanded, setExpanded] = useState(true)
  const [, redraw] = useState(0)
  const readOnly = !editor.isEditable()
  const top = root.kids[0]

  const commitSource = (next: string) => {
    editor.update(() => {
      const node = $getNodeByKey(nodeKey) as BlockNode | null
      if (node) node.getWritable().source = next
    })
  }
  const saveAst = () => {
    redraw((n) => n + 1)
    commitSource(print(root.kids[0]))
  }
  const removeBlock = () => {
    editor.update(() => {
      const node = $getNodeByKey(nodeKey)
      if (!node) return
      const parent = node.getParent()
      node.remove()
      if (parent && parent.getChildrenSize() === 0) parent.append($createParagraphNode())
    })
  }
  const duplicateBlock = () => {
    editor.update(() => {
      const node = $getNodeByKey(nodeKey)
      if (!node) return
      node.insertAfter(new BlockNode(print(root.kids[0])))
    })
  }
  const moveBlock = (dir: -1 | 1) => {
    editor.update(() => {
      const node = $getNodeByKey(nodeKey)
      if (!node) return
      const sib = dir === -1 ? node.getPreviousSibling() : node.getNextSibling()
      if (!sib) return
      if (dir === -1) sib.insertBefore(node)
      else sib.insertAfter(node)
    })
  }

  const isRawText = typeof top === 'string'
  const summary = !isRawText
    ? Object.entries(params(top))
        .map(([k, v]) => `${k}: ${v}`)
        .join(' · ')
    : ''

  return (
    <div className="block-card-inline" contentEditable={false}>
      <div className="block-head">
        <button type="button" className="sc-toggle" onClick={() => setExpanded(!expanded)}>
          {expanded ? '▾' : '▸'} <span className="block-name">{isRawText ? 'Raw block' : top.name}</span>
          {!expanded && summary && <span className="block-inline-sum"> · {summary}</span>}
        </button>
        <div className="block-actions">
          {!isRawText && (
            <Button
              type="text"
              size="small"
              onClick={() => {
                if (rawMode) setRoot({ kids: parse(print(root.kids[0])) })
                setRawMode(!rawMode)
              }}
            >
              {rawMode ? 'Inline' : 'Raw'}
            </Button>
          )}
          {!readOnly && (
            <>
              <Button type="text" size="small" title="Move up" onClick={() => moveBlock(-1)}>
                ↑
              </Button>
              <Button type="text" size="small" title="Move down" onClick={() => moveBlock(1)}>
                ↓
              </Button>
              <Button type="text" size="small" title="Duplicate" onClick={duplicateBlock}>
                ⧉
              </Button>
              <Button type="text" size="small" danger title="Delete block" onClick={removeBlock}>
                Delete
              </Button>
            </>
          )}
        </div>
      </div>
      {expanded &&
        (isRawText || rawMode ? (
          <Input.TextArea
            className="block-raw"
            autoSize={{ minRows: 2 }}
            value={print(root.kids[0])}
            readOnly={readOnly}
            onChange={(e) => {
              const val = e.target.value
              if (isRawText) {
                root.kids = [val]
              } else {
                const parsed = parse(val)
                root.kids = parsed.length ? parsed : [val]
              }
              redraw((n) => n + 1)
              commitSource(val)
            }}
          />
        ) : (
          <InlineShortcodeForm node={top} schemas={schemas} readOnly={readOnly} onMutate={saveAst} />
        ))}
    </div>
  )
}

export interface SerializedBlockNode extends SerializedLexicalNode {
  source: string
}

export class BlockNode extends DecoratorNode<React.ReactElement> {
  source: string
  static getType() {
    return 'block'
  }
  static clone(n: BlockNode) {
    return new BlockNode(n.source, n.__key)
  }
  static importJSON(json: SerializedLexicalNode & Record<string, unknown>) {
    return new BlockNode(String(json.source ?? ''))
  }
  constructor(source: string, key?: NodeKey) {
    super(key)
    this.source = source
  }
  exportJSON(): SerializedBlockNode {
    return { type: 'block', version: 1, source: this.source }
  }
  createDOM() {
    return document.createElement('div')
  }
  updateDOM() {
    return false
  }
  isInline() {
    return false
  }
  decorate() {
    return <Block source={this.source} nodeKey={this.getKey()} />
  }
}

export const isBlockNode = (n: LexicalNode | null | undefined): n is BlockNode => n instanceof BlockNode
