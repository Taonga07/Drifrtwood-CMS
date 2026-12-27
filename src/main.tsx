import { useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  App as AntApp,
  Button,
  ConfigProvider,
  Dropdown,
  Empty,
  Form,
  Input,
  InputNumber,
  Layout,
  Menu,
  Modal,
  Popconfirm,
  Segmented,
  Select,
  Spin,
  Switch,
  Table,
  theme,
} from 'antd'
import Editor from './Editor'
import { Field, Schemas } from './Shortcode'
import {
  SCHEMA_PATH,
  blob,
  commit,
  detectDataFormat,
  diffLines,
  get,
  joinFrontmatter,
  load,
  loadBucket,
  parseDataFile,
  saveBucket,
  set,
  splitFrontmatter,
  stringifyDataFile,
  withDefaults,
} from './store'
import SchemaEditor from './SchemaEditor'
import type { CmsConfig, DraftBucket, EditorMode, RepoState, SiteConfig } from './types'
import './style.css'

const go = (hash: string) => (location.hash = hash)
const fmtBytes = (n?: number) => (n == null ? '' : n < 1024 ? `${n} B` : `${(n / 1024).toFixed(1)} KB`)
const extOf = (p: string) => p.match(/\.[^./]+$/)?.[0].toLowerCase() || ''

const Logo = () => (
  <svg className="brand-mark" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
    <path d="M4 7c4-2 8 2 16 0M4 12c5-2 9 2 16 0M4 17c4-2 10 2 16 0" />
  </svg>
)
const Chevron = () => (
  <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
    <path d="M3 4.5l3 3 3-3" />
  </svg>
)
const UserIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
    <circle cx="12" cy="8" r="4" />
    <path d="M4 20c1.5-4 14.5-4 16 0" />
  </svg>
)

const NEW_TYPE_VALUES: Record<string, any> = {
  string: '',
  number: 0,
  boolean: false,
  array: [],
  object: {},
}

function cloneShape(val: any): any {
  if (Array.isArray(val)) return []
  if (val && typeof val === 'object') return Object.fromEntries(Object.entries(val).map(([k, v]) => [k, cloneShape(v)]))
  if (typeof val === 'number') return 0
  if (typeof val === 'boolean') return false
  return ''
}

