<script lang="ts">
  import Icon from './Icon.svelte'
  import { isSafeUrl } from './frontmatter'
  import {
    app,
    getActiveSite,
    getEffectiveSiteUrl,
    go,
    loadSite,
    openLocalSite,
    removeSite,
  } from './store.svelte'
  import type { SiteConfig } from './types'

  let confirmRemoveId = $state<string | null>(null)
  let query = $state('')

  let activeSite = $derived(getActiveSite())
  let filteredSites = $derived.by(() => {
    const q = query.trim().toLowerCase()
    if (!q) return app.sites
    return app.sites.filter(
      (s) =>
        s.repo.toLowerCase().includes(q) ||
        s.mode.toLowerCase().includes(q) ||
        (getEffectiveSiteUrl(s) || '').toLowerCase().includes(q),
    )
  })

  function pendingDraftCountFor(site: SiteConfig): number {
    try {
      const prefix = `dw.drafts.${site.id}::`
      let total = 0
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i)
        if (!key || !key.startsWith(prefix)) continue
        const raw = localStorage.getItem(key)
        if (!raw) continue
        const parsed = JSON.parse(raw)
        if (parsed?.drafts && typeof parsed.drafts === 'object') {
          total += Object.keys(parsed.drafts).length
        }
      }
      return total
    } catch {
      return 0
    }
  }

  async function openSite(site: SiteConfig, route = 'dash') {
    app.needsReconnect = false
    app.activeSiteId = site.id
    try {
      localStorage.setItem('dw.activeSite', JSON.stringify(site.id))
    } catch {}
    if (site.mode === 'github' && !app.tokenUnlocked) {
      go('github')
      return
    }
    if (!app.repo || app.repo.site.id !== site.id) {
      await loadSite(site)
    }
    go(route)
  }

  async function handleConfirmRemove(id: string) {
    confirmRemoveId = null
    await removeSite(id)
  }
</script>

<svelte:window onkeydown={(e) => { if (e.key === 'Escape' && confirmRemoveId) confirmRemoveId = null }} />

