<script lang="ts">
  import Auth from './Auth.svelte'
  import Dashboard from './Dashboard.svelte'
  import FileFinder from './FileFinder.svelte'
  import QuickOpen from './QuickOpen.svelte'
  import { isSafeUrl } from './frontmatter'
  import {
    allPaths,
    app,
    getActiveSite,
    getConflicts,
    getEffectiveSchema,
    getRoute,
    go,
    loadSite,
    lockSession,
    openLocalSite,
    setDark,
    signOut,
  } from './store.svelte'
  import type { CollectionSchema } from './types'

  let menu = $state<null | 'site' | 'branch' | 'user'>(null)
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
    if (activeSite && (activeSite.mode === 'local' || app.tokenUnlocked)) {
      if (!app.repo || app.repo.site.id !== activeSite.id) loadSite(activeSite)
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
    app.activeSiteId = id
    try {
      localStorage.setItem('dw.activeSite', JSON.stringify(id))
    } catch {}
    await loadSite(site)
    go('dash')
  }

  let showAuth = $derived(
    route.view === 'auth' ||
      !activeSite ||
      (activeSite.mode === 'github' && !app.tokenUnlocked),
  )
</script>

<svelte:window
  onclick={() => (menu = null)}
  onkeydown={(e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault()
      app.quickOpen = !app.quickOpen
    } else if (e.key === 'Escape') {
      app.quickOpen = false
      menu = null
      app.sidebarOpen = false
    }
  }}
/>

