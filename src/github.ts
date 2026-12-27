import { getToken } from './crypto'
import { isSafePath } from './frontmatter'
import type { BranchInfo, CommitInfo, DraftEntry, RepoAdapter } from './types'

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

export function createGitHubAdapter(repo: string, initialBranch?: string): RepoAdapter {
  let currentBranch = initialBranch || ''

  async function api<T = any>(path: string, body?: unknown, method = body ? 'POST' : 'GET'): Promise<T> {
    const token = getToken()
    if (!token) throw new Error('GitHub token is locked or missing. Unlock to continue.')
    const res = await fetch(`https://api.github.com/repos/${repo}${path}`, {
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
    return res.json()
  }

  return {
    mode: 'github',

    async readFile(_path: string, sha?: string): Promise<string> {
      if (!sha) return ''
      const cacheKey = `${repo}:${sha}`
      if (blobCache.has(cacheKey)) return blobCache.get(cacheKey)!
      const { content } = await queued(() => api<{ content: string }>('/git/blobs/' + encodeURIComponent(sha)))
      const text = new TextDecoder().decode(
        Uint8Array.from(atob(content.replace(/\n/g, '')), (c) => c.charCodeAt(0)),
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
      const commits = await api<any[]>(`/commits?per_page=20&sha=${encodeURIComponent(branch)}`)
      return commits.map((c) => ({
        sha: c.sha,
        message: c.commit?.message || '',
        author: c.commit?.author?.name,
        date: c.commit?.author?.date,
      }))
    },

    async listTree(branch?: string, at?: string) {
      const rawBranches = await api<any[]>('/branches?per_page=100')
      const branches: BranchInfo[] = rawBranches.map((b) => ({ name: b.name, sha: b.commit?.sha }))
      if (!branch || !branches.some((b) => b.name === branch)) {
        const info = await api<{ default_branch: string }>('')
        branch = info.default_branch
      }
      currentBranch = branch
      const [commits, treeRes] = await Promise.all([
        this.history(branch),
        api<{ tree: { path: string; type: string; sha: string; size?: number }[] }>(
          `/git/trees/${encodeURIComponent(at || branch)}?recursive=1`,
        ),
      ])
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
      const { object } = await api<{ object: { sha: string } }>(
        `/git/ref/heads/${encodeURIComponent(currentBranch)}`,
      )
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
      await api(`/git/refs/heads/${encodeURIComponent(currentBranch)}`, { sha: next.sha }, 'PATCH')
      return next.sha
    },
  }
}
