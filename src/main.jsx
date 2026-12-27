import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  App as AntApp,
  Button,
  ConfigProvider,
  Dropdown,
  Empty,
  Form,
  Input,
  Layout,
  Menu,
  Spin,
  Table,
  theme,
} from 'antd'
import yaml from 'js-yaml'
import * as toml from 'smol-toml'
import Editor from './Editor'
import { Field, Schemas } from './Shortcode'
import { SCHEMA_PATH, blob, commit, get, load, set, withDefaults } from './store'
import SchemaEditor from './SchemaEditor'
import './style.css'

const go = (hash) => (location.hash = hash)
const link = (p) => (
  <a className="file-link" href={'#edit/' + encodeURIComponent(p)}>
    {p}
  </a>
)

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

function Page({ path, repo, drafts, save }) {
  const [source, setSource] = useState(!repo.at ? drafts[path] : undefined)
  useEffect(() => {
    if (source === undefined)
      (repo.files[path] ? blob(repo.site, repo.files[path]) : Promise.resolve('')).then(setSource)
  }, [])
  const [doc] = useState({})
  if (source === undefined)
    return (
      <div className="loading-state">
        <Spin />
      </div>
    )

  const header = (
    <div className="editor-bar">
      <a href="#dash" onClick={(e) => (e.preventDefault(), history.length > 1 ? history.back() : go('dash'))}>
        ← Back
      </a>
      <span className="editor-path">{path}</span>
    </div>
  )

  if (!path.endsWith('.md'))
    return (
      <div className="container">
        {header}
        <Input.TextArea
          className="raw-code"
          autoSize={{ minRows: 16 }}
          defaultValue={source}
          readOnly={!!repo.at}
          onChange={(e) => save(path, e.target.value)}
        />
      </div>
    )

  if (!doc.mark) {
    const m = source.match(/^(---|\+\+\+)\n([\s\S]*?)\n\1\n?/)
    doc.mark = m?.[1] || '---'
    doc.meta =
      (m && (doc.mark === '+++' ? toml.parse(m[2]) : yaml.load(m[2], { schema: yaml.JSON_SCHEMA }))) || {}
    doc.body = source.slice(m?.[0].length || 0).trim()
    doc.start = doc.body
  }
  const write = () => {
    const meta = (doc.mark === '+++' ? toml.stringify(doc.meta) : yaml.dump(doc.meta)).trim()
    save(path, `${doc.mark}\n${meta}\n${doc.mark}\n\n${doc.body}\n`)
  }
  const fields =
    repo.schema.collections
      .filter((c) => path.startsWith(c.pathPrefix + '/'))
      .sort((a, b) => b.pathPrefix.length - a.pathPrefix.length)[0]?.fields || []
  const extra = fields.filter((f) => f.key !== 'title')
  const data = Object.keys(repo.files).flatMap((p) => p.match(/^data\/(.+)\.(ya?ml|toml|json)$/)?.[1] || [])
  return (
    <div className="container-narrow">
      {header}
      <div className="editor-sheet">
        <Form
          layout="vertical"
          disabled={!!repo.at}
          initialValues={doc.meta}
          onValuesChange={(changed) => {
            Object.assign(doc.meta, changed)
            write()
          }}
        >
          <Form.Item name="title" style={{ marginBottom: 12 }}>
            <Input variant="borderless" className="title" placeholder="Untitled" />
          </Form.Item>
          {extra.length > 0 && (
            <div className="meta-grid">
              {extra.map((f) => (
                <Form.Item key={f.key} name={f.key} label={f.label}>
                  <Field field={f} />
                </Form.Item>
              ))}
            </div>
          )}
        </Form>
        <hr className="editor-divider" />
        <Editor
          markdown={doc.start}
          readOnly={!!repo.at}
          data={data}
          onChange={(body) => {
            doc.body = body
            write()
          }}
        />
      </div>
    </div>
  )
}

