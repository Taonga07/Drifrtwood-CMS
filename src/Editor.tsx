import { useContext, useEffect, useMemo, useRef, useState } from 'react'
import { Button, Dropdown, Input, type MenuProps } from 'antd'
import {
  $createParagraphNode,
  $getNearestNodeFromDOMNode,
  $getRoot,
  $getSelection,
  $isRangeSelection,
  COMMAND_PRIORITY_HIGH,
  FORMAT_TEXT_COMMAND,
  KEY_ARROW_DOWN_COMMAND,
  KEY_ARROW_UP_COMMAND,
  KEY_ENTER_COMMAND,
  KEY_ESCAPE_COMMAND,
  REDO_COMMAND,
  UNDO_COMMAND,
  type LexicalNode,
  type TextFormatType,
} from 'lexical'
import { LexicalComposer } from '@lexical/react/LexicalComposer'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { RichTextPlugin } from '@lexical/react/LexicalRichTextPlugin'
import { ContentEditable } from '@lexical/react/LexicalContentEditable'
import { LexicalErrorBoundary } from '@lexical/react/LexicalErrorBoundary'
import { HistoryPlugin } from '@lexical/react/LexicalHistoryPlugin'
import { ListPlugin } from '@lexical/react/LexicalListPlugin'
import { LinkPlugin } from '@lexical/react/LexicalLinkPlugin'
import { MarkdownShortcutPlugin } from '@lexical/react/LexicalMarkdownShortcutPlugin'
import { OnChangePlugin } from '@lexical/react/LexicalOnChangePlugin'
import { DraggableBlockPlugin_EXPERIMENTAL as Draggable } from '@lexical/react/LexicalDraggableBlockPlugin'
import {
  $convertFromMarkdownString,
  $convertToMarkdownString,
  TRANSFORMERS,
  type Transformer,
} from '@lexical/markdown'
import { HeadingNode, QuoteNode } from '@lexical/rich-text'
import { ListItemNode, ListNode } from '@lexical/list'
import { LinkNode, TOGGLE_LINK_COMMAND } from '@lexical/link'
import { CodeNode } from '@lexical/code'
import { Schemas } from './fields'
import { BlockNode, isBlockNode } from './Shortcode'
import { create, parse, print } from './shortcodes'

function transformers(blocks: string[]): Transformer[] {
  return [
    {
      type: 'element',
      dependencies: [BlockNode],
      regExp: /^@@(\d+)@@$/,
      export: (n: LexicalNode) => (isBlockNode(n) ? n.source : null),
      replace: (parent, _children, match) => {
        parent.replace(new BlockNode(blocks[Number(match[1])]))
      },
    },
    ...TRANSFORMERS,
  ]
}

function fromMarkdown(md: string) {
  const blocks: string[] = []
  const hold = (source: string) => `\n@@${blocks.push(source) - 1}@@\n`
  const text = parse(md)
    .map((n) =>
      typeof n === 'string'
        ? n.replace(
            /(```[\s\S]*?```)|^(?:\|.*(?:\n\|.*)*|---+|<(?:[a-zA-Z][\w-]*)[^>]*>[\s\S]*)$/gm,
            (m, code) => code || hold(m),
          )
        : hold(print(n)),
    )
    .join('')
  $convertFromMarkdownString(text, transformers(blocks))
}

