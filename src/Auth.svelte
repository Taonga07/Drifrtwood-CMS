<script lang="ts">
  import Icon from './Icon.svelte'
  import { listAccessibleRepos } from './github'
  import {
    app,
    connectGitHubToken,
    createAccount,
    getActiveSite,
    go,
    loadSite,
    notify,
    openLocalSite,
    removeSite,
    replaceSite,
    resetAccount,
    saveSite,
    signInAccount,
    signOut,
    unlockSavedToken,
  } from './store.svelte'
  import type { GitHubRepoInfo } from './types'

  let { mode = 'auth' }: { mode?: 'auth' | 'github' | 'add' | 'settings' } = $props()

  let activeSite = $derived(getActiveSite())

  // Local username & password auth
  let username = $state('')
  let password = $state('')
  let confirmPassword = $state('')
  let showPassword = $state(false)
  let confirmReset = $state(false)

  // GitHub PAT connect/unlock (used in mode === 'github')
  let tokenInput = $state('')
  let showToken = $state(false)
  let unlockPass = $state('')
  let authBusy = $state(false)
  let authErr = $state('')

  // Add / edit site
  let repoInput = $state('')
  let selectedBranch = $state('')
  let urlInput = $state('')
  let siteErr = $state('')

  // Accessible GitHub repository picker state
  let repos = $state<GitHubRepoInfo[]>([])
  let reposLoaded = $state(false)
  let reposLoading = $state(false)
  let reposErr = $state('')
  let repoFilter = $state('')
  let repoReqSeq = 0
  let lastInitKey = ''

  let showRepoPicker = $derived(
    app.tokenUnlocked && (mode === 'add' || (mode === 'settings' && activeSite?.mode === 'github')),
  )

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
    const key = `${mode}:${activeSite?.id || ''}`
    if (key === lastInitKey) return
    lastInitKey = key
    siteErr = ''
    authErr = ''
    repoFilter = ''
    confirmReset = false
    if (mode === 'settings' && activeSite) {
      repoInput = activeSite.repo
      selectedBranch = activeSite.branch || ''
      urlInput = activeSite.url || ''
    } else if (mode === 'add') {
      repoInput = ''
      selectedBranch = ''
      urlInput = ''
    }
  })

  $effect(() => {
    if (!app.tokenUnlocked) {
      repos = []
      reposLoaded = false
      reposErr = ''
      return
    }
    if (showRepoPicker && !reposLoaded && !reposLoading) {
      void fetchRepos()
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
    if (!urlInput.trim() && r.homepage && /^https?:\/\//i.test(r.homepage.trim())) {
      urlInput = r.homepage.trim()
    }
  }

  function afterLoginNavigate() {
    const site = getActiveSite()
    if (!site) {
      go('sites')
    } else if (site.mode === 'github' && !app.tokenUnlocked) {
      go('sites')
    } else {
      go('dash')
    }
  }

  async function handleAccountSubmit(e: SubmitEvent) {
    e.preventDefault()
    authErr = ''
    if (!app.hasLocalAccount) {
      if (password !== confirmPassword) {
        authErr = 'Passwords do not match.'
        return
      }
      authBusy = true
      try {
        await createAccount(username, password)
        username = ''
        password = ''
        confirmPassword = ''
        afterLoginNavigate()
      } catch (err: any) {
        authErr = err?.message || 'Could not create account.'
      } finally {
        authBusy = false
      }
    } else {
      authBusy = true
      try {
        await signInAccount(username, password)
        username = ''
        password = ''
        afterLoginNavigate()
      } catch (err: any) {
        authErr = err?.message || 'Incorrect username or password.'
      } finally {
        authBusy = false
      }
    }
  }

  function handleResetAccount() {
    resetAccount()
    username = ''
    password = ''
    confirmPassword = ''
    confirmReset = false
    authErr = ''
  }

  async function handleUnlockGitHub(e: SubmitEvent) {
    e.preventDefault()
    authBusy = true
    authErr = ''
    try {
      await unlockSavedToken(unlockPass)
      unlockPass = ''
      notify('Unlocked GitHub session.', 'ok')
      const site = getActiveSite()
      if (site?.mode === 'github') go('dash')
      else go('add')
    } catch (err: any) {
      authErr = err?.message || 'Could not unlock token.'
    } finally {
      authBusy = false
    }
  }

  async function handleConnectGitHub(e: SubmitEvent) {
    e.preventDefault()
    authErr = ''
    const tok = tokenInput.trim()
    if (!tok) {
      authErr = 'Enter a GitHub personal access token.'
      return
    }
    authBusy = true
    try {
      await connectGitHubToken(tok)
      tokenInput = ''
      notify('GitHub token connected and encrypted with your password.', 'ok')
      const site = getActiveSite()
      if (site?.mode === 'github') {
        await loadSite(site)
        go('dash')
      } else {
        go('add')
      }
    } catch (err: any) {
      authErr = err?.message || 'Could not save GitHub token.'
    } finally {
      authBusy = false
    }
  }

  async function handleSaveSite(e: SubmitEvent) {
    e.preventDefault()
    siteErr = ''
    const repo = repoInput.trim()
    if (activeSite?.mode === 'local' && mode === 'settings') {
      saveSite({ ...activeSite, url: urlInput.trim() || undefined })
      notify('Saved site settings.', 'ok')
      go('dash')
      return
    }
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) {
      siteErr = 'Use owner/repo format.'
      return
    }
    const url = urlInput.trim()
    if (url && !/^https?:\/\//i.test(url)) {
      siteErr = 'Live URL must start with http:// or https://'
      return
    }
    const matched = repos.find((r) => r.full_name.toLowerCase() === repo.toLowerCase())
    const normalizedRepo = matched?.full_name || repo
    const isSameRepo =
      mode === 'settings' &&
      activeSite?.mode === 'github' &&
      activeSite.repo.toLowerCase() === normalizedRepo.toLowerCase()
    const site = {
      id: `gh:${normalizedRepo}`,
      mode: 'github' as const,
      repo: normalizedRepo,
      branch: isSameRepo ? activeSite?.branch : selectedBranch || matched?.default_branch || undefined,
      url: url || undefined,
    }
    if (mode === 'settings' && activeSite?.mode === 'github' && activeSite.id !== site.id) {
      replaceSite(activeSite.id, site)
    } else {
      saveSite(site)
    }
    if (!app.tokenUnlocked) {
      go('github')
      return
    }
    await loadSite(site, site.branch)
    if (app.repo?.site.id === site.id) go('dash')
  }
</script>

{#snippet repoPickerBlock()}
  <div>
    <div class="spread" style="margin-bottom: 4px">
      <label class="field-label" style="margin-bottom: 0" for="repo-filter">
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
      id="repo-filter"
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
          : 'No repositories returned for this token. You can still type owner/repo below.'}
      </div>
    {/if}
  </div>
{/snippet}

<div class="auth-wrap">
  <div class="auth-card">
    {#if mode === 'auth'}
      <div style="margin-bottom: 16px">
        <h1>{app.hasLocalAccount ? 'Sign in' : 'Create account'}</h1>
        <p class="page-sub">
          {app.hasLocalAccount
            ? 'Enter your username and password to open Driftwood.'
            : 'Choose a username and password to get started.'}
        </p>
      </div>

      <form class="stack" onsubmit={handleAccountSubmit}>
        <div>
          <label class="field-label" for="auth-user">Username</label>
          <input
            id="auth-user"
            class="input"
            type="text"
            autocomplete="username"
            placeholder="Enter username"
            bind:value={username}
            required
          />
        </div>

        <div>
          <label class="field-label" for="auth-pass">Password</label>
          <div class="row" style="flex-wrap: nowrap">
            <input
              id="auth-pass"
              class="input"
              type={showPassword ? 'text' : 'password'}
              autocomplete={app.hasLocalAccount ? 'current-password' : 'new-password'}
              placeholder={app.hasLocalAccount ? 'Enter password' : 'At least 6 characters'}
              bind:value={password}
              required
            />
            <button
              type="button"
              class="btn btn-sm btn-icon"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              onclick={() => (showPassword = !showPassword)}
            >
              <Icon name={showPassword ? 'eye-off' : 'eye'} size={14} />
            </button>
          </div>
        </div>

        {#if !app.hasLocalAccount}
          <div>
            <label class="field-label" for="auth-pass-confirm">Confirm password</label>
            <input
              id="auth-pass-confirm"
              class="input"
              type={showPassword ? 'text' : 'password'}
              autocomplete="new-password"
              placeholder="Re-enter password"
              bind:value={confirmPassword}
              required
            />
          </div>
        {/if}

        {#if authErr}<div class="field-err">{authErr}</div>{/if}

        <button type="submit" class="btn btn-primary btn-block" disabled={authBusy}>
          <Icon name={app.hasLocalAccount ? 'lock' : 'check'} size={14} />
          <span>
            {#if authBusy}
              {app.hasLocalAccount ? 'Signing in...' : 'Creating...'}
            {:else}
              {app.hasLocalAccount ? 'Sign in' : 'Create account'}
            {/if}
          </span>
        </button>
      </form>

      {#if app.hasLocalAccount}
        <div style="margin-top: 14px; text-align: center">
          {#if confirmReset}
            <div class="stack" style="gap: 8px; padding-top: 10px; border-top: 1px solid var(--border)">
              <span class="small muted">Clear this local account and any saved GitHub token?</span>
              <div class="row" style="justify-content: center">
                <button type="button" class="btn btn-sm" onclick={() => (confirmReset = false)}>Cancel</button>
                <button type="button" class="btn btn-sm btn-danger" onclick={handleResetAccount}>Reset account</button>
              </div>
            </div>
          {:else}
            <button type="button" class="btn btn-ghost btn-sm muted" onclick={() => (confirmReset = true)}>
              Reset local account
            </button>
          {/if}
        </div>
      {:else}
        <p class="muted small" style="margin: 12px 0 0; text-align: center">
          Stored locally in this browser with salted PBKDF2 hashing.
        </p>
      {/if}

    {:else if mode === 'github'}
      <div class="spread" style="margin-bottom: 12px">
        <h1>Connect GitHub</h1>
        <button type="button" class="btn btn-ghost btn-sm" onclick={() => go(app.sites.length ? 'sites' : 'add')}>
          <Icon name="back" size={13} />
          <span>Back</span>
        </button>
      </div>
      <p class="page-sub" style="margin-bottom: 14px">
        Optional: connect a GitHub personal access token to browse and edit remote repositories.
      </p>

      {#if app.hasEncryptedToken && !app.tokenUnlocked}
        <form class="stack" onsubmit={handleUnlockGitHub}>
          <div class="small muted">An encrypted GitHub token is saved with a different passphrase.</div>
          <div>
            <label class="field-label" for="unlock-pw">Token passphrase</label>
            <input
              id="unlock-pw"
              type="password"
              autocomplete="off"
              class="input"
              bind:value={unlockPass}
              placeholder="Enter passphrase"
            />
          </div>
          {#if authErr}<div class="field-err">{authErr}</div>{/if}
          <button type="submit" class="btn btn-primary btn-block" disabled={authBusy}>
            {authBusy ? 'Unlocking...' : 'Unlock GitHub'}
          </button>
          <button type="button" class="btn btn-ghost btn-sm btn-block" onclick={signOut}>
            Replace saved token
          </button>
        </form>
      {:else}
        <form class="stack" onsubmit={handleConnectGitHub}>
          <div>
            <label class="field-label" for="pat-in">GitHub personal access token</label>
            <div class="row" style="flex-wrap: nowrap">
              <input
                id="pat-in"
                type={showToken ? 'text' : 'password'}
                autocomplete="off"
                class="input mono"
                bind:value={tokenInput}
                placeholder="github_pat_..."
              />
              <button
                type="button"
                class="btn btn-sm btn-icon"
                aria-label={showToken ? 'Hide token' : 'Show token'}
                onclick={() => (showToken = !showToken)}
              >
                <Icon name={showToken ? 'eye-off' : 'eye'} size={14} />
              </button>
            </div>
            <div class="muted small" style="margin-top: 4px">
              Scope to <strong>Contents: Read and write</strong> and <strong>Metadata: Read</strong>. Encrypted automatically with your login password.
            </div>
          </div>

          {#if authErr}<div class="field-err">{authErr}</div>{/if}
          <button type="submit" class="btn btn-primary btn-block" disabled={authBusy}>
            <Icon name="github" size={14} />
            <span>{authBusy ? 'Saving...' : 'Connect GitHub'}</span>
          </button>
        </form>
      {/if}

    {:else if mode === 'settings' && activeSite}
      <h1>Site settings</h1>
      <p class="page-sub" style="margin-bottom: 14px">
        {activeSite.mode === 'local' ? `Local folder: ${activeSite.repo}` : `GitHub repository: ${activeSite.repo}`}
      </p>

      <form class="stack" onsubmit={handleSaveSite}>
        {#if activeSite.mode === 'github'}
          {#if showRepoPicker}
            {@render repoPickerBlock()}
          {/if}
          <div>
            <label class="field-label" for="set-repo">Repository</label>
            <input id="set-repo" class="input mono" bind:value={repoInput} placeholder="owner/repo" />
          </div>
        {/if}
        <div>
          <label class="field-label" for="set-url">Live site URL</label>
          <input id="set-url" class="input" bind:value={urlInput} placeholder="https://example.com" />
        </div>
        {#if siteErr}<div class="field-err">{siteErr}</div>{/if}
        <button type="submit" class="btn btn-primary btn-block">
          <Icon name="save" size={14} />
          <span>Save settings</span>
        </button>
      </form>

      {#if !app.tokenUnlocked}
        <div class="divider-text">optional GitHub access</div>
        <button type="button" class="btn btn-block" onclick={() => go('github')}>
          <Icon name="github" size={14} />
          <span>{app.hasEncryptedToken ? 'Unlock GitHub token' : 'Connect GitHub token'}</span>
        </button>
      {/if}

      <div class="divider-text">danger zone</div>
      <div class="row" style="justify-content: space-between">
        <button type="button" class="btn btn-sm" onclick={() => (app.repo ? go('dash') : go('sites'))}>
          <Icon name="back" size={13} />
          <span>Back</span>
        </button>
        <button type="button" class="btn btn-sm btn-danger" onclick={() => removeSite(activeSite.id)}>
          <Icon name="trash" size={13} />
          <span>Remove site</span>
        </button>
      </div>

    {:else if mode === 'add'}
      <h1>Add a site</h1>
      <p class="page-sub" style="margin-bottom: 14px">
        Open a local Hugo folder or connect a GitHub repository.
      </p>

      <button type="button" class="btn btn-primary btn-block" onclick={openLocalSite}>
        <Icon name="folder-plus" size={15} />
        <span>Open local folder</span>
      </button>

      <div class="divider-text">or connect GitHub</div>

      <form class="stack" onsubmit={handleSaveSite}>
        {#if showRepoPicker}
          {@render repoPickerBlock()}
        {:else}
          <button type="button" class="btn btn-sm btn-block" onclick={() => go('github')}>
            <Icon name="github" size={14} />
            <span>{app.hasEncryptedToken ? 'Unlock GitHub token' : 'Connect GitHub token to browse repos'}</span>
          </button>
        {/if}
        <div>
          <label class="field-label" for="add-repo">Repository</label>
          <input id="add-repo" class="input mono" bind:value={repoInput} placeholder="owner/repo" />
        </div>
        <div>
          <label class="field-label" for="add-url">Live site URL (optional)</label>
          <input id="add-url" class="input" bind:value={urlInput} placeholder="https://example.com" />
        </div>
        {#if siteErr}<div class="field-err">{siteErr}</div>{/if}
        <button type="submit" class="btn btn-block">
          <Icon name="github" size={14} />
          <span>Connect GitHub repo</span>
        </button>
      </form>

      {#if app.sites.length}
        <button type="button" class="btn btn-ghost btn-block" style="margin-top: 8px" onclick={() => (app.repo ? go('dash') : go('sites'))}>
          Cancel
        </button>
      {/if}
    {/if}
  </div>
</div>
