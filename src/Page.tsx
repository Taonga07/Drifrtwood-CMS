import { useEffect, useRef, useState, lazy } from 'react'
import { App as AntApp, Button, Form, Input, Segmented, Spin } from 'antd'
const Editor = lazy(() => import('./Editor'))
import { Field } from './fields'
import {
  blob,
  detectDataFormat,
  joinFrontmatter,
  matchDataSchema,
  matchTemplateSchema,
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
  const dataMatch = dataFormat ? matchDataSchema(path, repo.schema) : null
  const dataFields = dataMatch?.schema.fields || []
  const hasDataForm = !!dataFormat && dataFields.length > 0
  const hasGui = isMd || !!dataFormat
  const [source, setSource] = useState<string | undefined>(() => (!repo.at ? drafts[path] : undefined))
  const [mode, setMode] = useState<EditorMode>(() =>
    !hasGui ? 'raw' : initialMode || repo.schema.defaultEditorMode || 'gui',
  )
  const [dataView, setDataView] = useState<'form' | 'tree'>(() => (hasDataForm ? 'form' : 'tree'))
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
            value={hasDataForm && mode === 'gui' ? dataView : mode}
            onChange={(v) => {
              if (hasDataForm && (v === 'form' || v === 'tree')) {
                setDataView(v)
                switchMode('gui')
              } else {
                switchMode(v as EditorMode)
              }
            }}
            options={
              hasDataForm
                ? [
                    { value: 'form', label: 'Form' },
                    { value: 'tree', label: 'Tree' },
                    { value: 'raw', label: 'Raw' },
                  ]
                : [
                    { value: 'gui', label: 'GUI' },
                    { value: 'raw', label: 'Raw' },
                  ]
            }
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
    const isPlainObj = parsed.value !== null && typeof parsed.value === 'object' && !Array.isArray(parsed.value)
    const showForm = hasDataForm && dataView === 'form' && isPlainObj
    return (
      <div className="container">
        {header}
        <div className="data-sheet">
          <div className="schema-card-head" style={{ marginBottom: 14 }}>
            <div className="toolbar-row">
              <span className="mono muted">{dataFormat.toUpperCase()} data editor</span>
              {dataMatch && (
                <span className="muted" style={{ fontSize: 12 }}>
                  {dataMatch.schema.label || dataMatch.key}
                </span>
              )}
            </div>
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
          ) : showForm ? (
            <>
              {dataMatch?.schema.description && (
                <p className="page-sub" style={{ marginBottom: 14 }}>
                  {dataMatch.schema.description}
                </p>
              )}
              <Form
                key={`${path}-data-form`}
                layout="vertical"
                disabled={!!repo.at}
                initialValues={parsed.value}
                onValuesChange={(changed) => {
                  const nextVal = { ...parsed.value, ...changed }
                  persist(stringifyDataFile(nextVal, dataFormat))
                }}
              >
                <div className="meta-grid">
                  {dataFields.map((f) => (
                    <Form.Item key={f.key} name={f.key} label={f.label || f.key}>
                      <Field field={f} />
                    </Form.Item>
                  ))}
                </div>
              </Form>
            </>
          ) : (
            <>
              {hasDataForm && dataView === 'form' && !isPlainObj && (
                <p className="page-sub" style={{ marginBottom: 12 }}>
                  Showing tree view because the root value is not a key-value object.
                </p>
              )}
              <DataNodeEditor
                value={parsed.value}
                readOnly={!!repo.at}
                onChange={(nextVal) => persist(stringifyDataFile(nextVal, dataFormat))}
              />
            </>
          )}
        </div>
      </div>
    )
  }

  const doc = docRef.current!
  const matchedCol = repo.schema.collections
    .filter((c) => path.startsWith(c.pathPrefix + '/'))
    .sort((a, b) => b.pathPrefix.length - a.pathPrefix.length)[0]
  const matchedTpl =
    !matchedCol || !(matchedCol.fields && matchedCol.fields.length)
      ? matchTemplateSchema(path, repo.schema)
      : null
  const fields = (matchedTpl?.fields?.length ? matchedTpl.fields : matchedCol?.fields) || []
  const extra = fields.filter((f) => f.key !== 'title')
  const data = Object.keys(repo.files).flatMap((p) => {
    const m = p.match(new RegExp(`^${repo.schema.dataPath}/(.+)\\.(ya?ml|toml|json)$`))
    return m ? [m[1]] : []
  })

  return (
    <div className="container-narrow">
      {header}
      <div className="editor-sheet">
        {matchedTpl && (
          <div className="muted" style={{ fontSize: 12, marginBottom: 8 }}>
            Template: {matchedTpl.label || matchedTpl.id}
          </div>
        )}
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
