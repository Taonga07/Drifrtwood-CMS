// Local folder adapter using File System Access API + IndexedDB handle persistence
// + lazily loaded isomorphic-git for local .git/ detection, initialization, commits, branches, and history.
import { isSafePath } from './frontmatter'
import { loadHandle, saveHandle } from './idb'
import type { BranchInfo, CommitInfo, DraftEntry, RepoAdapter } from './types'

const IGNORED = new Set(['.git', 'node_modules', 'public', 'resources', '.DS_Store'])

const handleCache = new Map<string, FileSystemDirectoryHandle>()
const snapshotCache = new Map<string, Map<string, string>>() // fallback for read-only <input webkitdirectory>
const snapshotMeta = new Map<string, { sizes: Record<string, number> }>()

async function hashText(text: string): Promise<string> {
  const data = new TextEncoder().encode(text)
  const digest = await crypto.subtle.digest('SHA-1', data)
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

function normParts(path: string): string[] {
  const clean = path.replace(/^\/+/, '').replace(/\/+$/, '')
  if (!clean) return []
  const parts = clean.split('/').filter(Boolean)
  if (parts.some((p) => p === '..' || p.includes('\0') || p.includes('\\'))) {
    throw new Error('Invalid local path.')
  }
  return parts
}

async function getDirHandle(
  root: FileSystemDirectoryHandle,
  parts: string[],
  create = false,
): Promise<FileSystemDirectoryHandle> {
  let dir = root
  for (const seg of parts) {
    dir = await dir.getDirectoryHandle(seg, { create })
  }
  return dir
}

// Thin fs.promises adapter over FileSystemDirectoryHandle for isomorphic-git
function makeFs(root: FileSystemDirectoryHandle) {
  const enoent = (p: string) => Object.assign(new Error(`ENOENT: ${p}`), { code: 'ENOENT' })
  const eexist = (p: string) => Object.assign(new Error(`EEXIST: ${p}`), { code: 'EEXIST' })

  const resolveFile = async (p: string, create = false) => {
    const parts = normParts(p)
    const name = parts.pop()
    if (!name) throw enoent(p)
    const dir = await getDirHandle(root, parts, create)
    return dir.getFileHandle(name, { create })
  }

  return {
    promises: {
      async readFile(p: string, opts?: any) {
        try {
          const fh = await resolveFile(p, false)
          const file = await fh.getFile()
          if (opts === 'utf8' || opts?.encoding === 'utf8') return await file.text()
          return new Uint8Array(await file.arrayBuffer())
        } catch (e: any) {
          if (e?.name === 'NotFoundError' || e?.name === 'TypeMismatchError') throw enoent(p)
          throw e
        }
      },
      async writeFile(p: string, data: any, opts?: any) {
        const fh = await resolveFile(p, true)
        const writable = await fh.createWritable()
        if (typeof data === 'string') {
          await writable.write(data)
        } else {
          await writable.write(data instanceof Uint8Array ? data : new Uint8Array(data))
        }
        await writable.close()
        void opts
      },
      async unlink(p: string) {
        try {
          const parts = normParts(p)
          const name = parts.pop()
          if (!name) throw enoent(p)
          const dir = await getDirHandle(root, parts, false)
          await dir.removeEntry(name)
        } catch (e: any) {
          if (e?.name === 'NotFoundError') throw enoent(p)
          throw e
        }
      },
      async readdir(p: string) {
        try {
          const dir = await getDirHandle(root, normParts(p), false)
          const out: string[] = []
          for await (const [name] of (dir as any).entries()) out.push(name)
          return out
        } catch (e: any) {
          if (e?.name === 'NotFoundError' || e?.name === 'TypeMismatchError') throw enoent(p)
          throw e
        }
      },
      async mkdir(p: string) {
        const parts = normParts(p)
        if (!parts.length) return
        try {
          await getDirHandle(root, parts, true)
        } catch (e: any) {
          if (e?.name === 'InvalidModificationError') throw eexist(p)
          throw e
        }
      },
      async rmdir(p: string) {
        try {
          const parts = normParts(p)
          const name = parts.pop()
          if (!name) return
          const dir = await getDirHandle(root, parts, false)
          await dir.removeEntry(name, { recursive: true })
        } catch (e: any) {
          if (e?.name === 'NotFoundError') throw enoent(p)
          throw e
        }
      },
      async stat(p: string) {
        const parts = normParts(p)
        if (!parts.length) {
          return {
            isFile: () => false,
            isDirectory: () => true,
            isSymbolicLink: () => false,
            size: 0,
            mtimeMs: Date.now(),
            ctimeMs: Date.now(),
            mode: 0o40755,
            type: 'dir',
          }
        }
        const name = parts.pop()!
        let parent: FileSystemDirectoryHandle
        try {
          parent = await getDirHandle(root, parts, false)
        } catch {
          throw enoent(p)
        }
        try {
          const fh = await parent.getFileHandle(name, { create: false })
          const file = await fh.getFile()
          return {
            isFile: () => true,
            isDirectory: () => false,
            isSymbolicLink: () => false,
            size: file.size,
            mtimeMs: file.lastModified,
            ctimeMs: file.lastModified,
            mode: 0o100644,
            type: 'file',
          }
        } catch {
          try {
            await parent.getDirectoryHandle(name, { create: false })
            return {
              isFile: () => false,
              isDirectory: () => true,
              isSymbolicLink: () => false,
              size: 0,
              mtimeMs: Date.now(),
              ctimeMs: Date.now(),
              mode: 0o40755,
              type: 'dir',
            }
          } catch {
            throw enoent(p)
          }
        }
      },
      async lstat(p: string) {
        return this.stat(p)
      },
      async readlink(p: string) {
        throw enoent(p)
      },
      async symlink() {
        throw new Error('Symlinks are not supported in browser local mode.')
      },
    },
  }
}

async function loadGit() {
  const { Buffer } = await import('buffer')
  if (!(globalThis as any).Buffer) (globalThis as any).Buffer = Buffer
  const git = await import('isomorphic-git')
  return git.default || git
}

async function hasGitDir(root: FileSystemDirectoryHandle): Promise<boolean> {
  try {
    await root.getDirectoryHandle('.git', { create: false })
    return true
  } catch {
    return false
  }
}

async function walkFolder(
  dir: FileSystemDirectoryHandle,
  prefix: string,
  files: Record<string, string>,
  sizes: Record<string, number>,
) {
  for await (const [name, entry] of (dir as any).entries()) {
    if (IGNORED.has(name)) continue
    const path = prefix ? `${prefix}/${name}` : name
    if (entry.kind === 'directory') {
      await walkFolder(entry, path, files, sizes)
    } else if (entry.kind === 'file') {
      const f: File = await entry.getFile()
      sizes[path] = f.size
      // Use quick lightweight hash marker for large binaries; content SHA-1 for text files
      if (f.size < 250_000 && /\.(md|ya?ml|toml|json|html|css|js|ts|txt|xml|svg)$/i.test(name)) {
        files[path] = await hashText(await f.text())
      } else {
        files[path] = `${f.size}:${f.lastModified}`
      }
    }
  }
}

function b64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64)
  const buf = new ArrayBuffer(bin.length)
  const out = new Uint8Array(buf)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