function Dashboard({ repo, drafts, inCollection, discard, submit }) {
  const [staged, setStaged] = useState([])
  const [msg, setMsg] = useState('')
  const changed = Object.keys(drafts)
  const commitNow = () => {
    if (!staged.length || !msg.trim()) return
    submit(staged, msg.trim()).then(() => {
      setStaged([])
      setMsg('')
    })
  }
  return (
    <div className="container">
      <div className="page-head">
        <div>
          <h1>Dashboard</h1>
          <p className="page-sub">
            {repo.site} · {repo.at ? `Viewing ${repo.at.slice(0, 7)}` : repo.branch}
          </p>
        </div>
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
        <span className="page-sub">{changed.length} modified</span>
      </div>
      <div className="panel">
        <Table
          rowKey="path"
          pagination={false}
          locale={{ emptyText: <Empty description="No uncommitted drafts" image={Empty.PRESENTED_IMAGE_SIMPLE} /> }}
          dataSource={changed.map((path) => ({ path }))}
          rowSelection={{ selectedRowKeys: staged, onChange: setStaged }}
          columns={[
            { title: 'File', dataIndex: 'path', render: link },
            {
              width: 96,
              align: 'right',
              render: (_, r) => (
                <a className="muted" onClick={() => confirm('Discard changes?') && discard([r.path])}>
                  Discard
                </a>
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
    </div>
  )
}

function Workspace({ dark, setDark }) {
  const { message } = AntApp.useApp()
  const [token, setToken] = useState(get('token'))
  const [sites, setSites] = useState(get('sites', []))
  const [target, setTarget] = useState({ site: get('site', sites[0]?.repo) })
  const [loaded, setRepo] = useState()
  const [drafts, setDrafts] = useState({})
  const [hash, setHash] = useState(location.hash)
  const [query, setQuery] = useState('')
  const draft = !loaded?.at && drafts[SCHEMA_PATH]
  let repo = loaded
  try {
    if (loaded && draft) repo = { ...loaded, schema: withDefaults(JSON.parse(draft)) }
  } catch {}
  const key = repo && `drafts.${repo.site}.${repo.branch}`
  const fail = (e) => message.error(e.message)

  useEffect(() => {
    onhashchange = () => {
      setHash(location.hash)
      setQuery('')
    }
  }, [])
  useEffect(() => {
    setRepo()
    if (token && target.site)
      load(target.site, target.branch, target.at).then((r) => {
        setDrafts(get(`drafts.${r.site}.${r.branch}`, {}))
        setRepo(r)
      }, fail)
  }, [token, target])

  const store = (next) => {
    set(key, next)
    setDrafts(next)
  }
  const save = (path, text) => store({ ...get(key, {}), [path]: text })
  const discard = (paths) =>
    store(Object.fromEntries(Object.entries(get(key, {})).filter(([p]) => !paths.includes(p))))
  const open = (site) => {
    set('site', site)
    setTarget({ site })
    go('dash')
  }
  const submit = (paths, text) =>
    commit(repo, drafts, paths, text).then(() => {
      discard(paths)
      setTarget({ ...target })
    }, fail)

  const [view, arg = ''] = hash.slice(1).split('/')
  const current = sites.find((s) => s.repo === target.site)
  const all = repo ? Object.keys({ ...repo.files, ...(repo.at ? {} : drafts) }).sort() : []
  const inCollection = (c) =>
    all.filter((p) => p.startsWith(c.pathPrefix + '/') && /\.(md|ya?ml|toml|json)$/.test(p))
  const collection = repo?.schema.collections.find((c) => c.id === arg)
  const list = (title, paths, extra) => {
    const shown = query ? paths.filter((p) => p.toLowerCase().includes(query.toLowerCase())) : paths
    return (
      <div className="container">
        <div className="page-head">
          <div>
            <h1>{title}</h1>
            <p className="page-sub">{shown.length} files</p>
          </div>
          <div className="toolbar-row">
            {paths.length > 5 && (
              <Input
                className="search-input"
                placeholder="Filter files..."
                allowClear
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            )}
            {extra}
          </div>
        </div>
        <div className="panel">
          <Table
            rowKey="path"
            pagination={{ pageSize: 20, hideOnSinglePage: true }}
            locale={{ emptyText: <Empty description="No files found" image={Empty.PRESENTED_IMAGE_SIMPLE} /> }}
            dataSource={shown.map((path) => ({ path }))}
            columns={[{ title: 'File', dataIndex: 'path', render: link }]}
          />
        </div>
      </div>
    )
  }

  const newPage = () => {
    const name = prompt('File name')?.trim().replace(/\s+/g, '-')
    if (!name) return
    const path = `${collection.pathPrefix}/${name}${name.includes('.') ? '' : '.md'}`
    if (!all.includes(path)) save(path, path.endsWith('.md') ? '---\ntitle: ""\ndraft: true\n---\n' : '')
    go('edit/' + encodeURIComponent(path))
  }

  let page
  if (!token)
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
  else if (!current || view === 'add' || view === 'settings')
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
  else if (!repo)
    page = (
      <div className="loading-state">
        <Spin />
      </div>
    )
  else if (view === 'schemas')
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
              message.success('Saved. Commit it from the dashboard.')
            }}
          />
        )}
      </div>
    )
  else if (view === 'edit')
    page = (
      <Page
        key={key + repo.at + arg}
        path={decodeURIComponent(arg)}
        repo={repo}
        drafts={drafts}
        save={save}
      />
    )
  else if (collection)
    page = list(
      collection.label,
      inCollection(collection),
      !repo.at && (
        <Button type="primary" onClick={newPage}>
          New page
        </Button>
      ),
    )
  else if (view === 'dash' || (!view && sites.length === 1))
    page = <Dashboard {...{ repo, drafts, inCollection, discard, submit }} />
  else
    page = list(
      'Pages',
      all.filter((p) => p.startsWith(repo.schema.contentPath + '/') && p.endsWith('.md')),
    )

  const dropdown = (label, items, onClick, className = 'header-btn') => (
    <Dropdown menu={{ items, onClick }} trigger={['click']}>
      <Button type="text" className={className}>
        {label}
      </Button>
    </Dropdown>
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
                    ? [
                        {
                          key: 'live',
                          label: (
                            <a href={current.url} target="_blank" rel="noopener">
                              Open live site
                            </a>
                          ),
                        },
                      ]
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
            {dropdown(
              <UserIcon />,
              [
                { key: 'dark', label: dark ? 'Light mode' : 'Dark mode' },
                { key: 'settings', label: 'Site settings' },
                { type: 'divider' },
                { key: 'out', label: 'Sign out' },
              ],
              ({ key }) =>
                key === 'dark'
                  ? setDark(!dark)
                  : key === 'settings'
                    ? go('settings')
                    : (localStorage.removeItem('dw.token'), setToken()),
              'avatar-btn',
            )}
          </div>
        </Layout.Header>
        <Layout className="app-body">
          {repo && (
            <Layout.Sider className="app-sider" width={224} breakpoint="md" collapsedWidth={0}>
              <Menu
                mode="inline"
                selectedKeys={[view === 'schemas' ? '_schemas' : arg || view || 'dash']}
                onClick={({ key }) => go(key === 'dash' || key === '_schemas' ? key.replace('_', '') : 'col/' + key)}
                items={[
                  { key: 'dash', label: 'Dashboard' },
                  ...repo.schema.collections
                    .filter((c) => c.visible !== false)
                    .map((c) => ({ key: c.id, label: c.label })),
                  { type: 'divider' },
                  { key: '_schemas', label: 'Schemas' },
                ]}
              />
            </Layout.Sider>
          )}
          <Layout.Content className="app-content">
            <Schemas.Provider
              value={{
                ...Object.fromEntries(
                  all.flatMap((p) => {
                    const n = p.match(/layouts\/_?shortcodes\/(.+)\.html$/)?.[1]
                    return n ? [[n, {}]] : []
                  }),
                ),
                ...repo?.schema.shortcodeSchemas,
              }}
            >
              {page}
            </Schemas.Provider>
          </Layout.Content>
        </Layout>
    </Layout>
  )
}

function App() {
  const [dark, setDark] = useState(get('dark', false))
  useEffect(() => {
    document.body.className = dark ? 'dark' : ''
    set('dark', dark)
  }, [dark])
  return (
    <ConfigProvider
      theme={{
        algorithm: dark ? theme.darkAlgorithm : theme.defaultAlgorithm,
        token: {
          colorPrimary: dark ? '#2d9aa6' : '#1f6f78',
          fontFamily: "'Plus Jakarta Sans', system-ui, -apple-system, sans-serif",
          borderRadius: 6,
          colorBgContainer: dark ? '#161920' : '#ffffff',
          colorBgLayout: dark ? '#0f1115' : '#f8f9fa',
          colorBorder: dark ? '#262b36' : '#e5e7eb',
        },
      }}
    >
      <AntApp>
        <Workspace dark={dark} setDark={setDark} />
      </AntApp>
    </ConfigProvider>
  )
}

createRoot(document.getElementById('root')).render(<App />)
