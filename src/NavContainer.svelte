<script lang="ts">
  import type { Snippet } from 'svelte'
  import type { NavDisplayMode } from './types'

  export interface NavItem {
    key: string
    label: string
  }

  let {
    mode = 'list',
    items = [],
    activeKey = $bindable(''),
    renderItem,
  }: {
    mode?: NavDisplayMode
    items: NavItem[]
    activeKey?: string
    renderItem: Snippet<[NavItem, number]>
  } = $props()

  let currentKey = $derived(
    items.some((i) => i.key === activeKey) ? activeKey : (items[0]?.key ?? ''),
  )
  let currentIdx = $derived(Math.max(0, items.findIndex((i) => i.key === currentKey)))
  let openKeys = $state<Record<string, boolean>>({})
</script>

{#if !items.length}
  <div class="muted small">Empty</div>
{:else if mode === 'list'}
  <div class="stack">
    {#each items as item, i (item.key)}
      <div>{@render renderItem(item, i)}</div>
    {/each}
  </div>
{:else if mode === 'collapse'}
  <div class="stack" style="gap: 8px">
    {#each items as item, i (item.key)}
      {@const isOpen = openKeys[item.key] ?? i === 0}
      <div class="collapse-item">
        <button
          type="button"
          class="collapse-head"
          style="width: 100%; border: 0; text-align: left"
          onclick={() => (openKeys[item.key] = !isOpen)}
        >
          <span>{isOpen ? '▾' : '▸'} {item.label}</span>
        </button>
        {#if isOpen}
          <div class="collapse-body">{@render renderItem(item, i)}</div>
        {/if}
      </div>
    {/each}
  </div>
{:else if mode === 'tabs'}
  <div>
    <div class="tabs" role="tablist">
      {#each items as item (item.key)}
        <button
          type="button"
          role="tab"
          class="tab-btn"
          class:active={item.key === currentKey}
          onclick={() => (activeKey = item.key)}
        >
          {item.label}
        </button>
      {/each}
    </div>
    {@render renderItem(items[currentIdx], currentIdx)}
  </div>
{:else if mode === 'steps'}
  <div>
    <div class="steps-bar">
      {#each items as item, i (item.key)}
        <button
          type="button"
          class="step-btn"
          class:active={item.key === currentKey}
          onclick={() => (activeKey = item.key)}
        >
          <span class="mono">{i + 1}</span>
          <span>{item.label}</span>
        </button>
      {/each}
    </div>
    {@render renderItem(items[currentIdx], currentIdx)}
  </div>
{:else if mode === 'menu'}
  <div style="display: grid; grid-template-columns: minmax(120px, 160px) 1fr; gap: 12px">
    <div style="display: flex; flex-direction: column; gap: 2px; border-right: 1px solid var(--border); padding-right: 8px">
      {#each items as item (item.key)}
        <button
          type="button"
          class="nav-item"
          class:active={item.key === currentKey}
          onclick={() => (activeKey = item.key)}
        >
          {item.label}
        </button>
      {/each}
    </div>
    <div>{@render renderItem(items[currentIdx], currentIdx)}</div>
  </div>
{:else if mode === 'segmented'}
  <div>
    <div style="margin-bottom: 10px">
      <div class="segmented">
        {#each items as item (item.key)}
          <button
            type="button"
            class="seg-btn"
            class:active={item.key === currentKey}
            onclick={() => (activeKey = item.key)}
          >
            {item.label}
          </button>
        {/each}
      </div>
    </div>
    {@render renderItem(items[currentIdx], currentIdx)}
  </div>
{/if}