function isTopFrame(): boolean {
  try {
    return window.self === window.top
  } catch {
    return false
  }
}

export function canPickDirectory(): boolean {
  return isTopFrame() && typeof (window as any).showDirectoryPicker === 'function'
}

export async function pickLocalFolder(): Promise<{
  id: string
  name: string
  hasGit: boolean
  readonly: boolean
} | null> {
  if (canPickDirectory()) {
    try {
      const handle: FileSystemDirectoryHandle = await (window as any).showDirectoryPicker({
        mode: 'readwrite',
      })
      const id = `local:${handle.name}`
      handleCache.set(id, handle)
      await saveHandle(id, handle)
      return { id, name: handle.name, hasGit: await hasGitDir(handle), readonly: false }
    } catch (e: any) {
      if (e?.name === 'AbortError') return null
      // Fallback to read-only directory input when iframe or browser blocks showDirectoryPicker
      return pickSnapshotFallback()
    }
  }
  return pickSnapshotFallback()
}

function pickSnapshotFallback(): Promise<{
  id: string
  name: string
  hasGit: boolean
  readonly: boolean
} | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    ;(input as any).webkitdirectory = true
    input.multiple = true
    input.style.position = 'fixed'
    input.style.left = '-9999px'
    input.style.opacity = '0'
    input.style.pointerEvents = 'none'

    let settled = false
    const done = (result: { id: string; name: string; hasGit: boolean; readonly: boolean } | null) => {
      if (settled) return
      settled = true
      input.remove()
      resolve(result)
    }

    input.addEventListener('cancel', () => done(null), { once: true })
    input.addEventListener(
      'change',
      async () => {
        const list = Array.from(input.files || [])
        if (!list.length) return done(null)
        const rootName = (list[0].webkitRelativePath || list[0].name).split('/')[0] || 'local-site'
        const id = `local:${rootName}`
        const map = new Map<string, string>()
        const sizes: Record<string, number> = {}
        let hasGit = false

        const textFiles: { rel: string; file: File }[] = []
        for (const file of list) {
          const rel = file.webkitRelativePath.split('/').slice(1).join('/')
          if (rel === '.git' || rel.startsWith('.git/')) hasGit = true
          if (!rel || rel.split('/').some((seg) => IGNORED.has(seg))) continue
          sizes[rel] = file.size
          if (file.size < 500_000 && /\.(md|ya?ml|toml|json|html|css|js|ts|txt|xml|svg)$/i.test(file.name)) {
            textFiles.push({ rel, file })
          }
        }

        const BATCH = 16
        for (let i = 0; i < textFiles.length; i += BATCH) {
          await Promise.all(
            textFiles.slice(i, i + BATCH).map(async ({ rel, file }) => {
              try {
                map.set(rel, await file.text())
              } catch {}
            }),
          )
        }

        snapshotCache.set(id, map)
        snapshotMeta.set(id, { sizes })
        done({ id, name: rootName, hasGit, readonly: true })
      },
      { once: true },
    )

    document.body.appendChild(input)
    input.click()
  })
}

