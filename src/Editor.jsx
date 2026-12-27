import { useContext, useEffect, useRef, useState } from 'react'
import { Button, Dropdown } from 'antd'
import {
  $createParagraphNode,
  $getNearestNodeFromDOMNode,
  $getRoot,
  $getSelection,
  $isRangeSelection,
  FORMAT_TEXT_COMMAND,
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
import { $convertFromMarkdownString, $convertToMarkdownString, TRANSFORMERS } from '@lexical/markdown'
import { HeadingNode, QuoteNode } from '@lexical/rich-text'
import { ListItemNode, ListNode } from '@lexical/list'
import { LinkNode, TOGGLE_LINK_COMMAND } from '@lexical/link'
import { CodeNode } from '@lexical/code'
import { BlockNode, Schemas } from './Shortcode'
import { create, parse, print } from './shortcodes'

function transformers(blocks) {
  return [
    {
      type: 'element',
      dependencies: [BlockNode],
      regExp: /^@@(\d+)@@$/,
      export: (n) => (n instanceof BlockNode ? n.source : null),
      replace: (parent, _, match) => parent.replace(new BlockNode(blocks[match[1]])),
    },
    ...TRANSFORMERS,
  ]
}
function fromMarkdown(md) {
  const blocks = []
  const hold = (source) => `\n@@${blocks.push(source) - 1}@@\n`
  const text = parse(md)
    .map((n) =>
      typeof n === 'string'
        ? n.replace(/(```[\s\S]*?```)|^(?:\|.*(?:\n\|.*)*|---|<.+)$/gm, (m, code) => code || hold(m))
        : hold(print(n)),
    )
    .join('')
  $convertFromMarkdownString(text, transformers(blocks))
}
const toMarkdown = () =>
  $convertToMarkdownString(transformers([])).replace(/\{\{[<%].*?[%>]\}\}/g, (m) =>
    m.replace(/\\([_*`~\\])/g, '$1'),
  )

const STARTERS = {
  Text: '',
  'Heading 1': '# Heading',
  'Heading 2': '## Heading',
  'Bulleted list': '- Item',
  'Numbered list': '1. Item',
  Quote: '> Quote',
  Code: '```\ncode\n```',
  Table: '| A | B |\n| - | - |\n|   |   |',
  Divider: '---',
}

const PlusIcon = () => (
  <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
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

function Blocks({ anchor, data }) {
  const [editor] = useLexicalComposerContext()
  const schemas = useContext(Schemas)
  const menu = useRef(null),
    line = useRef(null),
    target = useRef(null)
  const items = [
    ...Object.keys(STARTERS).map((key) => ({ key, label: key })),
    ...(Object.keys(schemas).length
      ? [{ type: 'group', label: 'Shortcodes', children: Object.keys(schemas).map((n) => ({ key: 's:' + n, label: n })) }]
      : []),
    ...(data.length ? [{ type: 'group', label: 'Data', children: data.map((n) => ({ key: 'd:' + n, label: n })) }] : []),
  ]
  const add = ({ key }) =>
    editor.update(() => {
      const name = key.slice(2)
      const source = key.startsWith('s:')
        ? print(create(name, schemas[name]))
        : key.startsWith('d:')
          ? `{{< data file="${name}" >}}`
          : STARTERS[key]
      const after =
        (target.current && $getNearestNodeFromDOMNode(target.current)) || $getRoot().getLastChild()
      let node = $createParagraphNode()
      if (key.includes(':') || key === 'Table' || key === 'Divider') node = new BlockNode(source)
      after.insertAfter(node)
      if (node.getType() === 'paragraph' && source) $convertFromMarkdownString(source, TRANSFORMERS, node)
      else if (node.getType() === 'paragraph') node.select()
    })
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
          <Dropdown trigger={['click']} menu={{ items, onClick: add }}>
            <Button type="text" size="small" aria-label="Insert block">
              <PlusIcon />
            </Button>
          </Dropdown>
          <span style={{ display: 'inline-flex', padding: '0 2px' }}>
            <GripIcon />
          </span>
        </div>
      }
      targetLineComponent={<div ref={line} className="line" />}
    />
  )
}

const FORMATS = [
  ['bold', 'B'],
  ['italic', 'I'],
  ['strikethrough', 'S'],
  ['code', '<>'],
]

function Toolbar() {
  const [editor] = useLexicalComposerContext()
  const [at, setAt] = useState()
  useEffect(
    () =>
      editor.registerUpdateListener(({ editorState }) =>
        editorState.read(() => {
          const s = $getSelection()
          const show = $isRangeSelection(s) && !s.isCollapsed() && getSelection().rangeCount
          const r = show && getSelection().getRangeAt(0).getBoundingClientRect()
          setAt(r && { left: Math.max(8, r.left), top: Math.max(8, r.top - 42) })
        }),
      ),
    [editor],
  )
  return (
    at && (
      <div className="tip" style={at} onMouseDown={(e) => e.preventDefault()}>
        {FORMATS.map(([f, label]) => (
          <Button key={f} title={f} onClick={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, f)}>
            {label}
          </Button>
        ))}
        <Button
          onClick={() => {
            const url = prompt('Link URL')
            url && editor.dispatchCommand(TOGGLE_LINK_COMMAND, url)
          }}
        >
          Link
        </Button>
      </div>
    )
  )
}

export default function Editor({ markdown, readOnly, data, onChange }) {
  const [anchor, setAnchor] = useState()
  const [words, setWords] = useState(() => markdown.match(/\S+/g)?.length || 0)
  const last = useRef()
  const config = {
    namespace: 'driftwood',
    editable: !readOnly,
    onError: (e) => {
      throw e
    },
    nodes: [HeadingNode, QuoteNode, ListNode, ListItemNode, LinkNode, CodeNode, BlockNode],
    editorState: () => {
      fromMarkdown(markdown)
      last.current = toMarkdown()
    },
  }
  const change = (state) =>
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
          ErrorBoundary={LexicalErrorBoundary}
        />
        {anchor && !readOnly && <Blocks anchor={anchor} data={data} />}
      </div>
      <HistoryPlugin />
      <ListPlugin />
      <LinkPlugin />
      <MarkdownShortcutPlugin transformers={TRANSFORMERS} />
      <OnChangePlugin onChange={change} ignoreSelectionChange />
      {!readOnly && <Toolbar />}
      <div className="editor-foot">
        <span>{readOnly ? 'Read-only snapshot' : 'Autosaved locally'}</span>
        <span>
          {words} words · {Math.max(1, Math.ceil(words / 220))} min read
        </span>
      </div>
    </LexicalComposer>
  )
}
