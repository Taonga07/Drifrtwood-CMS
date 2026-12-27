<script lang="ts">
  import {
    app,
    getActiveSite,
    go,
    loadSite,
    notify,
    openLocalSite,
    removeSite,
    saveSite,
    signInEncrypted,
    signInSession,
    signOut,
    unlockSavedToken,
  } from './store.svelte'

  let { mode = 'auth' }: { mode?: 'auth' | 'add' | 'settings' } = $props()

  let activeSite = $derived(getActiveSite())
  let tokenInput = $state('')
  let showToken = $state(false)
  let remember = $state(false)
  let passphrase = $state('')
  let unlockPass = $state('')
  let authBusy = $state(false)
  let authErr = $state('')

  let repoInput = $state('')
  let urlInput = $state('')
  let siteErr = $state('')

  $effect(() => {
    if (mode === 'settings' && activeSite) {
      repoInput = activeSite.repo
      urlInput = activeSite.url || ''
    } else if (mode === 'add') {
      repoInput = ''
      urlInput = ''
    }
  })

  async function handleUnlock(e: SubmitEvent) {
    e.preventDefault()
    authBusy = true
    authErr = ''
    try {
      await unlockSavedToken(unlockPass)
      unlockPass = ''
      notify('Unlocked GitHub session', 'ok')
    } catch (err: any) {
      authErr = err?.message || 'Could not unlock token.'
    } finally {
      authBusy = false
    }
  }

  async function handleSignIn(e: SubmitEvent) {
    e.preventDefault()
    authErr = ''
    const tok = tokenInput.trim()
    if (!tok) {
      authErr = 'Enter a GitHub personal access token.'
      return
    }
    authBusy = true
    try {
      if (remember) {
        await signInEncrypted(tok, passphrase)
        notify('Token encrypted and saved locally.', 'ok')
      } else {
        signInSession(tok)
        notify('Signed in for this session.', 'ok')
      }
      tokenInput = ''
      passphrase = ''
      const site = getActiveSite()
      if (site?.mode === 'github') await loadSite(site)
      else go('add')
    } catch (err: any) {
      authErr = err?.message || 'Sign in failed.'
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
    const site = {
      id: `gh:${repo}`,
      mode: 'github' as const,
      repo,
      url: url || undefined,
    }
    saveSite(site)
    if (!app.tokenUnlocked) {
      go('auth')
      return
    }
    await loadSite(site)
    go('dash')
  }
</script>

<div class="auth-wrap">
  <div class="auth-card">
    {#if mode === 'settings' && activeSite}
      <h1>Site settings</h1>
      <p class="page-sub" style="margin-bottom: 16px">
        {activeSite.mode === 'local' ? `Local folder: ${activeSite.repo}` : `GitHub repository: ${activeSite.repo}`}
      </p>

      <form class="stack" onsubmit={handleSaveSite}>
        {#if activeSite.mode === 'github'}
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
        <button type="submit" class="btn btn-primary btn-block">Save settings</button>
      </form>

      {#if activeSite.mode === 'local' && !app.tokenUnlocked}
        <div class="divider-text">optional GitHub token for remote</div>
        <button type="button" class="btn btn-block" onclick={() => go('auth')}>Add GitHub token</button>
      {/if}

      <div class="divider-text">danger zone</div>
      <div class="row" style="justify-content: space-between">
        <button type="button" class="btn btn-sm" onclick={() => go('dash')}>Back</button>
        <button type="button" class="btn btn-sm btn-danger" onclick={() => removeSite(activeSite.id)}>
          Remove site from list
        </button>
      </div>

    {:else if mode === 'add'}
      <h1>Add a site</h1>
      <p class="page-sub" style="margin-bottom: 16px">
        Open a local Hugo folder (no token needed) or connect a GitHub repository.
      </p>

      <button type="button" class="btn btn-primary btn-block" onclick={openLocalSite}>
        Open local folder
      </button>

      <div class="divider-text">or connect GitHub</div>

      <form class="stack" onsubmit={handleSaveSite}>
        <div>
          <label class="field-label" for="add-repo">Repository</label>
          <input id="add-repo" class="input mono" bind:value={repoInput} placeholder="owner/repo" />
        </div>
        <div>
          <label class="field-label" for="add-url">Live site URL (optional)</label>
          <input id="add-url" class="input" bind:value={urlInput} placeholder="https://example.com" />
        </div>
        {#if siteErr}<div class="field-err">{siteErr}</div>{/if}
        <button type="submit" class="btn btn-block">Connect GitHub repo</button>
      </form>

      {#if app.sites.length}
        <button type="button" class="btn btn-ghost btn-block" style="margin-top: 8px" onclick={() => go('dash')}>
          Cancel
        </button>
      {/if}

    {:else}
      <h1>Welcome to Driftwood</h1>
      <p class="page-sub" style="margin-bottom: 16px">
        Edit Hugo sites from a local folder with Git, or connect directly to GitHub.
      </p>

      <button type="button" class="btn btn-primary btn-block" onclick={openLocalSite}>
        Open local folder (no token needed)
      </button>

      <div class="divider-text">or GitHub remote</div>

      {#if app.hasEncryptedToken && !app.tokenUnlocked}
        <form class="stack" onsubmit={handleUnlock}>
          <div class="small muted">An encrypted GitHub token is saved in this browser.</div>
          <div>
            <label class="field-label" for="unlock-pw">Passphrase</label>
            <input
              id="unlock-pw"
              type="password"
              autocomplete="off"
              class="input"
              bind:value={unlockPass}
              placeholder="Enter passphrase to unlock"
            />
          </div>
          {#if authErr}<div class="field-err">{authErr}</div>{/if}
          <button type="submit" class="btn btn-primary btn-block" disabled={authBusy}>
            {authBusy ? 'Unlocking...' : 'Unlock session'}
          </button>
          <button type="button" class="btn btn-ghost btn-sm btn-block" onclick={signOut}>
            Forget saved token
          </button>
        </form>
      {:else}
        <form class="stack" onsubmit={handleSignIn}>
          <div>
            <label class="field-label" for="pat-in">Fine-grained GitHub PAT</label>
            <div class="row" style="flex-wrap: nowrap">
              <input
                id="pat-in"
                type={showToken ? 'text' : 'password'}
                autocomplete="off"
                class="input mono"
                bind:value={tokenInput}
                placeholder="github_pat_..."
              />
              <button type="button" class="btn btn-sm" onclick={() => (showToken = !showToken)}>
                {showToken ? 'Hide' : 'Show'}
              </button>
            </div>
            <div class="muted small" style="margin-top: 4px">
              Scope to <strong>Contents: Read and write</strong>.
            </div>
          </div>

          <label class="row small" style="cursor: pointer">
            <input type="checkbox" bind:checked={remember} />
            <span>Remember encrypted with passphrase (AES-GCM)</span>
          </label>

          {#if remember}
            <div>
              <label class="field-label" for="enc-pw">Passphrase (min 6 characters)</label>
              <input
                id="enc-pw"
                type="password"
                autocomplete="new-password"
                class="input"
                bind:value={passphrase}
                placeholder="Choose a passphrase"
              />
            </div>
          {/if}

          {#if authErr}<div class="field-err">{authErr}</div>{/if}
          <button type="submit" class="btn btn-block" disabled={authBusy}>
            {authBusy ? 'Saving...' : remember ? 'Encrypt & sign in' : 'Sign in (session only)'}
          </button>
        </form>
      {/if}
    {/if}
  </div>
</div>
