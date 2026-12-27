<script lang="ts">
  import Icon from './Icon.svelte'
  import { clone, evaluateFilters, globMatch, liveUrlForPage, pageStatus } from './frontmatter'
  import {
    allPaths,
    app,
    createFile,
    createFolder,
    deletePaths,
    duplicateFile,
    getEffectiveSchema,
    getEffectiveSiteUrl,
    go,
    loadFrontmatterMeta,
    notify,
    renameOrMove,
    saveFilterAsCollection,
    starterForNewFile,
  } from './store.svelte'
  import type { CollectionSchema, FilterOp, FilterRule, FilterTarget } from './types'

  let {
    title = 'All files',
    collection = undefined,
  }: {
    title?: string
    collection?: CollectionSchema
  } = $props()

  let schema = $derived(getEffectiveSchema())
  let all = $derived(allPaths())

  let rules = $state<FilterRule[]>([])
  let logic = $state<'AND' | 'OR'>('AND')
  let quickQuery = $state('')
  let quickRegex = $state(false)
  let sortBy = $state<'name' | 'path' | 'date'>('path')
  let showFilters = $state(false)
  let collapsedFolders = $state<Record<string, boolean>>({})

  // Action modals
  let modal = $state<null | { type: 'newfile' | 'newfolder' | 'rename' | 'move' | 'savecol' | 'delete'; target?: string; count?: number }>(null)
  let inputName = $state('')
  let inputDest = $state('')
  let createWithIndex = $state(true)

  $effect(() => {
    // Load collection filter rules when switching collections
    if (collection?.filters?.length) {
      rules = clone(collection.filters)
      logic = collection.filterLogic || 'AND'
    } else {
      rules = []
      logic = 'AND'
    }
    loadFrontmatterMeta(all)
  })

  let filtered = $derived.by(() => {
    let list = all
    if (collection) {
      const prefix = collection.pathPrefix.replace(/\/+$/, '') + '/'
      list = list.filter((p) => p.startsWith(prefix))
      if (collection.exclude?.length) {
        list = list.filter((p) => !collection.exclude!.some((pat) => globMatch(p, pat)))
      }
    }
    if (quickQuery.trim()) {
      const q = quickQuery.trim()
      list = list.filter((p) => {
        const meta = app.metaCache[p] || {}
        const hay = `${p} ${meta.title || ''}`
        if (quickRegex) {
          try {
            return new RegExp(q, 'i').test(hay)
          } catch {
            return false
          }
        }
        return hay.toLowerCase().includes(q.toLowerCase())
      })
    }
    if (rules.length) {
      list = list.filter((p) =>
        evaluateFilters(
          p,
          app.metaCache[p] || {},
          p in app.bucket.drafts,
          app.bucket.staged.includes(p),
          rules,
          logic,
        ),
      )
    }
    return [...list].sort((a, b) => {
      if (sortBy === 'name') {
        return (a.split('/').pop() || a).localeCompare(b.split('/').pop() || b)
      }
      if (sortBy === 'date') {
        return String(app.metaCache[b]?.date || '').localeCompare(String(app.metaCache[a]?.date || ''))
      }
      return a.localeCompare(b)
    })
  })

  let grouped = $derived.by(() => {
    const map = new Map<string, string[]>()
    for (const p of filtered) {
      const idx = p.lastIndexOf('/')
      const folder = idx === -1 ? '(root)' : p.slice(0, idx)
      const list = map.get(folder) || []
      list.push(p)
      map.set(folder, list)
    }
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]))
  })

  let allFolders = $derived(
    [...new Set(all.map((p) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '')))].filter(Boolean).sort(),
  )

  function addRule() {
    rules.push({
      id: Math.random().toString(36).slice(2, 8),
      mode: 'include',
      target: 'path',
      op: 'contains',
      value: '',
    })
    showFilters = true
  }

  function removeRule(id: string) {
    rules = rules.filter((r) => r.id !== id)
  }

  async function submitModal() {
    if (!modal) return
    const type = modal.type
    const target = modal.target || ''
    if (type === 'delete' && target) {
      modal = null
      deletePaths([target])
      return
    }
    if (type !== 'move' && !inputName.trim()) {
      notify('Enter a name first.', 'warn')
      return
    }
    modal = null
    if (type === 'newfile') {
      const folder = inputDest || collection?.newFilePath || collection?.pathPrefix || schema.contentPath
      const { path, content } = starterForNewFile(folder, inputName.trim(), collection?.fields || [])
      createFile(path, content)
      go(`edit/${encodeURIComponent(path)}`)
    } else if (type === 'newfolder') {
      createFolder(inputName.trim(), createWithIndex)
    } else if (type === 'rename' && target) {
      const dir = target.includes('/') ? target.slice(0, target.lastIndexOf('/')) : ''
      const next = dir ? `${dir}/${inputName.trim()}` : inputName.trim()
      await renameOrMove(target, next)
    } else if (type === 'move' && target) {
      const base = target.split('/').pop() || target
      const next = inputDest ? `${inputDest.replace(/\/+$/, '')}/${base}` : base
      await renameOrMove(target, next)
    } else if (type === 'savecol') {
      await saveFilterAsCollection(inputName.trim(), rules, logic)
    }
  }
