<script lang="ts">
  import {
    Badge,
    Button,
    Dropdown,
    DropdownDivider,
    DropdownHeader,
    DropdownItem,
    Input,
    Label,
    Modal,
    Toast,
  } from 'flowbite-svelte'
  import Auth from './Auth.svelte'
  import Dashboard from './Dashboard.svelte'
  import FileFinder from './FileFinder.svelte'
  import Icon from './Icon.svelte'
  import QuickOpen from './QuickOpen.svelte'
  import Sites from './Sites.svelte'
  import { isSafeUrl } from './frontmatter'
  import {
    allPaths,
    app,
    deleteAccount,
    getActiveSite,
    getConflicts,
    getEffectiveSchema,
    getEffectiveSiteUrl,
    getRoute,
    go,
    loadSite,
    lockSession,
    openLocalSite,
    setActiveSiteId,
    setDark,
    signOut,
  } from './store.svelte'
  import type { CollectionSchema } from './types'

  let siteMenuOpen = $state(false)
  let branchMenuOpen = $state(false)
  let userMenuOpen = $state(false)
  let deleteAcctOpen = $state(false)
  let deleteAcctPass = $state('')
  let deleteAcctErr = $state('')
  let deleteAcctBusy = $state(false)
  let route = $derived(getRoute())
  let activeSite = $derived(getActiveSite())
  let schema = $derived(getEffectiveSchema())
  let paths = $derived(allPaths())
  let stagedCount = $derived(app.bucket.staged.length)
  let draftCount = $derived(Object.keys(app.bucket.drafts).length)
  let conflictCount = $derived(getConflicts().length)

  let activeCol = $derived(
    route.view === 'col' ? schema.collections.find((c) => c.id === route.arg) : undefined,
  )

  let sidebarGroups = $derived.by(() => {
    const groups: { name: string; items: CollectionSchema[] }[] = []
    for (const c of schema.collections.filter((col) => col.visible !== false)) {
      const name = c.group || ''
      let g = groups.find((x) => x.name === name)
      if (!g) {
        g = { name, items: [] }
        groups.push(g)
      }
      g.items.push(c)
    }
    return groups
  })

  function collectionCount(col: CollectionSchema) {
    const prefix = col.pathPrefix.replace(/\/+$/, '') + '/'
    return paths.filter((p) => p.startsWith(prefix)).length
  }

  $effect(() => {
    const onHash = () => {
      app.hash = location.hash || '#dash'
      app.sidebarOpen = false
      siteMenuOpen = false
      branchMenuOpen = false
      userMenuOpen = false
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  })

  $effect(() => {
    if (app.signedInUser && activeSite && (activeSite.mode === 'local' || app.tokenUnlocked)) {
      if (!app.needsReconnect && !app.loading && (!app.repo || app.repo.site.id !== activeSite.id)) {
        loadSite(activeSite)
      }
    }
  })

  $effect(() => {
    const th = schema.theme
    document.body.classList.toggle('dark', app.dark)
    document.body.classList.toggle('compact', !!th?.compact)
    document.body.classList.toggle('wireframe', !!th?.wireframe)
    const root = document.documentElement.style
    const acc = app.dark ? th?.darkAccent || th?.accent : th?.accent
    if (acc) root.setProperty('--accent', acc)
    else root.removeProperty('--accent')
    if (th?.radius) root.setProperty('--radius', `${th.radius}px`)
    else root.removeProperty('--radius')
    if (th?.spacing) root.setProperty('--space', `${th.spacing}px`)
    else root.removeProperty('--space')
    if (th?.fontSize) root.setProperty('--font-size', `${th.fontSize}px`)
    else root.removeProperty('--font-size')
    if (th?.fontFamily) root.setProperty('--font-sans', th.fontFamily)
    else root.removeProperty('--font-sans')
  })

  async function switchSite(id: string) {
    siteMenuOpen = false
    const site = app.sites.find((s) => s.id === id)
    if (!site) return
    app.needsReconnect = false
    setActiveSiteId(id)
    await loadSite(site)
    go('dash')
  }

  function openDeleteAccountModal() {
    userMenuOpen = false
    deleteAcctPass = ''
    deleteAcctErr = ''
    deleteAcctOpen = true
  }

  async function handleDeleteAccountSubmit(e: SubmitEvent) {
    e.preventDefault()
    if (!deleteAcctPass) {
      deleteAcctErr = 'Enter your password to confirm.'
      return
    }
    deleteAcctBusy = true
    deleteAcctErr = ''
    try {
      await deleteAccount(deleteAcctPass)
      deleteAcctOpen = false
      deleteAcctPass = ''
      go('auth')
    } catch (err: any) {
      deleteAcctErr = err?.message || 'Could not delete account.'
    } finally {
      deleteAcctBusy = false
    }
  }

  let showAuth = $derived(!app.signedInUser)
  let showGitHubConnect = $derived(!!app.signedInUser && (route.view === 'github' || route.view === 'auth'))
</script>

<svelte:window
  onkeydown={(e) => {
    if (app.signedInUser && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault()
      app.quickOpen = !app.quickOpen
    } else if (e.key === 'Escape') {
      app.quickOpen = false
      siteMenuOpen = false
      branchMenuOpen = false
      userMenuOpen = false
      app.sidebarOpen = false
    }
  }}
/>

<div class="shell">
  <!-- Top bar -->
  <header class="topbar">
    {#if app.signedInUser && app.repo && route.view !== 'sites'}
      <button
        type="button"
        class="btn btn-ghost btn-sm menu-toggle"
        aria-label="Toggle sidebar"
        onclick={(e) => { e.stopPropagation(); app.sidebarOpen = !app.sidebarOpen }}
      >
        <Icon name="menu" size={16} />
      </button>
    {/if}

    <a
      class={['brand', app.signedInUser && route.view === 'sites' && 'active']}
      href={app.signedInUser ? '#sites' : '#auth'}
      title={app.signedInUser ? 'View all sites' : 'Driftwood'}
      aria-label={app.signedInUser ? 'Driftwood — view all sites' : 'Driftwood'}
    >
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
        <path d="M4 7c4-2 8 2 16 0M4 12c5-2 9 2 16 0M4 17c4-2 10 2 16 0" />
      </svg>
      <span>Driftwood</span>
    </a>

    {#if app.signedInUser && activeSite}
      <span class="topbar-sep">/</span>
      <button
        id="dw-site-trigger"
        type="button"
        class="btn btn-ghost btn-sm"
        title={activeSite.repo}
      >
        <Icon name={activeSite.mode === 'github' ? 'github' : 'folder'} size={14} />
        <span class="topbar-crumb">{activeSite.repo}</span>
        <Icon name="chevron-down" size={13} />
      </button>
      <Dropdown
        triggeredBy="#dw-site-trigger"
        bind:isOpen={siteMenuOpen}
        simple
        placement="bottom-start"
        class="z-50 w-60 max-h-80 overflow-y-auto p-1"
      >
        <DropdownItem class="flex items-center justify-between gap-2 text-xs" onclick={() => { siteMenuOpen = false; go('sites') }}>
          <span class="nav-label"><Icon name="sites" size={14} /><span>All sites</span></span>
          <Badge color="gray" class="tabular">{app.sites.length}</Badge>
        </DropdownItem>
        <DropdownDivider />
        {#each app.sites as s (s.id)}
          <DropdownItem class="flex items-center justify-between gap-2 text-xs" onclick={() => switchSite(s.id)}>
            <span class="nav-label">
              <Icon name={s.mode === 'github' ? 'github' : 'folder'} size={13} />
              <span>{s.repo}</span>
            </span>
            <span class="muted small">{s.mode}</span>
          </DropdownItem>
        {/each}
        <DropdownDivider />
        <DropdownItem class="flex items-center gap-2 text-xs" onclick={() => { siteMenuOpen = false; openLocalSite() }}>
          <Icon name="folder-plus" size={14} /><span>Open local folder</span>
        </DropdownItem>
        <DropdownItem class="flex items-center gap-2 text-xs" onclick={() => { siteMenuOpen = false; go('add') }}>
          <Icon name="plus" size={14} /><span>Add GitHub site</span>
        </DropdownItem>
        {#if getEffectiveSiteUrl(activeSite) && isSafeUrl(getEffectiveSiteUrl(activeSite))}
          <DropdownItem class="flex items-center justify-between gap-2 text-xs" href={getEffectiveSiteUrl(activeSite)} target="_blank" rel="noopener">
            <span class="nav-label"><Icon name="globe" size={14} /><span>Open live site</span></span>
            <Icon name="external" size={12} />
          </DropdownItem>
        {/if}
      </Dropdown>
    {/if}

    {#if app.signedInUser && app.repo}
      <span class="topbar-sep">/</span>
      <button
        id="dw-branch-trigger"
        type="button"
        class="btn btn-ghost btn-sm mono"
        title={app.repo.at || app.repo.branch}
      >
        <Icon name={app.repo.at ? 'commit' : 'branch'} size={13} />
        <span class="topbar-crumb">{app.repo.at ? app.repo.at.slice(0, 7) : app.repo.branch}</span>
        <Icon name="chevron-down" size={13} />
      </button>
      <Dropdown
        triggeredBy="#dw-branch-trigger"
        bind:isOpen={branchMenuOpen}
        simple
        placement="bottom-start"
        class="z-50 w-72 max-h-80 overflow-y-auto p-1"
      >
        {#each app.repo.branches as b (b.name)}
          <DropdownItem
            class="flex items-center justify-between gap-2 text-xs mono"
            onclick={() => { branchMenuOpen = false; loadSite(app.repo!.site, b.name, undefined) }}
          >
            <span class="nav-label"><Icon name="branch" size={13} /><span>{b.name}</span></span>
            {#if b.name === app.repo.branch && !app.repo.at}<Badge color="primary">active</Badge>{/if}
          </DropdownItem>
        {/each}
        {#if app.repo.commits.length}
          <DropdownDivider />
          {#each app.repo.commits as c (c.sha)}
            <DropdownItem
              class="flex items-center justify-between gap-2 text-xs"
              onclick={() => { branchMenuOpen = false; loadSite(app.repo!.site, app.repo!.branch, c.sha) }}
            >
              <span class="nav-label">
                <Icon name="commit" size={12} />
                <span class="mono">{c.sha.slice(0, 7)}</span>
              </span>
              <span class="muted truncate">{c.message.split('\n')[0]}</span>
            </DropdownItem>
          {/each}
        {/if}
      </Dropdown>
    {/if}

    <div class="topbar-right">
      {#if !app.signedInUser}
        <button
          type="button"
          class="btn btn-ghost btn-sm btn-icon"
          aria-label={app.dark ? 'Switch to light mode' : 'Switch to dark mode'}
          onclick={() => setDark(!app.dark)}
        >
          <Icon name={app.dark ? 'sun' : 'moon'} size={15} />
        </button>
      {:else}
        {#if draftCount}
          <button type="button" class="btn btn-ghost btn-sm" title="View pending changes" onclick={() => go('dash')}>
            <span class="count count-accent">{stagedCount}/{draftCount}</span>
          </button>
        {/if}
        {#if conflictCount}
          <button type="button" class="btn btn-ghost btn-sm" title="View conflicts" onclick={() => go('dash')}>
            <span class="count count-warn">{conflictCount} conflict{conflictCount === 1 ? '' : 's'}</span>
          </button>
        {/if}
        {#if app.repo}
          <button type="button" class="btn btn-sm" onclick={() => (app.quickOpen = true)}>
            <Icon name="search" size={13} />
            <span>Search</span>
            <span class="muted small mono">⌘K</span>
          </button>
          <button
            type="button"
            class="btn btn-ghost btn-sm"
            disabled={app.pulling}
            onclick={() => loadSite(app.repo!.site, app.repo!.branch, app.repo!.at, true)}
          >
            <Icon name="refresh" size={13} />
            <span>{app.pulling ? '...' : app.repo.site.mode === 'local' ? 'Refresh' : 'Pull'}</span>
          </button>
        {/if}

        <button
          id="dw-user-trigger"
          type="button"
          class="btn btn-ghost btn-sm"
          aria-label="Account menu"
        >
          <Icon name="more" size={16} />
        </button>
        <Dropdown
          triggeredBy="#dw-user-trigger"
          bind:isOpen={userMenuOpen}
          simple
          placement="bottom-end"
          class="z-50 w-56 p-1"
        >
          <DropdownHeader class="px-2.5 py-1.5 text-xs font-medium text-gray-500 dark:text-gray-400">
            {app.signedInUser}
          </DropdownHeader>
          <DropdownItem class="flex items-center gap-2 text-xs" onclick={() => { userMenuOpen = false; go('sites') }}>
            <Icon name="sites" size={14} /><span>All sites</span>
          </DropdownItem>
          <DropdownItem class="flex items-center gap-2 text-xs" onclick={() => { setDark(!app.dark); userMenuOpen = false }}>
            <Icon name={app.dark ? 'sun' : 'moon'} size={14} />
            <span>{app.dark ? 'Light mode' : 'Dark mode'}</span>
          </DropdownItem>
          {#if activeSite}
            <DropdownItem class="flex items-center gap-2 text-xs" onclick={() => { userMenuOpen = false; go('settings') }}>
              <Icon name="settings" size={14} /><span>Site Settings</span>
            </DropdownItem>
          {/if}
          {#if app.repo}
            <DropdownItem class="flex items-center gap-2 text-xs" onclick={() => { userMenuOpen = false; go('schemas') }}>
              <Icon name="layers" size={14} /><span>Schemas</span>
            </DropdownItem>
          {/if}
          <DropdownDivider />
          {#if app.tokenUnlocked || app.hasEncryptedToken}
            <DropdownItem class="flex items-center gap-2 text-xs" onclick={() => { userMenuOpen = false; signOut() }}>
              <Icon name="github" size={14} /><span>Disconnect GitHub</span>
            </DropdownItem>
          {:else}
            <DropdownItem class="flex items-center gap-2 text-xs" onclick={() => { userMenuOpen = false; go('github') }}>
              <Icon name="github" size={14} /><span>Connect GitHub</span>
            </DropdownItem>
          {/if}
          <DropdownItem class="flex items-center gap-2 text-xs" onclick={() => { userMenuOpen = false; lockSession() }}>
            <Icon name="logout" size={14} /><span>Lock & sign out</span>
          </DropdownItem>
          <DropdownItem class="flex items-center gap-2 text-xs text-red-600 dark:text-red-400" onclick={openDeleteAccountModal}>
            <Icon name="trash" size={14} /><span>Delete account</span>
          </DropdownItem>
        </Dropdown>
      {/if}
    </div>
  </header>

  <div class="shell-body">
    {#if app.repo && !showAuth && route.view !== 'add' && route.view !== 'sites'}
      {#if app.sidebarOpen}
        <button
          type="button"
          class="sider-backdrop"
          aria-label="Close navigation"
          onclick={() => (app.sidebarOpen = false)}
        ></button>
      {/if}
      <aside class={['sider', app.sidebarOpen && 'open']}>
        <a class={['nav-item', route.view === 'dash' && 'active']} href="#dash">
          <span class="nav-label"><Icon name="dashboard" size={14} /><span>Dashboard</span></span>
          {#if draftCount}<span class="count count-accent">{draftCount}</span>{/if}
        </a>

        {#each sidebarGroups as group (group.name)}
          {#if group.name}
            <div class="nav-group">{group.name}</div>
          {/if}
          {#each group.items as col (col.id)}
            <a
              class={['nav-item', route.view === 'col' && route.arg === col.id && 'active']}
              href={`#col/${encodeURIComponent(col.id)}`}
            >
              <span class="nav-label"><Icon name="folder" size={14} /><span>{col.label}</span></span>
              <span class="count">{collectionCount(col)}</span>
            </a>
          {/each}
        {/each}

        <a class={['nav-item', route.view === 'pages' && 'active']} href="#pages">
          <span class="nav-label"><Icon name="files" size={14} /><span>All files</span></span>
          <span class="count">{paths.length}</span>
        </a>
        <hr class="nav-sep" />
        <a class={['nav-item', route.view === 'schemas' && 'active']} href="#schemas">
          <span class="nav-label"><Icon name="layers" size={14} /><span>Schemas</span></span>
        </a>
        <a class={['nav-item', route.view === 'settings' && 'active']} href="#settings">
          <span class="nav-label"><Icon name="settings" size={14} /><span>Site Settings</span></span>
        </a>
        <a class="nav-item" href="#sites">
          <span class="nav-label"><Icon name="sites" size={14} /><span>All sites</span></span>
          <span class="count">{app.sites.length}</span>
        </a>
      </aside>
    {/if}

    <main class="content">
      {#if showAuth}
        <Auth mode="auth" />
      {:else if showGitHubConnect}
        <Auth mode="github" />
      {:else if route.view === 'sites' || !activeSite}
        <Sites />
      {:else if route.view === 'add'}
        <Auth mode="add" />
      {:else if route.view === 'settings'}
        {#await import('./SiteSettings.svelte') then { default: SiteSettings }}
          <SiteSettings />
        {/await}
      {:else if activeSite.mode === 'github' && !app.tokenUnlocked}
        <Auth mode="github" />
      {:else if app.needsReconnect && activeSite}
        <div class="auth-wrap">
          <div class="auth-card stack">
            <h1>Reconnect folder</h1>
            <p class="page-sub">
              Grant access to <strong>{activeSite.repo}</strong> to resume editing local files.
            </p>
            <button type="button" class="btn btn-primary btn-block" onclick={() => loadSite(activeSite)}>
              <Icon name="refresh" size={14} />
              <span>Reconnect {activeSite.repo}</span>
            </button>
            <button type="button" class="btn btn-block" onclick={openLocalSite}>
              <Icon name="folder-plus" size={14} />
              <span>Pick a different folder</span>
            </button>
            <button type="button" class="btn btn-ghost btn-block" onclick={() => go('sites')}>
              <Icon name="sites" size={14} />
              <span>View all sites</span>
            </button>
          </div>
        </div>
      {:else if app.loading || !app.repo}
        <div class="muted small" style="padding: 60px; text-align: center">Loading repository...</div>
      {:else if route.view === 'schemas'}
        {#await import('./Schemas.svelte') then { default: Schemas }}
          <Schemas />
        {/await}
      {:else if route.view === 'edit' || route.view === 'raw'}
        {#await import('./Editor.svelte') then { default: Editor }}
          <Editor path={route.arg} initialMode={route.view === 'raw' ? 'raw' : undefined} />
        {/await}
      {:else if route.view === 'col' && activeCol}
        <FileFinder title={activeCol.label} collection={activeCol} />
      {:else if route.view === 'pages'}
        <FileFinder title="All files" />
      {:else}
        <Dashboard />
      {/if}
    </main>
  </div>
</div>

{#if app.signedInUser}
  <QuickOpen />
{/if}

<Modal
  bind:open={deleteAcctOpen}
  size="xs"
  title="Delete account?"
  dismissable={!deleteAcctBusy}
  outsideclose={!deleteAcctBusy}
  onclose={() => { deleteAcctPass = ''; deleteAcctErr = '' }}
>
  <p class="muted small m-0 mb-3">
    Enter the password for <strong>{app.signedInUser}</strong> to permanently delete this account, its saved sites list, and its encrypted GitHub token from this browser. Files on disk and GitHub will not be deleted.
  </p>
  <form class="flex flex-col gap-3" onsubmit={handleDeleteAccountSubmit}>
    <div>
      <Label for="delete-acct-pass" class="mb-1 text-xs">Password</Label>
      <Input
        id="delete-acct-pass"
        type="password"
        autocomplete="current-password"
        placeholder="Confirm password"
        bind:value={deleteAcctPass}
        disabled={deleteAcctBusy}
        required
      />
    </div>
    {#if deleteAcctErr}<div class="field-err">{deleteAcctErr}</div>{/if}
    <div class="flex justify-end gap-2">
      <Button
        size="xs"
        color="alternative"
        disabled={deleteAcctBusy}
        onclick={() => {
          deleteAcctOpen = false
          deleteAcctPass = ''
          deleteAcctErr = ''
        }}
      >
        Cancel
      </Button>
      <Button type="submit" size="xs" color="red" disabled={deleteAcctBusy}>
        <Icon name="trash" size={13} class="mr-1" />
        <span>{deleteAcctBusy ? 'Deleting...' : 'Delete account'}</span>
      </Button>
    </div>
  </form>
</Modal>

{#if app.toasts.length}
  <div class="fixed bottom-4 right-4 z-[100] flex flex-col gap-2 pointer-events-none">
    {#each app.toasts as t (t.id)}
      <Toast
        dismissable={false}
        color={t.kind === 'ok' ? 'green' : t.kind === 'warn' ? 'yellow' : t.kind === 'err' ? 'red' : 'gray'}
        class="pointer-events-auto shadow-lg border border-gray-200 dark:border-gray-700"
      >
        {t.text}
      </Toast>
    {/each}
  </div>
{/if}
