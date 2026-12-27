// Minimal Svelte 5 Runes application store — single source of truth without external state libraries.
import {
  clearToken,
  createLocalAccount,
  deleteCurrentAccount,
  getSessionPassword,
  getSessionUser,
  getStoredUsername,
  getToken,
  hasAccount,
  hasStoredEncryptedToken,
  listAccounts,
  lockUserSession,
  rememberEncryptedToken,
  setSessionToken,
  unlockToken,
  verifyLocalAccount,
} from './crypto'
import {
  HUGO_CONFIG_FILES,
  SCHEMA_PATH,
  clone,
  detectDataFormat,
  extractHugoBaseUrl,
  isSafePath,
  joinFrontmatter,
  slugify,
  splitFrontmatter,
  stringifyDataFile,
  withDefaults,
} from './frontmatter'
import { createGitHubAdapter } from './github'
import { deleteHandle } from './idb'
import { createLocalAdapter, initLocalGit, pickLocalFolder, reconnectLocalFolder } from './localGit'
import { applyLayouts, isLayout, layoutChanges } from './schema'
import type {
  CmsConfig,
  DraftBucket,
  DraftEntry,
  FilterRule,
  RepoAdapter,
  RepoState,
  SiteConfig,
} from './types'

export interface Toast {
  id: number
  text: string
  kind: 'info' | 'ok' | 'warn' | 'err'
}

function lsGet<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem('dw.' + key)
    return raw == null ? fallback : (JSON.parse(raw) as T)
  } catch {
    return fallback
  }
}

function lsSet(key: string, value: unknown) {
  try {
    localStorage.setItem('dw.' + key, JSON.stringify(value))
  } catch {}
}

function lsRemove(key: string) {
  try {
    localStorage.removeItem('dw.' + key)
  } catch {}
}

function userKey(user?: string | null): string {
  return (user ?? app.signedInUser ?? '').trim().toLowerCase()
}

function sitesStorageKey(user?: string | null): string {
  const u = userKey(user)
  return u ? `sites.${u}` : 'sites'
}

function activeSiteStorageKey(user?: string | null): string {
  const u = userKey(user)
  return u ? `activeSite.${u}` : 'activeSite'
}

function loadUserSites(user: string): { sites: SiteConfig[]; activeSiteId: string } {
  const sKey = sitesStorageKey(user)
  const aKey = activeSiteStorageKey(user)
  let rawSites: SiteConfig[] | null = null
  try {
    const existing = localStorage.getItem('dw.' + sKey)
    if (existing !== null) rawSites = JSON.parse(existing) as SiteConfig[]
  } catch {}
  if (rawSites === null) {
    // Seamless one-time migration for pre-multi-account sites if first account.
    const accts = listAccounts()
    const isFirst = accts.length === 1 && accts[0].toLowerCase() === user.trim().toLowerCase()
    const legacy = isFirst ? lsGet<SiteConfig[]>('sites', []) : []
    const legacyActive = isFirst ? lsGet<string>('activeSite', '') : ''
    if (legacy.length) {
      lsSet(sKey, legacy)
      lsSet(aKey, legacyActive)
      lsRemove('sites')
      lsRemove('activeSite')
      return { sites: legacy, activeSiteId: legacyActive }
    }
    return { sites: [], activeSiteId: '' }
  }
  const active = lsGet<string>(aKey, '')
  return { sites: Array.isArray(rawSites) ? rawSites : [], activeSiteId: active }
}

function persistUserSites() {
  if (!app.signedInUser) return
  lsSet(sitesStorageKey(), app.sites)
  lsSet(activeSiteStorageKey(), app.activeSiteId)
}

export function go(route: string) {
  location.hash = '#' + route
}

let toastSeq = 0
let loadReqId = 0
let activeAdapter: RepoAdapter | null = null

export const app = $state({
  sites: [] as SiteConfig[],
  activeSiteId: '' as string,
  branch: '' as string,
  at: undefined as string | undefined,
  repo: null as RepoState | null,
  bucket: { drafts: {}, staged: [] } as DraftBucket,
  metaCache: {} as Record<string, Record<string, any>>,
  loading: false,
  pulling: false,
  hash: typeof location !== 'undefined' ? location.hash || '#dash' : '#dash',
  dark: lsGet<boolean>('dark', false),
  quickOpen: false,
  sidebarOpen: false,
  toasts: [] as Toast[],
  tokenUnlocked: !!getToken(),
  hasEncryptedToken: hasStoredEncryptedToken(),
  signedInUser: getSessionUser(),
  accounts: listAccounts(),
  hasLocalAccount: hasAccount(),
  storedUsername: getStoredUsername() || '',
  needsReconnect: false,
})

