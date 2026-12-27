<script lang="ts">
  import DataTree from './DataTree.svelte'
  import Icon, { type IconName } from './Icon.svelte'
  import { HUGO_CONFIG_FILES, clone, detectDataFormat, parseDataFile, stringifyDataFile } from './frontmatter'
  import { listAccessibleRepos } from './github'
  import {
    allPaths,
    app,
    getActiveSite,
    getEffectiveSchema,
    go,
    loadSite,
    notify,
    readText,
    removeSite,
    replaceSite,
    saveDraft,
    saveSchemaChanges,
    saveSite,
    setDark,
  } from './store.svelte'
  import type { CmsConfig, GitHubRepoInfo } from './types'

  type SettingsTab = 'general' | 'cms' | 'theme' | 'dashboard' | 'hugo'

  let tab = $state<SettingsTab>('general')
  let activeSite = $derived(getActiveSite())
  let hasRepo = $derived(!!app.repo)

  // General connection settings
  let repoInput = $state('')
  let selectedBranch = $state('')
  let urlInput = $state('')
  let siteErr = $state('')
  let confirmRemove = $state(false)
  let urlTouched = $state(false)

  let inferredUrl = $derived(
    app.repo && activeSite && app.repo.site.id === activeSite.id ? app.repo.hugoBaseUrl || '' : '',
  )
  let inferredFrom = $derived(
    app.repo && activeSite && app.repo.site.id === activeSite.id ? app.repo.hugoConfigPath || '' : '',
  )
  let hasUrlOverride = $derived(!!activeSite?.url)

  // Accessible GitHub repository picker state
  let changingRepo = $state(false)
  let repos = $state<GitHubRepoInfo[]>([])
  let reposLoaded = $state(false)
  let reposLoading = $state(false)
  let reposErr = $state('')
  let repoFilter = $state('')
  let repoReqSeq = 0
  let lastSiteKey = ''

  // CMS / Theme / Dashboard config draft (stored in .driftwood/schemas.json)
  let draft = $state<CmsConfig>(clone(getEffectiveSchema()))
  let lastRepoKey = ''

  // Hugo config state
  let hugoFiles = $derived(HUGO_CONFIG_FILES.filter((p) => allPaths().includes(p)))
  let activeHugoPath = $state('')
  let hugoText = $state('')
  let hugoMode = $state<'gui' | 'raw'>('gui')

  let showRepoPicker = $derived(app.tokenUnlocked && activeSite?.mode === 'github')
  let filteredRepos = $derived.by(() => {
    const q = repoFilter.trim().toLowerCase()
    if (!q) return repos
    return repos.filter(
      (r) =>
        r.full_name.toLowerCase().includes(q) ||
        (r.description || '').toLowerCase().includes(q),
    )
  })

  $effect(() => {
    const key = activeSite?.id || ''
    if (key === lastSiteKey) return
    lastSiteKey = key
    siteErr = ''
    repoFilter = ''
    changingRepo = false
    confirmRemove = false
    urlTouched = false
    if (activeSite) {
      repoInput = activeSite.repo
      selectedBranch = activeSite.branch || ''
      urlInput = activeSite.url || inferredUrl
    }
  })

  $effect(() => {
    if (!activeSite || activeSite.url || urlTouched) return
    urlInput = inferredUrl
  })

  $effect(() => {
    const rKey = app.repo ? `${app.repo.site.id}::${app.repo.branch}` : ''
    if (rKey && rKey !== lastRepoKey) {
      lastRepoKey = rKey
      draft = clone(getEffectiveSchema())
    }
  })

  $effect(() => {
    if (!app.tokenUnlocked) {
      repos = []
      reposLoaded = false
      reposErr = ''
      changingRepo = false
      return
    }
    if (showRepoPicker && changingRepo && tab === 'general' && !reposLoaded && !reposLoading) {
      void fetchRepos()
    }
  })

  $effect(() => {
    const first = hugoFiles[0] || ''
    if (!activeHugoPath && first) activeHugoPath = first
  })

  $effect(() => {
    if (tab === 'hugo' && activeHugoPath && app.repo) {
      readText(activeHugoPath).then((t) => (hugoText = t))
    }
  })

  async function fetchRepos() {
    const seq = ++repoReqSeq
    reposLoading = true
    reposErr = ''
    try {
      const list = await listAccessibleRepos()
      if (seq !== repoReqSeq) return
      repos = list
      reposLoaded = true
    } catch (err: any) {
      if (seq !== repoReqSeq) return
      reposErr = err?.message || 'Could not load repositories from GitHub.'
    } finally {
      if (seq === repoReqSeq) reposLoading = false
    }
  }

  function pickRepo(r: GitHubRepoInfo) {
    repoInput = r.full_name
    selectedBranch = r.default_branch
    siteErr = ''
    changingRepo = false
    if (activeSite && activeSite.repo.toLowerCase() !== r.full_name.toLowerCase() && !activeSite.url) {
      urlInput = ''
      urlTouched = false
    }
  }

  async function saveGeneral(e: SubmitEvent) {
    e.preventDefault()
    if (!activeSite) return
    siteErr = ''
    const rawUrl = urlInput.trim()
    const url = rawUrl && rawUrl !== inferredUrl ? rawUrl : ''
    if (url && !/^https?:\/\//i.test(url)) {
      siteErr = 'Live URL must start with http:// or https://'
      return
    }
    if (activeSite.mode === 'local') {
      saveSite({ ...activeSite, url: url || undefined })
      urlTouched = false
      urlInput = url || inferredUrl
      notify('Saved site settings.', 'ok')
      return
    }
    const repo = repoInput.trim()
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) {
      siteErr = 'Use owner/repo format.'
      return
    }
    const matched = repos.find((r) => r.full_name.toLowerCase() === repo.toLowerCase())
    const normalizedRepo = matched?.full_name || repo
    const isSameRepo = activeSite.repo.toLowerCase() === normalizedRepo.toLowerCase()
    const site = {
      id: `gh:${normalizedRepo}`,
      mode: 'github' as const,
      repo: normalizedRepo,
      branch: isSameRepo ? activeSite.branch : selectedBranch || matched?.default_branch || undefined,
      url: url || undefined,
    }
    if (activeSite.id !== site.id) {
      replaceSite(activeSite.id, site)
    } else {
      saveSite(site)
    }
    urlTouched = false
    urlInput = url || (isSameRepo ? inferredUrl : '')
    notify('Saved site settings.', 'ok')
    if (app.tokenUnlocked && !isSameRepo) {
      await loadSite(site, site.branch)
    }
  }

  function resetToHugoUrl() {
    if (!activeSite) return
    saveSite({ ...activeSite, url: undefined })
    urlTouched = false
    urlInput = inferredUrl
    notify(inferredUrl ? `Using URL from ${inferredFrom || 'Hugo config'}.` : 'Cleared custom URL override.', 'ok')
  }

  async function saveConfigDraft() {
    if (!app.repo) return
    try {
      await saveSchemaChanges(draft)
    } catch (e: any) {
      notify(e?.message || 'Could not save config.', 'err')
    }
  }

  function saveHugo() {
    if (!activeHugoPath) return
    saveDraft(activeHugoPath, hugoText)
    notify(`Saved ${activeHugoPath} to drafts`, 'ok')
  }

  function createHugoToml() {
    const starter = `baseURL = "https://example.org/"\nlanguageCode = "en-us"\ntitle = "My Hugo Site"\n`
    saveDraft('hugo.toml', starter)
    activeHugoPath = 'hugo.toml'
    hugoText = starter
    notify('Created hugo.toml in drafts', 'ok')
  }

  let hugoFormat = $derived(activeHugoPath ? detectDataFormat(activeHugoPath) || 'toml' : 'toml')
  let hugoParsed = $derived(activeHugoPath ? parseDataFile(hugoText, hugoFormat) : null)

  let tabs = $derived<[SettingsTab, string, IconName][]>([
    ['general', 'General', 'globe'],
    ...(hasRepo
      ? ([
          ['cms', 'CMS Config', 'sliders'],
          ['theme', 'Theme', 'palette'],
          ['dashboard', 'Dashboard', 'layout'],
          ['hugo', 'Hugo Config', 'settings'],
        ] as [SettingsTab, string, IconName][])
      : []),
  ])
