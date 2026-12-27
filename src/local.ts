// Local folder access via File System Access API with <input webkitdirectory> fallback
import type { RepoState } from './types'
import { isLayout } from './schema'

const SKIP_DIRS = new Set(['.git', 'node_modules', 'public', 'resources', '_gen', '.hugo_build.lock'])
const SKIP_FILES = new Set(['.DS_Store', 'Thumbs.db'])

interface LocalEntry {
  text?: string
  file?: File
  size: number
  lastModified: number
}

interface LocalMount {
  name: string
  handle?: FileSystemDirectoryHandle
  entries: Map<string, LocalEntry>
  readonly: boolean
}

const mounts = new Map<string, LocalMount>()
const shaIndex = new Map<string, { site: string; path: string }>()

export const isLocalSite = (site?: string) => !!site && site.startsWith('local:')
export const localSiteId = (name: string) => `local:${name}`

const makeSha = (path: string, entry: LocalEntry) =>
  `local:${entry.lastModified}:${entry.size}:${path}`

async function scanDirHandle(
  dir: FileSystemDirectoryHandle,
  prefix: string,
  entries: Map<string, LocalEntry>,
) {
  for await (const [name, handle] of (dir as any).entries()) {
    if (handle.kind === 'directory') {
      if (SKIP_DIRS.has(name)) continue
      await scanDirHandle(handle, prefix ? `${prefix}/${name}` : name, entries)
    } else if (handle.kind === 'file') {
      if (SKIP_FILES.has(name)) continue
      const path = prefix ? `${prefix}/${name}` : name
      const file: File = await handle.getFile()
      entries.set(path, { file, size: file.size, lastModified: file.lastModified })
    }
  }
}

function pickViaInput(): Promise<{ name: string; entries: Map<string, LocalEntry> } | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.multiple = true
    input.setAttribute('webkitdirectory', '')
    input.style.display = 'none'
    let settled = false
    const finish = (val: { name: string; entries: Map<string, LocalEntry> } | null) => {
      if (settled) return
      settled = true
      input.remove()
      resolve(val)
    }
    input.onchange = () => {
      const files = Array.from(input.files || [])
      if (!files.length) return finish(null)
      const rootName = files[0].webkitRelativePath.split('/')[0] || 'local-site'
      const entries = new Map<string, LocalEntry>()
      for (const file of files) {
        const rel = file.webkitRelativePath.split('/').slice(1).join('/')
        if (!rel) continue
        const parts = rel.split('/')
        if (parts.slice(0, -1).some((d) => SKIP_DIRS.has(d)) || SKIP_FILES.has(parts[parts.length - 1])) {
          continue
        }
        entries.set(rel, { file, size: file.size, lastModified: file.lastModified })
      }
      finish({ name: rootName, entries })
    }
    input.oncancel = () => finish(null)
    document.body.appendChild(input)
    input.click()
  })
}

export async function pickLocalFolder(): Promise<{ site: string; name: string; readonly: boolean } | null> {
  const picker = (window as any).showDirectoryPicker
  if (typeof picker === 'function') {
    try {
      const handle: FileSystemDirectoryHandle = await picker({ mode: 'readwrite' })
      const entries = new Map<string, LocalEntry>()
      await scanDirHandle(handle, '', entries)
      const site = localSiteId(handle.name)
      mounts.set(site, { name: handle.name, handle, entries, readonly: false })
      return { site, name: handle.name, readonly: false }
    } catch (e: any) {
      if (e?.name === 'AbortError') return null
      // Sandboxed iframes or restricted contexts throw SecurityError; fall through to webkitdirectory
    }
  }
  const picked = await pickViaInput()
  if (!picked) return null
  const site = localSiteId(picked.name)
  mounts.set(site, { name: picked.name, entries: picked.entries, readonly: true })
  return { site, name: picked.name, readonly: true }
}

export async function readLocalBlob(site: string, sha: string): Promise<string> {
  const ref = shaIndex.get(sha)
  const mount = mounts.get(site)
  if (!mount || !ref) throw Error('Local folder is no longer open. Reopen it to read this file.')
  const entry = mount.entries.get(ref.path)
  if (!entry) throw Error(`File not found in local folder: ${ref.path}`)
  if (entry.text !== undefined) return entry.text
  if (entry.file) {
    const text = await entry.file.text()
    entry.text = text
    return text
  }
  return ''
}

export async function loadLocalRepo(
  site: string,
  schemaLoader: (raw?: string) => any,
): Promise<RepoState> {
  const mount = mounts.get(site)
  if (!mount) {
    throw Error('Local folder session expired. Click "Open local folder" to reconnect it.')
  }
  if (mount.handle) {
    const fresh = new Map<string, LocalEntry>()
    await scanDirHandle(mount.handle, '', fresh)
    mount.entries = fresh
  }
  const files: Record<string, string> = {}
  const sizes: Record<string, number> = {}
  for (const [path, entry] of mount.entries.entries()) {
    const sha = makeSha(path, entry)
    shaIndex.set(sha, { site, path })
    files[path] = sha
    sizes[path] = entry.size
  }
  const schemaSha = files['.driftwood/schemas.json']
  const schemaRaw = schemaSha ? await readLocalBlob(site, schemaSha) : undefined
  const layouts = Object.fromEntries(
    await Promise.all(
      Object.keys(files)
        .filter(isLayout)
        .map(async (p) => [p, await readLocalBlob(site, files[p])]),
    ),
  )
  return {
    site,
    branch: mount.readonly ? 'local (snapshot)' : 'local',
    branches: [],
    commits: [],
    files,
    sizes,
    layouts,
    local: true,
    readonly: mount.readonly,
    schema: schemaLoader(schemaRaw),
  }
}

function downloadFile(path: string, text: string) {
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = path.split('/').pop() || 'file.txt'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export async function writeLocalFiles(
  site: string,
  drafts: Record<string, string>,
  paths: string[],
): Promise<{ wrote: number; downloaded: number }> {
  const mount = mounts.get(site)
  if (!mount) throw Error('Local folder is no longer open. Reopen it to save files.')
  if (mount.handle && !mount.readonly) {
    for (const path of paths) {
      const text = drafts[path]
      const parts = path.split('/').filter(Boolean)
      const fileName = parts.pop()!
      let dir = mount.handle
      for (const seg of parts) {
        dir = await dir.getDirectoryHandle(seg, { create: true })
      }
      const fh = await dir.getFileHandle(fileName, { create: true })
      const writable = await (fh as any).createWritable()
      await writable.write(text)
      await writable.close()
      const file = await fh.getFile()
      mount.entries.set(path, { text, file, size: file.size, lastModified: file.lastModified })
    }
    return { wrote: paths.length, downloaded: 0 }
  }
  for (const path of paths) {
    const text = drafts[path]
    downloadFile(path, text)
    mount.entries.set(path, { text, size: text.length, lastModified: Date.now() })
  }
  return { wrote: 0, downloaded: paths.length }
}