export function notify(text: string, kind: Toast['kind'] = 'info') {
  const id = ++toastSeq
  app.toasts.push({ id, text, kind })
  setTimeout(() => {
    app.toasts = app.toasts.filter((t) => t.id !== id)
  }, kind === 'err' ? 5000 : 3000)
}

export function getActiveSite(): SiteConfig | undefined {
  return app.sites.find((s) => s.id === app.activeSiteId) || app.sites[0]
}

export function getEffectiveSiteUrl(site?: SiteConfig): string | undefined {
  const target = site ?? getActiveSite()
  if (!target) return undefined
  if (target.url) return target.url
  if (app.repo && app.repo.site.id === target.id && app.repo.hugoBaseUrl) {
    return app.repo.hugoBaseUrl
  }
  return undefined
}

function bucketKey(): string {
  return app.repo ? `${app.repo.site.id}::${app.repo.branch}` : ''
}

function loadBucket(key: string): DraftBucket {
  const raw = lsGet<Partial<DraftBucket>>(`drafts.${key}`, {})
  const drafts = raw.drafts && typeof raw.drafts === 'object' ? raw.drafts : {}
  const staged = Array.isArray(raw.staged) ? raw.staged.filter((p) => p in drafts) : []
  return { drafts, staged }
}

function persistBucket() {
  const key = bucketKey()
  if (!key) return
  app.bucket = {
    drafts: app.bucket.drafts,
    staged: app.bucket.staged.filter((p) => p in app.bucket.drafts),
  }
  lsSet(`drafts.${key}`, app.bucket)
}

export function getAdapter(): RepoAdapter | null {
  return activeAdapter
}