export async function reconnectLocalFolder(id: string): Promise<FileSystemDirectoryHandle | null> {
  if (handleCache.has(id)) return handleCache.get(id)!
  const stored = await loadHandle(id)
  if (!stored) return null
  try {
    const perm = await (stored as any).queryPermission?.({ mode: 'readwrite' })
    if (perm === 'granted') {
      handleCache.set(id, stored)
      return stored
    }
    const req = await (stored as any).requestPermission?.({ mode: 'readwrite' })
    if (req === 'granted') {
      handleCache.set(id, stored)
      return stored
    }
  } catch {}
  return null
}

export async function initLocalGit(id: string, initialCommit = true): Promise<void> {
  const handle = handleCache.get(id) || (await reconnectLocalFolder(id))
  if (!handle) throw new Error('Reopen the local folder to initialize Git.')
  const git = await loadGit()
  const fs = makeFs(handle)
  await git.init({ fs, dir: '/', defaultBranch: 'main' })
  if (initialCommit) {
    const files: Record<string, string> = {}
    const sizes: Record<string, number> = {}
    await walkFolder(handle, '', files, sizes)
    for (const p of Object.keys(files)) {
      try {
        await git.add({ fs, dir: '/', filepath: p })
      } catch {}
    }
    await git.commit({
      fs,
      dir: '/',
      message: 'Initial commit',
      author: { name: 'Driftwood User', email: 'local@driftwood.cms' },
    })
  }
}

