<script lang="ts">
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

  let menu = $state<null | 'site' | 'branch' | 'user'>(null)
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
      menu = null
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
    menu = null
    const site = app.sites.find((s) => s.id === id)
    if (!site) return
    app.needsReconnect = false
    setActiveSiteId(id)
    await loadSite(site)
    go('dash')
  }

  function openDeleteAccountModal() {
    menu = null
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
  onclick={() => (menu = null)}
  onkeydown={(e) => {
    if (app.signedInUser && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault()
      app.quickOpen = !app.quickOpen
    } else if (e.key === 'Escape') {
      if (deleteAcctOpen && !deleteAcctBusy) {
        deleteAcctOpen = false
        deleteAcctPass = ''
        deleteAcctErr = ''
      }
      app.quickOpen = false
      menu = null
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
      <div class="drop">
        <button
          type="button"
          class="btn btn-ghost btn-sm"
          title={activeSite.repo}
          onclick={(e) => { e.stopPropagation(); menu = menu === 'site' ? null : 'site' }}
        >
          <Icon name={activeSite.mode === 'github' ? 'github' : 'folder'} size={14} />
          <span class="topbar-crumb">{activeSite.repo}</span>
          <Icon name="chevron-down" size={13} />
        </button>
        {#if menu === 'site'}
          <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
          <div class="drop-menu" onclick={(e) => e.stopPropagation()}>
            <button type="button" class="drop-item" onclick={() => { menu = null; go('sites') }}>
              <span class="nav-label"><Icon name="sites" size={14} /><span>All sites</span></span>
              <span class="count">{app.sites.length}</span>
            </button>
            <hr class="drop-sep" />
            {#each app.sites as s (s.id)}
              <button type="button" class="drop-item" onclick={() => switchSite(s.id)}>
                <span class="nav-label">
                  <Icon name={s.mode === 'github' ? 'github' : 'folder'} size={13} />
                  <span>{s.repo}</span>
                </span>
                <span class="muted small">{s.mode}</span>
              </button>
            {/each}
            <hr class="drop-sep" />
            <button type="button" class="drop-item" onclick={() => { menu = null; openLocalSite() }}>
              <span class="nav-label"><Icon name="folder-plus" size={14} /><span>Open local folder</span></span>
            </button>
            <button type="button" class="drop-item" onclick={() => { menu = null; go('add') }}>
              <span class="nav-label"><Icon name="plus" size={14} /><span>Add GitHub site</span></span>
            </button>
            {#if getEffectiveSiteUrl(activeSite) && isSafeUrl(getEffectiveSiteUrl(activeSite))}
              <a class="drop-item" href={getEffectiveSiteUrl(activeSite)} target="_blank" rel="noopener">
                <span class="nav-label"><Icon name="globe" size={14} /><span>Open live site</span></span>
                <Icon name="external" size={12} />
              </a>
            {/if}
          </div>
        {/if}
      </div>
    {/if}

    {#if app.signedInUser && app.repo}
      <span class="topbar-sep">/</span>
      <div class="drop">
        <button
          type="button"
          class="btn btn-ghost btn-sm mono"
          title={app.repo.at || app.repo.branch}
          onclick={(e) => { e.stopPropagation(); menu = menu === 'branch' ? null : 'branch' }}
        >
          <Icon name={app.repo.at ? 'commit' : 'branch'} size={13} />
          <span class="topbar-crumb">{app.repo.at ? app.repo.at.slice(0, 7) : app.repo.branch}</span>
          <Icon name="chevron-down" size={13} />
        </button>
        {#if menu === 'branch'}
          <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
          <div class="drop-menu" onclick={(e) => e.stopPropagation()}>
            {#each app.repo.branches as b (b.name)}
              <button
                type="button"
                class="drop-item mono"
                onclick={() => { menu = null; loadSite(app.repo!.site, b.name, undefined) }}
              >
                <span class="nav-label"><Icon name="branch" size={13} /><span>{b.name}</span></span>
                {#if b.name === app.repo.branch && !app.repo.at}<span class="tag tag-accent">active</span>{/if}
              </button>
            {/each}
            {#if app.repo.commits.length}
              <hr class="drop-sep" />
              {#each app.repo.commits as c (c.sha)}
                <button
                  type="button"
                  class="drop-item small"
                  onclick={() => { menu = null; loadSite(app.repo!.site, app.repo!.branch, c.sha) }}
                >
                  <span class="nav-label">
                    <Icon name="commit" size={12} />
                    <span class="mono">{c.sha.slice(0, 7)}</span>
                  </span>
                  <span class="muted" style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap">
                    {c.message.split('\n')[0]}
                  </span>
                </button>
              {/each}
            {/if}
          </div>
        {/if}
      </div>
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

        <div class="drop">
          <button
            type="button"
            class="btn btn-ghost btn-sm"
            aria-label="Account menu"
            onclick={(e) => { e.stopPropagation(); menu = menu === 'user' ? null : 'user' }}
          >
            <Icon name="more" size={16} />
          </button>
          {#if menu === 'user'}
            <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
            <div class="drop-menu right" onclick={(e) => e.stopPropagation()}>
              <div class="small muted" style="padding: 5px 8px; font-weight: 500">{app.signedInUser}</div>
              <hr class="drop-sep" />
              <button type="button" class="drop-item" onclick={() => { menu = null; go('sites') }}>
                <span class="nav-label"><Icon name="sites" size={14} /><span>All sites</span></span>
              </button>
              <button type="button" class="drop-item" onclick={() => { setDark(!app.dark); menu = null }}>
                <span class="nav-label">
                  <Icon name={app.dark ? 'sun' : 'moon'} size={14} />
                  <span>{app.dark ? 'Light mode' : 'Dark mode'}</span>
                </span>
              </button>
              {#if activeSite}
                <button type="button" class="drop-item" onclick={() => { menu = null; go('settings') }}>
                  <span class="nav-label"><Icon name="settings" size={14} /><span>Site Settings</span></span>
                </button>
              {/if}
              {#if app.repo}
                <button type="button" class="drop-item" onclick={() => { menu = null; go('schemas') }}>
                  <span class="nav-label"><Icon name="layers" size={14} /><span>Schemas</span></span>
                </button>
              {/if}
              <hr class="drop-sep" />
              {#if app.tokenUnlocked || app.hasEncryptedToken}
                <button type="button" class="drop-item" onclick={() => { menu = null; signOut() }}>
                  <span class="nav-label"><Icon name="github" size={14} /><span>Disconnect GitHub</span></span>
                </button>
              {:else}
                <button type="button" class="drop-item" onclick={() => { menu = null; go('github') }}>
                  <span class="nav-label"><Icon name="github" size={14} /><span>Connect GitHub</span></span>
                </button>
              {/if}
              <button type="button" class="drop-item" onclick={() => { menu = null; lockSession() }}>
                <span class="nav-label"><Icon name="logout" size={14} /><span>Lock & sign out</span></span>
              </button>
              <button type="button" class="drop-item danger" onclick={openDeleteAccountModal}>
                <span class="nav-label"><Icon name="trash" size={14} /><span>Delete account</span></span>
              </button>
            </div>
          {/if}
        </div>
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

{#if deleteAcctOpen}
  <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
  <div
    class="backdrop"
    onclick={() => {
      if (!deleteAcctBusy) {
        deleteAcctOpen = false
        deleteAcctPass = ''
        deleteAcctErr = ''
      }
    }}
  >
    <div
      class="modal"
      role="dialog"
      aria-modal="true"
      tabindex="-1"
      style="max-width: 420px"
      onclick={(e) => e.stopPropagation()}
    >
      <h2 style="margin-bottom: 8px">Delete account?</h2>
      <p class="muted small" style="margin: 0 0 14px">
        Enter the password for <strong>{app.signedInUser}</strong> to permanently delete this account, its saved sites list, and its encrypted GitHub token from this browser. Files on disk and GitHub will not be deleted.
      </p>
      <form class="stack" onsubmit={handleDeleteAccountSubmit}>
        <div>
          <label class="field-label" for="delete-acct-pass">Password</label>
          <input
            id="delete-acct-pass"
            class="input"
            type="password"
            autocomplete="current-password"
            placeholder="Confirm password"
            bind:value={deleteAcctPass}
            disabled={deleteAcctBusy}
            required
          />
        </div>
        {#if deleteAcctErr}<div class="field-err">{deleteAcctErr}</div>{/if}
        <div class="row" style="justify-content: flex-end">
          <button
            type="button"
            class="btn btn-sm"
            disabled={deleteAcctBusy}
            onclick={() => {
              deleteAcctOpen = false
              deleteAcctPass = ''
              deleteAcctErr = ''
            }}
          >
            Cancel
          </button>
          <button type="submit" class="btn btn-sm btn-danger" disabled={deleteAcctBusy}>
            <Icon name="trash" size={13} />
            <span>{deleteAcctBusy ? 'Deleting...' : 'Delete account'}</span>
          </button>
        </div>
      </form>
    </div>
  </div>
{/if}

{#if app.toasts.length}
  <div class="toasts">
    {#each app.toasts as t (t.id)}
      <div
        class="toast"
        class:toast-ok={t.kind === 'ok'}
        class:toast-warn={t.kind === 'warn'}
        class:toast-err={t.kind === 'err'}
      >
        {t.text}
      </div>
    {/each}
  </div>
{/if}
