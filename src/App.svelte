<script lang="ts">
  import { Badge, Button, Dropdown, DropdownDivider, DropdownHeader, DropdownItem, Input, Label, Modal, Toast } from 'flowbite-svelte'
  import Editor from './Editor.svelte'
  import Ui from './Ui.svelte'
  import Workspace from './Workspace.svelte'
  import {
    HUGO_CONFIG_FILES,
    clone,
    detectDataFormat,
    isSafeUrl,
    listAccessibleRepos,
    parseDataFile,
    stringifyDataFile,
    type CmsConfig,
    type CollectionSchema,
    type GitHubRepoInfo,
    type IconName,
    type SiteConfig,
  } from './core'
  import {
    allPaths,
    app,
    connectGitHubToken,
    createAccount,
    deleteAccount,
    getActiveSite,
    getConflicts,
    getEffectiveSchema,
    getEffectiveSiteUrl,
    getRoute,
    go,
    loadSite,
    lockSession,
    notify,
    openLocalSite,
    readText,
    removeSite,
    replaceSite,
    saveDraft,
    saveSchemaChanges,
    saveSite,
    setActiveSiteId,
    setDark,
    signInAccount,
    signOut,
    unlockSavedToken,
  } from './store.svelte'

  // Shell menus
  let siteMenuOpen = $state(false)
  let branchMenuOpen = $state(false)
  let userMenuOpen = $state(false)
  let deleteAcctOpen = $state(false)
  let deleteAcctPass = $state('')
  let deleteAcctErr = $state('')
  let deleteAcctBusy = $state(false)
  let quickQuery = $state('')

  // Auth / GitHub / Add site state
  let authTab = $state<'signin' | 'create'>(app.hasLocalAccount ? 'signin' : 'create')
  let username = $state('')
  let password = $state('')
  let confirmPassword = $state('')
  let showPassword = $state(false)
  let tokenInput = $state('')
  let showToken = $state(false)
  let unlockPass = $state('')
  let authBusy = $state(false)
  let authErr = $state('')

  // Add / Settings site state
  let repoInput = $state('')
  let selectedBranch = $state('')
  let urlInput = $state('')
  let siteErr = $state('')
  let urlTouched = $state(false)
  let confirmRemoveId = $state<string | null>(null)
  let siteQuery = $state('')
  let changingRepo = $state(false)
  let repos = $state<GitHubRepoInfo[]>([])
  let reposLoaded = $state(false)
  let reposLoading = $state(false)
  let reposErr = $state('')
  let repoFilter = $state('')
  let repoReqSeq = 0

  // SiteSettings tabs
  type SettingsTab = 'general' | 'cms' | 'theme' | 'dashboard' | 'hugo'
  let settingsTab = $state<SettingsTab>('general')
  let cfgDraft = $state<CmsConfig>(clone(getEffectiveSchema()))
  let lastRepoKey = ''
  let lastSettingsSiteKey = ''
  let activeHugoPath = $state('')
  let hugoText = $state('')
  let hugoMode = $state<'gui' | 'raw'>('gui')

  let route = $derived(getRoute())
  let activeSite = $derived(getActiveSite())
  let schema = $derived(getEffectiveSchema())
  let paths = $derived(allPaths())
  let stagedCount = $derived(app.bucket.staged.length)
  let draftCount = $derived(Object.keys(app.bucket.drafts).length)
  let conflictCount = $derived(getConflicts().length)
  let activeCol = $derived(route.view === 'col' ? schema.collections.find((c) => c.id === route.arg) : undefined)
  let showAuth = $derived(!app.signedInUser)
  let showGitHubConnect = $derived(!!app.signedInUser && (route.view === 'github' || route.view === 'auth'))
  let isCreateMode = $derived(!app.hasLocalAccount || authTab === 'create')
  let showRepoPicker = $derived(app.tokenUnlocked && (route.view === 'add' || (route.view === 'settings' && activeSite?.mode === 'github')))
  let inferredUrl = $derived(app.repo && activeSite && app.repo.site.id === activeSite.id ? app.repo.hugoBaseUrl || '' : '')
  let inferredFrom = $derived(app.repo && activeSite && app.repo.site.id === activeSite.id ? app.repo.hugoConfigPath || '' : '')
  let hasUrlOverride = $derived(!!activeSite?.url)
  let hugoFiles = $derived(HUGO_CONFIG_FILES.filter((p) => paths.includes(p)))
  let hugoFormat = $derived(activeHugoPath ? detectDataFormat(activeHugoPath) || 'toml' : 'toml')
  let hugoParsed = $derived(activeHugoPath ? parseDataFile(hugoText, hugoFormat) : null)
  let settingsTabs = $derived<[SettingsTab, string, IconName][]>([
    ['general', 'General', 'globe'],
    ...(app.repo ? ([['cms', 'CMS Config', 'sliders'], ['theme', 'Theme', 'palette'], ['dashboard', 'Dashboard', 'layout'], ['hugo', 'Hugo Config', 'settings']] as [SettingsTab, string, IconName][]) : []),
  ])

  let sidebarGroups = $derived.by(() => {
    const groups: { name: string; items: CollectionSchema[] }[] = []
    for (const c of schema.collections.filter((col) => col.visible !== false)) {
      const name = c.group || ''
      let g = groups.find((x) => x.name === name)
      if (!g) { g = { name, items: [] }; groups.push(g) }
      g.items.push(c)
    }
    return groups
  })
  let filteredRepos = $derived.by(() => {
    const q = repoFilter.trim().toLowerCase()
    return q ? repos.filter((r) => r.full_name.toLowerCase().includes(q) || (r.description || '').toLowerCase().includes(q)) : repos
  })
  let filteredSites = $derived.by(() => {
    const q = siteQuery.trim().toLowerCase()
    return q ? app.sites.filter((s) => s.repo.toLowerCase().includes(q) || s.mode.toLowerCase().includes(q) || (getEffectiveSiteUrl(s) || '').toLowerCase().includes(q)) : app.sites
  })
  let quickMatches = $derived.by(() => {
    const q = quickQuery.trim().toLowerCase()
    return (q ? paths.filter((p) => p.toLowerCase().includes(q)) : paths).slice(0, 40)
  })

  function collectionCount(col: CollectionSchema) {
    const prefix = col.pathPrefix.replace(/\/+$/, '') + '/'
    return paths.filter((p) => p.startsWith(prefix)).length
  }
  function pendingDraftCountFor(site: SiteConfig): number {
    try {
      const prefix = `dw.drafts.${site.id}::`
      let total = 0
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i)
        if (!key?.startsWith(prefix)) continue
        const parsed = JSON.parse(localStorage.getItem(key) || '{}')
        if (parsed?.drafts && typeof parsed.drafts === 'object') total += Object.keys(parsed.drafts).length
      }
      return total
    } catch { return 0 }
  }

  $effect(() => {
    const onHash = () => {
      app.hash = location.hash || '#dash'
      app.sidebarOpen = false; siteMenuOpen = false; branchMenuOpen = false; userMenuOpen = false
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  })
  $effect(() => {
    if (app.signedInUser && activeSite && (activeSite.mode === 'local' || app.tokenUnlocked)) {
      if (!app.needsReconnect && !app.loading && (!app.repo || app.repo.site.id !== activeSite.id)) loadSite(activeSite)
    }
  })
  $effect(() => {
    const th = schema.theme
    document.body.classList.toggle('dark', app.dark)
    document.body.classList.toggle('compact', !!th?.compact)
    document.body.classList.toggle('wireframe', !!th?.wireframe)
    const root = document.documentElement.style
    const acc = app.dark ? th?.darkAccent || th?.accent : th?.accent
    if (acc) root.setProperty('--accent', acc); else root.removeProperty('--accent')
    if (th?.radius) root.setProperty('--radius', `${th.radius}px`); else root.removeProperty('--radius')
    if (th?.spacing) root.setProperty('--space', `${th.spacing}px`); else root.removeProperty('--space')
    if (th?.fontSize) root.setProperty('--font-size', `${th.fontSize}px`); else root.removeProperty('--font-size')
    if (th?.fontFamily) root.setProperty('--font-sans', th.fontFamily); else root.removeProperty('--font-sans')
  })
  $effect(() => { if (!app.hasLocalAccount && authTab !== 'create') authTab = 'create' })
  $effect(() => { if (app.quickOpen) quickQuery = '' })
  $effect(() => {
    const key = `${route.view}:${activeSite?.id || ''}`
    if (key === lastSettingsSiteKey) return
    lastSettingsSiteKey = key; siteErr = ''; authErr = ''; repoFilter = ''; changingRepo = false; urlTouched = false
    if (route.view === 'settings' && activeSite) { repoInput = activeSite.repo; selectedBranch = activeSite.branch || ''; urlInput = activeSite.url || inferredUrl }
    else if (route.view === 'add') { repoInput = ''; selectedBranch = ''; urlInput = '' }
  })
  $effect(() => { if (route.view === 'settings' && activeSite && !activeSite.url && !urlTouched) urlInput = inferredUrl })
  $effect(() => {
    const rKey = app.repo ? `${app.repo.site.id}::${app.repo.branch}` : ''
    if (rKey && rKey !== lastRepoKey) { lastRepoKey = rKey; cfgDraft = clone(getEffectiveSchema()) }
  })
  $effect(() => {
    if (!app.tokenUnlocked) { repos = []; reposLoaded = false; reposErr = ''; changingRepo = false; return }
    const needRepos = route.view === 'add' || (route.view === 'settings' && changingRepo && settingsTab === 'general' && activeSite?.mode === 'github')
    if (needRepos && !reposLoaded && !reposLoading) void fetchRepos()
  })
  $effect(() => { if (!activeHugoPath && hugoFiles[0]) activeHugoPath = hugoFiles[0] })
  $effect(() => { if (route.view === 'settings' && settingsTab === 'hugo' && activeHugoPath && app.repo) readText(activeHugoPath).then((t) => (hugoText = t)) })

  async function fetchRepos() {
    const seq = ++repoReqSeq; reposLoading = true; reposErr = ''
    try { const list = await listAccessibleRepos(); if (seq === repoReqSeq) { repos = list; reposLoaded = true } }
    catch (err: any) { if (seq === repoReqSeq) reposErr = err?.message || 'Could not load repositories from GitHub.' }
    finally { if (seq === repoReqSeq) reposLoading = false }
  }
  function pickRepo(r: GitHubRepoInfo) {
    repoInput = r.full_name; selectedBranch = r.default_branch; siteErr = ''; changingRepo = false
    if (!urlInput.trim() && r.homepage && /^https?:\/\//i.test(r.homepage.trim())) urlInput = r.homepage.trim()
  }
  function afterLoginNavigate() {
    const site = getActiveSite()
    go(!site || (site.mode === 'github' && !app.tokenUnlocked) ? 'sites' : 'dash')
  }
  async function handleAccountSubmit(e: SubmitEvent) {
    e.preventDefault(); authErr = ''
    if (isCreateMode) {
      if (password !== confirmPassword) { authErr = 'Passwords do not match.'; return }
      authBusy = true
      try { await createAccount(username, password); username = ''; password = ''; confirmPassword = ''; afterLoginNavigate() }
      catch (err: any) { authErr = err?.message || 'Could not create account.' } finally { authBusy = false }
    } else {
      authBusy = true
      try { await signInAccount(username, password); username = ''; password = ''; afterLoginNavigate() }
      catch (err: any) { authErr = err?.message || 'Incorrect username or password.' } finally { authBusy = false }
    }
  }
  async function handleUnlockGitHub(e: SubmitEvent) {
    e.preventDefault(); authBusy = true; authErr = ''
    try {
      await unlockSavedToken(unlockPass); unlockPass = ''; notify('Unlocked GitHub session.', 'ok')
      go(getActiveSite()?.mode === 'github' ? 'dash' : 'add')
    } catch (err: any) { authErr = err?.message || 'Could not unlock token.' } finally { authBusy = false }
  }
  async function handleConnectGitHub(e: SubmitEvent) {
    e.preventDefault(); authErr = ''
    if (!tokenInput.trim()) { authErr = 'Enter a GitHub personal access token.'; return }
    authBusy = true
    try {
      await connectGitHubToken(tokenInput.trim()); tokenInput = ''
      notify('GitHub token connected and encrypted with your password.', 'ok')
      const site = getActiveSite()
      if (site?.mode === 'github') { await loadSite(site); go('dash') } else go('add')
    } catch (err: any) { authErr = err?.message || 'Could not save GitHub token.' } finally { authBusy = false }
  }
  async function handleSaveSite(e: SubmitEvent, isSettings = false) {
    e.preventDefault(); siteErr = ''
    if (isSettings && activeSite?.mode === 'local') {
      const rawUrl = urlInput.trim()
      const url = rawUrl && rawUrl !== inferredUrl ? rawUrl : ''
      if (url && !/^https?:\/\//i.test(url)) { siteErr = 'Live URL must start with http:// or https://'; return }
      saveSite({ ...activeSite, url: url || undefined }); urlTouched = false; urlInput = url || inferredUrl
      notify('Saved site settings.', 'ok'); return
    }
    const repo = repoInput.trim()
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) { siteErr = 'Use owner/repo format.'; return }
    const rawUrl = urlInput.trim()
    const url = isSettings ? (rawUrl && rawUrl !== inferredUrl ? rawUrl : '') : rawUrl
    if (url && !/^https?:\/\//i.test(url)) { siteErr = 'Live URL must start with http:// or https://'; return }
    const matched = repos.find((r) => r.full_name.toLowerCase() === repo.toLowerCase())
    const normalizedRepo = matched?.full_name || repo
    const isSameRepo = isSettings && activeSite?.mode === 'github' && activeSite.repo.toLowerCase() === normalizedRepo.toLowerCase()
    const site: SiteConfig = {
      id: `gh:${normalizedRepo}`, mode: 'github', repo: normalizedRepo,
      branch: isSameRepo ? activeSite?.branch : selectedBranch || matched?.default_branch || undefined,
      url: url || undefined,
    }
    if (isSettings && activeSite?.mode === 'github' && activeSite.id !== site.id) replaceSite(activeSite.id, site)
    else saveSite(site)
    if (isSettings) {
      urlTouched = false; urlInput = url || (isSameRepo ? inferredUrl : '')
      notify('Saved site settings.', 'ok')
      if (app.tokenUnlocked && !isSameRepo) await loadSite(site, site.branch)
    } else {
      if (!app.tokenUnlocked) { go('github'); return }
      await loadSite(site, site.branch)
      if (app.repo?.site.id === site.id) go('dash')
    }
  }
  async function switchSite(id: string) {
    siteMenuOpen = false
    const site = app.sites.find((s) => s.id === id)
    if (!site) return
    app.needsReconnect = false; setActiveSiteId(id); await loadSite(site); go('dash')
  }
  async function openSite(site: SiteConfig, targetRoute = 'dash') {
    app.needsReconnect = false; setActiveSiteId(site.id)
    if (site.mode === 'github' && !app.tokenUnlocked) { go('github'); return }
    if (!app.repo || app.repo.site.id !== site.id) await loadSite(site)
    go(targetRoute)
  }
  async function handleDeleteAccountSubmit(e: SubmitEvent) {
    e.preventDefault()
    if (!deleteAcctPass) { deleteAcctErr = 'Enter your password to confirm.'; return }
    deleteAcctBusy = true; deleteAcctErr = ''
    try { await deleteAccount(deleteAcctPass); deleteAcctOpen = false; deleteAcctPass = ''; go('auth') }
    catch (err: any) { deleteAcctErr = err?.message || 'Could not delete account.' } finally { deleteAcctBusy = false }
  }
  function openQuickFile(p: string, raw = false) {
    app.quickOpen = false; go(`${raw ? 'raw' : 'edit'}/${encodeURIComponent(p)}`)
  }
  function resetToHugoUrl() {
    if (!activeSite) return
    saveSite({ ...activeSite, url: undefined }); urlTouched = false; urlInput = inferredUrl
    notify(inferredUrl ? `Using URL from ${inferredFrom || 'Hugo config'}.` : 'Cleared custom URL override.', 'ok')
  }
  function createHugoToml() {
    const starter = `baseURL = "https://example.org/"\nlanguageCode = "en-us"\ntitle = "My Hugo Site"\n`
    saveDraft('hugo.toml', starter); activeHugoPath = 'hugo.toml'; hugoText = starter
    notify('Created hugo.toml in drafts', 'ok')
  }
</script>

<svelte:window onkeydown={(e) => {
  if (app.signedInUser && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); app.quickOpen = !app.quickOpen }
  else if (e.key === 'Escape') { app.quickOpen = false; siteMenuOpen = false; branchMenuOpen = false; userMenuOpen = false; app.sidebarOpen = false; confirmRemoveId = null }
}} />

{#snippet repoPickerBlock()}
  <div>
    <div class="spread" style="margin-bottom: 4px">
      <label class="field-label" style="margin-bottom: 0" for="repo-filter">Accessible repositories{#if reposLoaded} ({repos.length}){/if}</label>
      <button type="button" class="btn btn-ghost btn-sm" disabled={reposLoading} onclick={() => void fetchRepos()}>
        <Ui kind="icon" name="refresh" size={13} /><span>{reposLoading ? 'Loading...' : 'Refresh'}</span>
      </button>
    </div>
    <input id="repo-filter" class="input input-sm" placeholder="Filter repositories..." bind:value={repoFilter} />
    {#if reposErr}
      <div class="field-err" style="margin-top: 6px">{reposErr}</div>
    {:else if reposLoading && !repos.length}
      <div class="muted small" style="padding: 12px 0; text-align: center">Loading repositories you can access...</div>
    {:else if filteredRepos.length}
      <div class="repo-list" role="listbox" aria-label="Accessible GitHub repositories">
        {#each filteredRepos as r (r.id)}
          <button type="button" class={['repo-item', repoInput.trim().toLowerCase() === r.full_name.toLowerCase() && 'active']} role="option" aria-selected={repoInput.trim().toLowerCase() === r.full_name.toLowerCase()} onclick={() => pickRepo(r)}>
            <div class="repo-item-head">
              <span class="repo-item-name">{r.full_name}</span>
              <span class="row" style="gap: 4px; flex-shrink: 0; flex-wrap: nowrap">
                {#if r.permissions && !r.permissions.push}<span class="tag tag-warn">ro</span>{/if}
                <span class={['tag', r.private && 'tag-accent']}>{r.private ? 'private' : 'public'}</span>
              </span>
            </div>
            {#if r.description}<div class="repo-item-desc">{r.description}</div>{/if}
            <div class="muted small mono" style="font-size: 11px">branch: {r.default_branch}</div>
          </button>
        {/each}
      </div>
    {:else if reposLoaded}
      <div class="muted small" style="padding: 10px 0">{repoFilter.trim() ? 'No repositories match that filter.' : 'No repositories returned for this token. You can still type owner/repo below.'}</div>
    {/if}
  </div>
{/snippet}

<div class="shell">
  <header class="topbar">
    {#if app.signedInUser && app.repo && route.view !== 'sites'}
      <button type="button" class="btn btn-ghost btn-sm menu-toggle" aria-label="Toggle sidebar" onclick={(e) => { e.stopPropagation(); app.sidebarOpen = !app.sidebarOpen }}>
        <Ui kind="icon" name="menu" size={16} />
      </button>
    {/if}

    <a class={['brand', app.signedInUser && route.view === 'sites' && 'active']} href={app.signedInUser ? '#sites' : '#auth'} title={app.signedInUser ? 'View all sites' : 'Driftwood'}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
        <path d="M4 7c4-2 8 2 16 0M4 12c5-2 9 2 16 0M4 17c4-2 10 2 16 0" />
      </svg>
      <span>Driftwood</span>
    </a>

    {#if app.signedInUser && activeSite}
      <span class="topbar-sep">/</span>
      <button id="dw-site-trigger" type="button" class="btn btn-ghost btn-sm" title={activeSite.repo}>
        <Ui kind="icon" name={activeSite.mode === 'github' ? 'github' : 'folder'} size={14} />
        <span class="topbar-crumb">{activeSite.repo}</span>
        <Ui kind="icon" name="chevron-down" size={13} />
      </button>
      <Dropdown triggeredBy="#dw-site-trigger" bind:isOpen={siteMenuOpen} simple placement="bottom-start" class="z-50 w-60 max-h-80 overflow-y-auto p-1">
        <DropdownItem class="flex items-center justify-between gap-2 text-xs" onclick={() => { siteMenuOpen = false; go('sites') }}>
          <span class="nav-label"><Ui kind="icon" name="sites" size={14} /><span>All sites</span></span>
          <Badge color="gray" class="tabular">{app.sites.length}</Badge>
        </DropdownItem>
        <DropdownDivider />
        {#each app.sites as s (s.id)}
          <DropdownItem class="flex items-center justify-between gap-2 text-xs" onclick={() => switchSite(s.id)}>
            <span class="nav-label"><Ui kind="icon" name={s.mode === 'github' ? 'github' : 'folder'} size={13} /><span>{s.repo}</span></span>
            <span class="muted small">{s.mode}</span>
          </DropdownItem>
        {/each}
        <DropdownDivider />
        <DropdownItem class="flex items-center gap-2 text-xs" onclick={() => { siteMenuOpen = false; openLocalSite() }}><Ui kind="icon" name="folder-plus" size={14} /><span>Open local folder</span></DropdownItem>
        <DropdownItem class="flex items-center gap-2 text-xs" onclick={() => { siteMenuOpen = false; go('add') }}><Ui kind="icon" name="plus" size={14} /><span>Add GitHub site</span></DropdownItem>
        {#if getEffectiveSiteUrl(activeSite) && isSafeUrl(getEffectiveSiteUrl(activeSite))}
          <DropdownItem class="flex items-center justify-between gap-2 text-xs" href={getEffectiveSiteUrl(activeSite)} target="_blank" rel="noopener">
            <span class="nav-label"><Ui kind="icon" name="globe" size={14} /><span>Open live site</span></span><Ui kind="icon" name="external" size={12} />
          </DropdownItem>
        {/if}
      </Dropdown>
    {/if}

    {#if app.signedInUser && app.repo}
      <span class="topbar-sep">/</span>
      <button id="dw-branch-trigger" type="button" class="btn btn-ghost btn-sm mono" title={app.repo.at || app.repo.branch}>
        <Ui kind="icon" name={app.repo.at ? 'commit' : 'branch'} size={13} />
        <span class="topbar-crumb">{app.repo.at ? app.repo.at.slice(0, 7) : app.repo.branch}</span>
        <Ui kind="icon" name="chevron-down" size={13} />
      </button>
      <Dropdown triggeredBy="#dw-branch-trigger" bind:isOpen={branchMenuOpen} simple placement="bottom-start" class="z-50 w-72 max-h-80 overflow-y-auto p-1">
        {#each app.repo.branches as b (b.name)}
          <DropdownItem class="flex items-center justify-between gap-2 text-xs mono" onclick={() => { branchMenuOpen = false; loadSite(app.repo!.site, b.name, undefined) }}>
            <span class="nav-label"><Ui kind="icon" name="branch" size={13} /><span>{b.name}</span></span>
            {#if b.name === app.repo.branch && !app.repo.at}<Badge color="primary">active</Badge>{/if}
          </DropdownItem>
        {/each}
        {#if app.repo.commits.length}
          <DropdownDivider />
          {#each app.repo.commits as c (c.sha)}
            <DropdownItem class="flex items-center justify-between gap-2 text-xs" onclick={() => { branchMenuOpen = false; loadSite(app.repo!.site, app.repo!.branch, c.sha) }}>
              <span class="nav-label"><Ui kind="icon" name="commit" size={12} /><span class="mono">{c.sha.slice(0, 7)}</span></span>
              <span class="muted truncate">{c.message.split('\n')[0]}</span>
            </DropdownItem>
          {/each}
        {/if}
      </Dropdown>
    {/if}

    <div class="topbar-right">
      {#if !app.signedInUser}
        <button type="button" class="btn btn-ghost btn-sm btn-icon" aria-label={app.dark ? 'Switch to light mode' : 'Switch to dark mode'} onclick={() => setDark(!app.dark)}>
          <Ui kind="icon" name={app.dark ? 'sun' : 'moon'} size={15} />
        </button>
      {:else}
        {#if draftCount}
          <button type="button" class="btn btn-ghost btn-sm" title="View pending changes" onclick={() => go('dash')}><span class="count count-accent">{stagedCount}/{draftCount}</span></button>
        {/if}
        {#if conflictCount}
          <button type="button" class="btn btn-ghost btn-sm" title="View conflicts" onclick={() => go('dash')}><span class="count count-warn">{conflictCount} conflict{conflictCount === 1 ? '' : 's'}</span></button>
        {/if}
        {#if app.repo}
          <button type="button" class="btn btn-sm" onclick={() => (app.quickOpen = true)}><Ui kind="icon" name="search" size={13} /><span>Search</span><span class="muted small mono">⌘K</span></button>
          <button type="button" class="btn btn-ghost btn-sm" disabled={app.pulling} onclick={() => loadSite(app.repo!.site, app.repo!.branch, app.repo!.at, true)}>
            <Ui kind="icon" name="refresh" size={13} /><span>{app.pulling ? '...' : app.repo.site.mode === 'local' ? 'Refresh' : 'Pull'}</span>
          </button>
        {/if}
        <button id="dw-user-trigger" type="button" class="btn btn-ghost btn-sm" aria-label="Account menu"><Ui kind="icon" name="more" size={16} /></button>
        <Dropdown triggeredBy="#dw-user-trigger" bind:isOpen={userMenuOpen} simple placement="bottom-end" class="z-50 w-56 p-1">
          <DropdownHeader class="px-2.5 py-1.5 text-xs font-medium text-gray-500 dark:text-gray-400">{app.signedInUser}</DropdownHeader>
          <DropdownItem class="flex items-center gap-2 text-xs" onclick={() => { userMenuOpen = false; go('sites') }}><Ui kind="icon" name="sites" size={14} /><span>All sites</span></DropdownItem>
          <DropdownItem class="flex items-center gap-2 text-xs" onclick={() => { setDark(!app.dark); userMenuOpen = false }}><Ui kind="icon" name={app.dark ? 'sun' : 'moon'} size={14} /><span>{app.dark ? 'Light mode' : 'Dark mode'}</span></DropdownItem>
          {#if activeSite}<DropdownItem class="flex items-center gap-2 text-xs" onclick={() => { userMenuOpen = false; go('settings') }}><Ui kind="icon" name="settings" size={14} /><span>Site Settings</span></DropdownItem>{/if}
          {#if app.repo}<DropdownItem class="flex items-center gap-2 text-xs" onclick={() => { userMenuOpen = false; go('schemas') }}><Ui kind="icon" name="layers" size={14} /><span>Schemas</span></DropdownItem>{/if}
          <DropdownDivider />
          {#if app.tokenUnlocked || app.hasEncryptedToken}
            <DropdownItem class="flex items-center gap-2 text-xs" onclick={() => { userMenuOpen = false; signOut() }}><Ui kind="icon" name="github" size={14} /><span>Disconnect GitHub</span></DropdownItem>
          {:else}
            <DropdownItem class="flex items-center gap-2 text-xs" onclick={() => { userMenuOpen = false; go('github') }}><Ui kind="icon" name="github" size={14} /><span>Connect GitHub</span></DropdownItem>
          {/if}
          <DropdownItem class="flex items-center gap-2 text-xs" onclick={() => { userMenuOpen = false; lockSession() }}><Ui kind="icon" name="logout" size={14} /><span>Lock & sign out</span></DropdownItem>
          <DropdownItem class="flex items-center gap-2 text-xs text-red-600 dark:text-red-400" onclick={() => { userMenuOpen = false; deleteAcctPass = ''; deleteAcctErr = ''; deleteAcctOpen = true }}><Ui kind="icon" name="trash" size={14} /><span>Delete account</span></DropdownItem>
        </Dropdown>
      {/if}
    </div>
  </header>

  <div class="shell-body">
    {#if app.repo && !showAuth && route.view !== 'add' && route.view !== 'sites'}
      {#if app.sidebarOpen}
        <button type="button" class="sider-backdrop" aria-label="Close navigation" onclick={() => (app.sidebarOpen = false)}></button>
      {/if}
      <aside class={['sider', app.sidebarOpen && 'open']}>
        <a class={['nav-item', route.view === 'dash' && 'active']} href="#dash">
          <span class="nav-label"><Ui kind="icon" name="dashboard" size={14} /><span>Dashboard</span></span>
          {#if draftCount}<span class="count count-accent">{draftCount}</span>{/if}
        </a>
        {#each sidebarGroups as group (group.name)}
          {#if group.name}<div class="nav-group">{group.name}</div>{/if}
          {#each group.items as col (col.id)}
            <a class={['nav-item', route.view === 'col' && route.arg === col.id && 'active']} href={`#col/${encodeURIComponent(col.id)}`}>
              <span class="nav-label"><Ui kind="icon" name="folder" size={14} /><span>{col.label}</span></span>
              <span class="count">{collectionCount(col)}</span>
            </a>
          {/each}
        {/each}
        <a class={['nav-item', route.view === 'pages' && 'active']} href="#pages">
          <span class="nav-label"><Ui kind="icon" name="files" size={14} /><span>All files</span></span>
          <span class="count">{paths.length}</span>
        </a>
        <hr class="nav-sep" />
        <a class={['nav-item', route.view === 'schemas' && 'active']} href="#schemas"><span class="nav-label"><Ui kind="icon" name="layers" size={14} /><span>Schemas</span></span></a>
        <a class={['nav-item', route.view === 'settings' && 'active']} href="#settings"><span class="nav-label"><Ui kind="icon" name="settings" size={14} /><span>Site Settings</span></span></a>
        <a class="nav-item" href="#sites"><span class="nav-label"><Ui kind="icon" name="sites" size={14} /><span>All sites</span></span><span class="count">{app.sites.length}</span></a>
      </aside>
    {/if}

    <main class="content">
      {#if showAuth}
        <div class="auth-wrap">
          <div class="auth-card">
            <div style="margin-bottom: 14px">
              <h1>{isCreateMode ? 'Create account' : 'Sign in'}</h1>
              <p class="page-sub">{isCreateMode ? 'Choose a username and password for this account.' : 'Enter your username and password to open Driftwood.'}</p>
            </div>
            {#if app.hasLocalAccount}
              <div class="tabs" role="tablist" aria-label="Account access" style="margin-bottom: 14px">
                <button type="button" role="tab" aria-selected={!isCreateMode} class={['tab-btn', !isCreateMode && 'active']} onclick={() => { authTab = 'signin'; authErr = ''; password = ''; confirmPassword = '' }}>Sign in</button>
                <button type="button" role="tab" aria-selected={isCreateMode} class={['tab-btn', isCreateMode && 'active']} onclick={() => { authTab = 'create'; authErr = ''; password = ''; confirmPassword = '' }}>Create account</button>
              </div>
            {/if}
            <form class="stack" onsubmit={handleAccountSubmit}>
              <div>
                <label class="field-label" for="auth-user">Username</label>
                <input id="auth-user" class="input" type="text" autocomplete="username" placeholder="Enter username" bind:value={username} required />
                {#if !isCreateMode && app.accounts.length}
                  <div class="row" style="gap: 4px; margin-top: 6px; flex-wrap: wrap">
                    <span class="small muted">Saved:</span>
                    {#each app.accounts as acct (acct)}
                      <button type="button" class="btn btn-ghost btn-sm" style={username.trim().toLowerCase() === acct.toLowerCase() ? 'color: var(--accent); font-weight: 600; padding: 2px 6px' : 'padding: 2px 6px'} onclick={() => { username = acct; authErr = '' }}>{acct}</button>
                    {/each}
                  </div>
                {/if}
              </div>
              <div>
                <label class="field-label" for="auth-pass">Password</label>
                <div class="row" style="flex-wrap: nowrap">
                  <input id="auth-pass" class="input" type={showPassword ? 'text' : 'password'} autocomplete={isCreateMode ? 'new-password' : 'current-password'} placeholder={isCreateMode ? 'At least 6 characters' : 'Enter password'} bind:value={password} required />
                  <button type="button" class="btn btn-sm btn-icon" aria-label={showPassword ? 'Hide password' : 'Show password'} onclick={() => (showPassword = !showPassword)}><Ui kind="icon" name={showPassword ? 'eye-off' : 'eye'} size={14} /></button>
                </div>
              </div>
              {#if isCreateMode}
                <div>
                  <label class="field-label" for="auth-pass-confirm">Confirm password</label>
                  <input id="auth-pass-confirm" class="input" type={showPassword ? 'text' : 'password'} autocomplete="new-password" placeholder="Re-enter password" bind:value={confirmPassword} required />
                </div>
              {/if}
              {#if authErr}<div class="field-err">{authErr}</div>{/if}
              <button type="submit" class="btn btn-primary btn-block" disabled={authBusy}>
                <Ui kind="icon" name={isCreateMode ? 'check' : 'lock'} size={14} />
                <span>{authBusy ? (isCreateMode ? 'Creating...' : 'Signing in...') : (isCreateMode ? 'Create account' : 'Sign in')}</span>
              </button>
            </form>
            <p class="muted small" style="margin: 12px 0 0; text-align: center">Saved locally in this browser with salted PBKDF2 hashing.</p>
          </div>
        </div>

      {:else if showGitHubConnect || (activeSite && activeSite.mode === 'github' && !app.tokenUnlocked && route.view !== 'sites' && route.view !== 'add' && route.view !== 'settings')}
        <div class="auth-wrap">
          <div class="auth-card">
            <div class="spread" style="margin-bottom: 12px">
              <h1>Connect GitHub</h1>
              <button type="button" class="btn btn-ghost btn-sm" onclick={() => go(app.sites.length ? 'sites' : 'add')}><Ui kind="icon" name="back" size={13} /><span>Back</span></button>
            </div>
            <p class="page-sub" style="margin-bottom: 14px">Optional: connect a GitHub personal access token to browse and edit remote repositories.</p>
            {#if app.hasEncryptedToken && !app.tokenUnlocked}
              <form class="stack" onsubmit={handleUnlockGitHub}>
                <div class="small muted">An encrypted GitHub token is saved with a different passphrase.</div>
                <div><label class="field-label" for="unlock-pw">Token passphrase</label><input id="unlock-pw" type="password" autocomplete="off" class="input" bind:value={unlockPass} placeholder="Enter passphrase" /></div>
                {#if authErr}<div class="field-err">{authErr}</div>{/if}
                <button type="submit" class="btn btn-primary btn-block" disabled={authBusy}>{authBusy ? 'Unlocking...' : 'Unlock GitHub'}</button>
                <button type="button" class="btn btn-ghost btn-sm btn-block" onclick={signOut}>Replace saved token</button>
              </form>
            {:else}
              <form class="stack" onsubmit={handleConnectGitHub}>
                <div>
                  <label class="field-label" for="pat-in">GitHub personal access token</label>
                  <div class="row" style="flex-wrap: nowrap">
                    <input id="pat-in" type={showToken ? 'text' : 'password'} autocomplete="off" class="input mono" bind:value={tokenInput} placeholder="github_pat_..." />
                    <button type="button" class="btn btn-sm btn-icon" aria-label={showToken ? 'Hide token' : 'Show token'} onclick={() => (showToken = !showToken)}><Ui kind="icon" name={showToken ? 'eye-off' : 'eye'} size={14} /></button>
                  </div>
                  <div class="muted small" style="margin-top: 4px">Scope to <strong>Contents: Read and write</strong> and <strong>Metadata: Read</strong>. Encrypted automatically with your login password.</div>
                </div>
                {#if authErr}<div class="field-err">{authErr}</div>{/if}
                <button type="submit" class="btn btn-primary btn-block" disabled={authBusy}><Ui kind="icon" name="github" size={14} /><span>{authBusy ? 'Saving...' : 'Connect GitHub'}</span></button>
              </form>
            {/if}
          </div>
        </div>

      {:else if route.view === 'sites' || !activeSite}
        <div class="container stack" style="gap: 12px">
          <div class="page-head" style="margin-bottom: 0">
            <div><h1>Sites</h1><p class="page-sub">{app.sites.length} connected site{app.sites.length === 1 ? '' : 's'} · Switch workspace, manage settings, or add a new repository</p></div>
            <div class="row">
              <button type="button" class="btn" onclick={openLocalSite}><Ui kind="icon" name="folder-plus" /><span>Open local folder</span></button>
              <button type="button" class="btn btn-primary" onclick={() => go('add')}><Ui kind="icon" name="github" /><span>Add GitHub site</span></button>
            </div>
          </div>
          {#if app.sites.length > 2}
            <div class="row" style="max-width: 340px"><input class="input input-sm" placeholder="Filter sites..." bind:value={siteQuery} /></div>
          {/if}
          {#if !app.tokenUnlocked}
            <div class="card spread" style="padding: 12px 14px">
              <div class="row small"><Ui kind="icon" name="lock" /><span>{app.hasEncryptedToken ? 'GitHub session is locked. Unlock to open or browse GitHub repositories.' : 'Sign in with a GitHub token to browse and edit your repositories.'}</span></div>
              <button type="button" class="btn btn-sm" onclick={() => go('github')}><Ui kind="icon" name="github" size={14} /><span>{app.hasEncryptedToken ? 'Unlock GitHub' : 'Sign in'}</span></button>
            </div>
          {/if}
          {#if !app.sites.length}
            <div class="card stack" style="padding: 44px 24px; align-items: center; text-align: center">
              <div class="site-empty-icon"><Ui kind="icon" name="sites" size={26} /></div>
              <h2>No sites connected yet</h2>
              <p class="muted small" style="max-width: 420px; margin: 0">Open a local Hugo folder to edit files directly with optional Git history, or connect a GitHub repository from your account.</p>
              <div class="row" style="margin-top: 6px">
                <button type="button" class="btn btn-primary" onclick={openLocalSite}><Ui kind="icon" name="folder-plus" /><span>Open local folder</span></button>
                <button type="button" class="btn" onclick={() => go('add')}><Ui kind="icon" name="github" /><span>Connect GitHub repo</span></button>
              </div>
            </div>
          {:else if !filteredSites.length}
            <div class="card muted small" style="padding: 32px; text-align: center">No sites match "{siteQuery}".</div>
          {:else}
            <div class="site-grid">
              {#each filteredSites as site (site.id)}
                {@const isCurrent = activeSite?.id === site.id}
                {@const isLoaded = app.repo?.site.id === site.id}
                {@const drafts = isLoaded ? Object.keys(app.bucket.drafts).length : pendingDraftCountFor(site)}
                {@const fileCount = isLoaded && app.repo ? Object.keys(app.repo.files).length : null}
                {@const branch = isLoaded && app.repo ? app.repo.branch : site.branch}
                {@const siteUrl = getEffectiveSiteUrl(site)}
                <div class={['card site-card', isCurrent && 'active']}>
                  <div class="row" style="gap: 10px; min-width: 0; flex-wrap: nowrap">
                    <div class={['site-badge', site.mode === 'github' ? 'gh' : 'local']}><Ui kind="icon" name={site.mode === 'github' ? 'github' : 'folder'} size={17} /></div>
                    <div style="min-width: 0; flex: 1">
                      <div class="row" style="gap: 6px">
                        <button type="button" class="site-title-btn mono" onclick={() => openSite(site, 'dash')}>{site.repo}</button>
                        {#if isCurrent}<span class="tag tag-accent">active</span>{/if}
                      </div>
                      <div class="row small muted" style="gap: 6px; margin-top: 2px">
                        <span>{site.mode === 'github' ? 'GitHub' : 'Local'}</span>
                        {#if branch}<span class="meta-sep">·</span><span class="mono" style="font-size: 11.5px">{branch}</span>{/if}
                        {#if fileCount !== null}<span class="meta-sep">·</span><span class="tabular" style="font-size: 11.5px">{fileCount} files</span>{/if}
                        {#if drafts > 0}<span class="meta-sep">·</span><span class="count count-accent">{drafts} draft{drafts === 1 ? '' : 's'}</span>{/if}
                      </div>
                    </div>
                  </div>
                  {#if siteUrl && isSafeUrl(siteUrl)}
                    <a class="row small muted" href={siteUrl} target="_blank" rel="noopener" style="gap: 5px; width: fit-content"><Ui kind="icon" name="globe" size={13} /><span>{siteUrl.replace(/^https?:\/\//i, '')}</span><Ui kind="icon" name="external" size={12} /></a>
                  {/if}
                  <div class="spread" style="margin-top: auto; padding-top: 8px; border-top: 1px solid var(--border)">
                    <div class="row" style="gap: 4px">
                      <button type="button" class="btn btn-primary btn-sm" onclick={() => openSite(site, 'dash')}><Ui kind="icon" name="dashboard" size={13} /><span>Open</span></button>
                      <button type="button" class="btn btn-ghost btn-sm" onclick={() => openSite(site, 'pages')}><Ui kind="icon" name="files" size={13} /><span>Files</span></button>
                      <button type="button" class="btn btn-ghost btn-sm" onclick={() => openSite(site, 'settings')}><Ui kind="icon" name="settings" size={13} /><span>Settings</span></button>
                    </div>
                    <button type="button" class="btn btn-ghost btn-sm" style="color: var(--danger)" title="Remove site" aria-label={`Remove ${site.repo}`} onclick={() => (confirmRemoveId = site.id)}><Ui kind="icon" name="trash" size={13} /></button>
                  </div>
                </div>
              {/each}
            </div>
          {/if}
        </div>

      {:else if route.view === 'add'}
        <div class="auth-wrap">
          <div class="auth-card">
            <h1>Add a site</h1>
            <p class="page-sub" style="margin-bottom: 14px">Open a local Hugo folder or connect a GitHub repository.</p>
            <button type="button" class="btn btn-primary btn-block" onclick={openLocalSite}><Ui kind="icon" name="folder-plus" size={15} /><span>Open local folder</span></button>
            <div class="divider-text">or connect GitHub</div>
            <form class="stack" onsubmit={(e) => handleSaveSite(e, false)}>
              {#if showRepoPicker}{@render repoPickerBlock()}{:else}
                <button type="button" class="btn btn-sm btn-block" onclick={() => go('github')}><Ui kind="icon" name="github" size={14} /><span>{app.hasEncryptedToken ? 'Unlock GitHub token' : 'Connect GitHub token to browse repos'}</span></button>
              {/if}
              <div><label class="field-label" for="add-repo">Repository</label><input id="add-repo" class="input mono" bind:value={repoInput} placeholder="owner/repo" /></div>
              <div><label class="field-label" for="add-url">Live site URL (optional)</label><input id="add-url" class="input" bind:value={urlInput} placeholder="https://example.com" /></div>
              {#if siteErr}<div class="field-err">{siteErr}</div>{/if}
              <button type="submit" class="btn btn-block"><Ui kind="icon" name="github" size={14} /><span>Connect GitHub repo</span></button>
            </form>
            {#if app.sites.length}
              <button type="button" class="btn btn-ghost btn-block" style="margin-top: 8px" onclick={() => (app.repo ? go('dash') : go('sites'))}>Cancel</button>
            {/if}
          </div>
        </div>

      {:else if route.view === 'settings'}
        <div class="container stack" style="gap: 10px">
          <div class="page-head" style="margin-bottom: 0">
            <div><h1>Site Settings</h1><p class="page-sub">{activeSite.mode === 'local' ? 'Local folder' : 'GitHub repository'}: {activeSite.repo}</p></div>
            <div class="row">
              {#if app.repo && (settingsTab === 'cms' || settingsTab === 'theme' || settingsTab === 'dashboard')}
                <button type="button" class="btn btn-primary" disabled={!!app.repo?.at} onclick={() => saveSchemaChanges(cfgDraft)}><Ui kind="icon" name="save" size={14} /><span>Save to drafts</span></button>
              {/if}
              <button type="button" class="btn" onclick={() => (app.repo ? go('dash') : go('sites'))}><Ui kind="icon" name="back" size={14} /><span>Back</span></button>
            </div>
          </div>
          <div class="tabs">
            {#each settingsTabs as [id, lbl, ic] (id)}
              <button type="button" class={['tab-btn row', settingsTab === id && 'active']} style="gap: 6px; flex-wrap: nowrap" onclick={() => (settingsTab = id)}><Ui kind="icon" name={ic} size={13} /><span>{lbl}</span></button>
            {/each}
          </div>
          {#if settingsTab === 'general'}
            <div class="stack" style="max-width: 680px">
              <form class="card stack" onsubmit={(e) => handleSaveSite(e, true)}>
                <h2>Connection & URL</h2>
                {#if activeSite.mode === 'github'}
                  <div>
                    <div class="spread" style="margin-bottom: 4px">
                      <label class="field-label" style="margin-bottom: 0" for="set-repo">Repository</label>
                      {#if showRepoPicker}
                        <button type="button" class="btn btn-ghost btn-sm" onclick={() => { changingRepo = !changingRepo; if (!changingRepo) repoFilter = '' }}><Ui kind="icon" name={changingRepo ? 'x' : 'refresh'} size={13} /><span>{changingRepo ? 'Cancel' : 'Change repository'}</span></button>
                      {/if}
                    </div>
                    <input id="set-repo" class="input mono" bind:value={repoInput} placeholder="owner/repo" />
                  </div>
                  {#if showRepoPicker && changingRepo}{@render repoPickerBlock()}{/if}
                {:else}
                  <div><span class="field-label">Local folder</span><div class="mono small" style="padding: 7px 10px; border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface-2)">{activeSite.repo}</div></div>
                {/if}
                <div>
                  <div class="spread" style="margin-bottom: 4px">
                    <label class="field-label" style="margin-bottom: 0" for="set-url">Live site URL{#if !hasUrlOverride && inferredUrl}<span class="muted" style="font-weight: 400"> · inferred from <span class="mono">{inferredFrom}</span></span>{/if}</label>
                    {#if hasUrlOverride && inferredUrl}
                      <button type="button" class="btn btn-ghost btn-sm" onclick={resetToHugoUrl}><Ui kind="icon" name="refresh" size={13} /><span>Use Hugo URL</span></button>
                    {/if}
                  </div>
                  <input id="set-url" class="input" bind:value={urlInput} oninput={() => (urlTouched = true)} placeholder={inferredUrl || 'Inferred from Hugo baseURL'} />
                </div>
                {#if siteErr}<div class="field-err">{siteErr}</div>{/if}
                <div class="row" style="justify-content: flex-end"><button type="submit" class="btn btn-primary"><Ui kind="icon" name="save" size={14} /><span>Save connection</span></button></div>
              </form>
              <div class="card spread">
                <div><h3 style="color: var(--danger)">Remove site</h3><p class="muted small" style="margin: 2px 0 0">Removes this site from your Driftwood list. Your repository and files are never deleted.</p></div>
                <button type="button" class="btn btn-sm btn-danger" onclick={() => (confirmRemoveId = activeSite!.id)}><Ui kind="icon" name="trash" size={13} /><span>Remove site</span></button>
              </div>
            </div>
          {:else if settingsTab === 'cms'}
            <div class="card grid-form">
              <div><label class="field-label" for="cms-name">Site name</label><input id="cms-name" class="input" bind:value={cfgDraft.siteName} /></div>
              <div><label class="field-label" for="cms-content">Content folder</label><input id="cms-content" class="input mono" bind:value={cfgDraft.contentPath} /></div>
              <div><label class="field-label" for="cms-data">Data folder</label><input id="cms-data" class="input mono" bind:value={cfgDraft.dataPath} /></div>
              <div><label class="field-label" for="cms-layouts">Layouts folder</label><input id="cms-layouts" class="input mono" bind:value={cfgDraft.layoutsPath} /></div>
              <div><label class="field-label" for="cms-fmt">Default frontmatter</label><select id="cms-fmt" class="select" bind:value={cfgDraft.defaultFormat}><option value="yaml">YAML</option><option value="toml">TOML</option><option value="json">JSON</option></select></div>
              <div><label class="field-label" for="cms-mode">Default editor mode</label><select id="cms-mode" class="select" bind:value={cfgDraft.defaultEditorMode}><option value="gui">GUI</option><option value="raw">Raw</option></select></div>
              <label class="row small" style="padding-top: 18px; cursor: pointer"><input type="checkbox" bind:checked={cfgDraft.autosave} /><span>Autosave drafts</span></label>
            </div>
          {:else if settingsTab === 'theme'}
            <div class="card stack">
              <div class="row">
                <button type="button" class="btn btn-sm" onclick={() => setDark(!app.dark)}><Ui kind="icon" name={app.dark ? 'sun' : 'moon'} size={13} /><span>{app.dark ? 'Switch to light mode' : 'Switch to dark mode'}</span></button>
                <label class="row small" style="cursor: pointer"><input type="checkbox" bind:checked={cfgDraft.theme!.compact} /><span>Compact mode</span></label>
                <label class="row small" style="cursor: pointer"><input type="checkbox" bind:checked={cfgDraft.theme!.wireframe} /><span>Wireframe mode</span></label>
              </div>
              <div class="grid-form">
                <div><label class="field-label" for="th-acc">Accent (light)</label><input id="th-acc" class="input mono" bind:value={cfgDraft.theme!.accent} placeholder="#1f6f78" /></div>
                <div><label class="field-label" for="th-dacc">Accent (dark)</label><input id="th-dacc" class="input mono" bind:value={cfgDraft.theme!.darkAccent} placeholder="#2ea1ae" /></div>
                <div><label class="field-label" for="th-rad">Border radius (px)</label><input id="th-rad" type="number" class="input" bind:value={cfgDraft.theme!.radius} placeholder="7" /></div>
                <div><label class="field-label" for="th-sp">Spacing unit (px)</label><input id="th-sp" type="number" class="input" bind:value={cfgDraft.theme!.spacing} placeholder="16" /></div>
                <div><label class="field-label" for="th-fs">Base font size (px)</label><input id="th-fs" type="number" class="input" bind:value={cfgDraft.theme!.fontSize} placeholder="14" /></div>
                <div><label class="field-label" for="th-ff">Font family</label><input id="th-ff" class="input" bind:value={cfgDraft.theme!.fontFamily} placeholder="Plus Jakarta Sans" /></div>
              </div>
            </div>
          {:else if settingsTab === 'dashboard'}
            <div class="stack">
              {#each cfgDraft.widgets as w, wi (wi)}
                <div class="card row">
                  <div style="flex: 1"><label class="field-label" for={`wt-${wi}`}>Title</label><input id={`wt-${wi}`} class="input" bind:value={w.title} /></div>
                  <div style="flex: 1"><label class="field-label" for={`wc-${wi}`}>Collection</label><select id={`wc-${wi}`} class="select" bind:value={w.collectionId}><option value="">Pending changes</option>{#each cfgDraft.collections as c (c.id)}<option value={c.id}>{c.label}</option>{/each}</select></div>
                  <button type="button" class="btn btn-ghost btn-sm" style="color: var(--danger); margin-top: 18px" onclick={() => cfgDraft.widgets.splice(wi, 1)}><Ui kind="icon" name="trash" size={13} /><span>Remove</span></button>
                </div>
              {/each}
              <div><button type="button" class="btn" onclick={() => cfgDraft.widgets.push({ title: 'New widget' })}><Ui kind="icon" name="plus" size={13} /><span>Add widget</span></button></div>
            </div>
          {:else if settingsTab === 'hugo'}
            <div class="card stack">
              {#if !activeHugoPath}
                <div class="muted small">No <code>hugo.toml</code> or config file detected.</div>
                <div><button type="button" class="btn btn-primary" onclick={createHugoToml}><Ui kind="icon" name="file-plus" size={14} /><span>Create hugo.toml</span></button></div>
              {:else}
                <div class="spread">
                  <select class="select select-sm mono" style="max-width: 240px" bind:value={activeHugoPath}>{#each hugoFiles as hf (hf)}<option value={hf}>{hf}</option>{/each}</select>
                  <div class="row">
                    <div class="segmented">
                      <button type="button" class={['seg-btn', hugoMode === 'gui' && 'active']} onclick={() => (hugoMode = 'gui')}>GUI</button>
                      <button type="button" class={['seg-btn', hugoMode === 'raw' && 'active']} onclick={() => (hugoMode = 'raw')}>Raw</button>
                    </div>
                    <button type="button" class="btn btn-primary btn-sm" onclick={() => { saveDraft(activeHugoPath, hugoText); notify(`Saved ${activeHugoPath} to drafts`, 'ok') }}><Ui kind="icon" name="save" size={13} /><span>Save {activeHugoPath}</span></button>
                  </div>
                </div>
                {#if hugoMode === 'raw'}
                  <textarea class="textarea textarea-mono" style="min-height: 46vh" bind:value={hugoText}></textarea>
                {:else if hugoParsed?.error}
                  <div style="color: var(--danger)">{hugoParsed.error}</div>
                {:else if hugoParsed}
                  <Ui kind="tree" value={hugoParsed.value} onchange={(v) => (hugoText = stringifyDataFile(v, hugoFormat))} />
                {/if}
              {/if}
            </div>
          {/if}
        </div>

      {:else if app.needsReconnect && activeSite}
        <div class="auth-wrap">
          <div class="auth-card stack">
            <h1>Reconnect folder</h1>
            <p class="page-sub">Grant access to <strong>{activeSite.repo}</strong> to resume editing local files.</p>
            <button type="button" class="btn btn-primary btn-block" onclick={() => loadSite(activeSite)}><Ui kind="icon" name="refresh" size={14} /><span>Reconnect {activeSite.repo}</span></button>
            <button type="button" class="btn btn-block" onclick={openLocalSite}><Ui kind="icon" name="folder-plus" size={14} /><span>Pick a different folder</span></button>
            <button type="button" class="btn btn-ghost btn-block" onclick={() => go('sites')}><Ui kind="icon" name="sites" size={14} /><span>View all sites</span></button>
          </div>
        </div>

      {:else if app.loading || !app.repo}
        <div class="muted small" style="padding: 60px; text-align: center">Loading repository...</div>

      {:else if route.view === 'schemas'}
        <Workspace view="schemas" />
      {:else if route.view === 'edit' || route.view === 'raw'}
        <Editor path={route.arg} initialMode={route.view === 'raw' ? 'raw' : undefined} />
      {:else if route.view === 'col' && activeCol}
        <Workspace view="files" title={activeCol.label} collection={activeCol} />
      {:else if route.view === 'pages'}
        <Workspace view="files" title="All files" />
      {:else}
        <Workspace view="dash" />
      {/if}
    </main>
  </div>
</div>

{#if app.signedInUser}
  <Modal bind:open={app.quickOpen} size="md" outsideclose dismissable={false} class="p-4">
    <div class="flex items-center gap-2">
      <Input autofocus placeholder="Jump to file or path..." bind:value={quickQuery} class="flex-1" onkeydown={(e) => { if (e.key === 'Enter' && quickMatches[0]) openQuickFile(quickMatches[0]) }} />
      <Button size="xs" color="alternative" class="!p-2" aria-label="Close search" onclick={() => (app.quickOpen = false)}><Ui kind="icon" name="x" size={14} /></Button>
    </div>
    <div class="mt-2.5 flex max-h-96 flex-col gap-0.5 overflow-y-auto">
      {#each quickMatches as p (p)}
        <div class="file-row" style="padding: 5px 8px">
          <button type="button" class="btn btn-ghost btn-sm mono" style="flex: 1; justify-content: flex-start; overflow: hidden; text-overflow: ellipsis" onclick={() => openQuickFile(p)}><Ui kind="icon" name="file" size={13} /><span class="truncate">{p}</span></button>
          <Button size="xs" color="alternative" onclick={() => openQuickFile(p, true)}><Ui kind="icon" name="code" size={12} class="mr-1" /><span>Raw</span></Button>
        </div>
      {/each}
      {#if !quickMatches.length}<div class="muted small p-3 text-center">No matching files</div>{/if}
    </div>
  </Modal>
{/if}

<Modal open={!!confirmRemoveId} size="xs" outsideclose title="Remove site?" onclose={() => (confirmRemoveId = null)}>
  {@const target = app.sites.find((s) => s.id === confirmRemoveId)}
  <p class="muted small m-0 mb-4">Remove <strong class="mono">{target?.repo}</strong> from your Driftwood site list? Your repository and local files on disk will not be deleted.</p>
  <div class="flex justify-end gap-2">
    <Button size="xs" color="alternative" onclick={() => (confirmRemoveId = null)}>Cancel</Button>
    <Button size="xs" color="red" onclick={() => { const id = confirmRemoveId!; confirmRemoveId = null; removeSite(id) }}><Ui kind="icon" name="trash" size={13} class="mr-1" /><span>Remove</span></Button>
  </div>
</Modal>

<Modal bind:open={deleteAcctOpen} size="xs" title="Delete account?" dismissable={!deleteAcctBusy} outsideclose={!deleteAcctBusy} onclose={() => { deleteAcctPass = ''; deleteAcctErr = '' }}>
  <p class="muted small m-0 mb-3">Enter the password for <strong>{app.signedInUser}</strong> to permanently delete this account, its saved sites list, and its encrypted GitHub token from this browser. Files on disk and GitHub will not be deleted.</p>
  <form class="flex flex-col gap-3" onsubmit={handleDeleteAccountSubmit}>
    <div><Label for="delete-acct-pass" class="mb-1 text-xs">Password</Label><Input id="delete-acct-pass" type="password" autocomplete="current-password" placeholder="Confirm password" bind:value={deleteAcctPass} disabled={deleteAcctBusy} required /></div>
    {#if deleteAcctErr}<div class="field-err">{deleteAcctErr}</div>{/if}
    <div class="flex justify-end gap-2">
      <Button size="xs" color="alternative" disabled={deleteAcctBusy} onclick={() => { deleteAcctOpen = false; deleteAcctPass = ''; deleteAcctErr = '' }}>Cancel</Button>
      <Button type="submit" size="xs" color="red" disabled={deleteAcctBusy}><Ui kind="icon" name="trash" size={13} class="mr-1" /><span>{deleteAcctBusy ? 'Deleting...' : 'Delete account'}</span></Button>
    </div>
  </form>
</Modal>

{#if app.toasts.length}
  <div class="fixed bottom-4 right-4 z-[100] flex flex-col gap-2 pointer-events-none">
    {#each app.toasts as t (t.id)}
      <Toast dismissable={false} color={t.kind === 'ok' ? 'green' : t.kind === 'warn' ? 'yellow' : t.kind === 'err' ? 'red' : 'gray'} class="pointer-events-auto shadow-lg border border-gray-200 dark:border-gray-700">{t.text}</Toast>
    {/each}
  </div>
{/if}