export function createLocalAdapter(id: string): RepoAdapter {
  const getHandle = () => handleCache.get(id) || null

  return {
    mode: 'local',

    async readFile(path: string): Promise<string> {
      if (!isSafePath(path)) throw new Error('Invalid file path.')
      const handle = getHandle()
      if (!handle) {
        return snapshotCache.get(id)?.get(path) ?? ''
      }
      const fs = makeFs(handle)
      return (await fs.promises.readFile(path, 'utf8')) as string
    },

    async writeFile(path: string, content: string, base64 = false): Promise<void> {
      if (!isSafePath(path)) throw new Error('Invalid file path.')
      const handle = getHandle()
      if (!handle) throw new Error('Read-only local snapshot. Reopen folder with direct write access.')
      const fs = makeFs(handle)
      await fs.promises.writeFile(path, base64 ? b64ToBytes(content) : content)
    },

    async deleteFile(path: string): Promise<void> {
      if (!isSafePath(path)) throw new Error('Invalid file path.')
      const handle = getHandle()
      if (!handle) throw new Error('Read-only local snapshot.')
      const fs = makeFs(handle)
      await fs.promises.unlink(path)
    },

    async history(branch: string): Promise<CommitInfo[]> {
      const handle = getHandle()
      if (!handle || !(await hasGitDir(handle))) return []
      try {
        const git = await loadGit()
        const fs = makeFs(handle)
        const logs = await git.log({ fs, dir: '/', ref: branch || 'HEAD', depth: 20 })
        return logs.map((c: any) => ({
          sha: c.oid,
          message: c.commit.message || '',
          author: c.commit.author?.name,
          date: c.commit.author?.timestamp
            ? new Date(c.commit.author.timestamp * 1000).toISOString()
            : undefined,
        }))
      } catch {
        return []
      }
    },

    async listTree(branch?: string, at?: string) {
      const handle = getHandle()
      if (!handle) {
        const snap = snapshotCache.get(id)
        if (!snap) throw new Error('Folder access expired. Click Reconnect to reopen your folder.')
        const files: Record<string, string> = {}
        for (const [p, text] of snap.entries()) files[p] = await hashText(text)
        return {
          branch: 'local',
          branches: [{ name: 'local' }],
          commits: [],
          files,
          sizes: snapshotMeta.get(id)?.sizes || {},
          hasGit: false,
          readonly: true,
        }
      }

      const gitPresent = await hasGitDir(handle)
      let branches: BranchInfo[] = [{ name: 'main' }]
      let activeBranch = branch || 'main'
      let commits: CommitInfo[] = []

      if (gitPresent) {
        try {
          const git = await loadGit()
          const fs = makeFs(handle)
          const list = await git.listBranches({ fs, dir: '/' })
          if (list.length) branches = list.map((name: string) => ({ name }))
          const head = await git.currentBranch({ fs, dir: '/', fullname: false })
          if (branch && list.includes(branch) && branch !== head && !at) {
            await git.checkout({ fs, dir: '/', ref: branch })
            activeBranch = branch
          } else {
            activeBranch = head || branches[0]?.name || 'main'
          }
          commits = await this.history(at || activeBranch)
        } catch {}
      }

      const files: Record<string, string> = {}
      const sizes: Record<string, number> = {}
      await walkFolder(handle, '', files, sizes)
      return {
        branch: activeBranch,
        branches,
        commits,
        files,
        sizes,
        hasGit: gitPresent,
        readonly: !!at,
      }
    },

    async commit(drafts: Record<string, DraftEntry>, staged: string[], message: string): Promise<string> {
      const handle = getHandle()
      if (!handle) {
        // Fallback: download changed files so user doesn't lose work in sandboxed iframes
        for (const path of staged) {
          const e = drafts[path]
          if (!e || e.kind === 'delete') continue
          const blob = new Blob(
            [e.base64 ? b64ToBytes(e.content || '') : e.content ?? ''],
            { type: 'application/octet-stream' },
          )
          const url = URL.createObjectURL(blob)
          const a = document.createElement('a')
          a.href = url
          a.download = path.split('/').pop() || 'file'
          a.click()
          URL.revokeObjectURL(url)
        }
        return 'download'
      }

      const fs = makeFs(handle)
      const gitPresent = await hasGitDir(handle)
      const git = gitPresent ? await loadGit() : null

      for (const path of staged) {
        const entry = drafts[path]
        if (!entry || !isSafePath(path)) continue
        if (entry.kind === 'delete') {
          try {
            await fs.promises.unlink(path)
          } catch {}
          if (git) {
            try {
              await git.remove({ fs, dir: '/', filepath: path })
            } catch {}
          }
        } else {
          await fs.promises.writeFile(path, entry.base64 ? b64ToBytes(entry.content || '') : entry.content ?? '')
          if (git) await git.add({ fs, dir: '/', filepath: path })
          if (entry.kind === 'move' && entry.fromPath && isSafePath(entry.fromPath) && entry.fromPath !== path) {
            try {
              await fs.promises.unlink(entry.fromPath)
            } catch {}
            if (git) {
              try {
                await git.remove({ fs, dir: '/', filepath: entry.fromPath })
              } catch {}
            }
          }
        }
      }

      if (git) {
        return await git.commit({
          fs,
          dir: '/',
          message: message.trim() || `Update ${staged.length} file(s)`,
          author: { name: 'Driftwood User', email: 'local@driftwood.cms' },
        })
      }
      return 'local'
    },
  }
}
