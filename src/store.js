// GitHub access, local drafts and the loaded repository
export const get = (k, d) => JSON.parse(localStorage.getItem('dw.' + k)) ?? d
export const set = (k, v) => localStorage.setItem('dw.' + k, JSON.stringify(v))

async function api(site, path, body, method = body ? 'POST' : 'GET') {
  const res = await fetch(`https://api.github.com/repos/${site}${path}`, {
    method,
    cache: 'no-store',
    headers: { Authorization: 'Bearer ' + get('token') },
    body: body && JSON.stringify(body),
  })
  if (!res.ok) throw Error(`GitHub ${res.status}: ${(await res.json()).message}`)
  return res.json()
}

export async function blob(site, sha) {
  const { content } = await api(site, '/git/blobs/' + sha)
  return new TextDecoder().decode(Uint8Array.from(atob(content.replace(/\n/g, '')), (c) => c.charCodeAt(0)))
}

export async function load(site, branch, at) {
  const branches = await api(site, '/branches?per_page=100')
  if (!branches.some((b) => b.name === branch)) branch = (await api(site, '')).default_branch
  const commits = await api(site, '/commits?per_page=15&sha=' + encodeURIComponent(branch))
  const { tree } = await api(site, `/git/trees/${encodeURIComponent(at || branch)}?recursive=1`)
  const files = Object.fromEntries(tree.filter((f) => f.type === 'blob').map((f) => [f.path, f.sha]))

  const file = files['.driftwood/schemas.json']
  const schema = file ? JSON.parse(await blob(site, file)) : {}
  return { site, branch, at, branches, commits, files, schema: withDefaults(schema) }
}

export const SCHEMA_PATH = '.driftwood/schemas.json'

export function withDefaults(schema) {
  schema.contentPath ||= 'content'
  if (!schema.collections?.length)
    schema.collections = [
      { id: 'content', label: 'Content', pathPrefix: schema.contentPath },
      { id: 'data', label: 'Data', pathPrefix: schema.dataPath || 'data' },
    ]
  if (!schema.dashboardWidgets?.length)
    schema.dashboardWidgets = schema.collections.map((c) => ({ title: c.label, collectionId: c.id }))
  return schema
}

export async function commit({ site, branch }, drafts, paths, message) {
  const { object } = await api(site, '/git/ref/heads/' + branch)
  const parent = await api(site, '/git/commits/' + object.sha)
  const tree = await api(site, '/git/trees', {
    base_tree: parent.tree.sha,
    tree: paths.map((path) => ({ path, mode: '100644', type: 'blob', content: drafts[path] })),
  })
  const next = await api(site, '/git/commits', { message, tree: tree.sha, parents: [object.sha] })
  await api(site, '/git/refs/heads/' + branch, { sha: next.sha }, 'PATCH')
}
