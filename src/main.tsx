import { useEffect, useMemo, useRef, useState, lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { App as AntApp, Button, ConfigProvider, Dropdown, Form, Input, Layout, Menu, Spin, theme } from 'antd'
import { Schemas } from './Shortcode'
import {
  SCHEMA_PATH,
  blob,
  commit,
  detectDataFormat,
  get,
  joinFrontmatter,
  load,
  loadBucket,
  saveBucket,
  set,
  stringifyDataFile,
  withDefaults,
} from './store'
import { withDraft, withoutDrafts } from './drafts'
import type { CmsConfig, DraftBucket, RepoState, SiteConfig } from './types'
import type { CollectionSchema } from './types'
import QuickOpen from './QuickOpen'
import { applyLayouts, layoutChanges } from './schema'
import './style.css'

const SchemaEditor = lazy(() => import('./SchemaEditor'))
import { Dashboard } from './Dashboard'
import { FileFinder } from './FileFinder'
import { Page } from './Page'
import { go } from './shared'

const Logo = () => (
  <svg
    className="brand-mark"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
  >
    <path d="M4 7c4-2 8 2 16 0M4 12c5-2 9 2 16 0M4 17c4-2 10 2 16 0" />
  </svg>
)
const Chevron = () => (
  <svg
    width="12"
    height="12"
    viewBox="0 0 12 12"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.6"
    strokeLinecap="round"
  >
    <path d="M3 4.5l3 3 3-3" />
  </svg>
)
const UserIcon = () => (
  <svg
    width="15"
    height="15"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
  >
    <circle cx="12" cy="8" r="4" />
    <path d="M4 20c1.5-4 14.5-4 16 0" />
  </svg>
)

function sidebar(collections: CollectionSchema[]) {
  const items: any[] = []
  for (const c of collections.filter((c) => c.visible !== false)) {
    const item = { key: c.id, label: c.label }
    if (!c.group) items.push(item)
    else {
      let group = items.find((i) => i.key === 'g:' + c.group)
      if (!group) items.push((group = { key: 'g:' + c.group, label: c.group, type: 'group', children: [] }))
      group.children.push(item)
    }
  }
  return items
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
  const base = useMemo(() => {
    if (!loaded || !draftSchema) return loaded
    try {
      return { ...loaded, schema: withDefaults(JSON.parse(draftSchema)) }
    } catch {
      return loaded
    }
  }, [loaded, draftSchema])
  // headers in layout files, including uncommitted ones, override schemas.json
  const repo = useMemo(
    () =>
      base && {
        ...base,
        schema: applyLayouts(base.schema, { ...base.layouts, ...(!base.at && bucket.drafts) }),
      },
    [base, bucket.drafts],
  )
  const key = repo ? `${repo.site}.${repo.branch}` : ''
  const fail = (e: Error) => message.error(e.message)

  const themeJson = useMemo(
    () => (repo?.schema.theme ? JSON.stringify(repo.schema.theme) : ''),
    [repo?.schema.theme],
  )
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

  const latest = useRef(0)
  const fetchRepo = async (t = target, showToast = false) => {
    if (!token || !t.site) return
    const request = ++latest.current
    setPulling(true)
    try {
      const r = await load(t.site, t.branch, t.at)
      if (request !== latest.current) return
      const b = loadBucket(`${r.site}.${r.branch}`)
      setBucket(b)
      setRepo(r)
      if (showToast) {
        const conflicts = Object.keys(b.drafts).filter(
          (p) => b.baseShas[p] !== undefined && (r.files[p] ?? null) !== b.baseShas[p],
        )
        if (conflicts.length)
          message.warning(`Pulled latest. ${conflicts.length} draft(s) have remote conflicts.`)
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
    if (key && repo) updateBucket(withDraft(loadBucket(key), path, text, repo.files[path]))
  }

  const revert = (paths: string[]) => {
    if (!key) return
    updateBucket(withoutDrafts(loadBucket(key), paths))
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
            onSave={async (schema) => {
              const read = async (p: string) => bucket.drafts[p] ?? (await blob(repo.site, repo.files[p]))
              const changes = await layoutChanges(schema, repo.files, read)
              Object.entries(changes).forEach(([path, text]) => save(path, text))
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

  const dropdown = (
    label: React.ReactNode,
    items: any[],
    onClick: (info: { key: string }) => void,
    className = 'header-btn',
  ) => (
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
            ...sidebar(repo.schema.collections),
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
          const n = p.match(
            new RegExp(`^${repo?.schema.layoutsPath || 'layouts'}/_?shortcodes/(.+)\\.html$`),
          )?.[1]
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
          <QuickOpen paths={all} />
          {repo && (
            <Button
              type="text"
              size="small"
              className="header-btn"
              loading={pulling}
              onClick={() => fetchRepo(target, true)}
            >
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
          <Suspense fallback={<Spin className="loading-state" />}>
            <Schemas.Provider value={schemasValue}>{page}</Schemas.Provider>
          </Suspense>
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