export function getRoute(): { view: string; arg: string } {
  const raw = (app.hash || '#dash').replace(/^#/, '')
  const slash = raw.indexOf('/')
  if (slash === -1) return { view: raw || 'dash', arg: '' }
  return { view: raw.slice(0, slash), arg: decodeURIComponent(raw.slice(slash + 1)) }
}

export function getEffectiveSchema(): CmsConfig {
  const fallback = withDefaults({})
  if (!app.repo) return fallback
  const schemaDraft = !app.repo.at ? app.bucket.drafts[SCHEMA_PATH] : undefined
  let base = app.repo.schema
  if (schemaDraft && schemaDraft.kind !== 'delete' && schemaDraft.content) {
    try {
      base = withDefaults(JSON.parse(schemaDraft.content))
    } catch {}
  }
  const layoutTexts: Record<string, string> = { ...app.repo.layouts }
  if (!app.repo.at) {
    for (const [p, entry] of Object.entries(app.bucket.drafts)) {
      if (isLayout(p) && entry.kind !== 'delete' && entry.content !== undefined) {
        layoutTexts[p] = entry.content
      }
    }
  }
  return applyLayouts(base, layoutTexts)
}

export function allPaths(): string[] {
  if (!app.repo) return []
  const set = new Set(Object.keys(app.repo.files))
  if (!app.repo.at) {
    for (const [p, entry] of Object.entries(app.bucket.drafts)) {
      if (entry.kind === 'delete') set.delete(p)
      else {
        set.add(p)
        if (entry.kind === 'move' && entry.fromPath) set.delete(entry.fromPath)
      }
    }
  }
  return [...set].sort()
}

export function getConflicts(): string[] {
  if (!app.repo) return []
  return Object.entries(app.bucket.drafts)
    .filter(([p, entry]) => {
      if (entry.kind === 'create') return p in app.repo!.files
      if (entry.baseSha == null) return false
      return (app.repo!.files[p] ?? null) !== entry.baseSha
    })
    .map(([p]) => p)
}

export function setDark(v: boolean) {
  app.dark = v
  lsSet('dark', v)
}

// --- Auth & Token Management ---
function syncAccountState(user: string | null) {
  app.signedInUser = user
  app.accounts = listAccounts()
  app.hasLocalAccount = app.accounts.length > 0
  app.storedUsername = user || app.accounts[0] || ''
  app.tokenUnlocked = !!getToken()
  app.hasEncryptedToken = hasStoredEncryptedToken()
  if (user) {
    const loaded = loadUserSites(user)
    app.sites = loaded.sites
    app.activeSiteId = loaded.activeSiteId
  } else {
    app.sites = []
    app.activeSiteId = ''
  }
}

export async function createAccount(username: string, password: string) {
  const user = await createLocalAccount(username, password)
  app.repo = null
  app.bucket = { drafts: {}, staged: [] }
  app.metaCache = {}
  activeAdapter = null
  syncAccountState(user)
  notify(`Account created. Welcome, ${user}.`, 'ok')
}

export async function signInAccount(username: string, password: string) {
  const res = await verifyLocalAccount(username, password)
  app.repo = null
  app.bucket = { drafts: {}, staged: [] }
  app.metaCache = {}
  activeAdapter = null
  syncAccountState(res.username)
  notify(
    res.unlockedGitHub ? `Signed in as ${res.username} (GitHub unlocked).` : `Signed in as ${res.username}.`,
    'ok',
  )
}

export async function deleteAccount(password: string) {
  const currentSites = [...app.sites]
  const deletedUser = await deleteCurrentAccount(password)
  for (const s of currentSites) {
    if (s.mode === 'local') {
      try { await deleteHandle(s.id) } catch {}
    }
  }
  lsRemove(sitesStorageKey(deletedUser))
  lsRemove(activeSiteStorageKey(deletedUser))
  app.quickOpen = false
  app.sidebarOpen = false
  app.repo = null
  app.bucket = { drafts: {}, staged: [] }
  app.metaCache = {}
  app.needsReconnect = false
  activeAdapter = null
  syncAccountState(null)
  notify(`Deleted account "${deletedUser}".`, 'ok')
}

export async function connectGitHubToken(token: string) {
  const pass = getSessionPassword()
  if (pass) {
    await rememberEncryptedToken(token, pass)
    app.hasEncryptedToken = true
  } else {
    setSessionToken(token)
  }
  app.tokenUnlocked = !!getToken()
}

export function signInSession(token: string) {
  setSessionToken(token)
  app.tokenUnlocked = !!getToken()
  app.hasEncryptedToken = hasStoredEncryptedToken()
}

export async function signInEncrypted(token: string, passphrase: string) {
  await rememberEncryptedToken(token, passphrase)
  app.tokenUnlocked = true
  app.hasEncryptedToken = true
}

export async function unlockSavedToken(passphrase: string) {
  await unlockToken(passphrase)
  app.tokenUnlocked = true
  const site = getActiveSite()
  if (site?.mode === 'github') await loadSite(site)
}

export function lockSession() {
  lockUserSession()
  app.quickOpen = false
  app.sidebarOpen = false
  app.repo = null
  app.bucket = { drafts: {}, staged: [] }
  app.metaCache = {}
  app.needsReconnect = false
  activeAdapter = null
  syncAccountState(null)
  notify('Session locked.', 'ok')
}

export function signOut() {
  clearToken()
  app.tokenUnlocked = false
  app.hasEncryptedToken = false
  if (getActiveSite()?.mode === 'github') app.repo = null
  notify('Disconnected GitHub token.', 'ok')
}

// --- Sites & Connection ---
export function setActiveSiteId(id: string) {
  app.activeSiteId = id
  persistUserSites()
}

export function saveSite(site: SiteConfig) {
  app.sites = [...app.sites.filter((s) => s.id !== site.id), site]
  app.activeSiteId = site.id
  persistUserSites()
  if (app.repo && app.repo.site.id === site.id) {
    app.repo.site = site
  }
}

export function replaceSite(oldId: string, site: SiteConfig) {
  const idx = app.sites.findIndex((s) => s.id === oldId)
  const rest = app.sites.filter((s) => s.id !== oldId && s.id !== site.id)
  if (idx >= 0) {
    const next = [...rest]
    next.splice(Math.min(idx, next.length), 0, site)
    app.sites = next
  } else {
    app.sites = [...rest, site]
  }
  app.activeSiteId = site.id
  persistUserSites()
}

export async function removeSite(id: string) {
  const site = app.sites.find((s) => s.id === id)
  if (site?.mode === 'local') await deleteHandle(id)
  app.sites = app.sites.filter((s) => s.id !== id)
  if (app.activeSiteId === id) {
    const next = app.sites[0]
    app.activeSiteId = next?.id || ''
    persistUserSites()
    app.repo = null
    app.bucket = { drafts: {}, staged: [] }
    app.metaCache = {}
    app.needsReconnect = false
    activeAdapter = null
    if (next) {
      await loadSite(next)
      go('dash')
    } else {
      go('sites')
    }
  } else {
    persistUserSites()
  }
  notify('Site removed.', 'ok')
}

export async function openLocalSite(): Promise<boolean> {
  try {
    const picked = await pickLocalFolder()
    if (!picked) return false
    const site: SiteConfig = {
      id: picked.id,
      mode: 'local',
      repo: picked.name,
      hasGit: picked.hasGit,
    }
    saveSite(site)
    await loadSite(site)
    go('dash')
    notify(
      picked.readonly
        ? `Opened ${picked.name} (read-only snapshot; edits download on save)`
        : `Opened ${picked.name}${picked.hasGit ? ' with local Git' : ''}`,
      'ok',
    )
    return true
  } catch (e: any) {
    notify(e?.message || 'Could not open folder.', 'err')
    return false
  }
}

export async function initializeLocalGit(initialCommit = true) {
  const site = getActiveSite()
  if (!site || site.mode !== 'local') return
  try {
    await initLocalGit(site.id, initialCommit)
    site.hasGit = true
    saveSite(site)
    notify('Initialized local Git repository.', 'ok')
    await loadSite(site, undefined, undefined, false)
  } catch (e: any) {
    notify(e?.message || 'Could not initialize Git.', 'err')
  }
}

export async function loadSite(site = getActiveSite(), branch?: string, at?: string, toast = false) {
  if (!site) return
  if (site.mode === 'github' && !getToken()) {
    app.repo = null
    app.tokenUnlocked = false
    return
  }
  const req = ++loadReqId
  app.needsReconnect = false
  app.loading = !app.repo || app.repo.site.id !== site.id
  app.pulling = true

  try {
    if (site.mode === 'local') {
      const handle = await reconnectLocalFolder(site.id)
      // Still allow active snapshot fallback if already open in memory
      activeAdapter = createLocalAdapter(site.id)
      if (!handle) {
        try {
          await activeAdapter.listTree(branch, at)
        } catch {
          if (req === loadReqId) {
            app.needsReconnect = true
            app.repo = null
            app.loading = false
            app.pulling = false
          }
          return
        }
      }
    } else {
      activeAdapter = createGitHubAdapter(site.repo, branch || site.branch)
    }

    const tree = await activeAdapter.listTree(branch || site.branch, at)
    if (req !== loadReqId) return

    let schema: CmsConfig = withDefaults({})
    if (tree.files[SCHEMA_PATH]) {
      try {
        const raw = await activeAdapter.readFile(SCHEMA_PATH, tree.files[SCHEMA_PATH])
        schema = withDefaults(JSON.parse(raw))
      } catch {}
    }

    const layoutPaths = Object.keys(tree.files).filter(isLayout)
    const layouts: Record<string, string> = {}
    await Promise.all(
      layoutPaths.map(async (p) => {
        try {
          layouts[p] = await activeAdapter!.readFile(p, tree.files[p])
        } catch {}
      }),
    )
    if (req !== loadReqId) return

    const hugoConfigPath = HUGO_CONFIG_FILES.find((p) => p in tree.files)
    let hugoBaseUrl: string | undefined
    const loadedBucket = loadBucket(`${site.id}::${tree.branch}`)
    const effectiveCfgPath =
      HUGO_CONFIG_FILES.find((p) => {
        const d = !at ? loadedBucket.drafts[p] : undefined
        if (d) return d.kind !== 'delete'
        return p in tree.files
      }) || hugoConfigPath
    if (effectiveCfgPath) {
      try {
        const d = !at ? loadedBucket.drafts[effectiveCfgPath] : undefined
        const raw =
          d && d.kind !== 'delete' && d.content !== undefined
            ? d.content
            : await activeAdapter.readFile(effectiveCfgPath, tree.files[effectiveCfgPath])
        hugoBaseUrl = extractHugoBaseUrl(raw, effectiveCfgPath) || undefined
      } catch {}
    }
    if (req !== loadReqId) return

    app.branch = tree.branch
    app.at = at
    app.repo = {
      site,
      branch: tree.branch,
      at,
      branches: tree.branches,
      commits: tree.commits,
      files: tree.files,
      sizes: tree.sizes,
      layouts,
      hasGit: tree.hasGit,
      readonly: tree.readonly,
      schema,
      hugoBaseUrl,
      hugoConfigPath: effectiveCfgPath,
    }
    app.bucket = loadedBucket
    app.metaCache = {}

    if (toast) {
      const conflicts = getConflicts()
      if (conflicts.length) {
        notify(`Refreshed. ${conflicts.length} draft(s) changed upstream.`, 'warn')
      } else {
        notify(
          site.mode === 'local'
            ? `Refreshed ${site.repo}`
            : `Synced ${tree.branch} (${tree.commits[0]?.sha.slice(0, 7) || 'latest'})`,
          'ok',
        )
      }
    }
  } catch (e: any) {
    if (req === loadReqId) {
      if (app.repo && app.repo.site.id !== site.id) {
        app.repo = null
        app.bucket = { drafts: {}, staged: [] }
        app.metaCache = {}
      }
      notify(e?.message || 'Failed to load site.', 'err')
    }
  } finally {
    if (req === loadReqId) {
      app.loading = false
      app.pulling = false
    }
  }
}

// --- File reading with draft overlay ---
export async function readText(path: string): Promise<string> {
  if (!app.repo || !activeAdapter) return ''
  if (!app.repo.at) {
    const d = app.bucket.drafts[path]
    if (d) {
      if (d.kind === 'delete') return ''
      if (d.content !== undefined) return d.content
    }
  }
  const sha = app.repo.files[path]
  if (!sha) return ''
  return activeAdapter.readFile(path, sha)
}

export async function loadFrontmatterMeta(paths: string[]) {
  if (!app.repo || !activeAdapter) return
  const schema = getEffectiveSchema()
  const targets = paths.filter((p) => p.endsWith('.md') && !(p in app.metaCache)).slice(0, 80)
  await Promise.all(
    targets.map(async (p) => {
      try {
        const text = await readText(p)
        app.metaCache[p] = splitFrontmatter(text, schema.defaultFormat).meta
      } catch {
        app.metaCache[p] = {}
      }
    }),
  )
}

// --- Drafts & File Operations ---
function setDraft(path: string, entry: DraftEntry, autoStage = true) {
  if (!app.repo || app.repo.at) return
  const existed = path in app.bucket.drafts
  app.bucket.drafts[path] = entry
  if (autoStage && !existed && !app.bucket.staged.includes(path)) {
    app.bucket.staged.push(path)
  }
  persistBucket()
}

export function saveDraft(path: string, content: string, base64 = false) {
  if (!app.repo || app.repo.at || !isSafePath(path)) return
  const baseSha = app.bucket.drafts[path]?.baseSha ?? app.repo.files[path] ?? null
  const existing = app.bucket.drafts[path]
  const kind: DraftEntry['kind'] =
    existing?.kind === 'move' ? 'move' : baseSha === null ? 'create' : 'edit'
  setDraft(path, {
    kind,
    content,
    base64,
    baseSha,
    fromPath: existing?.fromPath,
    updatedAt: Date.now(),
  })
  if (path.endsWith('.md') && !base64) {
    app.metaCache[path] = splitFrontmatter(content, getEffectiveSchema().defaultFormat).meta
  } else if (!base64 && HUGO_CONFIG_FILES.includes(path)) {
    const inferred = extractHugoBaseUrl(content, path)
    if (app.repo) {
      app.repo.hugoConfigPath = path
      app.repo.hugoBaseUrl = inferred || undefined
    }
  }
}

export function createFile(path: string, content: string) {
  if (!isSafePath(path)) return notify('Invalid file path.', 'err')
  saveDraft(path, content)
  notify(`Created ${path} in drafts`, 'ok')
}

export function createFolder(folderPath: string, withIndex = false) {
  const clean = folderPath.replace(/^\/+|\/+$/g, '')
  if (!clean || !isSafePath(clean)) return notify('Invalid folder path.', 'err')
  if (withIndex) {
    const schema = getEffectiveSchema()
    const starter = joinFrontmatter({ title: clean.split('/').pop() || 'Section' }, '', schema.defaultFormat)
    saveDraft(`${clean}/_index.md`, starter)
  } else {
    saveDraft(`${clean}/.gitkeep`, '')
  }
  notify(`Created folder ${clean}/`, 'ok')
}

export async function renameOrMove(oldPath: string, newPath: string) {
  if (!app.repo || app.repo.at) return
  const cleanOld = oldPath.replace(/^\/+|\/+$/g, '')
  const cleanNew = newPath.replace(/^\/+|\/+$/g, '')
  if (!cleanNew || !isSafePath(cleanNew) || cleanOld === cleanNew) return

  const paths = allPaths()
  const targets = paths.filter((p) => p === cleanOld || p.startsWith(cleanOld + '/'))
  if (!targets.length) return

  for (const p of targets) {
    const dest = p === cleanOld ? cleanNew : cleanNew + p.slice(cleanOld.length)
    const content = await readText(p)
    const prevDraft = app.bucket.drafts[p]
    const baseSha = prevDraft?.baseSha ?? app.repo.files[p] ?? null
    const wasCreated = baseSha === null && !prevDraft?.fromPath
    const origFrom = prevDraft?.fromPath || p

    // Clean old draft entry
    delete app.bucket.drafts[p]
    app.bucket.staged = app.bucket.staged.filter((s) => s !== p)

    setDraft(dest, {
      kind: wasCreated ? 'create' : 'move',
      content,
      base64: prevDraft?.base64,
      baseSha,
      fromPath: wasCreated ? undefined : origFrom,
      updatedAt: Date.now(),
    })
    if (app.metaCache[p]) {
      app.metaCache[dest] = app.metaCache[p]
      delete app.metaCache[p]
    }
  }
  notify(`Moved to ${cleanNew}`, 'ok')
}

export async function duplicateFile(path: string) {
  if (!app.repo || app.repo.at) return
  const content = await readText(path)
  const dot = path.lastIndexOf('.')
  const dest = dot > path.lastIndexOf('/') ? `${path.slice(0, dot)}-copy${path.slice(dot)}` : `${path}-copy`
  saveDraft(dest, content)
  notify(`Duplicated to ${dest}`, 'ok')
  return dest
}

export function deletePaths(targets: string[]) {
  if (!app.repo || app.repo.at) return
  const existing = allPaths()
  let count = 0
  for (const target of targets) {
    const matches = existing.filter((p) => p === target || p.startsWith(target + '/'))
    for (const p of matches) {
      const baseSha = app.bucket.drafts[p]?.baseSha ?? app.repo.files[p] ?? null
      if (baseSha === null) {
        delete app.bucket.drafts[p]
        app.bucket.staged = app.bucket.staged.filter((s) => s !== p)
      } else {
        setDraft(p, { kind: 'delete', baseSha, updatedAt: Date.now() })
      }
      delete app.metaCache[p]
      count++
    }
  }
  persistBucket()
  if (count) notify(`Staged ${count} deletion(s)`, 'ok')
}

export function setStaged(paths: string[]) {
  app.bucket.staged = paths.filter((p) => p in app.bucket.drafts)
  persistBucket()
}

export function toggleStage(path: string) {
  if (app.bucket.staged.includes(path)) {
    setStaged(app.bucket.staged.filter((p) => p !== path))
  } else if (path in app.bucket.drafts) {
    setStaged([...app.bucket.staged, path])
  }
}

export function revertPaths(paths: string[]) {
  for (const p of paths) {
    delete app.bucket.drafts[p]
    delete app.metaCache[p]
  }
  app.bucket.staged = app.bucket.staged.filter((p) => !paths.includes(p))
  persistBucket()
  if (app.repo && paths.some((p) => HUGO_CONFIG_FILES.includes(p))) {
    const repo = app.repo
    const cfgPath = HUGO_CONFIG_FILES.find((p) => {
      const d = app.bucket.drafts[p]
      if (d) return d.kind !== 'delete'
      return p in repo.files
    })
    if (!cfgPath) {
      repo.hugoConfigPath = undefined
      repo.hugoBaseUrl = undefined
    } else {
      void readText(cfgPath)
        .then((raw) => {
          if (app.repo !== repo) return
          repo.hugoConfigPath = cfgPath
          repo.hugoBaseUrl = extractHugoBaseUrl(raw, cfgPath) || undefined
        })
        .catch(() => {})
    }
  }
  notify(`Reverted ${paths.length} file(s)`, 'ok')
}

export async function commitStaged(message: string): Promise<boolean> {
  if (!app.repo || !activeAdapter) return false
  const staged = app.bucket.staged.filter((p) => p in app.bucket.drafts)
  if (!staged.length) {
    notify('Stage at least one change before committing.', 'warn')
    return false
  }
  try {
    const result = await activeAdapter.commit(app.bucket.drafts, staged, message)
    for (const p of staged) delete app.bucket.drafts[p]
    app.bucket.staged = []
    persistBucket()
    if (result === 'download') notify(`Downloaded ${staged.length} file(s)`, 'ok')
    else if (result === 'local') notify(`Saved ${staged.length} file(s) to folder`, 'ok')
    else notify(`Committed ${staged.length} file(s) (${result.slice(0, 7)})`, 'ok')
    await loadSite(app.repo.site, app.repo.branch, undefined, false)
    return true
  } catch (e: any) {
    notify(e?.message || 'Commit failed.', 'err')
    return false
  }
}

export async function saveSchemaChanges(next: CmsConfig) {
  if (!app.repo) return
  const read = async (p: string) => readText(p)
  const changes = await layoutChanges(next, app.repo.files, read)
  for (const [path, text] of Object.entries(changes)) saveDraft(path, text)
  notify('Saved schemas & config to drafts.', 'ok')
}

export async function saveFilterAsCollection(label: string, rules: FilterRule[], logic: 'AND' | 'OR') {
  const schema = clone(getEffectiveSchema())
  const id = slugify(label)
  const existing = schema.collections.find((c) => c.id === id)
  if (existing) {
    existing.filters = clone(rules)
    existing.filterLogic = logic
  } else {
    schema.collections.push({
      id,
      label,
      pathPrefix: schema.contentPath,
      visible: true,
      filters: clone(rules),
      filterLogic: logic,
      fields: [],
    })
  }
  await saveSchemaChanges(schema)
  notify(`Saved collection "${label}" to drafts`, 'ok')
}

export async function uploadImageAsset(file: File): Promise<string | null> {
  if (!app.repo || app.repo.at) return null
  const ext = (file.name.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '')
  const stem = slugify(file.name.replace(/\.[^.]+$/, ''))
  const folder = allPaths().some((p) => p.startsWith('assets/')) ? 'assets/images' : 'static/images'
  const assetPath = `${folder}/${stem}-${Date.now().toString(36)}.${ext}`
  const buf = new Uint8Array(await file.arrayBuffer())
  let bin = ''
  for (let i = 0; i < buf.length; i++) bin += String.fromCharCode(buf[i])
  saveDraft(assetPath, btoa(bin), true)
  const mdPath = folder.startsWith('static/') ? assetPath.slice('static'.length) : `/${assetPath}`
  notify(`Staged image ${assetPath}`, 'ok')
  return `![${stem}](${mdPath})`
}

export function starterForNewFile(folder: string, name: string, fields: { key: string; default?: any }[] = []): { path: string; content: string } {
  const schema = getEffectiveSchema()
  const isData = folder.startsWith(schema.dataPath)
  const hasExt = /\.[a-z0-9]+$/i.test(name)
  const cleanName = hasExt ? name.trim().replace(/\s+/g, '-') : slugify(name)
  const path = `${folder.replace(/\/+$/, '')}/${cleanName}${hasExt ? '' : isData ? '.yaml' : '.md'}`
  if (path.endsWith('.md')) {
    const today = new Date().toISOString().slice(0, 10)
    const meta: Record<string, any> = { title: name.replace(/\.md$/i, ''), date: today, draft: true }
    for (const f of fields) {
      if (f.default !== undefined && f.default !== '') meta[f.key] = f.default
    }
    return { path, content: joinFrontmatter(meta, '', schema.defaultFormat) }
  }
  const df = detectDataFormat(path)
  return { path, content: df ? stringifyDataFile({}, df) : '' }
}