</script>

<svelte:window onkeydown={(e) => { if (e.key === 'Escape' && modal) modal = null }} />

<div class="container stack" style="gap: 10px">
  <div class="page-head" style="margin-bottom: 0">
    <div>
      <h1>{title}</h1>
      <p class="page-sub">{filtered.length} file{filtered.length === 1 ? '' : 's'}</p>
    </div>
    {#if !app.repo?.at}
      <div class="row">
        <button
          type="button"
          class="btn"
          onclick={() => {
            inputName = collection?.pathPrefix ? `${collection.pathPrefix}/new-folder` : `${schema.contentPath}/new-folder`
            createWithIndex = true
            modal = { type: 'newfolder' }
          }}
        >
          <Icon name="folder-plus" size={14} />
          <span>New folder</span>
        </button>
        <button
          type="button"
          class="btn btn-primary"
          onclick={() => {
            inputName = ''
            inputDest = collection?.newFilePath || collection?.pathPrefix || schema.contentPath
            modal = { type: 'newfile' }
          }}
        >
          <Icon name="file-plus" size={14} />
          <span>New {collection ? 'page' : 'file'}</span>
        </button>
      </div>
    {/if}
  </div>

  <!-- Search + Filter Bar -->
  <div class="card" style="padding: 9px 10px">
    <div class="row" style="justify-content: space-between">
      <div class="row" style="flex: 1; min-width: 220px; flex-wrap: nowrap">
        <input class="input input-sm" placeholder="Filter by path or title..." bind:value={quickQuery} />
        <label class="row small muted" style="white-space: nowrap; cursor: pointer">
          <input type="checkbox" bind:checked={quickRegex} /> Regex
        </label>
      </div>
      <div class="row">
        <select class="select select-sm" style="width: 110px" bind:value={sortBy}>
          <option value="path">Sort: Path</option>
          <option value="name">Sort: Name</option>
          <option value="date">Sort: Date</option>
        </select>
        <button type="button" class="btn btn-sm" onclick={() => (showFilters = !showFilters)}>
          <Icon name="filter" size={13} />
          <span>Filters{rules.length ? ` (${rules.length})` : ''}</span>
        </button>
        <button type="button" class="btn btn-sm" onclick={addRule}>
          <Icon name="plus" size={13} />
          <span>Rule</span>
        </button>
      </div>
    </div>

    {#if showFilters || rules.length}
      <div class="stack" style="gap: 8px; margin-top: 10px; padding-top: 10px; border-top: 1px solid var(--border)">
        <div class="spread">
          <div class="row small">
            <span class="muted">Match include rules:</span>
            <div class="segmented">
              <button type="button" class="seg-btn" class:active={logic === 'AND'} onclick={() => (logic = 'AND')}>AND</button>
              <button type="button" class="seg-btn" class:active={logic === 'OR'} onclick={() => (logic = 'OR')}>OR</button>
            </div>
          </div>
          {#if rules.length}
            <button
              type="button"
              class="btn btn-sm"
              onclick={() => {
                inputName = collection?.label || 'Saved view'
                modal = { type: 'savecol' }
              }}
            >
              Save as collection
            </button>
          {/if}
        </div>

        {#each rules as rule (rule.id)}
          <div class="row" style="gap: 6px">
            <select class="select select-sm" style="width: 96px" bind:value={rule.mode}>
              <option value="include">Include</option>
              <option value="exclude">Exclude</option>
            </select>
            <select class="select select-sm" style="width: 115px" bind:value={rule.target}>
              <option value="path">Path</option>
              <option value="title">Title</option>
              <option value="ext">Extension</option>
              <option value="status">Status</option>
              <option value="frontmatter">Frontmatter</option>
            </select>
            {#if rule.target === 'frontmatter'}
              <input class="input input-sm mono" style="width: 110px" placeholder="key" bind:value={rule.field} />
            {/if}
            <select class="select select-sm" style="width: 115px" bind:value={rule.op}>
              <option value="contains">contains</option>
              <option value="equals">equals</option>
              <option value="not_equals">not equals</option>
              <option value="regex">regex</option>
              <option value="exists">exists</option>
            </select>
            {#if rule.op !== 'exists'}
              <input class="input input-sm" style="flex: 1; min-width: 120px" placeholder="Value..." bind:value={rule.value} />
            {/if}
            <button type="button" class="btn btn-ghost btn-sm btn-icon" aria-label="Remove rule" style="color: var(--danger)" onclick={() => removeRule(rule.id)}>
              <Icon name="x" size={13} />
            </button>
          </div>
        {/each}
      </div>
    {/if}
  </div>

  <!-- Grouped File List -->
  {#if !grouped.length}
    <div class="card muted small" style="padding: 36px; text-align: center">
      No files match the current filter.
    </div>
  {:else}
    <div class="stack" style="gap: 10px">
      {#each grouped as [folder, items] (folder)}
        {@const collapsed = !!collapsedFolders[folder]}
        <div>
          <div class="folder-head" role="button" tabindex="0" onclick={() => (collapsedFolders[folder] = !collapsed)} onkeydown={(e) => e.key === 'Enter' && (collapsedFolders[folder] = !collapsed)}>
            <span class="mono">{collapsed ? '▸' : '▾'} {folder}</span>
            <span class="row" style="gap: 6px">
              <span class="count">{items.length}</span>
              {#if !app.repo?.at && folder !== '(root)'}
                <button
                  type="button"
                  class="btn btn-ghost btn-sm"
                  onclick={(e) => {
                    e.stopPropagation()
                    inputName = folder.split('/').pop() || folder
                    modal = { type: 'rename', target: folder }
                  }}
                >
                  Rename
                </button>
                <button
                  type="button"
                  class="btn btn-ghost btn-sm"
                  style="color: var(--danger)"
                  onclick={(e) => {
                    e.stopPropagation()
                    modal = { type: 'delete', target: folder, count: items.length }
                  }}
                >
                  <Icon name="trash" size={13} />
                  <span>Delete</span>
                </button>
              {/if}
            </span>
          </div>

          {#if !collapsed}
            <div class="card" style="padding: 0; margin-top: 4px; overflow: hidden">
              {#each items as path (path)}
                {@const name = path.split('/').pop() || path}
                {@const meta = app.metaCache[path] || {}}
                {@const isMd = path.endsWith('.md')}
                {@const status = isMd ? pageStatus(meta) : null}
                {@const liveUrl = liveUrlForPage(getEffectiveSiteUrl(app.repo?.site), schema.contentPath, path)}
                {@const draft = app.bucket.drafts[path]}
                <div class="file-row">
                  <div style="min-width: 0; flex: 1">
                    <div class="row" style="gap: 6px">
                      <a
                        href={`#edit/${encodeURIComponent(path)}`}
                        style="font-weight: 500; color: var(--text)"
                      >
                        {meta.title || name}
                      </a>
                      {#if status === 'draft'}
                        <span class="tag tag-warn">Draft</span>
                      {:else if status === 'scheduled'}
                        <span class="tag tag-accent">Scheduled</span>
                      {:else if status === 'published'}
                        <span class="tag tag-ok">Published</span>
                      {/if}
                      {#if draft}
                        <span class="tag">{draft.kind}</span>
                      {/if}
                    </div>
                    <div class="mono muted small">{path}</div>
                  </div>
                  <div class="row" style="gap: 2px; flex-shrink: 0; flex-wrap: nowrap">
                    {#if liveUrl}
                      <a class="btn btn-ghost btn-sm btn-icon" title="Open live page" aria-label={`Open live ${name}`} href={liveUrl} target="_blank" rel="noopener">
                        <Icon name="external" size={13} />
                      </a>
                    {/if}
                    <button type="button" class="btn btn-ghost btn-sm" title="Edit" onclick={() => go(`edit/${encodeURIComponent(path)}`)}>
                      <Icon name="edit" size={13} />
                      <span>Edit</span>
                    </button>
                    <button type="button" class="btn btn-ghost btn-sm btn-icon" title="Edit raw" aria-label={`Raw ${name}`} onclick={() => go(`raw/${encodeURIComponent(path)}`)}>
                      <Icon name="code" size={13} />
                    </button>
                    {#if !app.repo?.at}
                      <button
                        type="button"
                        class="btn btn-ghost btn-sm"
                        title="Rename"
                        onclick={() => {
                          inputName = name
                          modal = { type: 'rename', target: path }
                        }}
                      >
                        Rename
                      </button>
                      <button
                        type="button"
                        class="btn btn-ghost btn-sm btn-icon"
                        title="Move"
                        aria-label={`Move ${name}`}
                        onclick={() => {
                          inputDest = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : ''
                          modal = { type: 'move', target: path }
                        }}
                      >
                        <Icon name="move" size={13} />
                      </button>
                      <button type="button" class="btn btn-ghost btn-sm btn-icon" title="Duplicate" aria-label={`Duplicate ${name}`} onclick={() => duplicateFile(path)}>
                        <Icon name="copy" size={13} />
                      </button>
                      <button
                        type="button"
                        class="btn btn-ghost btn-sm btn-icon"
                        style="color: var(--danger)"
                        title="Delete"
                        aria-label={`Delete ${name}`}
                        onclick={() => {
                          modal = { type: 'delete', target: path }
                        }}
                      >
                        <Icon name="trash" size={13} />
                      </button>
                    {/if}
                  </div>
                </div>
              {/each}
            </div>
          {/if}
        </div>
      {/each}
    </div>
  {/if}
</div>

{#if modal}
  <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
  <div class="backdrop" onclick={() => (modal = null)}>
    <div class="modal" role="dialog" aria-modal="true" tabindex="-1" style="max-width: 440px" onclick={(e) => e.stopPropagation()}>
      <h2 style="margin-bottom: 12px">
        {#if modal.type === 'newfile'}New file
        {:else if modal.type === 'newfolder'}New folder
        {:else if modal.type === 'rename'}Rename
        {:else if modal.type === 'move'}Move file
        {:else if modal.type === 'delete'}Confirm delete
        {:else}Save filter as collection{/if}
      </h2>

      <form class="stack" onsubmit={(e) => { e.preventDefault(); submitModal() }}>
        {#if modal.type === 'newfile'}
          <div>
            <label class="field-label" for="nf-dir">Folder</label>
            <input id="nf-dir" class="input mono" bind:value={inputDest} list="dw-folders" />
          </div>
          <div>
            <label class="field-label" for="nf-name">File name</label>
            <input id="nf-name" class="input mono" bind:value={inputName} placeholder="my-post.md" />
          </div>
        {:else if modal.type === 'newfolder'}
          <div>
            <label class="field-label" for="nd-name">Folder path</label>
            <input id="nd-name" class="input mono" bind:value={inputName} placeholder="content/guides" />
          </div>
          <label class="row small" style="cursor: pointer">
            <input type="checkbox" bind:checked={createWithIndex} />
            <span>Create <code>_index.md</code> (unchecked uses <code>.gitkeep</code>)</span>
          </label>
        {:else if modal.type === 'rename'}
          <div>
            <label class="field-label" for="rn-name">New name</label>
            <input id="rn-name" class="input mono" bind:value={inputName} />
          </div>
        {:else if modal.type === 'move'}
          <div>
            <label class="field-label" for="mv-dir">Destination folder</label>
            <input id="mv-dir" class="input mono" bind:value={inputDest} list="dw-folders" placeholder="content/posts" />
          </div>
        {:else if modal.type === 'delete'}
          <p class="muted small" style="margin: 0">
            Stage deletion of <strong class="mono">{modal.target}</strong>{modal.count ? ` and its ${modal.count} file(s)` : ''}?
          </p>
        {:else if modal.type === 'savecol'}
          <div>
            <label class="field-label" for="sc-name">Collection label</label>
            <input id="sc-name" class="input" bind:value={inputName} placeholder="Drafts" />
          </div>
        {/if}

        <datalist id="dw-folders">
          {#each allFolders as f (f)}
            <option value={f}></option>
          {/each}
        </datalist>

        <div class="row" style="justify-content: flex-end; margin-top: 6px">
          <button type="button" class="btn" onclick={() => (modal = null)}>Cancel</button>
          <button type="submit" class={['btn', modal.type === 'delete' ? 'btn-danger' : 'btn-primary']}>
            {modal.type === 'delete' ? 'Delete' : 'Confirm'}
          </button>
        </div>
      </form>
    </div>
  </div>
{/if}