const toMarkdown = () =>
  $convertToMarkdownString(transformers([])).replace(/\{\{[<%].*?[%>]\}\}/g, (m) =>
    m.replace(/\\([_*`~\\])/g, '$1'),
  )

const STARTERS: Record<string, string> = {
  Text: '',
  'Heading 1': '# Heading',
  'Heading 2': '## Heading',
  'Heading 3': '### Heading',
  'Bulleted list': '- Item',
  'Numbered list': '1. Item',
  Quote: '> Quote',
  Code: '```\ncode\n```',
  Table: '| Column A | Column B |\n| --- | --- |\n| Value 1 | Value 2 |',
  Divider: '---',
}

interface SlashEntry {
  key: string
  label: string
  group: string
}

const PlusIcon = () => (
  <svg
    width="13"
    height="13"
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
  >
    <path d="M8 3v10M3 8h10" />
  </svg>
)
const GripIcon = () => (
  <svg width="12" height="14" viewBox="0 0 12 16" fill="currentColor">
    <circle cx="3.5" cy="3.5" r="1.2" />
    <circle cx="8.5" cy="3.5" r="1.2" />
    <circle cx="3.5" cy="8" r="1.2" />
    <circle cx="8.5" cy="8" r="1.2" />
    <circle cx="3.5" cy="12.5" r="1.2" />
    <circle cx="8.5" cy="12.5" r="1.2" />
  </svg>
)

function makeBlockFromKey(key: string, schemas: Record<string, any>): LexicalNode {
  const name = key.slice(2)
  if (key.startsWith('s:')) return new BlockNode(print(create(name, schemas[name])))
  if (key.startsWith('d:')) return new BlockNode(`{{< data file="${name}" >}}`)
  if (key === 'Table' || key === 'Divider') return new BlockNode(STARTERS[key])
  return $createParagraphNode()
}

function insertBlock(
  editor: ReturnType<typeof useLexicalComposerContext>[0],
  key: string,
  schemas: Record<string, any>,
  targetEl: HTMLElement | null,
  replaceCurrent = false,
) {
  editor.update(() => {
    const sel = $getSelection()
    const anchorNode =
      (targetEl && $getNearestNodeFromDOMNode(targetEl)) ||
      ($isRangeSelection(sel) ? sel.anchor.getNode().getTopLevelElement() : null) ||
      $getRoot().getLastChild()
    const node = makeBlockFromKey(key, schemas)
    if (replaceCurrent && anchorNode) anchorNode.replace(node)
    else if (anchorNode) anchorNode.insertAfter(node)
    else $getRoot().append(node)
    const src = STARTERS[key]
    if (node.getType() === 'paragraph' && src) $convertFromMarkdownString(src, TRANSFORMERS, node as any)
    else if (node.getType() === 'paragraph') (node as any).select()
    else {
      const p = $createParagraphNode()
      node.insertAfter(p)
      p.selectStart()
    }
  })
}

function BlockGutter({ anchor, data }: { anchor: HTMLElement; data: string[] }) {
  const [editor] = useLexicalComposerContext()
  const schemas = useContext(Schemas)
  const menu = useRef<HTMLDivElement>(null)
  const line = useRef<HTMLDivElement>(null)
  const target = useRef<HTMLElement | null>(null)

  const insertItems: MenuProps['items'] = [
    ...Object.keys(STARTERS).map((key) => ({ key, label: key })),
    ...(Object.keys(schemas).length
      ? [
          {
            type: 'group' as const,
            label: 'Shortcodes',
            children: Object.keys(schemas).map((n) => ({ key: 's:' + n, label: n })),
          },
        ]
      : []),
    ...(data.length
      ? [{ type: 'group' as const, label: 'Data', children: data.map((n) => ({ key: 'd:' + n, label: n })) }]
      : []),
  ]

  const blockMenuItems: MenuProps['items'] = [
    { key: 'act:up', label: 'Move up' },
    { key: 'act:down', label: 'Move down' },
    { key: 'act:dup', label: 'Duplicate block' },
    { type: 'divider', key: 'act:div' },
    { key: 'act:del', label: 'Delete block', danger: true },
  ]

  const runAction = (actionKey: string) => {
    editor.update(() => {
      const el = target.current
      if (!el) return
      const node = $getNearestNodeFromDOMNode(el)?.getTopLevelElement()
      if (!node) return
      if (actionKey === 'act:up') {
        const prev = node.getPreviousSibling()
        if (prev) prev.insertBefore(node)
      } else if (actionKey === 'act:down') {
        const next = node.getNextSibling()
        if (next) next.insertAfter(node)
      } else if (actionKey === 'act:dup') {
        if (isBlockNode(node)) node.insertAfter(new BlockNode(node.source))
        else {
          const clone = $createParagraphNode()
          $convertFromMarkdownString(node.getTextContent(), TRANSFORMERS, clone)
          node.insertAfter(clone)
        }
      } else if (actionKey === 'act:del') {
        const parent = node.getParent()
        node.remove()
        if (parent && parent.getChildrenSize() === 0) parent.append($createParagraphNode())
      }
    })
  }

  return (
    <Draggable
      anchorElem={anchor}
      menuRef={menu}
      targetLineRef={line}
      isOnMenu={(el) => !!el.closest('.grip, .ant-dropdown')}
      onElementChanged={(el) => {
        if (el) target.current = el
      }}
      menuComponent={
        <div ref={menu} className="grip">
          <Dropdown
            trigger={['click']}
            menu={{
              items: insertItems,
              onClick: ({ key }) => insertBlock(editor, key, schemas, target.current),
            }}
          >
            <Button type="text" size="small" aria-label="Insert block">
              <PlusIcon />
            </Button>
          </Dropdown>
          <Dropdown
            trigger={['click']}
            menu={{ items: blockMenuItems, onClick: ({ key }) => runAction(key) }}
          >
            <span className="grip-handle" title="Click for block actions or drag to reorder">
              <GripIcon />
            </span>
          </Dropdown>
        </div>
      }
      targetLineComponent={<div ref={line} className="line" />}
    />
  )
}

function SlashMenu({ data }: { data: string[] }) {
  const [editor] = useLexicalComposerContext()
  const schemas = useContext(Schemas)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [pos, setPos] = useState({ left: 0, top: 0 })
  const [active, setActive] = useState(0)

  const all = useMemo<SlashEntry[]>(
    () => [
      ...Object.keys(STARTERS).map((k) => ({ key: k, label: k, group: 'Basic' })),
      ...Object.keys(schemas).map((n) => ({ key: 's:' + n, label: n, group: 'Shortcode' })),
      ...data.map((n) => ({ key: 'd:' + n, label: n, group: 'Data' })),
    ],
    [schemas, data],
  )

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return q
      ? all.filter((item) => item.label.toLowerCase().includes(q) || item.group.toLowerCase().includes(q))
      : all
  }, [all, query])

  const apply = (item: SlashEntry) => {
    editor.update(() => {
      const sel = $getSelection()
      if ($isRangeSelection(sel)) {
        const top = sel.anchor.getNode().getTopLevelElement()
        const node = makeBlockFromKey(item.key, schemas)
        if (top) top.replace(node)
        else $getRoot().append(node)
        const src = STARTERS[item.key]
        if (node.getType() === 'paragraph' && src) $convertFromMarkdownString(src, TRANSFORMERS, node as any)
        else if (node.getType() === 'paragraph') (node as any).select()
        else {
          const p = $createParagraphNode()
          node.insertAfter(p)
          p.selectStart()
        }
      }
    })
    setOpen(false)
  }

  useEffect(() => {
    return editor.registerUpdateListener(({ editorState }) => {
      editorState.read(() => {
        const sel = $getSelection()
        if (!$isRangeSelection(sel) || !sel.isCollapsed()) {
          setOpen(false)
          return
        }
        const text = sel.anchor.getNode().getTextContent()
        const match = text.match(/^\/([^\s]*)$/)
        if (!match) {
          setOpen(false)
          return
        }
        const domSel = window.getSelection()
        if (domSel && domSel.rangeCount) {
          const rect = domSel.getRangeAt(0).getBoundingClientRect()
          setPos({ left: Math.max(8, rect.left), top: Math.min(window.innerHeight - 260, rect.bottom + 6) })
        }
        setQuery(match[1])
        setActive(0)
        setOpen(true)
      })
    })
  }, [editor])

  useEffect(() => {
    if (!open) return
    const offDown = editor.registerCommand(
      KEY_ARROW_DOWN_COMMAND,
      (e) => {
        e.preventDefault()
        setActive((i) => (filtered.length ? (i + 1) % filtered.length : 0))
        return true
      },
      COMMAND_PRIORITY_HIGH,
    )
    const offUp = editor.registerCommand(
      KEY_ARROW_UP_COMMAND,
      (e) => {
        e.preventDefault()
        setActive((i) => (filtered.length ? (i - 1 + filtered.length) % filtered.length : 0))
        return true
      },
      COMMAND_PRIORITY_HIGH,
    )
    const offEnter = editor.registerCommand(
      KEY_ENTER_COMMAND,
      (e) => {
        if (!filtered[active]) return false
        e?.preventDefault()
        apply(filtered[active])
        return true
      },
      COMMAND_PRIORITY_HIGH,
    )
    const offEsc = editor.registerCommand(
      KEY_ESCAPE_COMMAND,
      () => {
        setOpen(false)
        return true
      },
      COMMAND_PRIORITY_HIGH,
    )
    return () => {
      offDown()
      offUp()
      offEnter()
      offEsc()
    }
  }, [open, filtered, active, editor])

  if (!open || filtered.length === 0) return null
  return (
    <div className="slash-menu" style={pos} onMouseDown={(e) => e.preventDefault()}>
      {filtered.slice(0, 12).map((item, idx) => (
        <button
          key={item.key}
          type="button"
          className={`slash-item ${idx === active ? 'active' : ''}`}
          onMouseEnter={() => setActive(idx)}
          onClick={() => apply(item)}
        >
          <span>{item.label}</span>
          <span className="muted">{item.group}</span>
        </button>
      ))}
    </div>
  )
}

const FORMATS: [TextFormatType, string, string][] = [
  ['bold', 'B', 'Bold'],
  ['italic', 'I', 'Italic'],
  ['underline', 'U', 'Underline'],
  ['strikethrough', 'S', 'Strikethrough'],
  ['code', '<>', 'Inline code'],
]

function Toolbar() {
  const [editor] = useLexicalComposerContext()
  const [at, setAt] = useState<{ left: number; top: number } | null>(null)
  const [linking, setLinking] = useState(false)
  const [url, setUrl] = useState('')
  const [active, setActive] = useState<Record<string, boolean>>({})

  useEffect(
    () =>
      editor.registerUpdateListener(({ editorState }) =>
        editorState.read(() => {
          const s = $getSelection()
          const domSel = window.getSelection()
          const show = $isRangeSelection(s) && !s.isCollapsed() && !!domSel?.rangeCount
          if (!show || !domSel) {
            setAt(null)
            setLinking(false)
            return
          }
          const r = domSel.getRangeAt(0).getBoundingClientRect()
          setAt({ left: Math.max(8, r.left), top: Math.max(8, r.top - 44) })
          setActive({
            bold: s.hasFormat('bold'),
            italic: s.hasFormat('italic'),
            underline: s.hasFormat('underline'),
            strikethrough: s.hasFormat('strikethrough'),
            code: s.hasFormat('code'),
          })
        }),
      ),
    [editor],
  )

  if (!at) return null
  return (
    <div
      className="tip"
      style={at}
      onMouseDown={(e) => {
        if (!linking) e.preventDefault()
      }}
    >
      {linking ? (
        <div className="tip-link-row">
          <Input
            size="small"
            autoFocus
            placeholder="https://example.com"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            onPressEnter={() => {
              editor.dispatchCommand(TOGGLE_LINK_COMMAND, url.trim() || null)
              setLinking(false)
              setUrl('')
            }}
            style={{ width: 190 }}
          />
          <Button
            size="small"
            type="primary"
            onClick={() => {
              editor.dispatchCommand(TOGGLE_LINK_COMMAND, url.trim() || null)
              setLinking(false)
              setUrl('')
            }}
          >
            Set
          </Button>
          <Button
            size="small"
            onClick={() => {
              editor.dispatchCommand(TOGGLE_LINK_COMMAND, null)
              setLinking(false)
              setUrl('')
            }}
          >
            Unlink
          </Button>
        </div>
      ) : (
        <>
          {FORMATS.map(([f, label, title]) => (
            <Button
              key={f}
              title={title}
              className={active[f] ? 'active' : ''}
              onClick={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, f)}
            >
              {label}
            </Button>
          ))}
          <Button onClick={() => setLinking(true)}>Link</Button>
        </>
      )}
    </div>
  )
}

function UndoRedoBar({ words, readOnly }: { words: number; readOnly?: boolean }) {
  const [editor] = useLexicalComposerContext()
  return (
    <div className="editor-foot">
      <div className="toolbar-row" style={{ gap: 6 }}>
        {!readOnly && (
          <>
            <Button type="text" size="small" onClick={() => editor.dispatchCommand(UNDO_COMMAND, undefined)}>
              Undo
            </Button>
            <Button type="text" size="small" onClick={() => editor.dispatchCommand(REDO_COMMAND, undefined)}>
              Redo
            </Button>
            <span className="muted">·</span>
            <span className="muted">Type / to insert a block</span>
          </>
        )}
        {readOnly && <span>Read-only snapshot</span>}
      </div>
      <span>
        {words} words · {Math.max(1, Math.ceil(words / 220))} min read
      </span>
    </div>
  )
}

export default function Editor({
  markdown,
  readOnly,
  data,
  onChange,
}: {
  markdown: string
  readOnly?: boolean
  data: string[]
  onChange: (md: string) => void
}) {
  const [anchor, setAnchor] = useState<HTMLDivElement | null>(null)
  const [words, setWords] = useState(() => markdown.match(/\S+/g)?.length || 0)
  const last = useRef<string>('')
  const config = {
    namespace: 'driftwood',
    editable: !readOnly,
    onError: (e: Error) => {
      throw e
    },
    nodes: [HeadingNode, QuoteNode, ListNode, ListItemNode, LinkNode, CodeNode, BlockNode],
    editorState: () => {
      try {
        fromMarkdown(markdown)
      } catch {
        $getRoot().clear().append($createParagraphNode())
      }
      last.current = toMarkdown()
    },
  }
  const change = (state: { read: (fn: () => void) => void }) =>
    state.read(() => {
      const md = toMarkdown()
      setWords($getRoot().getTextContent().match(/\S+/g)?.length || 0)
      if (md !== last.current) onChange((last.current = md))
    })
  return (
    <LexicalComposer initialConfig={config}>
      <div className="doc" ref={setAnchor}>
        <RichTextPlugin
          contentEditable={<ContentEditable className="text" />}
          placeholder={<div className="editor-placeholder">Write something, or type / to add a block…</div>}
          ErrorBoundary={LexicalErrorBoundary}
        />
        {anchor && !readOnly && <BlockGutter anchor={anchor} data={data} />}
      </div>
      <HistoryPlugin />
      <ListPlugin />
      <LinkPlugin />
      <MarkdownShortcutPlugin transformers={TRANSFORMERS} />
      <OnChangePlugin onChange={change} ignoreSelectionChange />
      {!readOnly && <SlashMenu data={data} />}
      {!readOnly && <Toolbar />}
      <UndoRedoBar words={words} readOnly={readOnly} />
    </LexicalComposer>
  )
}
