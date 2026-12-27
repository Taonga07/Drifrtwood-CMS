<script lang="ts">
  import Icon from './Icon.svelte'
  import { allPaths, app, go } from './store.svelte'

  let query = $state('')
  let inputEl = $state<HTMLInputElement | null>(null)

  let paths = $derived(allPaths())
  let matches = $derived.by(() => {
    const q = query.trim().toLowerCase()
    const list = q ? paths.filter((p) => p.toLowerCase().includes(q)) : paths
    return list.slice(0, 40)
  })

  $effect(() => {
    if (app.quickOpen) {
      query = ''
      setTimeout(() => inputEl?.focus(), 20)
    }
  })

  function open(path: string, raw = false) {
    app.quickOpen = false
    go(`${raw ? 'raw' : 'edit'}/${encodeURIComponent(path)}`)
  }
</script>

{#if app.quickOpen}
  <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
  <div class="backdrop" onclick={() => (app.quickOpen = false)}>
    <div class="modal" role="dialog" aria-modal="true" tabindex="-1" style="max-width: 540px" onclick={(e) => e.stopPropagation()}>
      <div class="row" style="flex-wrap: nowrap">
        <input
          bind:this={inputEl}
          class="input"
          placeholder="Jump to file or path..."
          bind:value={query}
          onkeydown={(e) => {
            if (e.key === 'Escape') app.quickOpen = false
            else if (e.key === 'Enter' && matches[0]) open(matches[0])
          }}
        />
        <button type="button" class="btn btn-ghost btn-sm" aria-label="Close search" onclick={() => (app.quickOpen = false)}>
          <Icon name="x" size={15} />
        </button>
      </div>
      <div class="stack" style="gap: 2px; margin-top: 10px; max-height: 360px; overflow-y: auto">
        {#each matches as path (path)}
          <div class="file-row" style="padding: 6px 8px">
            <button
              type="button"
              class="btn btn-ghost btn-sm mono"
              style="flex: 1; justify-content: flex-start; overflow: hidden; text-overflow: ellipsis"
              onclick={() => open(path)}
            >
              <Icon name="file" size={13} />
              <span style="overflow: hidden; text-overflow: ellipsis">{path}</span>
            </button>
            <button type="button" class="btn btn-ghost btn-sm" onclick={() => open(path, true)}>
              <Icon name="code" size={13} />
              <span>Raw</span>
            </button>
          </div>
        {/each}
        {#if !matches.length}
          <div class="muted small" style="padding: 12px; text-align: center">No matching files</div>
        {/if}
      </div>
    </div>
  </div>
{/if}