</script>

<svelte:window onkeydown={(e) => { if (e.key === 'Escape' && confirmRemove) confirmRemove = false }} />

<div class="container stack" style="gap: 10px">
  <div class="page-head" style="margin-bottom: 0">
    <div>
      <h1>Site Settings</h1>
      <p class="page-sub">
        {activeSite
          ? `${activeSite.mode === 'local' ? 'Local folder' : 'GitHub repository'}: ${activeSite.repo}`
          : 'Configure your site connection, CMS options, theme, dashboard, and Hugo config'}
      </p>
    </div>
    <div class="row">
      {#if hasRepo && (tab === 'cms' || tab === 'theme' || tab === 'dashboard')}
        <button type="button" class="btn btn-primary" disabled={!!app.repo?.at} onclick={saveConfigDraft}>
          <Icon name="save" size={14} />
          <span>Save to drafts</span>
        </button>
      {/if}
      <button type="button" class="btn" onclick={() => (app.repo ? go('dash') : go('sites'))}>
        <Icon name="back" size={14} />
        <span>Back</span>
      </button>
    </div>
  </div>

  {#if !activeSite}
    <div class="card muted small" style="padding: 36px; text-align: center">
      No site selected. Open a site from <a href="#sites">All sites</a> to configure its settings.
    </div>
  {:else}
    <div class="tabs">
      {#each tabs as [id, lbl, ic] (id)}
        <button
          type="button"
          class={['tab-btn row', tab === id && 'active']}
          style="gap: 6px; flex-wrap: nowrap"
          onclick={() => (tab = id)}
        >
          <Icon name={ic} size={13} />
          <span>{lbl}</span>
        </button>
      {/each}
    </div>

    {#if tab === 'general'}
      <div class="stack" style="max-width: 680px">
        <form class="card stack" onsubmit={saveGeneral}>
          <h2>Connection & URL</h2>
          {#if activeSite.mode === 'github'}
            <div>
              <div class="spread" style="margin-bottom: 4px">
                <label class="field-label" style="margin-bottom: 0" for="set-repo">Repository</label>
                {#if showRepoPicker}
                  <button
                    type="button"
                    class="btn btn-ghost btn-sm"
                    onclick={() => {
                      changingRepo = !changingRepo
                      if (!changingRepo) repoFilter = ''
                    }}
                  >
                    <Icon name={changingRepo ? 'x' : 'refresh'} size={13} />
                    <span>{changingRepo ? 'Cancel' : 'Change repository'}</span>
                  </button>
                {/if}
              </div>
              <input id="set-repo" class="input mono" bind:value={repoInput} placeholder="owner/repo" />
            </div>

            {#if showRepoPicker && changingRepo}
              <div>
                <div class="spread" style="margin-bottom: 4px">
                  <label class="field-label" style="margin-bottom: 0" for="settings-repo-filter">
                    Accessible repositories{#if reposLoaded} ({repos.length}){/if}
                  </label>
                  <button
                    type="button"
                    class="btn btn-ghost btn-sm"
                    disabled={reposLoading}
                    onclick={() => void fetchRepos()}
                  >
                    <Icon name="refresh" size={13} />
                    <span>{reposLoading ? 'Loading...' : 'Refresh'}</span>
                  </button>
                </div>
                <input
                  id="settings-repo-filter"
                  class="input input-sm"
                  placeholder="Filter repositories..."
                  bind:value={repoFilter}
                />
                {#if reposErr}
                  <div class="field-err" style="margin-top: 6px">{reposErr}</div>
                {:else if reposLoading && !repos.length}
                  <div class="muted small" style="padding: 12px 0; text-align: center">
                    Loading repositories you can access...
                  </div>
                {:else if filteredRepos.length}
                  <div class="repo-list" role="listbox" aria-label="Accessible GitHub repositories">
                    {#each filteredRepos as r (r.id)}
                      <button
                        type="button"
                        class={['repo-item', repoInput.trim().toLowerCase() === r.full_name.toLowerCase() && 'active']}
                        role="option"
                        aria-selected={repoInput.trim().toLowerCase() === r.full_name.toLowerCase()}
                        onclick={() => pickRepo(r)}
                      >
                        <div class="repo-item-head">
                          <span class="repo-item-name">{r.full_name}</span>
                          <span class="row" style="gap: 4px; flex-shrink: 0; flex-wrap: nowrap">
                            {#if r.permissions && !r.permissions.push}
                              <span class="tag tag-warn">ro</span>
                            {/if}
                            <span class={['tag', r.private ? 'tag-accent' : '']}>
                              {r.private ? 'private' : 'public'}
                            </span>
                          </span>
                        </div>
                        {#if r.description}
                          <div class="repo-item-desc">{r.description}</div>
                        {/if}
                        <div class="muted small mono" style="font-size: 11px">branch: {r.default_branch}</div>
                      </button>
                    {/each}
                  </div>
                {:else if reposLoaded}
                  <div class="muted small" style="padding: 10px 0">
                    {repoFilter.trim()
                      ? 'No repositories match that filter.'
                      : 'No repositories returned for this token. You can still type owner/repo above.'}
                  </div>
                {/if}
              </div>
            {:else if !showRepoPicker}
              <div class="row spread" style="padding: 10px 12px; border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface-2)">
                <span class="small muted">GitHub session is locked. Unlock to browse accessible repositories.</span>
                <button type="button" class="btn btn-sm" onclick={() => go('github')}>
                  <Icon name="github" size={13} />
                  <span>Unlock GitHub</span>
                </button>
              </div>
            {/if}
          {:else}
            <div>
              <span class="field-label">Local folder</span>
              <div class="mono small" style="padding: 7px 10px; border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface-2)">
                {activeSite.repo}
              </div>
            </div>
            {#if !app.tokenUnlocked}
              <div class="row spread" style="padding: 10px 12px; border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface-2)">
                <span class="small muted">Optional: sign in with GitHub to also connect remote repositories.</span>
                <button type="button" class="btn btn-sm" onclick={() => go('github')}>
                  <Icon name="github" size={13} />
                  <span>Add token</span>
                </button>
              </div>
            {/if}
          {/if}

          <div>
            <div class="spread" style="margin-bottom: 4px">
              <label class="field-label" style="margin-bottom: 0" for="set-url">
                Live site URL{#if !hasUrlOverride && inferredUrl}
                  <span class="muted" style="font-weight: 400"> · inferred from <span class="mono">{inferredFrom}</span></span>
                {:else if hasUrlOverride && inferredUrl}
                  <span class="muted" style="font-weight: 400"> · overriding <span class="mono">{inferredFrom}</span></span>
                {/if}
              </label>
              {#if hasUrlOverride && inferredUrl}
                <button type="button" class="btn btn-ghost btn-sm" onclick={resetToHugoUrl}>
                  <Icon name="refresh" size={13} />
                  <span>Use Hugo URL</span>
                </button>
              {:else if hasRepo && inferredFrom}
                <button type="button" class="btn btn-ghost btn-sm" onclick={() => (tab = 'hugo')}>
                  <Icon name="settings" size={13} />
                  <span>Edit Hugo config</span>
                </button>
              {/if}
            </div>
            <input
              id="set-url"
              class="input"
              bind:value={urlInput}
              oninput={() => (urlTouched = true)}
              placeholder={inferredUrl || 'Inferred from Hugo baseURL (or enter override)'}
            />
          </div>

          {#if siteErr}<div class="field-err">{siteErr}</div>{/if}
          <div class="row" style="justify-content: flex-end">
            <button type="submit" class="btn btn-primary">
              <Icon name="save" size={14} />
              <span>Save connection</span>
            </button>
          </div>
        </form>

        <div class="card spread">
          <div>
            <h3 style="color: var(--danger)">Remove site</h3>
            <p class="muted small" style="margin: 2px 0 0">
              Removes this site from your Driftwood list. Your repository and files are never deleted.
            </p>
          </div>
          <button type="button" class="btn btn-sm btn-danger" onclick={() => (confirmRemove = true)}>
            <Icon name="trash" size={13} />
            <span>Remove site</span>
          </button>
        </div>
      </div>

    {:else if tab === 'cms'}
      <div class="card grid-form">
        <div><label class="field-label" for="cms-name">Site name</label><input id="cms-name" class="input" bind:value={draft.siteName} /></div>
        <div><label class="field-label" for="cms-content">Content folder</label><input id="cms-content" class="input mono" bind:value={draft.contentPath} /></div>
        <div><label class="field-label" for="cms-data">Data folder</label><input id="cms-data" class="input mono" bind:value={draft.dataPath} /></div>
        <div><label class="field-label" for="cms-layouts">Layouts folder</label><input id="cms-layouts" class="input mono" bind:value={draft.layoutsPath} /></div>
        <div>
          <label class="field-label" for="cms-fmt">Default frontmatter</label>
          <select id="cms-fmt" class="select" bind:value={draft.defaultFormat}>
            <option value="yaml">YAML</option>
            <option value="toml">TOML</option>
            <option value="json">JSON</option>
          </select>
        </div>
        <div>
          <label class="field-label" for="cms-mode">Default editor mode</label>
          <select id="cms-mode" class="select" bind:value={draft.defaultEditorMode}>
            <option value="gui">GUI</option>
            <option value="raw">Raw</option>
          </select>
        </div>
        <label class="row small" style="padding-top: 18px; cursor: pointer">
          <input type="checkbox" bind:checked={draft.autosave} />
          <span>Autosave drafts</span>
        </label>
      </div>

    {:else if tab === 'theme'}
      <div class="card stack">
        <div class="row">
          <button type="button" class="btn btn-sm" onclick={() => setDark(!app.dark)}>
            <Icon name={app.dark ? 'sun' : 'moon'} size={13} />
            <span>{app.dark ? 'Switch to light mode' : 'Switch to dark mode'}</span>
          </button>
          <label class="row small" style="cursor: pointer"><input type="checkbox" bind:checked={draft.theme!.compact} /><span>Compact mode</span></label>
          <label class="row small" style="cursor: pointer"><input type="checkbox" bind:checked={draft.theme!.wireframe} /><span>Wireframe mode</span></label>
        </div>
        <div class="grid-form">
          <div><label class="field-label" for="th-acc">Accent (light)</label><input id="th-acc" class="input mono" bind:value={draft.theme!.accent} placeholder="#1f6f78" /></div>
          <div><label class="field-label" for="th-dacc">Accent (dark)</label><input id="th-dacc" class="input mono" bind:value={draft.theme!.darkAccent} placeholder="#2ea1ae" /></div>
          <div><label class="field-label" for="th-rad">Border radius (px)</label><input id="th-rad" type="number" class="input" bind:value={draft.theme!.radius} placeholder="7" /></div>
          <div><label class="field-label" for="th-sp">Spacing unit (px)</label><input id="th-sp" type="number" class="input" bind:value={draft.theme!.spacing} placeholder="16" /></div>
          <div><label class="field-label" for="th-fs">Base font size (px)</label><input id="th-fs" type="number" class="input" bind:value={draft.theme!.fontSize} placeholder="14" /></div>
          <div><label class="field-label" for="th-ff">Font family</label><input id="th-ff" class="input" bind:value={draft.theme!.fontFamily} placeholder="Plus Jakarta Sans" /></div>
        </div>
      </div>

    {:else if tab === 'dashboard'}
      <div class="stack">
        {#each draft.widgets as w, wi (wi)}
          <div class="card row">
            <div style="flex: 1"><label class="field-label" for={`wt-${wi}`}>Title</label><input id={`wt-${wi}`} class="input" bind:value={w.title} /></div>
            <div style="flex: 1">
              <label class="field-label" for={`wc-${wi}`}>Collection</label>
              <select id={`wc-${wi}`} class="select" bind:value={w.collectionId}>
                <option value="">Pending changes</option>
                {#each draft.collections as c (c.id)}<option value={c.id}>{c.label}</option>{/each}
              </select>
            </div>
            <button type="button" class="btn btn-ghost btn-sm" style="color: var(--danger); margin-top: 18px" onclick={() => draft.widgets.splice(wi, 1)}>
              <Icon name="trash" size={13} />
              <span>Remove</span>
            </button>
          </div>
        {/each}
        <div>
          <button type="button" class="btn" onclick={() => draft.widgets.push({ title: 'New widget' })}>
            <Icon name="plus" size={13} />
            <span>Add widget</span>
          </button>
        </div>
      </div>

    {:else if tab === 'hugo'}
      <div class="card stack">
        {#if !activeHugoPath}
          <div class="muted small">No <code>hugo.toml</code> or config file detected.</div>
          <div>
            <button type="button" class="btn btn-primary" onclick={createHugoToml}>
              <Icon name="file-plus" size={14} />
              <span>Create hugo.toml</span>
            </button>
          </div>
        {:else}
          <div class="spread">
            <select class="select select-sm mono" style="max-width: 240px" bind:value={activeHugoPath}>
              {#each hugoFiles as hf (hf)}<option value={hf}>{hf}</option>{/each}
            </select>
            <div class="row">
              <div class="segmented">
                <button type="button" class={['seg-btn', hugoMode === 'gui' && 'active']} onclick={() => (hugoMode = 'gui')}>GUI</button>
                <button type="button" class={['seg-btn', hugoMode === 'raw' && 'active']} onclick={() => (hugoMode = 'raw')}>Raw</button>
              </div>
              <button type="button" class="btn btn-primary btn-sm" onclick={saveHugo}>
                <Icon name="save" size={13} />
                <span>Save {activeHugoPath}</span>
              </button>
            </div>
          </div>
          {#if hugoMode === 'raw'}
            <textarea class="textarea textarea-mono" style="min-height: 46vh" bind:value={hugoText}></textarea>
          {:else if hugoParsed?.error}
            <div style="color: var(--danger)">{hugoParsed.error}</div>
          {:else if hugoParsed}
            <DataTree value={hugoParsed.value} onchange={(v) => (hugoText = stringifyDataFile(v, hugoFormat))} />
          {/if}
        {/if}
      </div>
    {/if}
  {/if}
</div>

{#if confirmRemove && activeSite}
  <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
  <div class="backdrop" onclick={() => (confirmRemove = false)}>
    <div class="modal" role="dialog" aria-modal="true" tabindex="-1" style="max-width: 420px" onclick={(e) => e.stopPropagation()}>
      <h2 style="margin-bottom: 8px">Remove site?</h2>
      <p class="muted small" style="margin: 0 0 16px">
        Remove <strong class="mono">{activeSite.repo}</strong> from your Driftwood site list? Your repository and local files on disk will not be deleted.
      </p>
      <div class="row" style="justify-content: flex-end">
        <button type="button" class="btn btn-sm" onclick={() => (confirmRemove = false)}>Cancel</button>
        <button type="button" class="btn btn-sm btn-danger" onclick={() => { confirmRemove = false; removeSite(activeSite.id) }}>
          <Icon name="trash" size={13} />
          <span>Remove</span>
        </button>
      </div>
    </div>
  </div>
{/if}
