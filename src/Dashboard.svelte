<script lang="ts">
  import Icon from './Icon.svelte'
  import Widget from './Widget.svelte'
  import { diffLines } from './frontmatter'
  import {
    allPaths,
    app,
    commitStaged,
    getAdapter,
    getConflicts,
    getEffectiveSchema,
    go,
    initializeLocalGit,
    revertPaths,
    setStaged,
    toggleStage,
  } from './store.svelte'

  let message = $state('')
  let committing = $state(false)
  let diffPath = $state<string | null>(null)
  let diffRows = $state<{ type: 'same' | 'add' | 'del'; text: string }[]>([])

  let schema = $derived(getEffectiveSchema())
  let paths = $derived(allPaths())
  let draftKeys = $derived(Object.keys(app.bucket.drafts).sort())
  let stagedSet = $derived(new Set(app.bucket.staged))
  let conflicts = $derived(new Set(getConflicts()))

  function countForCollection(id?: string): number {
    if (!id) return draftKeys.length
    const col = schema.collections.find((c) => c.id === id)
    if (!col) return 0
    return paths.filter((p) => p.startsWith(col.pathPrefix + '/') && /\.(md|ya?ml|toml|json)$/.test(p)).length
  }

  let visibleWidgets = $derived(
    (schema.widgets || []).filter(
      (w) => !w.collectionId || schema.collections.some((c) => c.id === w.collectionId),
    ),
  )

  async function openDiff(path: string) {
    const entry = app.bucket.drafts[path]
    if (!entry) return
    let before = ''
    if (app.repo?.files[path]) {
      try {
        before = (await getAdapter()?.readFile(path, app.repo.files[path])) || ''
      } catch {}
    }
    const after = entry.kind === 'delete' ? '' : entry.base64 ? '[binary asset]' : (entry.content ?? '')
    diffRows = diffLines(before, after)
    diffPath = path
  }

  async function handleCommit() {
    committing = true
    const ok = await commitStaged(message || `Update ${app.bucket.staged.length} file(s)`)
    if (ok) message = ''
    committing = false
  }
</script>

<svelte:window onkeydown={(e) => { if (e.key === 'Escape' && diffPath) diffPath = null }} />

