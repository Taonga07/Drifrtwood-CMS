import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Button,
  Card,
  ConfigProvider,
  Dropdown,
  Form,
  Input,
  Layout,
  Menu,
  Space,
  Statistic,
  Table,
  message,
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
const link = (p) => <a href={'#edit/' + encodeURIComponent(p)}>{p}</a>

function Page({ path, repo, drafts, save }) {
  const [source, setSource] = useState(!repo.at ? drafts[path] : undefined)
  useEffect(() => {
    if (source === undefined)
      (repo.files[path] ? blob(repo.site, repo.files[path]) : Promise.resolve('')).then(setSource)
  }, [])
  const [doc] = useState({})
  if (source === undefined) return 'Loading'
  if (!path.endsWith('.md'))
    return (
      <Input.TextArea
        autoSize
        defaultValue={source}
        readOnly={!!repo.at}
        onChange={(e) => save(path, e.target.value)}
      />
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
  const fields = repo.schema.collections
    .filter((c) => path.startsWith(c.pathPrefix + '/'))
    .sort((a, b) => b.pathPrefix.length - a.pathPrefix.length)[0]?.fields || []
  const data = Object.keys(repo.files).flatMap((p) => p.match(/^data\/(.+)\.(ya?ml|toml|json)$/)?.[1] || [])
  return (
    <>
      <Form
        layout="vertical"
        disabled={!!repo.at}
        initialValues={doc.meta}
        onValuesChange={(changed) => {
          Object.assign(doc.meta, changed)
          write()
        }}
      >
        <Form.Item name="title">
          <Input variant="borderless" className="title" placeholder="Untitled" />
        </Form.Item>
        {fields
          .filter((f) => f.key !== 'title')
          .map((f) => (
            <Form.Item key={f.key} name={f.key} label={f.label}>
              <Field field={f} />
            </Form.Item>
          ))}
      </Form>
      <Editor
        markdown={doc.start}
        readOnly={!!repo.at}
        data={data}
        onChange={(body) => {
          doc.body = body
          write()
        }}
      />
    </>
  )
}

function Dashboard({ repo, drafts, inCollection, discard, submit }) {
  const [staged, setStaged] = useState([])
  const changed = Object.keys(drafts)
  return (
    <>
      <Space wrap>
        {repo.schema.dashboardWidgets.map((w) => {
          const c = repo.schema.collections.find((c) => c.id === w.collectionId)
          return (
            <Card key={w.title} hoverable onClick={() => c && go('col/' + c.id)}>
              <Statistic title={w.title} value={c ? inCollection(c).length : changed.length} />
            </Card>
          )
        })}
      </Space>
      <h2>Changes</h2>
      <Table
        rowKey="path"
        pagination={false}
        dataSource={changed.map((path) => ({ path }))}
        rowSelection={{ selectedRowKeys: staged, onChange: setStaged }}
        columns={[
          { title: 'File', dataIndex: 'path', render: link },
          {
            render: (_, r) => <a onClick={() => confirm('Discard changes?') && discard([r.path])}>Discard</a>,
          },
        ]}
      />
      <Input.Search
        placeholder="Commit message"
        enterButton={`Commit ${staged.length} staged`}
        onSearch={(text) => staged.length && text && submit(staged, text).then(() => setStaged([]))}
      />
    </>
  )
}

function App() {
  const [dark, setDark] = useState(get('dark', false))
  const [token, setToken] = useState(get('token'))
  const [sites, setSites] = useState(get('sites', []))
  const [target, setTarget] = useState({ site: get('site', sites[0]?.repo) })
  const [loaded, setRepo] = useState()
  const [drafts, setDrafts] = useState({})
  const [hash, setHash] = useState(location.hash)
  // an uncommitted schema draft takes effect straight away
  const draft = !loaded?.at && drafts[SCHEMA_PATH]
  let repo = loaded
  try {
    if (loaded && draft) repo = { ...loaded, schema: withDefaults(JSON.parse(draft)) }
  } catch {} // half-typed JSON: keep the committed schema
  const key = repo && `drafts.${repo.site}.${repo.branch}`
  const fail = (e) => message.error(e.message)

  useEffect(() => {
    onhashchange = () => setHash(location.hash)
  }, [])
  useEffect(() => {
    document.body.className = dark ? 'dark' : ''
    set('dark', dark)
  }, [dark])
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
  const list = (paths) => (
    <Table
      rowKey="path"
      dataSource={paths.map((path) => ({ path }))}
      columns={[{ title: 'Page', dataIndex: 'path', render: link }]}
    />
  )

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
      <Form
        layout="vertical"
        onFinish={(v) => {
          set('token', v.token)
          setToken(v.token)
        }}
      >
        <Form.Item name="token" label="GitHub token (Contents read and write)" rules={[{ required: true }]}>
          <Input.Password />
        </Form.Item>
        <Button htmlType="submit">Sign in</Button>
      </Form>
    )
  else if (!current || view === 'add' || view === 'settings')
    page = (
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
          label="Repository (owner/name)"
          rules={[{ required: true, pattern: /^[\w.-]+\/[\w.-]+$/ }]}
        >
          <Input />
        </Form.Item>
        <Form.Item name="url" label="Live site URL" rules={[{ type: 'url' }]}>
          <Input />
        </Form.Item>
        <Button htmlType="submit">Save site</Button>
      </Form>
    )
  else if (!repo) page = 'Loading'
  else if (view === 'schemas')
    page = repo.at ? (
      'Switch back to a branch to edit schemas.'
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
    page = (
      <>
        {!repo.at && <Button onClick={newPage}>New page</Button>}
        {list(inCollection(collection))}
      </>
    )
  else if (view === 'dash' || (!view && sites.length === 1))
    page = <Dashboard {...{ repo, drafts, inCollection, discard, submit }} />
  else page = list(all.filter((p) => p.startsWith(repo.schema.contentPath + '/') && p.endsWith('.md')))

  const dropdown = (label, items, onClick) => (
    <Dropdown menu={{ items, onClick }}>
      <Button type="text">{label}</Button>
    </Dropdown>
  )
  return (
    <ConfigProvider
      theme={{
        algorithm: dark ? theme.darkAlgorithm : theme.defaultAlgorithm,
        token: { colorPrimary: '#1f6f78' },
      }}
    >
      <Layout>
        <Layout.Header>
          <a href="#pages">
            <b>Driftwood</b>
          </a>
          {current &&
            dropdown(
              current.repo.split('/')[1],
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
          {repo &&
            dropdown(
              repo.at?.slice(0, 7) || repo.branch,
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
          <span className="user">
            {dropdown(
              '👤',
              [
                { key: 'dark', label: 'Toggle dark mode' },
                { key: 'settings', label: 'Settings' },
                { key: 'out', label: 'Sign out' },
              ],
              ({ key }) =>
                key === 'dark'
                  ? setDark(!dark)
                  : key === 'settings'
                    ? go('settings')
                    : (localStorage.removeItem('dw.token'), setToken()),
            )}
          </span>
        </Layout.Header>
        <Layout>
          {repo && (
            <Layout.Sider breakpoint="md" collapsedWidth={0} theme={dark ? 'dark' : 'light'}>
              <Menu
                selectedKeys={[view === 'schemas' ? '_schemas' : arg || view]}
                onClick={({ key }) => go(key === 'dash' || key === '_schemas' ? key.replace('_', '') : 'col/' + key)}
                items={[
                  { key: 'dash', label: 'Dashboard' },
                  ...repo.schema.collections
                    .filter((c) => c.visible !== false)
                    .map((c) => ({ key: c.id, label: c.label })),
                  { key: '_schemas', label: 'Schemas' },
                ]}
              />
            </Layout.Sider>
          )}
          <Layout.Content>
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
    </ConfigProvider>
  )
}

createRoot(document.getElementById('root')).render(<App />)
