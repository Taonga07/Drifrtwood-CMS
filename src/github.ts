import { getToken } from './crypto'
import { isSafePath } from './frontmatter'
import type { BranchInfo, CommitInfo, DraftEntry, GitHubRepoInfo, RepoAdapter } from './types'

const blobCache = new Map<string, string>()

let active = 0
const waiting: (() => void)[] = []
async function queued<T>(task: () => Promise<T>): Promise<T> {
  while (active >= 8) await new Promise<void>((next) => waiting.push(next))
  active++
  try {
    return await task()
  } finally {
    active--
    waiting.shift()?.()
  }
}

function encodeRefPath(ref: string): string {
  return ref.split('/').map(encodeURIComponent).join('/')
}

async function ghFetch<T = any>(
  url: string,
  body?: unknown,
  method = body ? 'POST' : 'GET',
): Promise<{ data: T; link: string | null }> {
  const token = getToken()
  if (!token) throw new Error('GitHub token is locked or missing. Unlock to continue.')
  const res = await fetch(url, {
    method,
    cache: 'no-store',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  if (!res.ok) {
    let msg = res.statusText || 'Request failed'
    try {
      const json = await res.json()
      if (json?.message) msg = String(json.message)
    } catch {}
    // Never leak tokens into error text
    msg = msg.replace(token, '[redacted]')
    throw new Error(`GitHub ${res.status}: ${msg}`)
  }
  const data = (await res.json()) as T
  return { data, link: res.headers.get('link') }
}

function parseNextLink(link: string | null): string | null {
  if (!link) return null
  const match = link.match(/<([^>]+)>;\s*rel="next"/)
  const next = match?.[1] || null
  // Never forward bearer token outside GitHub API
  if (next && !next.startsWith('https://api.github.com/')) return null
  return next
}

export async function listAccessibleRepos(maxPages = 5): Promise<GitHubRepoInfo[]> {
  const seen = new Set<number>()
  const out: GitHubRepoInfo[] = []
  let url: string | null =
    'https://api.github.com/user/repos?per_page=100&sort=updated&affiliation=owner,collaborator,organization_member'

  for (let page = 0; page < maxPages && url; page++) {
    const { data, link } = await ghFetch<any[]>(url)
    for (const r of data) {
      if (!r || typeof r.id !== 'number' || !r.full_name || seen.has(r.id)) continue
      seen.add(r.id)
      out.push({
        id: r.id,
        full_name: r.full_name,
        name: r.name || r.full_name.split('/')[1] || r.full_name,
        owner: r.owner?.login || r.full_name.split('/')[0] || '',
        private: !!r.private,
        default_branch: r.default_branch || 'main',
        description: r.description ?? null,
        homepage: r.homepage ?? null,
        updated_at: r.updated_at ?? null,
        permissions: r.permissions
          ? {
              admin: !!r.permissions.admin,
              push: !!r.permissions.push,
              pull: !!r.permissions.pull,
            }
          : undefined,
      })
    }
    url = parseNextLink(link)
  }

  return out
}

export function createGitHubAdapter(repo: string, initialBranch?: string): RepoAdapter {
  let currentBranch = initialBranch || ''

  async function api<T = any>(path: string, body?: unknown, method = body ? 'POST' : 'GET'): Promise<T> {
    const { data } = await ghFetch<T>(`https://api.github.com/repos/${repo}${path}`, body, method)
    return data
  }

  return {
    mode: 'github',

    async readFile(_path: string, sha?: string): Promise<string> {
      if (!sha) return ''
      const cacheKey = `${repo}:${sha}`
      if (blobCache.has(cacheKey)) return blobCache.get(cacheKey)!
      const { content } = await queued(() => api<{ content: string }>('/git/blobs/' + encodeURIComponent(sha)))
      const text = new TextDecoder().decode(
        Uint8Array.from(atob((content || '').replace(/\n/g, '')), (c) => c.charCodeAt(0)),
      )
      blobCache.set(cacheKey, text)
      return text
    },

    async writeFile() {
      throw new Error('Use commit() to write changes to GitHub.')
    },

    async deleteFile() {
      throw new Error('Use commit() to delete files on GitHub.')
    },

    async history(branch: string): Promise<CommitInfo[]> {
      try {
        const commits = await api<any[]>(`/commits?per_page=20&sha=${encodeURIComponent(branch)}`)
        return commits.map((c) => ({
          sha: c.sha,
          message: c.commit?.message || '',
          author: c.commit?.author?.name,
          date: c.commit?.author?.date,
        }))
      } catch (e: any) {
        if (/GitHub 409/i.test(e?.message || '')) return []
        throw e
      }
    },

    async listTree(branch?: string, at?: string) {
      const rawBranches = await api<any[]>('/branches?per_page=100')
      const branches: BranchInfo[] = rawBranches.map((b) => ({ name: b.name, sha: b.commit?.sha }))
      if (!branches.length) {
        throw new Error('This repository is empty (no commits yet). Push an initial commit on GitHub before opening it.')
      }
      if (!branch || !branches.some((b) => b.name === branch)) {
        const info = await api<{ default_branch: string }>('')
        branch = branches.some((b) => b.name === info.default_branch)
          ? info.default_branch
          : branches[0].name
      }
      currentBranch = branch
      const refTarget = at || branch
      let treeRes: { tree: { path: string; type: string; sha: string; size?: number }[] }
      let commits: CommitInfo[]
      try {
        ;[commits, treeRes] = await Promise.all([
          this.history(branch),
          api<{ tree: { path: string; type: string; sha: string; size?: number }[] }>(
            `/git/trees/${encodeRefPath(refTarget)}?recursive=1`,
          ),
        ])
      } catch (e: any) {
        if (/GitHub 409/i.test(e?.message || '')) {
          throw new Error('This repository is empty (no commits yet). Push an initial commit on GitHub before opening it.')
        }
        throw e
      }
      const files: Record<string, string> = {}
      const sizes: Record<string, number> = {}
      for (const f of treeRes.tree) {
        if (f.type === 'blob') {
          files[f.path] = f.sha
          if (typeof f.size === 'number') sizes[f.path] = f.size
        }
      }
      return { branch, branches, commits, files, sizes, readonly: !!at }
    },

    async commit(drafts: Record<string, DraftEntry>, staged: string[], message: string): Promise<string> {
      if (!currentBranch) throw new Error('No active branch selected.')
      const refPath = encodeRefPath(currentBranch)
      const { object } = await api<{ object: { sha: string } }>(`/git/ref/heads/${refPath}`)
      const parent = await api<{ tree: { sha: string } }>(`/git/commits/${object.sha}`)

      const treeEntries: any[] = []
      for (const path of staged) {
        const entry = drafts[path]
        if (!entry || !isSafePath(path)) continue
        if (entry.kind === 'delete') {
          treeEntries.push({ path, mode: '100644', type: 'blob', sha: null })
        } else if (entry.base64) {
          const blobRes = await api<{ sha: string }>('/git/blobs', {
            content: entry.content || '',
            encoding: 'base64',
          })
          treeEntries.push({ path, mode: '100644', type: 'blob', sha: blobRes.sha })
        } else {
          treeEntries.push({ path, mode: '100644', type: 'blob', content: entry.content ?? '' })
          if (entry.kind === 'move' && entry.fromPath && isSafePath(entry.fromPath) && entry.fromPath !== path) {
            treeEntries.push({ path: entry.fromPath, mode: '100644', type: 'blob', sha: null })
          }
        }
      }
      if (!treeEntries.length) throw new Error('No staged changes to commit.')

      const tree = await api<{ sha: string }>('/git/trees', {
        base_tree: parent.tree.sha,
        tree: treeEntries,
      })
      const next = await api<{ sha: string }>('/git/commits', {
        message: message.trim() || `Update ${staged.length} file(s)`,
        tree: tree.sha,
        parents: [object.sha],
      })
      await api(`/git/refs/heads/${refPath}`, { sha: next.sha }, 'PATCH')
      return next.sha
    },
  }
}
