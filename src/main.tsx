import { useEffect, useMemo, useRef, useState, lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { App as AntApp, Button, ConfigProvider, Dropdown, Empty, Form, Input, Layout, Menu, Popconfirm, Spin, theme } from 'antd'
import { Schemas } from './fields'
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
import { isLocalSite, pickLocalFolder } from './local'
import type { CmsConfig, DraftBucket, RepoState, SiteConfig } from './types'
import type { CollectionSchema } from './types'
import QuickOpen from './QuickOpen'
import { applyLayouts, layoutChanges } from './schema'
import './style.css'

const SchemaEditor = lazy(() => import('./SchemaEditor'))
const ConfigEditor = lazy(() => import('./SchemaEditor').then((m) => ({ default: m.ConfigEditor })))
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
    if (!t.site || (!isLocalSite(t.site) && !token)) return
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
          message.warning(
            `${r.local ? 'Reloaded folder' : 'Pulled latest'}. ${conflicts.length} draft(s) changed on disk/remote.`,
          )
        else
          message.success(
            r.local
              ? `Reloaded ${r.site.replace(/^local:/, '')}`
              : `Synced ${r.branch} (${r.commits[0]?.sha.slice(0, 7) || 'latest'})`,
          )
      }
    } catch (e: any) {
      if (isLocalSite(t.site)) {
        setRepo(undefined)
        if (showToast) fail(e)
      } else {
        fail(e)
      }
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

  const openLocalFolder = async () => {
    try {
      const picked = await pickLocalFolder()
      if (!picked) return
      const next = [...sites.filter((s) => s.repo !== picked.site), { repo: picked.site }]
      set('sites', next)
      setSites(next)
      set('site', picked.site)
      setTarget({ site: picked.site })
      go('dash')
      message.success(
        picked.readonly
          ? `Opened ${picked.name} (edits download when saved)`
          : `Opened ${picked.name} (direct disk write enabled)`,
      )
    } catch (e: any) {
      fail(e)
    }
  }

  const submit = async (paths: string[], text: string) => {
    if (!repo || !key) return
    await commit(repo, bucket.drafts, paths, text)
    const cur = loadBucket(key)
    const drafts = Object.fromEntries(Object.entries(cur.drafts).filter(([p]) => !paths.includes(p)))
    const staged = cur.staged.filter((p) => !paths.includes(p))
    updateBucket({ drafts, baseShas: cur.baseShas, staged })
    message.success(
      repo.local
        ? repo.readonly
          ? `Downloaded ${paths.length} file(s)`
          : `Saved ${paths.length} file(s) to folder`
        : `Committed ${paths.length} file(s)`,
    )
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

  const removeSite = (siteRepo: string) => {
    const next = sites.filter((s) => s.repo !== siteRepo)
    set('sites', next)
    setSites(next)
    if (target.site === siteRepo) {
      const fallback = next[0]?.repo
      set('site', fallback || '')
      setTarget({ site: fallback })
    }
    message.success('Removed site')
  }

  const usingLocal = isLocalSite(target.site)
  let page: React.ReactNode
  if (view === 'sites') {
    page = (
      <div className="container">
        <div className="page-head">
          <div>
            <h1>Websites</h1>
            <p className="page-sub">
              {sites.length} connected {sites.length === 1 ? 'site' : 'sites'}
            </p>
          </div>
          <div className="toolbar-row">
            <Button onClick={openLocalFolder}>Open local folder</Button>
            <Button type="primary" onClick={() => go('add')}>
              Add GitHub site
            </Button>
          </div>
        </div>
        {sites.length === 0 ? (
          <div className="panel" style={{ padding: 48 }}>
            <Empty description="No websites connected yet" image={Empty.PRESENTED_IMAGE_SIMPLE} />
          </div>
        ) : (
          <div className="stat-grid">
            {sites.map((s) => {
              const local = isLocalSite(s.repo)
              const name = local ? s.repo.replace(/^local:/, '') : s.repo.split('/')[1] || s.repo
              const active = s.repo === target.site
              return (
                <div
                  key={s.repo}
                  className="stat-card"
                  style={active ? { borderColor: 'var(--accent)' } : undefined}
                  onClick={() => open(s.repo)}
                >
                  <div className="schema-card-head" style={{ marginBottom: 6 }}>
                    <span className="stat-label">{local ? 'Local folder' : 'GitHub'}</span>
                    <Popconfirm
                      title={`Remove ${name} from list?`}
                      onConfirm={(e) => {
                        e?.stopPropagation()
                        removeSite(s.repo)
                      }}
                      onCancel={(e) => e?.stopPropagation()}
                    >
                      <button
                        type="button"
                        className="remove-link"
                        onClick={(e) => e.stopPropagation()}
                      >
                        Remove
                      </button>
                    </Popconfirm>
                  </div>
                  <div style={{ fontSize: 17, fontWeight: 700, letterSpacing: '-0.02em' }}>{name}</div>
                  <div className="finder-meta mono" style={{ marginTop: 4, wordBreak: 'break-all' }}>
                    {local ? s.repo.replace(/^local:/, '') : s.repo}
                  </div>
                  {s.url && (
                    <div style={{ marginTop: 8, fontSize: 12.5 }}>
                      <a href={s.url} target="_blank" rel="noopener" onClick={(e) => e.stopPropagation()}>
                        Open live site
                      </a>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>
    )
  } else if (!token && !usingLocal) {
    page = (
      <div className="auth-wrap">
        <div className="auth-card">
          <h1>Sign in to Driftwood</h1>
          <p>Enter a GitHub personal access token, or open a Hugo project directly from your computer.</p>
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
              Sign in with GitHub
            </Button>
          </Form>
          <div style={{ textAlign: 'center', margin: '12px 0', color: 'var(--muted)', fontSize: 12 }}>or</div>
          <Button block onClick={openLocalFolder}>
            Open local folder
          </Button>
        </div>
      </div>
    )
  } else if (!current || view === 'add' || view === 'settings') {
    page = (
      <div className="auth-wrap">
        <div className="auth-card">
          <h1>{view === 'settings' ? 'Site settings' : 'Connect a site'}</h1>
          <p>Link a Hugo repository on GitHub or open a local folder to edit pages and data files.</p>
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
            <Button block style={{ marginTop: 8 }} onClick={openLocalFolder}>
              Open local folder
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
  } else if (!repo && usingLocal && !pulling) {
    page = (
      <div className="auth-wrap">
        <div className="auth-card">
          <h1>Reopen local folder</h1>
          <p>
            Select <strong>{target.site?.replace(/^local:/, '')}</strong> again to continue editing its files.
          </p>
          <Button type="primary" block onClick={openLocalFolder}>
            Open local folder
          </Button>
          <Button type="text" block style={{ marginTop: 8 }} onClick={() => go('add')}>
            Connect GitHub repository
          </Button>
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
            onSave={async (patch) => {
              const merged = { ...(base?.schema || repo.schema), ...patch }
              const read = async (p: string) => bucket.drafts[p] ?? (await blob(repo.site, repo.files[p]))
              const changes = await layoutChanges(merged, repo.files, read)
              Object.entries(changes).forEach(([path, text]) => save(path, text))
              message.success('Saved schemas to drafts. Commit from the dashboard when ready.')
            }}
          />
        )}
      </div>
    )
  } else if (view === 'config') {
    page = (
      <div className="container">
        {repo.at ? (
          <div className="loading-state">Switch back to a branch to edit config.</div>
        ) : (
          <ConfigEditor
            key={key}
            schema={repo.schema}
            files={repo.files}
            drafts={bucket.drafts}
            read={(sha) => blob(repo.site, sha)}
            onSaveConfig={(patch) => {
              const merged = { ...(base?.schema || repo.schema), ...patch }
              save(SCHEMA_PATH, JSON.stringify(merged, null, 2) + '\n')
              message.success('Saved CMS config to drafts. Commit from the dashboard when ready.')
            }}
            onSaveFile={save}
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

  const activeMenuKey =
    view === 'schemas'
      ? '_schemas'
      : view === 'config'
        ? '_config'
        : view === 'pages'
          ? '_pages'
          : arg || view || 'dash'
  const selectedMenuKeys = useMemo(() => [activeMenuKey], [activeMenuKey])
  const menuItems = useMemo(
    () =>
      repo
        ? [
            { key: 'dash', label: 'Dashboard' },
            ...sidebar(repo.schema.collections),
            { key: '_pages', label: 'All files' },
            { type: 'divider' as const, key: '_div_1' },
            { key: '_schemas', label: 'Schemas' },
            { key: '_config', label: 'Config' },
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
        <a className="brand" href="#sites" title="Websites">
          <Logo />
          Driftwood
        </a>
        {current && (
          <>
            <span className="header-sep">/</span>
            {dropdown(
              <>
                {isLocalSite(current.repo) ? current.repo.replace(/^local:/, '') : current.repo.split('/')[1]}{' '}
                <Chevron />
              </>,
              [
                ...sites.map((s) => ({
                  key: s.repo,
                  label: isLocalSite(s.repo) ? `${s.repo.replace(/^local:/, '')} (local)` : s.repo,
                })),
                { type: 'divider', key: '_div_sites' },
                { key: 'local', label: 'Open local folder' },
                { key: 'add', label: 'Add GitHub site' },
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
              ({ key }) =>
                key === 'local'
                  ? openLocalFolder()
                  : key === 'add'
                    ? go('add')
                    : key !== 'live' && open(key),
            )}
          </>
        )}
        {repo && !repo.local && (
          <>
            <span className="header-sep">/</span>
            {dropdown(
              <>
                <span className="mono">{repo.at?.slice(0, 7) || repo.branch}</span> <Chevron />
              </>,
              [
                ...repo.branches.map((b) => ({ key: 'b:' + b.name, label: b.name })),
                { type: 'divider', key: '_div_branch' },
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
        {repo && repo.local && (
          <>
            <span className="header-sep">/</span>
            <span className="mono muted" style={{ fontSize: 12 }}>
              {repo.readonly ? 'local snapshot' : 'local'}
            </span>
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
              {repo.local ? 'Reload' : 'Pull'}
            </Button>
          )}
          {dropdown(
            <UserIcon />,
            [
              { key: 'dark', label: dark ? 'Light mode' : 'Dark mode' },
              { key: 'settings', label: 'Site settings' },
              { key: 'schemas', label: 'Schemas' },
              { key: 'config', label: 'Config' },
              { type: 'divider', key: '_div_user' },
              { key: 'out', label: 'Sign out' },
            ],
            ({ key }) =>
              key === 'dark'
                ? setDark(!dark)
                : key === 'settings'
                  ? go('settings')
                  : key === 'schemas'
                    ? go('schemas')
                    : key === 'config'
                      ? go('config')
                      : (localStorage.removeItem('dw.token'), setToken('')),
            'avatar-btn',
          )}
        </div>
      </Layout.Header>
      <Layout className="app-body">
        {repo && view !== 'sites' && (
          <Layout.Sider className="app-sider" width={224} breakpoint="md" collapsedWidth={0}>
            <Menu
              mode="inline"
              selectedKeys={selectedMenuKeys}
              onClick={({ key }) =>
                go(
                  key === 'dash' || key === '_schemas' || key === '_config' || key === '_pages'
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
