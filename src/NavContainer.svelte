<script lang="ts">
  import type { Snippet } from 'svelte'
  import { Accordion, AccordionItem, Badge, Button, ButtonGroup, TabItem, Tabs } from 'flowbite-svelte'
  import Icon from './Icon.svelte'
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

  function goToSlide(idx: number) {
    if (!items.length) return
    const next = ((idx % items.length) + items.length) % items.length
    activeKey = items[next].key
  }

  function handleCarouselKey(e: KeyboardEvent) {
    const tag = (e.target as HTMLElement | null)?.tagName
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
    if (e.key === 'ArrowLeft') {
      e.preventDefault()
      goToSlide(currentIdx - 1)
    } else if (e.key === 'ArrowRight') {
      e.preventDefault()
      goToSlide(currentIdx + 1)
    }
  }
</script>

{#if !items.length}
  <div class="muted small">Empty</div>
{:else if mode === 'list'}
  <div class="flex flex-col gap-2.5">
    {#each items as item, i (item.key)}
      <div>{@render renderItem(item, i)}</div>
    {/each}
  </div>
{:else if mode === 'collapse'}
  <Accordion multiple class="divide-y divide-gray-200 rounded-lg border border-gray-200 bg-white dark:divide-gray-700 dark:border-gray-700 dark:bg-gray-800">
    {#each items as item, i (item.key)}
      <AccordionItem open={i === 0} headerClass="px-3 py-2 text-xs font-semibold" contentClass="p-3">
        {#snippet header()}<span>{item.label}</span>{/snippet}
        {@render renderItem(item, i)}
      </AccordionItem>
    {/each}
  </Accordion>
{:else if mode === 'tabs'}
  <Tabs tabStyle="underline" contentClass="pt-3" ulClass="flex flex-wrap -mb-px border-b border-gray-200 dark:border-gray-700">
    {#each items as item, i (item.key)}
      <TabItem open={item.key === currentKey} title={item.label} onclick={() => (activeKey = item.key)}>
        {@render renderItem(item, i)}
      </TabItem>
    {/each}
  </Tabs>
{:else if mode === 'steps'}
  <div>
    <div class="steps-bar">
      {#each items as item, i (item.key)}
        <Button
          size="xs"
          color={item.key === currentKey ? 'primary' : 'alternative'}
          onclick={() => (activeKey = item.key)}
        >
          <span class="mono mr-1">{i + 1}</span>
          <span>{item.label}</span>
        </Button>
      {/each}
    </div>
    {@render renderItem(items[currentIdx], currentIdx)}
  </div>
{:else if mode === 'menu'}
  <div class="grid gap-3" style="grid-template-columns: minmax(120px, 160px) 1fr">
    <div class="flex flex-col gap-0.5 border-r border-gray-200 pr-2 dark:border-gray-700">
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
    <div class="mb-2.5">
      <ButtonGroup>
        {#each items as item (item.key)}
          <Button
            size="xs"
            color={item.key === currentKey ? 'primary' : 'alternative'}
            onclick={() => (activeKey = item.key)}
          >
            {item.label}
          </Button>
        {/each}
      </ButtonGroup>
    </div>
    {@render renderItem(items[currentIdx], currentIdx)}
  </div>
{:else if mode === 'carousel'}
  <div
    class="carousel"
    role="region"
    aria-roledescription="carousel"
    aria-label="Slides"
    onkeydown={handleCarouselKey}
  >
    <div class="carousel-head">
      <Button
        size="xs"
        color="alternative"
        class="!p-1.5"
        aria-label="Previous slide"
        disabled={items.length <= 1}
        onclick={() => goToSlide(currentIdx - 1)}
      >
        <Icon name="chevron-left" size={14} />
      </Button>
      <div class="carousel-meta">
        <span class="carousel-title">{items[currentIdx].label}</span>
        <Badge color="gray" class="tabular mono">{currentIdx + 1} / {items.length}</Badge>
      </div>
      <Button
        size="xs"
        color="alternative"
        class="!p-1.5"
        aria-label="Next slide"
        disabled={items.length <= 1}
        onclick={() => goToSlide(currentIdx + 1)}
      >
        <Icon name="chevron-right" size={14} />
      </Button>
    </div>
    <div class="carousel-body" role="group" aria-roledescription="slide" aria-label={`Slide ${currentIdx + 1} of ${items.length}`}>
      {@render renderItem(items[currentIdx], currentIdx)}
    </div>
    {#if items.length > 1}
      <div class="carousel-dots" role="tablist" aria-label="Choose slide">
        {#each items as item, i (item.key)}
          <button
            type="button"
            role="tab"
            class="carousel-dot"
            class:active={i === currentIdx}
            aria-selected={i === currentIdx}
            aria-label={`Slide ${i + 1}: ${item.label}`}
            title={item.label}
            onclick={() => (activeKey = item.key)}
          ></button>
        {/each}
      </div>
    {/if}
  </div>
{/if}