<div class="container stack" style="gap: 12px">
  <div class="page-head" style="margin-bottom: 0">
    <div>
      <h1>{schema.siteName || app.repo?.site.repo || 'Dashboard'}</h1>
      <p class="page-sub">
        {#if app.repo?.site.mode === 'local'}
          Local folder · {app.repo.hasGit ? `Git branch ${app.repo.branch}` : 'No .git repository detected'}
        {:else if app.repo}
          GitHub · <span class="mono">{app.repo.at?.slice(0, 7) || app.repo.branch}</span>
        {/if}
      </p>
    </div>
    <div class="row">
      <button type="button" class="btn" onclick={() => go('sites')}>
        <Icon name="sites" size={14} />
        <span>All sites</span>
      </button>
      {#if app.repo?.site.mode === 'local' && !app.repo.hasGit && !app.repo.readonly}
        <button type="button" class="btn btn-primary" onclick={() => initializeLocalGit(true)}>
          <Icon name="branch" size={14} />
          <span>Initialize Git repo</span>
        </button>
      {/if}
    </div>
  </div>

  {#if visibleWidgets.length}
    <div class="grid-auto">
      {#each visibleWidgets as w, idx (`${w.collectionId || 'pending'}-${idx}`)}
        <Widget
          label={w.title}
          value={countForCollection(w.collectionId)}
          icon={w.collectionId ? 'folder' : 'diff'}
          hint={w.collectionId ? 'Browse files' : 'View pending changes'}
          onclick={() => {
            if (w.collectionId) go(`col/${encodeURIComponent(w.collectionId)}`)
            else document.getElementById('pending-changes')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
          }}
        />
      {/each}
    </div>
  {/if}

  <div id="pending-changes" class="card pending-panel">
    <div class="spread" style="margin-bottom: 12px">
      <div class="row">
        <h2>Pending changes</h2>
        {#if draftKeys.length}
          <span class="count count-accent">{app.bucket.staged.length} staged / {draftKeys.length}</span>
        {/if}
        {#if conflicts.size}
          <span class="tag tag-warn">{conflicts.size} conflict{conflicts.size === 1 ? '' : 's'}</span>
        {/if}
      </div>

      {#if draftKeys.length}
        <div class="row">
          <button
            type="button"
            class="btn btn-sm"
            onclick={() => setStaged(app.bucket.staged.length === draftKeys.length ? [] : [...draftKeys])}
          >
            <Icon name="check" size={13} />
            <span>{app.bucket.staged.length === draftKeys.length ? 'Unstage all' : 'Stage all'}</span>
          </button>
          {#if app.bucket.staged.length}
            <button type="button" class="btn btn-sm btn-danger" onclick={() => revertPaths([...app.bucket.staged])}>
              <Icon name="revert" size={13} />
              <span>Revert staged</span>
            </button>
          {/if}
          <button type="button" class="btn btn-sm btn-danger" onclick={() => revertPaths([...draftKeys])}>
            <Icon name="revert" size={13} />
            <span>Revert all</span>
          </button>
        </div>
      {/if}
    </div>

    {#if !draftKeys.length}
      <div class="muted small" style="padding: 18px 0">
        No uncommitted changes. Open any collection or file to start editing.
      </div>
    {:else}
      <div class="table-wrap">
        <table class="dw-table">
          <thead>
            <tr>
              <th style="width: 34px">Stage</th>
              <th>File</th>
              <th>Change</th>
              <th style="text-align: right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {#each draftKeys as p (p)}
              {@const entry = app.bucket.drafts[p]}
              {@const isConflict = conflicts.has(p)}
              <tr class:conflict={isConflict}>
                <td>
                  <input
                    type="checkbox"
                    checked={stagedSet.has(p)}
                    onchange={() => toggleStage(p)}
                  />
                </td>
                <td>
                  <div class="mono" style="font-size: 12.5px">{p}</div>
                  {#if entry.kind === 'move' && entry.fromPath}
                    <div class="muted small mono">from {entry.fromPath}</div>
                  {/if}
                  {#if isConflict}
                    <div class="small" style="color: var(--warn)">Upstream file changed since edit started</div>
                  {/if}
                </td>
                <td>
                  <span
                    class="tag"
                    class:tag-ok={entry.kind === 'create'}
                    class:tag-danger={entry.kind === 'delete'}
                    class:tag-accent={entry.kind === 'move'}
                  >
                    {entry.kind}
                  </span>
                </td>
                <td style="text-align: right; white-space: nowrap">
                  <button type="button" class="btn btn-ghost btn-sm" title="View diff" onclick={() => openDiff(p)}>
                    <Icon name="diff" size={13} />
                    <span>Diff</span>
                  </button>
                  {#if entry.kind !== 'delete' && !entry.base64}
                    <button type="button" class="btn btn-ghost btn-sm" title="Edit raw" onclick={() => go(`raw/${encodeURIComponent(p)}`)}>
                      <Icon name="code" size={13} />
                      <span>Raw</span>
                    </button>
                  {/if}
                  <button type="button" class="btn btn-ghost btn-sm btn-icon" title="Revert change" aria-label={`Revert ${p}`} style="color: var(--danger)" onclick={() => revertPaths([p])}>
                    <Icon name="revert" size={13} />
                  </button>
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>

      <div class="row" style="margin-top: 10px; flex-wrap: nowrap">
        <input
          class="input input-sm"
          placeholder="Commit message..."
          bind:value={message}
          onkeydown={(e) => {
            if (e.key === 'Enter' && app.bucket.staged.length) handleCommit()
          }}
        />
        <button
          type="button"
          class="btn btn-primary btn-sm"
          disabled={!app.bucket.staged.length || committing}
          onclick={handleCommit}
        >
          <Icon name={app.repo?.site.mode === 'local' && app.repo.readonly ? 'upload' : 'commit'} size={13} />
          {#if committing}
            Saving...
          {:else if app.repo?.site.mode === 'local'}
            {app.repo.readonly ? `Download (${app.bucket.staged.length})` : app.repo.hasGit ? `Commit (${app.bucket.staged.length})` : `Save (${app.bucket.staged.length})`}
          {:else}
            Commit ({app.bucket.staged.length})
          {/if}
        </button>
      </div>
    {/if}
  </div>
</div>

{#if diffPath}
  <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
  <div class="backdrop" onclick={() => (diffPath = null)}>
    <div class="modal modal-lg" role="dialog" aria-modal="true" tabindex="-1" onclick={(e) => e.stopPropagation()}>
      <div class="spread" style="margin-bottom: 12px">
        <strong class="mono">{diffPath}</strong>
        <button type="button" class="btn btn-sm" onclick={() => (diffPath = null)}>
          <Icon name="x" size={13} />
          <span>Close</span>
        </button>
      </div>
      <div class="diff-box" style="max-height: 60vh; overflow-y: auto">
        {#each diffRows as row, i (i)}
          <div class="diff-line" class:diff-add={row.type === 'add'} class:diff-del={row.type === 'del'}>
            {row.type === 'add' ? '+ ' : row.type === 'del' ? '- ' : '  '}{row.text}
          </div>
        {/each}
      </div>
    </div>
  </div>
{/if}
