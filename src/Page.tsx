import { useEffect, useRef, useState, lazy } from 'react'
import { App as AntApp, Button, Form, Input, Segmented, Spin } from 'antd'
const Editor = lazy(() => import('./Editor'))
import { Field } from './Shortcode'
import {
  blob,
  detectDataFormat,
  joinFrontmatter,
  parseDataFile,
  splitFrontmatter,
  stringifyDataFile,
} from './store'
import type { EditorMode, RepoState } from './types'
import { DataNodeEditor } from './DataNodeEditor'
import { go } from './shared'

export function Page({
  path,
  initialMode,
  repo,
  drafts,
  save,
}: {
  path: string
  initialMode?: EditorMode
  repo: RepoState
  drafts: Record<string, string>
  save: (path: string, text: string) => void
}) {
  const { message } = AntApp.useApp()
  const isMd = path.endsWith('.md')
  const dataFormat = !isMd ? detectDataFormat(path) : null
  const hasGui = isMd || !!dataFormat
  const [source, setSource] = useState<string | undefined>(() => (!repo.at ? drafts[path] : undefined))
  const [mode, setMode] = useState<EditorMode>(() =>
    !hasGui ? 'raw' : initialMode || repo.schema.defaultEditorMode || 'gui',
  )
  const [dirty, setDirty] = useState(false)
  const docRef = useRef<{
    format: 'yaml' | 'toml' | 'json'
    meta: Record<string, any>
    body: string
    start: string
  } | null>(null)
  const rawRef = useRef<string>('')

  useEffect(() => {
    if (source === undefined) {
      const p = repo.files[path] ? blob(repo.site, repo.files[path]) : Promise.resolve('')
      p.then((s) => {
        rawRef.current = s
        setSource(s)
      })
    } else {
      rawRef.current = source
    }
  }, [path, repo.site])

  if (source === undefined) {
    return (
      <div className="loading-state">
        <Spin />
      </div>
    )
  }

  if (isMd && !docRef.current) {
    const parsed = splitFrontmatter(source, repo.schema.defaultFormat)
    docRef.current = { ...parsed, start: parsed.body }
  }

  const autosave = repo.schema.autosave !== false
  const persist = (text: string) => {
    rawRef.current = text
    setSource(text)
    if (autosave) {
      save(path, text)
      setDirty(false)
    } else {
      setDirty(true)
    }
  }
  const writeMd = () => {
    const d = docRef.current!
    persist(joinFrontmatter(d.meta, d.body, d.format))
  }
  const switchMode = (next: EditorMode) => {
    if (next === 'gui' && isMd) {
      const parsed = splitFrontmatter(rawRef.current, repo.schema.defaultFormat)
      docRef.current = { ...parsed, start: parsed.body }
    }
    setMode(next)
  }

  const header = (
    <div className="editor-bar">
      <div className="toolbar-row">
        <a
          href="#dash"
          onClick={(e) => (e.preventDefault(), history.length > 1 ? history.back() : go('dash'))}
        >
          ← Back
        </a>
        <span className="editor-path">{path}</span>
      </div>
      <div className="toolbar-row">
        {!autosave && dirty && !repo.at && (
          <Button
            type="primary"
            size="small"
            onClick={() => {
              save(path, rawRef.current)
              setDirty(false)
              message.success('Draft saved')
            }}
          >
            Save draft
          </Button>
        )}
        {hasGui && (
          <Segmented
            size="small"
            value={mode}
            onChange={(v) => switchMode(v as EditorMode)}
            options={[
              { value: 'gui', label: 'GUI' },
              { value: 'raw', label: 'Raw' },
            ]}
          />
        )}
      </div>
    </div>
  )

  if (!hasGui || mode === 'raw') {
    const syntaxErr = dataFormat ? parseDataFile(source, dataFormat).error : null
    return (
      <div className="container">
        {header}
        {syntaxErr && (
          <div className="sc-err" style={{ marginBottom: 8 }}>
            {syntaxErr}
          </div>
        )}
        <Input.TextArea
          className="raw-code"
          autoSize={{ minRows: 18 }}
          value={source}
          readOnly={!!repo.at}
          onChange={(e) => persist(e.target.value)}
        />
      </div>
    )
  }

  if (dataFormat) {
    const parsed = parseDataFile(source, dataFormat)
    return (
      <div className="container">
        {header}
        <div className="data-sheet">
          <div className="schema-card-head" style={{ marginBottom: 14 }}>
            <span className="mono muted">{dataFormat.toUpperCase()} data editor</span>
            {parsed.error && (
              <Button size="small" onClick={() => setMode('raw')}>
                Fix syntax in Raw
              </Button>
            )}
          </div>
          {parsed.error ? (
            <div className="sc-err">
              Cannot parse {dataFormat.toUpperCase()}: {parsed.error}
            </div>
          ) : (
            <DataNodeEditor
              value={parsed.value}
              readOnly={!!repo.at}
              onChange={(nextVal) => persist(stringifyDataFile(nextVal, dataFormat))}
            />
          )}
        </div>
      </div>
    )
  }

  const doc = docRef.current!
  const fields =
    repo.schema.collections
      .filter((c) => path.startsWith(c.pathPrefix + '/'))
      .sort((a, b) => b.pathPrefix.length - a.pathPrefix.length)[0]?.fields || []
  const extra = fields.filter((f) => f.key !== 'title')
  const data = Object.keys(repo.files).flatMap((p) => {
    const m = p.match(new RegExp(`^${repo.schema.dataPath}/(.+)\\.(ya?ml|toml|json)$`))
    return m ? [m[1]] : []
  })

  return (
    <div className="container-narrow">
      {header}
      <div className="editor-sheet">
        <Form
          key={`${path}-${doc.start.length}`}
          layout="vertical"
          disabled={!!repo.at}
          initialValues={doc.meta}
          onValuesChange={(changed) => {
            Object.assign(doc.meta, changed)
            writeMd()
          }}
        >
          <Form.Item name="title" style={{ marginBottom: 12 }}>
            <Input variant="borderless" className="title" placeholder="Untitled" />
          </Form.Item>
          {extra.length > 0 && (
            <div className="meta-grid">
              {extra.map((f) => (
                <Form.Item key={f.key} name={f.key} label={f.label || f.key}>
                  <Field field={f} />
                </Form.Item>
              ))}
            </div>
          )}
        </Form>
        <hr className="editor-divider" />
        <Editor
          key={`${path}-${mode}-${doc.start.length}`}
          markdown={doc.start}
          readOnly={!!repo.at}
          data={data}
          onChange={(body) => {
            doc.body = body
            writeMd()
          }}
        />
      </div>
    </div>
  )
}
