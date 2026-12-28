<script lang="ts">
  import { Button, Input, Modal } from 'flowbite-svelte'
  import Icon from './Icon.svelte'
  import { allPaths, app, go } from './store.svelte'

  let query = $state('')
  let paths = $derived(allPaths())
  let matches = $derived.by(() => {
    const q = query.trim().toLowerCase()
    const list = q ? paths.filter((p) => p.toLowerCase().includes(q)) : paths
    return list.slice(0, 40)
  })

  $effect(() => {
    if (app.quickOpen) query = ''
  })

  function open(path: string, raw = false) {
    app.quickOpen = false
    go(`${raw ? 'raw' : 'edit'}/${encodeURIComponent(path)}`)
  }
</script>

<Modal bind:open={app.quickOpen} size="md" outsideclose dismissable={false} class="p-4">
  <div class="flex items-center gap-2">
    <Input
      autofocus
      placeholder="Jump to file or path..."
      bind:value={query}
      class="flex-1"
      onkeydown={(e) => {
        if (e.key === 'Enter' && matches[0]) open(matches[0])
      }}
    />
    <Button size="xs" color="alternative" class="!p-2" aria-label="Close search" onclick={() => (app.quickOpen = false)}>
      <Icon name="x" size={14} />
    </Button>
  </div>
  <div class="mt-2.5 flex max-h-96 flex-col gap-0.5 overflow-y-auto">
    {#each matches as path (path)}
      <div class="file-row" style="padding: 5px 8px">
        <button
          type="button"
          class="btn btn-ghost btn-sm mono"
          style="flex: 1; justify-content: flex-start; overflow: hidden; text-overflow: ellipsis"
          onclick={() => open(path)}
        >
          <Icon name="file" size={13} />
          <span class="truncate">{path}</span>
        </button>
        <Button size="xs" color="alternative" onclick={() => open(path, true)}>
          <Icon name="code" size={12} class="mr-1" />
          <span>Raw</span>
        </Button>
      </div>
    {/each}
    {#if !matches.length}
      <div class="muted small p-3 text-center">No matching files</div>
    {/if}
  </div>
</Modal>