function DataNodeEditor({
  value,
  onChange,
  readOnly,
  depth = 0,
}: {
  value: any
  onChange: (next: any) => void
  readOnly?: boolean
  depth?: number
}) {
  const [newKey, setNewKey] = useState('')
  const [newType, setNewType] = useState('string')

  if (Array.isArray(value)) {
    const move = (i: number, dir: -1 | 1) => {
      const j = i + dir
      if (j < 0 || j >= value.length) return
      const next = [...value]
      ;[next[i], next[j]] = [next[j], next[i]]
      onChange(next)
    }
    const addItem = (kind: string) => {
      const sample = value.length ? cloneShape(value[value.length - 1]) : NEW_TYPE_VALUES[kind]
      onChange([...value, kind === 'clone' ? sample : NEW_TYPE_VALUES[kind]])
    }
    return (
      <div className="data-branch">
        {value.map((item, i) => {
          const isComplex = item !== null && typeof item === 'object'
          return (
            <div className="data-item" key={i}>
              <div className="data-item-head">
                <span className="mono muted">[{i}]</span>
                {!isComplex && (
                  <div className="data-prim">
                    <DataNodeEditor
                      value={item}
                      readOnly={readOnly}
                      depth={depth + 1}
                      onChange={(nextVal) => {
                        const next = [...value]
                        next[i] = nextVal
                        onChange(next)
                      }}
                    />
                  </div>
                )}
                {!readOnly && (
                  <div className="block-actions">
                    <Button type="text" size="small" disabled={i === 0} onClick={() => move(i, -1)}>↑</Button>
                    <Button type="text" size="small" disabled={i === value.length - 1} onClick={() => move(i, 1)}>↓</Button>
                    <Button type="text" size="small" onClick={() => onChange([...value.slice(0, i + 1), structuredClone(item), ...value.slice(i + 1)])}>⧉</Button>
                    <Button type="text" size="small" danger onClick={() => onChange(value.filter((_, idx) => idx !== i))}>×</Button>
                  </div>
                )}
              </div>
              {isComplex && (
                <div className="data-nested">
                  <DataNodeEditor
                    value={item}
                    readOnly={readOnly}
                    depth={depth + 1}
                    onChange={(nextVal) => {
                      const next = [...value]
                      next[i] = nextVal
                      onChange(next)
                    }}
                  />
                </div>
              )}
            </div>
          )
        })}
        {!readOnly && (
          <div className="toolbar-row" style={{ marginTop: 6 }}>
            {value.length > 0 && (
              <Button size="small" onClick={() => addItem('clone')}>+ Add item</Button>
            )}
            <Select
              size="small"
              value={newType}
              onChange={setNewType}
              style={{ width: 100 }}
              options={Object.keys(NEW_TYPE_VALUES).map((k) => ({ value: k, label: k }))}
            />
            <Button size="small" onClick={() => addItem(newType)}>+ Add {newType}</Button>
          </div>
        )}
      </div>
    )
  }

  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, any>)
    const addKey = () => {
      const k = newKey.trim()
      if (!k || k in value) return
      onChange({ ...value, [k]: structuredClone(NEW_TYPE_VALUES[newType]) })
      setNewKey('')
    }
    const renameKey = (oldKey: string, nextKey: string) => {
      const clean = nextKey.trim()
      if (!clean || clean === oldKey || clean in value) return
      const next: Record<string, any> = {}
      for (const [k, v] of entries) next[k === oldKey ? clean : k] = v
      onChange(next)
    }
    return (
      <div className={depth === 0 ? 'data-root' : 'data-branch'}>
        {entries.map(([k, v]) => {
          const isComplex = v !== null && typeof v === 'object'
          return (
            <div className={isComplex ? 'data-group' : 'data-row'} key={k}>
              <div className="data-key-wrap">
                {readOnly ? (
                  <span className="mono data-key">{k}</span>
                ) : (
                  <Input
                    className="mono data-key-input"
                    size="small"
                    defaultValue={k}
                    onBlur={(e) => renameKey(k, e.target.value)}
                    onPressEnter={(e) => renameKey(k, (e.target as HTMLInputElement).value)}
                  />
                )}
                {!isComplex && (
                  <div className="data-prim">
                    <DataNodeEditor
                      value={v}
                      readOnly={readOnly}
                      depth={depth + 1}
                      onChange={(nextVal) => onChange({ ...value, [k]: nextVal })}
                    />
                  </div>
                )}
                {!readOnly && (
                  <Button
                    type="text"
                    size="small"
                    danger
                    title={`Delete ${k}`}
                    onClick={() => {
                      const next = { ...value }
                      delete next[k]
                      onChange(next)
                    }}
                  >
                    ×
                  </Button>
                )}
              </div>
              {isComplex && (
                <div className="data-nested">
                  <DataNodeEditor
                    value={v}
                    readOnly={readOnly}
                    depth={depth + 1}
                    onChange={(nextVal) => onChange({ ...value, [k]: nextVal })}
                  />
                </div>
              )}
            </div>
          )
        })}
        {!readOnly && (
          <div className="data-add-row">
            <Input
              size="small"
              placeholder="New key name"
              value={newKey}
              onChange={(e) => setNewKey(e.target.value)}
              onPressEnter={addKey}
              style={{ width: 170 }}
            />
            <Select
              size="small"
              value={newType}
              onChange={setNewType}
              style={{ width: 100 }}
              options={Object.keys(NEW_TYPE_VALUES).map((k) => ({ value: k, label: k }))}
            />
            <Button size="small" disabled={!newKey.trim()} onClick={addKey}>+ Add</Button>
          </div>
        )}
      </div>
    )
  }

  if (typeof value === 'boolean') {
    return <Switch size="small" disabled={readOnly} checked={value} onChange={onChange} />
  }
  if (typeof value === 'number') {
    return <InputNumber size="small" disabled={readOnly} value={value} onChange={(v) => onChange(v ?? 0)} style={{ width: '100%' }} />
  }
  if (typeof value === 'string' && value.includes('\n')) {
    return <Input.TextArea size="small" autoSize={{ minRows: 2 }} disabled={readOnly} value={value} onChange={(e) => onChange(e.target.value)} />
  }
  return (
    <Input
      size="small"
      disabled={readOnly}
      value={value == null ? '' : String(value)}
      placeholder={value === null ? 'null' : ''}
      onChange={(e) => onChange(e.target.value)}
    />
  )
}