<div class="shell">
  <!-- Top bar -->
  <header class="topbar">
    {#if app.repo}
      <button
        type="button"
        class="btn btn-ghost btn-sm menu-toggle"
        onclick={(e) => { e.stopPropagation(); app.sidebarOpen = !app.sidebarOpen }}
      >
        ☰
      </button>
    {/if}

    <a class="brand" href="#dash">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
        <path d="M4 7c4-2 8 2 16 0M4 12c5-2 9 2 16 0M4 17c4-2 10 2 16 0" />
      </svg>
      <span>Driftwood</span>
    </a>

    {#if activeSite}
      <span class="topbar-sep">/</span>
      <div class="drop">
        <button
          type="button"
          class="btn btn-ghost btn-sm"
          onclick={(e) => { e.stopPropagation(); menu = menu === 'site' ? null : 'site' }}
        >
          <span>{activeSite.repo}</span>
          <span class="muted small">▾</span>
        </button>
        {#if menu === 'site'}
          <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
          <div class="drop-menu" onclick={(e) => e.stopPropagation()}>
            {#each app.sites as s (s.id)}
              <button type="button" class="drop-item" onclick={() => switchSite(s.id)}>
                <span>{s.repo}</span>
                <span class="muted small">{s.mode}</span>
              </button>
            {/each}
            <hr class="drop-sep" />
            <button type="button" class="drop-item" onclick={() => { menu = null; openLocalSite() }}>Open local folder</button>
            <button type="button" class="drop-item" onclick={() => { menu = null; go('add') }}>Add GitHub site</button>
            {#if activeSite.url && isSafeUrl(activeSite.url)}
              <a class="drop-item" href={activeSite.url} target="_blank" rel="noopener">Open live site ↗</a>
            {/if}
          </div>
        {/if}
      </div>
    {/if}

    {#if app.repo}
      <span class="topbar-sep">/</span>
      <div class="drop">
        <button
          type="button"
          class="btn btn-ghost btn-sm mono"
          onclick={(e) => { e.stopPropagation(); menu = menu === 'branch' ? null : 'branch' }}
        >
          <span>{app.repo.at ? app.repo.at.slice(0, 7) : app.repo.branch}</span>
          <span class="muted small">▾</span>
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
                <span>{b.name}</span>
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
                  <span class="mono">{c.sha.slice(0, 7)}</span>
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
      {#if draftCount}
        <button type="button" class="btn btn-ghost btn-sm" onclick={() => go('dash')}>
          <span class="count count-accent">{stagedCount}/{draftCount}</span>
        </button>
      {/if}
      {#if conflictCount}
        <button type="button" class="btn btn-ghost btn-sm" onclick={() => go('dash')}>
          <span class="count count-warn">{conflictCount} conflict{conflictCount === 1 ? '' : 's'}</span>
        </button>
      {/if}
      {#if app.repo}
        <button type="button" class="btn btn-sm" onclick={() => (app.quickOpen = true)}>
          Search <span class="muted small mono">⌘K</span>
        </button>
        <button
          type="button"
          class="btn btn-ghost btn-sm"
          disabled={app.pulling}
          onclick={() => loadSite(app.repo!.site, app.repo!.branch, app.repo!.at, true)}
        >
          {app.pulling ? '...' : app.repo.site.mode === 'local' ? 'Refresh' : 'Pull'}
        </button>
      {/if}

      <div class="drop">
        <button
          type="button"
          class="btn btn-ghost btn-sm"
          aria-label="Account menu"
          onclick={(e) => { e.stopPropagation(); menu = menu === 'user' ? null : 'user' }}
        >
          ⋯
        </button>
        {#if menu === 'user'}
          <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
          <div class="drop-menu right" onclick={(e) => e.stopPropagation()}>
            <button type="button" class="drop-item" onclick={() => { setDark(!app.dark); menu = null }}>
              {app.dark ? 'Light mode' : 'Dark mode'}
            </button>
            <button type="button" class="drop-item" onclick={() => { menu = null; go('settings') }}>Settings</button>
            <button type="button" class="drop-item" onclick={() => { menu = null; go('schemas') }}>Schemas & Config</button>
            {#if app.tokenUnlocked || app.hasEncryptedToken}
              <hr class="drop-sep" />
              {#if app.tokenUnlocked}
                <button type="button" class="drop-item" onclick={() => { menu = null; lockSession() }}>Lock session</button>
              {/if}
              <button type="button" class="drop-item danger" onclick={() => { menu = null; signOut() }}>Sign out</button>
            {/if}
          </div>
        {/if}
      </div>
    </div>
  </header>

  <div class="shell-body">
    {#if app.repo && !showAuth && route.view !== 'add' && route.view !== 'settings'}
      <aside class="sider" class:open={app.sidebarOpen}>
        <a class="nav-item" class:active={route.view === 'dash'} href="#dash">
          <span>Dashboard</span>
          {#if draftCount}<span class="count count-accent">{draftCount}</span>{/if}
        </a>

        {#each sidebarGroups as group (group.name)}
          {#if group.name}
            <div class="nav-group">{group.name}</div>
          {/if}
          {#each group.items as col (col.id)}
            <a
              class="nav-item"
              class:active={route.view === 'col' && route.arg === col.id}
              href={`#col/${encodeURIComponent(col.id)}`}
            >
              <span>{col.label}</span>
              <span class="count">{collectionCount(col)}</span>
            </a>
          {/each}
        {/each}

        <a class="nav-item" class:active={route.view === 'pages'} href="#pages">
          <span>All files</span>
          <span class="count">{paths.length}</span>
        </a>
        <hr class="nav-sep" />
        <a class="nav-item" class:active={route.view === 'schemas'} href="#schemas">
          <span>Schemas & Config</span>
        </a>
      </aside>
    {/if}

    <main class="content">
      {#if route.view === 'add'}
        <Auth mode="add" />
      {:else if route.view === 'settings'}
        <Auth mode="settings" />
      {:else if showAuth}
        <Auth mode="auth" />
      {:else if app.needsReconnect && activeSite}
        <div class="auth-wrap">
          <div class="auth-card stack">
            <h1>Reconnect folder</h1>
            <p class="page-sub">
              Grant access to <strong>{activeSite.repo}</strong> to resume editing local files.
            </p>
            <button type="button" class="btn btn-primary btn-block" onclick={() => loadSite(activeSite)}>
              Reconnect {activeSite.repo}
            </button>
            <button type="button" class="btn btn-block" onclick={openLocalSite}>
              Pick a different folder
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

<QuickOpen />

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