<div class="container stack" style="gap: 12px">
  <div class="page-head" style="margin-bottom: 0">
    <div>
      <h1>Sites</h1>
      <p class="page-sub">
        {app.sites.length} connected site{app.sites.length === 1 ? '' : 's'} · Switch workspace, manage settings, or add a new repository
      </p>
    </div>
    <div class="row">
      <button type="button" class="btn" onclick={openLocalSite}>
        <Icon name="folder-plus" />
        <span>Open local folder</span>
      </button>
      <button type="button" class="btn btn-primary" onclick={() => go('add')}>
        <Icon name="github" />
        <span>Add GitHub site</span>
      </button>
    </div>
  </div>

  {#if app.sites.length > 2}
    <div class="row" style="max-width: 340px">
      <input class="input input-sm" placeholder="Filter sites..." bind:value={query} />
    </div>
  {/if}

  {#if !app.tokenUnlocked}
    <div class="card spread" style="padding: 12px 14px">
      <div class="row small">
        <Icon name="lock" />
        <span>
          {app.hasEncryptedToken
            ? 'GitHub session is locked. Unlock to open or browse GitHub repositories.'
            : 'Sign in with a GitHub token to browse and edit your repositories.'}
        </span>
      </div>
      <button type="button" class="btn btn-sm" onclick={() => go('github')}>
        <Icon name="github" size={14} />
        <span>{app.hasEncryptedToken ? 'Unlock GitHub' : 'Sign in'}</span>
      </button>
    </div>
  {/if}

  {#if !app.sites.length}
    <div class="card stack" style="padding: 44px 24px; align-items: center; text-align: center">
      <div class="site-empty-icon">
        <Icon name="sites" size={26} />
      </div>
      <h2>No sites connected yet</h2>
      <p class="muted small" style="max-width: 420px; margin: 0">
        Open a local Hugo folder to edit files directly with optional Git history, or connect a GitHub repository from your account.
      </p>
      <div class="row" style="margin-top: 6px">
        <button type="button" class="btn btn-primary" onclick={openLocalSite}>
          <Icon name="folder-plus" />
          <span>Open local folder</span>
        </button>
        <button type="button" class="btn" onclick={() => go('add')}>
          <Icon name="github" />
          <span>Connect GitHub repo</span>
        </button>
      </div>
    </div>
  {:else if !filteredSites.length}
    <div class="card muted small" style="padding: 32px; text-align: center">
      No sites match "{query}".
    </div>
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
          <div class="spread" style="align-items: flex-start">
            <div class="row" style="gap: 10px; min-width: 0; flex: 1; flex-wrap: nowrap">
              <div class={['site-badge', site.mode === 'github' ? 'gh' : 'local']}>
                <Icon name={site.mode === 'github' ? 'github' : 'folder'} size={17} />
              </div>
              <div style="min-width: 0; flex: 1">
                <div class="row" style="gap: 6px">
                  <button
                    type="button"
                    class="site-title-btn mono"
                    onclick={() => openSite(site, 'dash')}
                  >
                    {site.repo}
                  </button>
                  {#if isCurrent}
                    <span class="tag tag-accent">active</span>
                  {/if}
                </div>
                <div class="row small muted" style="gap: 6px; margin-top: 2px">
                  <span>{site.mode === 'github' ? 'GitHub' : 'Local'}</span>
                  {#if branch}
                    <span class="meta-sep">·</span>
                    <span class="mono" style="font-size: 11.5px">{branch}</span>
                  {/if}
                  {#if fileCount !== null}
                    <span class="meta-sep">·</span>
                    <span class="tabular" style="font-size: 11.5px">{fileCount} files</span>
                  {/if}
                  {#if drafts > 0}
                    <span class="meta-sep">·</span>
                    <span class="count count-accent">{drafts} draft{drafts === 1 ? '' : 's'}</span>
                  {/if}
                </div>
              </div>
            </div>
          </div>

          {#if siteUrl && isSafeUrl(siteUrl)}
            <a class="row small muted" href={siteUrl} target="_blank" rel="noopener" style="gap: 5px; width: fit-content">
              <Icon name="globe" size={13} />
              <span>{siteUrl.replace(/^https?:\/\//i, '')}</span>
              <Icon name="external" size={12} />
            </a>
          {/if}

          <div class="spread" style="margin-top: auto; padding-top: 8px; border-top: 1px solid var(--border)">
            <div class="row" style="gap: 4px">
              <button type="button" class="btn btn-primary btn-sm" onclick={() => openSite(site, 'dash')}>
                <Icon name="dashboard" size={13} />
                <span>Open</span>
              </button>
              <button type="button" class="btn btn-ghost btn-sm" onclick={() => openSite(site, 'pages')}>
                <Icon name="files" size={13} />
                <span>Files</span>
              </button>
              <button type="button" class="btn btn-ghost btn-sm" onclick={() => openSite(site, 'settings')}>
                <Icon name="settings" size={13} />
                <span>Settings</span>
              </button>
            </div>
            <button
              type="button"
              class="btn btn-ghost btn-sm"
              style="color: var(--danger)"
              title="Remove site"
              aria-label={`Remove ${site.repo}`}
              onclick={() => (confirmRemoveId = site.id)}
            >
              <Icon name="trash" size={13} />
            </button>
          </div>
        </div>
      {/each}
    </div>
  {/if}
</div>

{#if confirmRemoveId}
  {@const target = app.sites.find((s) => s.id === confirmRemoveId)}
  <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
  <div class="backdrop" onclick={() => (confirmRemoveId = null)}>
    <div class="modal" role="dialog" aria-modal="true" tabindex="-1" style="max-width: 420px" onclick={(e) => e.stopPropagation()}>
      <h2 style="margin-bottom: 8px">Remove site?</h2>
      <p class="muted small" style="margin: 0 0 16px">
        Remove <strong class="mono">{target?.repo}</strong> from your Driftwood site list? Your repository and local files on disk will not be deleted.
      </p>
      <div class="row" style="justify-content: flex-end">
        <button type="button" class="btn btn-sm" onclick={() => (confirmRemoveId = null)}>Cancel</button>
        <button type="button" class="btn btn-sm btn-danger" onclick={() => handleConfirmRemove(confirmRemoveId!)}>
          <Icon name="trash" size={13} />
          <span>Remove</span>
        </button>
      </div>
    </div>
  </div>
{/if}