function Page({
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
  const docRef = useRef<{ format: 'yaml' | 'toml' | 'json'; meta: Record<string, any>; body: string; start: string } | null>(null)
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
        <a href="#dash" onClick={(e) => (e.preventDefault(), history.length > 1 ? history.back() : go('dash'))}>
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
        {syntaxErr && <div className="sc-err" style={{ marginBottom: 8 }}>{syntaxErr}</div>}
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
              <Button size="small" onClick={() => setMode('raw')}>Fix syntax in Raw</Button>
            )}
          </div>
          {parsed.error ? (
            <div className="sc-err">Cannot parse {dataFormat.toUpperCase()}: {parsed.error}</div>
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

function FileFinder({
  title,
  paths,
  repo,
  drafts,
  extra,
}: {
  title: string
  paths: string[]
  repo: RepoState
  drafts: Record<string, string>
  extra?: React.ReactNode
}) {
  const [query, setQuery] = useState('')
  const [useRegex, setUseRegex] = useState(false)
  const [extFilter, setExtFilter] = useState<string>('all')
  const [statusFilter, setStatusFilter] = useState<'all' | 'modified' | 'clean'>('all')
  const [sortBy, setSortBy] = useState<'path' | 'name' | 'size' | 'title' | 'date'>('path')
  const [fmKey, setFmKey] = useState<string>('')
  const [fmOp, setFmOp] = useState<'equals' | 'contains' | 'regex' | 'exists' | 'neq'>('contains')
  const [fmVal, setFmVal] = useState<string>('')
  const [metaMap, setMetaMap] = useState<Record<string, Record<string, any>>>({})
  const [loadingMeta, setLoadingMeta] = useState(false)

  useEffect(() => {
    let cancelled = false
    const mdPaths = paths.filter((p) => p.endsWith('.md')).slice(0, 120)
    const missing = mdPaths.filter((p) => !(p in metaMap))
    if (!missing.length) return
    setLoadingMeta(true)
    Promise.all(
      missing.map(async (p) => {
        try {
          const text = p in drafts ? drafts[p] : repo.files[p] ? await blob(repo.site, repo.files[p]) : ''
          return [p, splitFrontmatter(text).meta] as const
        } catch {
          return [p, {}] as const
        }
      }),
    ).then((entries) => {
      if (cancelled) return
      setMetaMap((prev) => ({ ...prev, ...Object.fromEntries(entries) }))
      setLoadingMeta(false)
    })
    return () => {
      cancelled = true
    }
  }, [paths.join('|'), repo.site])

  const fmKeys = useMemo(() => {
    const keys = new Set<string>()
    paths.forEach((p) => {
      const m = metaMap[p]
      if (m) Object.keys(m).forEach((k) => keys.add(k))
    })
    return [...keys].sort()
  }, [paths, metaMap])

  const regexError = useMemo(() => {
    if (useRegex && query) {
      try {
        new RegExp(query, 'i')
      } catch (e: any) {
        return e.message
      }
    }
    if (fmKey && fmOp === 'regex' && fmVal) {
      try {
        new RegExp(fmVal, 'i')
      } catch (e: any) {
        return `Frontmatter regex: ${e.message}`
      }
    }
    return null
  }, [useRegex, query, fmKey, fmOp, fmVal])

  const filtered = useMemo(() => {
    let nameRe: RegExp | null = null
    if (useRegex && query) {
      try {
        nameRe = new RegExp(query, 'i')
      } catch {}
    }
    let valRe: RegExp | null = null
    if (fmKey && fmOp === 'regex' && fmVal) {
      try {
        valRe = new RegExp(fmVal, 'i')
      } catch {}
    }

    const out = paths.filter((p) => {
      const isMod = p in drafts
      if (statusFilter === 'modified' && !isMod) return false
      if (statusFilter === 'clean' && isMod) return false
      const ext = extOf(p)
      if (extFilter === '.yaml' && ext !== '.yaml' && ext !== '.yml') return false
      if (extFilter !== 'all' && extFilter !== '.yaml' && ext !== extFilter) return false

      const meta = metaMap[p] || {}
      if (query) {
        const hay = `${p} ${meta.title || ''}`
        if (useRegex) {
          if (nameRe && !nameRe.test(hay)) return false
        } else if (!hay.toLowerCase().includes(query.toLowerCase())) {
          return false
        }
      }

      if (fmKey.trim()) {
        const key = fmKey.trim()
        const raw = meta[key]
        const str = Array.isArray(raw) ? raw.join(', ') : raw == null ? '' : String(raw)
        if (fmOp === 'exists') return raw !== undefined && raw !== null && str !== ''
        if (!fmVal) return true
        if (fmOp === 'equals') return str.toLowerCase() === fmVal.toLowerCase()
        if (fmOp === 'neq') return str.toLowerCase() !== fmVal.toLowerCase()
        if (fmOp === 'contains') return str.toLowerCase().includes(fmVal.toLowerCase())
        if (fmOp === 'regex' && valRe) return valRe.test(str)
      }
      return true
    })

    return out.sort((a, b) => {
      if (sortBy === 'name') return (a.split('/').pop() || a).localeCompare(b.split('/').pop() || b)
      if (sortBy === 'size') return (repo.sizes[b] || 0) - (repo.sizes[a] || 0)
      if (sortBy === 'title') return String(metaMap[a]?.title || a).localeCompare(String(metaMap[b]?.title || b))
      if (sortBy === 'date') return String(metaMap[b]?.date || '').localeCompare(String(metaMap[a]?.date || ''))
      return a.localeCompare(b)
    })
  }, [paths, query, useRegex, extFilter, statusFilter, sortBy, fmKey, fmOp, fmVal, metaMap, drafts, repo.sizes])

  const resetFilters = () => {
    setQuery('')
    setUseRegex(false)
    setExtFilter('all')
    setStatusFilter('all')
    setFmKey('')
    setFmVal('')
  }

  const hasFilter = query || extFilter !== 'all' || statusFilter !== 'all' || fmKey

  return (
    <div className="container">
      <div className="page-head">
        <div>
          <h1>{title}</h1>
          <p className="page-sub">
            {filtered.length} of {paths.length} files{loadingMeta ? ' · indexing frontmatter…' : ''}
          </p>
        </div>
        <div className="toolbar-row">{extra}</div>
      </div>

      <div className="finder-bar">
        <div className="finder-row">
          <Input
            className="finder-search"
            placeholder={useRegex ? 'Regex pattern e.g. ^content/.*guide' : 'Search path or title…'}
            allowClear
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            status={regexError ? 'error' : undefined}
          />
          <Button type={useRegex ? 'primary' : 'default'} onClick={() => setUseRegex(!useRegex)} title="Toggle regex search">
            .*
          </Button>
          <Select
            value={extFilter}
            onChange={setExtFilter}
            style={{ width: 112 }}
            options={[
              { value: 'all', label: 'All types' },
              { value: '.md', label: '.md' },
              { value: '.yaml', label: '.yaml/.yml' },
              { value: '.toml', label: '.toml' },
              { value: '.json', label: '.json' },
            ]}
          />
          <Select
            value={statusFilter}
            onChange={setStatusFilter}
            style={{ width: 112 }}
            options={[
              { value: 'all', label: 'Any status' },
              { value: 'modified', label: 'Modified' },
              { value: 'clean', label: 'Clean' },
            ]}
          />
          <Select
            value={sortBy}
            onChange={setSortBy}
            style={{ width: 118 }}
            options={[
              { value: 'path', label: 'Sort: Path' },
              { value: 'name', label: 'Sort: Name' },
              { value: 'title', label: 'Sort: Title' },
              { value: 'date', label: 'Sort: Date' },
              { value: 'size', label: 'Sort: Size' },
            ]}
          />
        </div>

        <div className="finder-row">
          <Select
            showSearch
            allowClear
            placeholder="Frontmatter field"
            value={fmKey || undefined}
            onChange={(v) => setFmKey(v || '')}
            style={{ width: 175 }}
            options={fmKeys.map((k) => ({ value: k, label: k }))}
          />
          <Select
            value={fmOp}
            onChange={setFmOp}
            style={{ width: 122 }}
            disabled={!fmKey}
            options={[
              { value: 'contains', label: 'contains' },
              { value: 'equals', label: 'equals' },
              { value: 'neq', label: 'not equals' },
              { value: 'regex', label: 'matches regex' },
              { value: 'exists', label: 'exists' },
            ]}
          />
          <Input
            placeholder={fmOp === 'regex' ? 'e.g. ^(true|draft)$' : 'Filter value…'}
            disabled={!fmKey || fmOp === 'exists'}
            value={fmVal}
            onChange={(e) => setFmVal(e.target.value)}
            style={{ flex: 1, minWidth: 140 }}
          />
          {hasFilter && (
            <Button size="small" type="text" onClick={resetFilters}>
              Clear
            </Button>
          )}
        </div>
        {regexError && <div className="sc-err">{regexError}</div>}
      </div>

      <div className="panel">
        <Table
          rowKey="path"
          pagination={{ pageSize: 20, hideOnSinglePage: true }}
          locale={{ emptyText: <Empty description="No matching files" image={Empty.PRESENTED_IMAGE_SIMPLE} /> }}
          dataSource={filtered.map((path) => ({ path }))}
          columns={[
            {
              title: 'File',
              dataIndex: 'path',
              render: (p: string) => {
                const meta = metaMap[p]
                const isMod = p in drafts
                const bits: string[] = []
                if (meta?.date) bits.push(String(meta.date).slice(0, 10))
                if (meta?.draft === true || String(meta?.draft) === 'true') bits.push('draft')
                if (repo.sizes[p]) bits.push(fmtBytes(repo.sizes[p]))
                if (isMod) bits.push('modified')
                return (
                  <div className="finder-cell">
                    <a className="file-link" href={`#edit/${encodeURIComponent(p)}`}>
                      {meta?.title || p.split('/').pop()}
                    </a>
                    <div className="finder-meta">
                      <span className="mono">{p}</span>
                      {bits.length > 0 && <span> · {bits.join(' · ')}</span>}
                    </div>
                  </div>
                )
              },
            },
            {
              title: 'Open',
              width: 140,
              align: 'right',
              render: (_, r: { path: string }) => (
                <div className="toolbar-row" style={{ justifyContent: 'flex-end', gap: 6 }}>
                  {(r.path.endsWith('.md') || detectDataFormat(r.path)) && (
                    <Button size="small" href={`#edit/${encodeURIComponent(r.path)}`}>
                      GUI
                    </Button>
                  )}
                  <Button size="small" type="text" href={`#raw/${encodeURIComponent(r.path)}`}>
                    Raw
                  </Button>
                </div>
              ),
            },
          ]}
        />
      </div>
    </div>
  )
}

function Dashboard({
  repo,
  bucket,
  inCollection,
  setStaged,
  revert,
  submit,
  pull,
  pulling,
}: {
  repo: RepoState
  bucket: DraftBucket
  inCollection: (c: any) => string[]
  setStaged: (paths: string[]) => void
  revert: (paths: string[]) => void
  submit: (paths: string[], msg: string) => Promise<void>
  pull: () => void
  pulling: boolean
}) {
  const [msg, setMsg] = useState('')
  const [diffState, setDiffState] = useState<{ path: string; before: string; after: string } | null>(null)
  const changed = Object.keys(bucket.drafts).sort()
  const staged = bucket.staged.filter((p) => p in bucket.drafts)
  const conflicts = changed.filter(
    (p) => bucket.baseShas[p] !== undefined && (repo.files[p] ?? null) !== bucket.baseShas[p],
  )

  const openDiff = async (path: string) => {
    const before = repo.files[path] ? await blob(repo.site, repo.files[path]) : ''
    setDiffState({ path, before, after: bucket.drafts[path] })
  }

  const commitNow = () => {
    if (!staged.length || !msg.trim()) return
    submit(staged, msg.trim()).then(() => setMsg(''))
  }

  return (
    <div className="container">
      <div className="page-head">
        <div>
          <h1>{repo.schema.siteName || 'Dashboard'}</h1>
          <p className="page-sub">
            {repo.site} · {repo.at ? `Viewing ${repo.at.slice(0, 7)}` : repo.branch}
            {conflicts.length > 0 ? ` · ${conflicts.length} conflict(s)` : ''}
          </p>
        </div>
        <Button onClick={pull} loading={pulling}>
          Pull from GitHub
        </Button>
      </div>

      <div className="stat-grid">
        {repo.schema.dashboardWidgets.map((w) => {
          const c = repo.schema.collections.find((c) => c.id === w.collectionId)
          return (
            <button key={w.title} type="button" className="stat-card" onClick={() => c && go('col/' + c.id)}>
              <div className="stat-label">{w.title}</div>
              <div className="stat-value">{c ? inCollection(c).length : changed.length}</div>
            </button>
          )
        })}
      </div>

      <div className="section-head">
        <h2>Pending changes</h2>
        <div className="toolbar-row">
          <span className="page-sub">
            {staged.length} staged · {changed.length} total
          </span>
          {changed.length > 0 && (
            <>
              <Button size="small" onClick={() => setStaged(staged.length === changed.length ? [] : changed)}>
                {staged.length === changed.length ? 'Unstage all' : 'Stage all'}
              </Button>
              {staged.length > 0 && (
                <Popconfirm
                  title={`Revert ${staged.length} staged file(s) to GitHub version?`}
                  onConfirm={() => revert(staged)}
                >
                  <Button size="small" danger>
                    Revert staged ({staged.length})
                  </Button>
                </Popconfirm>
              )}
              <Popconfirm title="Revert ALL local drafts to GitHub version?" onConfirm={() => revert(changed)}>
                <Button size="small" type="text" danger>
                  Revert all
                </Button>
              </Popconfirm>
            </>
          )}
        </div>
      </div>

      <div className="panel">
        <Table
          rowKey="path"
          pagination={false}
          locale={{ emptyText: <Empty description="Everything is synced with GitHub" image={Empty.PRESENTED_IMAGE_SIMPLE} /> }}
          dataSource={changed.map((path) => ({ path }))}
          rowSelection={{ selectedRowKeys: staged, onChange: (keys) => setStaged(keys as string[]) }}
          columns={[
            {
              title: 'File',
              dataIndex: 'path',
              render: (p: string) => {
                const isNew = !(p in repo.files)
                const isConflict = conflicts.includes(p)
                return (
                  <div className="finder-cell">
                    <a className="file-link" href={`#edit/${encodeURIComponent(p)}`}>
                      {p}
                    </a>
                    <div className="finder-meta">
                      {isNew ? 'new file' : 'modified'}
                      {staged.includes(p) ? ' · staged' : ' · unstaged'}
                      {isConflict ? ' · remote changed (conflict)' : ''}
                    </div>
                  </div>
                )
              },
            },
            {
              width: 210,
              align: 'right',
              render: (_, r: { path: string }) => (
                <div className="toolbar-row" style={{ justifyContent: 'flex-end', gap: 4 }}>
                  <Button size="small" type="text" onClick={() => openDiff(r.path)}>
                    Diff
                  </Button>
                  <Button size="small" type="text" href={`#raw/${encodeURIComponent(r.path)}`}>
                    Raw
                  </Button>
                  <Popconfirm title="Revert this draft to GitHub version?" onConfirm={() => revert([r.path])}>
                    <Button size="small" type="text" danger>
                      Revert
                    </Button>
                  </Popconfirm>
                </div>
              ),
            },
          ]}
        />
      </div>

      {changed.length > 0 && (
        <div className="commit-bar">
          <Input
            placeholder="Describe your changes"
            value={msg}
            onChange={(e) => setMsg(e.target.value)}
            onPressEnter={commitNow}
          />
          <Button type="primary" disabled={!staged.length || !msg.trim()} onClick={commitNow}>
            Commit {staged.length} staged
          </Button>
        </div>
      )}

      <Modal
        open={!!diffState}
        onCancel={() => setDiffState(null)}
        footer={null}
        width={760}
        title={diffState ? `Diff: ${diffState.path}` : ''}
      >
        {diffState && (
          <pre className="diff-view">
            {diffLines(diffState.before, diffState.after).map((l, i) => (
              <div key={i} className={`diff-${l.type}`}>
                {l.type === 'add' ? '+ ' : l.type === 'del' ? '- ' : '  '}
                {l.text}
              </div>
            ))}
          </pre>
        )}
      </Modal>
    </div>
  )
}

function Workspace({
  dark,
  setDark,
  onSchemaTheme,
}: {
  dark: boolean
  setDark: (v: boolean) => void
  onSchemaTheme: (cfg: CmsConfig['theme']) => void
}) {
  const { message } = AntApp.useApp()
  const [token, setToken] = useState<string>(() => get('token', ''))
  const [sites, setSites] = useState<SiteConfig[]>(() => get('sites', []))
  const [target, setTarget] = useState<{ site?: string; branch?: string; at?: string }>({
    site: get('site', sites[0]?.repo),
  })
  const [loaded, setRepo] = useState<RepoState | undefined>()
  const [bucket, setBucket] = useState<DraftBucket>({ drafts: {}, baseShas: {}, staged: [] })
  const [pulling, setPulling] = useState(false)
  const [hash, setHash] = useState(location.hash)

  const draftSchema = !loaded?.at ? bucket.drafts[SCHEMA_PATH] : undefined
  const repo = useMemo(() => {
    if (!loaded || !draftSchema) return loaded
    try {
      return { ...loaded, schema: withDefaults(JSON.parse(draftSchema)) }
    } catch {
      return loaded
    }
  }, [loaded, draftSchema])
  const key = repo ? `${repo.site}.${repo.branch}` : ''
  const fail = (e: Error) => message.error(e.message)

  const themeJson = useMemo(() => (repo?.schema.theme ? JSON.stringify(repo.schema.theme) : ''), [repo?.schema.theme])
  const lastThemeJson = useRef<string>('')
  useEffect(() => {
    if (themeJson !== lastThemeJson.current) {
      lastThemeJson.current = themeJson
      onSchemaTheme(repo?.schema.theme)
    }
  }, [themeJson])

  useEffect(() => {
    onhashchange = () => setHash(location.hash)
  }, [])

  const fetchRepo = async (t = target, showToast = false) => {
    if (!token || !t.site) return
    setPulling(true)
    try {
      const r = await load(t.site, t.branch, t.at)
      const b = loadBucket(`${r.site}.${r.branch}`)
      setBucket(b)
      setRepo(r)
      if (showToast) {
        const conflicts = Object.keys(b.drafts).filter(
          (p) => b.baseShas[p] !== undefined && (r.files[p] ?? null) !== b.baseShas[p],
        )
        if (conflicts.length) message.warning(`Pulled latest. ${conflicts.length} draft(s) have remote conflicts.`)
        else message.success(`Synced ${r.branch} (${r.commits[0]?.sha.slice(0, 7) || 'latest'})`)
      }
    } catch (e: any) {
      fail(e)
    }
    setPulling(false)
  }

  useEffect(() => {
    setRepo(undefined)
    fetchRepo(target, false)
  }, [token, target])

  const updateBucket = (next: DraftBucket) => {
    if (!key) return
    setBucket(saveBucket(key, next))
  }

  const save = (path: string, text: string) => {
    if (!key || !repo) return
    const cur = loadBucket(key)
    const baseShas = { ...cur.baseShas }
    if (!(path in baseShas)) baseShas[path] = repo.files[path] ?? null
    const staged = cur.staged.includes(path) ? cur.staged : [...cur.staged, path]
    updateBucket({ drafts: { ...cur.drafts, [path]: text }, baseShas, staged })
  }

  const revert = (paths: string[]) => {
    if (!key) return
    const cur = loadBucket(key)
    const drafts = Object.fromEntries(Object.entries(cur.drafts).filter(([p]) => !paths.includes(p)))
    const staged = cur.staged.filter((p) => !paths.includes(p))
    updateBucket({ drafts, baseShas: cur.baseShas, staged })
    message.success(`Reverted ${paths.length} file(s)`)
  }

  const setStaged = (staged: string[]) => {
    if (!key) return
    const cur = loadBucket(key)
    updateBucket({ ...cur, staged })
  }

  const open = (site: string) => {
    set('site', site)
    setTarget({ site })
    go('dash')
  }

  const submit = async (paths: string[], text: string) => {
    if (!repo || !key) return
    await commit(repo, bucket.drafts, paths, text)
    const cur = loadBucket(key)
    const drafts = Object.fromEntries(Object.entries(cur.drafts).filter(([p]) => !paths.includes(p)))
    const staged = cur.staged.filter((p) => !paths.includes(p))
    updateBucket({ drafts, baseShas: cur.baseShas, staged })
    message.success(`Committed ${paths.length} file(s)`)
    await fetchRepo(target, false)
  }

  const [view, arg = ''] = hash.slice(1).split('/')
  const current = sites.find((s) => s.repo === target.site)
  const all = repo ? Object.keys({ ...repo.files, ...(repo.at ? {} : bucket.drafts) }).sort() : []
  const inCollection = (c: { pathPrefix: string }) =>
    all.filter((p) => p.startsWith(c.pathPrefix + '/') && /\.(md|ya?ml|toml|json)$/.test(p))
  const collection = repo?.schema.collections.find((c) => c.id === arg)

  const newPage = () => {
    if (!collection || !repo) return
    const name = prompt('File name')?.trim().replace(/\s+/g, '-')
    if (!name) return
    const isDataCol = collection.pathPrefix.startsWith(repo.schema.dataPath)
    const path = `${collection.pathPrefix}/${name}${name.includes('.') ? '' : isDataCol ? '.yaml' : '.md'}`
    if (!all.includes(path)) {
      const df = detectDataFormat(path)
      const starter = path.endsWith('.md')
        ? joinFrontmatter({ title: '', draft: true }, '', repo.schema.defaultFormat)
        : df
          ? stringifyDataFile({}, df)
          : ''
      save(path, starter)
    }
    go('edit/' + encodeURIComponent(path))
  }

  let page: React.ReactNode
  if (!token) {
    page = (
      <div className="auth-wrap">
        <div className="auth-card">
          <h1>Sign in to Driftwood</h1>
          <p>Enter a GitHub personal access token with Contents read and write access.</p>
          <Form
            layout="vertical"
            onFinish={(v) => {
              set('token', v.token)
              setToken(v.token)
            }}
          >
            <Form.Item name="token" label="GitHub token" rules={[{ required: true }]}>
              <Input.Password placeholder="ghp_..." />
            </Form.Item>
            <Button type="primary" htmlType="submit" block>
              Sign in
            </Button>
          </Form>
        </div>
      </div>
    )
  } else if (!current || view === 'add' || view === 'settings') {
    page = (
      <div className="auth-wrap">
        <div className="auth-card">
          <h1>{view === 'settings' ? 'Site settings' : 'Connect a repository'}</h1>
          <p>Link a Hugo repository on GitHub to edit pages and commit drafts.</p>
          <Form
            key={view}
            layout="vertical"
            initialValues={view === 'settings' ? current : {}}
            onFinish={(v) => {
              const next = [...sites.filter((s) => s.repo !== v.repo), v]
              set('sites', next)
              setSites(next)
              open(v.repo)
            }}
          >
            <Form.Item
              name="repo"
              label="Repository"
              rules={[{ required: true, pattern: /^[\w.-]+\/[\w.-]+$/, message: 'Use owner/name format' }]}
            >
              <Input placeholder="owner/repo" />
            </Form.Item>
            <Form.Item name="url" label="Live site URL" rules={[{ type: 'url' }]}>
              <Input placeholder="https://example.com" />
            </Form.Item>
            <Button type="primary" htmlType="submit" block>
              Save site
            </Button>
            {current && (
              <Button type="text" block style={{ marginTop: 8 }} onClick={() => go('dash')}>
                Cancel
              </Button>
            )}
          </Form>
        </div>
      </div>
    )
  } else if (!repo) {
    page = (
      <div className="loading-state">
        <Spin />
      </div>
    )
  } else if (view === 'schemas') {
    page = (
      <div className="container">
        {repo.at ? (
          <div className="loading-state">Switch back to a branch to edit schemas.</div>
        ) : (
          <SchemaEditor
            key={key}
            schema={repo.schema}
            files={repo.files}
            read={(sha) => blob(repo.site, sha)}
            onSave={(schema) => {
              save(SCHEMA_PATH, JSON.stringify(schema, null, 2) + '\n')
              message.success('Saved to drafts. Commit from the dashboard when ready.')
            }}
          />
        )}
      </div>
    )
  } else if (view === 'edit' || view === 'raw') {
    page = (
      <Page
        key={`${key}${repo.at}${arg}${view}`}
        path={decodeURIComponent(arg)}
        initialMode={view === 'raw' ? 'raw' : undefined}
        repo={repo}
        drafts={bucket.drafts}
        save={save}
      />
    )
  } else if (collection) {
    page = (
      <FileFinder
        title={collection.label}
        paths={inCollection(collection)}
        repo={repo}
        drafts={bucket.drafts}
        extra={
          !repo.at && (
            <Button type="primary" onClick={newPage}>
              New page
            </Button>
          )
        }
      />
    )
  } else if (view === 'dash' || (!view && sites.length === 1)) {
    page = (
      <Dashboard
        repo={repo}
        bucket={bucket}
        inCollection={inCollection}
        setStaged={setStaged}
        revert={revert}
        submit={submit}
        pull={() => fetchRepo(target, true)}
        pulling={pulling}
      />
    )
  } else {
    page = (
      <FileFinder
        title="All files"
        paths={all.filter((p) => /\.(md|ya?ml|toml|json)$/.test(p))}
        repo={repo}
        drafts={bucket.drafts}
      />
    )
  }

  const dropdown = (label: React.ReactNode, items: any[], onClick: (info: { key: string }) => void, className = 'header-btn') => (
    <Dropdown menu={{ items, onClick }} trigger={['click']}>
      <Button type="text" className={className}>
        {label}
      </Button>
    </Dropdown>
  )

  const activeMenuKey = view === 'schemas' ? '_schemas' : view === 'pages' ? '_pages' : arg || view || 'dash'
  const selectedMenuKeys = useMemo(() => [activeMenuKey], [activeMenuKey])
  const menuItems = useMemo(
    () =>
      repo
        ? [
            { key: 'dash', label: 'Dashboard' },
            ...repo.schema.collections
              .filter((c) => c.visible !== false)
              .map((c) => ({ key: c.id, label: c.label })),
            { key: '_pages', label: 'All files' },
            { type: 'divider' as const },
            { key: '_schemas', label: 'Schemas & Config' },
          ]
        : [],
    [repo?.schema.collections],
  )
  const schemasValue = useMemo(
    () => ({
      ...Object.fromEntries(
        all.flatMap((p) => {
          const n = p.match(new RegExp(`^${repo?.schema.layoutsPath || 'layouts'}/_?shortcodes/(.+)\\.html$`))?.[1]
          return n ? [[n, {}]] : []
        }),
      ),
      ...repo?.schema.shortcodeSchemas,
    }),
    [repo?.schema.shortcodeSchemas, repo?.schema.layoutsPath, repo?.files],
  )

  return (
    <Layout className="app-shell">
      <Layout.Header className="app-header">
        <a className="brand" href="#dash">
          <Logo />
          Driftwood
        </a>
        {current && (
          <>
            <span className="header-sep">/</span>
            {dropdown(
              <>
                {current.repo.split('/')[1]} <Chevron />
              </>,
              [
                ...sites.map((s) => ({ key: s.repo, label: s.repo })),
                { type: 'divider' },
                { key: 'add', label: 'Add site' },
                ...(current.url
                  ? [{ key: 'live', label: <a href={current.url} target="_blank" rel="noopener">Open live site</a> }]
                  : []),
              ],
              ({ key }) => (key === 'add' ? go('add') : key !== 'live' && open(key)),
            )}
          </>
        )}
        {repo && (
          <>
            <span className="header-sep">/</span>
            {dropdown(
              <>
                <span className="mono">{repo.at?.slice(0, 7) || repo.branch}</span> <Chevron />
              </>,
              [
                ...repo.branches.map((b) => ({ key: 'b:' + b.name, label: b.name })),
                { type: 'divider' },
                ...repo.commits.map((c) => ({
                  key: 'c:' + c.sha,
                  label: `${c.sha.slice(0, 7)} ${c.commit.message.split('\n')[0].slice(0, 40)}`,
                })),
              ],
              ({ key }) =>
                setTarget(
                  key[0] === 'b'
                    ? { site: repo.site, branch: key.slice(2) }
                    : { site: repo.site, branch: repo.branch, at: key.slice(2) },
                ),
            )}
          </>
        )}
        <div className="header-right">
          {repo && (
            <Button type="text" size="small" className="header-btn" loading={pulling} onClick={() => fetchRepo(target, true)}>
              Pull
            </Button>
          )}
          {dropdown(
            <UserIcon />,
            [
              { key: 'dark', label: dark ? 'Light mode' : 'Dark mode' },
              { key: 'settings', label: 'Site settings' },
              { key: 'schemas', label: 'Schemas & Theme' },
              { type: 'divider' },
              { key: 'out', label: 'Sign out' },
            ],
            ({ key }) =>
              key === 'dark'
                ? setDark(!dark)
                : key === 'settings'
                  ? go('settings')
                  : key === 'schemas'
                    ? go('schemas')
                    : (localStorage.removeItem('dw.token'), setToken('')),
            'avatar-btn',
          )}
        </div>
      </Layout.Header>
      <Layout className="app-body">
        {repo && (
          <Layout.Sider className="app-sider" width={224} breakpoint="md" collapsedWidth={0}>
            <Menu
              mode="inline"
              selectedKeys={selectedMenuKeys}
              onClick={({ key }) =>
                go(
                  key === 'dash' || key === '_schemas' || key === '_pages'
                    ? key.replace('_', '')
                    : 'col/' + key,
                )
              }
              items={menuItems}
            />
          </Layout.Sider>
        )}
        <Layout.Content className="app-content">
          <Schemas.Provider value={schemasValue}>{page}</Schemas.Provider>
        </Layout.Content>
      </Layout>
    </Layout>
  )
}

function App() {
  const [dark, setDark] = useState<boolean>(() => get('dark', false))
  const [themeCfg, setThemeCfg] = useState<CmsConfig['theme']>()

  useEffect(() => {
    document.body.className = dark ? 'dark' : ''
    set('dark', dark)
  }, [dark])

  const antdTheme = useMemo(() => {
    const algorithms = [dark ? theme.darkAlgorithm : theme.defaultAlgorithm]
    if (themeCfg?.compact) algorithms.push(theme.compactAlgorithm)
    return {
      algorithm: algorithms,
      token: {
        colorPrimary: dark ? '#2d9aa6' : '#1f6f78',
        fontFamily: "'Plus Jakarta Sans', system-ui, -apple-system, sans-serif",
        borderRadius: 6,
        colorBgContainer: dark ? '#161920' : '#ffffff',
        colorBgLayout: dark ? '#0f1115' : '#f8f9fa',
        colorBorder: dark ? '#262b36' : '#e5e7eb',
        wireframe: !!themeCfg?.wireframe,
        ...(themeCfg?.token || {}),
        ...(dark ? themeCfg?.darkToken || {} : {}),
      },
      components: themeCfg?.components,
    }
  }, [dark, themeCfg])

  return (
    <ConfigProvider theme={antdTheme}>
      <AntApp>
        <Workspace dark={dark} setDark={setDark} onSchemaTheme={setThemeCfg} />
      </AntApp>
    </ConfigProvider>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
