import { useEffect, useMemo, useState } from 'react'
import { Button, Empty, Input, Select, Table } from 'antd'
import { blob, detectDataFormat, splitFrontmatter } from './store'
import type { RepoState } from './types'
import { fmtBytes, extOf } from './shared'

export function byFolder(paths: string[]) {
  const folders = new Map<string, { path: string; children: { path: string }[] }>()
  for (const path of paths) {
    const folder = path.slice(0, path.lastIndexOf('/') + 1) || './'
    if (!folders.has(folder)) folders.set(folder, { path: folder, children: [] })
    folders.get(folder).children.push({ path })
  }
  return [...folders.values()]
}

export function FileFinder({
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
      if (sortBy === 'title')
        return String(metaMap[a]?.title || a).localeCompare(String(metaMap[b]?.title || b))
      if (sortBy === 'date')
        return String(metaMap[b]?.date || '').localeCompare(String(metaMap[a]?.date || ''))
      return a.localeCompare(b)
    })
  }, [
    paths,
    query,
    useRegex,
    extFilter,
    statusFilter,
    sortBy,
    fmKey,
    fmOp,
    fmVal,
    metaMap,
    drafts,
    repo.sizes,
  ])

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
          <Button
            type={useRegex ? 'primary' : 'default'}
            onClick={() => setUseRegex(!useRegex)}
            title="Toggle regex search"
          >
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
          locale={{
            emptyText: <Empty description="No matching files" image={Empty.PRESENTED_IMAGE_SIMPLE} />,
          }}
          key={hasFilter ? 'filtered' : 'all'}
          expandable={{ defaultExpandAllRows: !!hasFilter }}
          dataSource={byFolder(filtered)}
          columns={[
            {
              title: 'File',
              dataIndex: 'path',
              render: (p: string) => {
                if (p.endsWith('/')) return <b>{p}</b>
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
              render: (_, r: { path: string }) =>
                !r.path.endsWith('/') && (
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

// rows grouped under their parent folder, keeping the current sort order
