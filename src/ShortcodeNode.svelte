<script lang="ts">
  import Field from './Field.svelte'
  import Icon from './Icon.svelte'
  import NavContainer from './NavContainer.svelte'
  import ShortcodeNodeView from './ShortcodeNode.svelte'
  import { clone } from './frontmatter'
  import { create, params, print, setParams } from './shortcodes'
  import { notify } from './store.svelte'
  import type { FieldSchema, ShortcodeNode, ShortcodeSchema } from './types'

  let {
    node,
    schemas = {},
    readOnly = false,
    onMutate,
    onRemove,
    onMove,
    onDuplicate,
    breadcrumb = [] as string[],
  }: {
    node: ShortcodeNode
    schemas: Record<string, ShortcodeSchema>
    readOnly?: boolean
    onMutate: () => void
    onRemove?: () => void
    onMove?: (dir: -1 | 1) => void
    onDuplicate?: () => void
    breadcrumb?: string[]
  } = $props()

  let newParam = $state('')
  let addChoice = $state('__text')
  let expanded = $state(true)
  let rawMode = $state(false)
  let activeKid = $state('')

  let currentParams = $derived(params(node))
  let schema = $derived(schemas[node.name])
  let fields = $derived<FieldSchema[]>([
    ...(schema?.params || []),
    ...Object.keys(currentParams)
      .filter((k) => !(schema?.params || []).some((f) => f.key === k))
      .map((key) => ({ key, label: key, type: 'string' as const })),
  ])
  let trail = $derived([...breadcrumb, node.name])

  let kidItems = $derived(
    node.kids
      .map((kid, i) => ({
        key: typeof kid === 'string' ? `t-${i}` : kid.id,
        label: typeof kid === 'string' ? 'Text' : params(kid).title || kid.name,
        idx: i,
        kid,
      }))
      .filter((x) => typeof x.kid !== 'string' || x.kid.trim() !== '' || node.kids.length === 1),
  )

  function updateParam(key: string, val: any) {
    const next = { ...params(node), [key]: val }
    setParams(node, next)
    onMutate()
  }

  function addParam() {
    const k = newParam.trim().replace(/[^\w-]/g, '')
    if (!k) return
    updateParam(k, '')
    newParam = ''
  }

  function addKid() {
    node.kids.push(
      '\n',
      addChoice === '__text' ? 'Content here' : create(addChoice, schemas[addChoice]),
      '\n',
    )
    onMutate()
  }

  function moveKid(i: number, dir: -1 | 1) {
    const j = i + dir
    if (j < 0 || j >= node.kids.length) return
    ;[node.kids[i], node.kids[j]] = [node.kids[j], node.kids[i]]
    onMutate()
  }

  async function copySource() {
    try {
      await navigator.clipboard.writeText(print(node))
      notify('Copied shortcode to clipboard', 'ok')
    } catch {
      notify('Clipboard unavailable in this browser frame.', 'warn')
    }
  }

  function cloneWithFreshIds(n: ShortcodeNode): ShortcodeNode {
    const copy = clone(n)
    const reId = (item: ShortcodeNode) => {
      item.id = `sc_${Math.random().toString(36).slice(2, 8)}`
      for (const k of item.kids) {
        if (k && typeof k === 'object') reId(k)
      }
    }
    reId(copy)
    return copy
  }
</script>

<div class="sc-card">
  <div class="spread" style="margin-bottom: {expanded ? 8 : 0}px">
    <div class="row" style="gap: 6px">
      <button type="button" class="btn btn-ghost btn-sm mono" style="padding: 2px 6px" onclick={() => (expanded = !expanded)}>
        {expanded ? '▾' : '▸'} {node.name}
      </button>
      {#if trail.length > 1}
        <span class="muted small mono">{trail.join(' / ')}</span>
      {/if}
    </div>
    <div class="row" style="gap: 2px">
      <button type="button" class="btn btn-ghost btn-sm" title="Copy shortcode" onclick={copySource}>
        <Icon name="copy" size={13} />
      </button>
      <button type="button" class="btn btn-ghost btn-sm" onclick={() => (rawMode = !rawMode)}>
        <Icon name={rawMode ? 'edit' : 'code'} size={13} />
        <span>{rawMode ? 'Form' : 'Raw'}</span>
      </button>
      {#if !readOnly}
        {#if onMove}
          <button type="button" class="btn btn-ghost btn-sm" title="Move up" onclick={() => onMove(-1)}>
            <Icon name="arrow-up" size={13} />
          </button>
          <button type="button" class="btn btn-ghost btn-sm" title="Move down" onclick={() => onMove(1)}>
            <Icon name="arrow-down" size={13} />
          </button>
        {/if}
        {#if onDuplicate}
          <button type="button" class="btn btn-ghost btn-sm" title="Duplicate" onclick={onDuplicate}>
            <Icon name="copy" size={13} />
          </button>
        {/if}
        {#if onRemove}
          <button type="button" class="btn btn-ghost btn-sm" title="Delete" style="color: var(--danger)" onclick={onRemove}>
            <Icon name="trash" size={13} />
          </button>
        {/if}
      {/if}
    </div>
  </div>

  {#if expanded}
    {#if rawMode}
      <textarea
        class="textarea textarea-mono"
        readonly={readOnly}
        value={print(node)}
        oninput={(e) => {
          const val = (e.currentTarget as HTMLTextAreaElement).value
          const m = val.match(/^\{\{[<%]\s*([\w./-]+)/)
          if (m) node.name = m[1]
          node.open = val
          node.kids = []
          node.close = ''
          onMutate()
        }}
      ></textarea>
    {:else}
      {#if fields.length}
        <div class="grid-form" style="margin-bottom: 10px">
          {#each fields as f (f.key)}
            <Field
              field={f}
              disabled={readOnly}
              bind:value={() => currentParams[f.key] ?? f.default ?? '', (v) => updateParam(f.key, v)}
            />
          {/each}
        </div>
      {/if}

      {#if !readOnly}
        <div class="row" style="margin-bottom: 10px">
          <input
            class="input input-sm mono"
            style="max-width: 160px"
            placeholder="Param name"
            bind:value={newParam}
            onkeydown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                addParam()
              }
            }}
          />
          <button type="button" class="btn btn-sm" disabled={!newParam.trim()} onclick={addParam}>+ Param</button>
        </div>
      {/if}

      {#if node.close}
        <div style="border-top: 1px solid var(--border); padding-top: 10px; margin-top: 6px">
          <div class="spread" style="margin-bottom: 8px">
            <span class="field-label" style="margin: 0">Inner content</span>
            {#if kidItems.length > 1}
              <div class="row" style="gap: 4px">
                {#each kidItems as item (item.key)}
                  <button
                    type="button"
                    class="crumb-btn small mono"
                    onclick={() => (activeKid = item.key)}
                  >
                    {item.label}
                  </button>
                {/each}
              </div>
            {/if}
          </div>

          <NavContainer mode={schema?.display || 'list'} items={kidItems} bind:activeKey={activeKid}>
            {#snippet renderItem(item)}
              {@const match = kidItems.find((k) => k.key === item.key)}
              {#if match}
                {#if typeof match.kid === 'string'}
                  <div class="row" style="align-items: flex-start; flex-wrap: nowrap">
                    <textarea
                      class="textarea"
                      readonly={readOnly}
                      value={match.kid}
                      oninput={(e) => {
                        node.kids[match.idx] = (e.currentTarget as HTMLTextAreaElement).value
                        onMutate()
                      }}
                    ></textarea>
                    {#if !readOnly}
                      <div class="row" style="flex-direction: column; gap: 2px">
                        <button type="button" class="btn btn-ghost btn-sm" onclick={() => moveKid(match.idx, -1)}>↑</button>
                        <button type="button" class="btn btn-ghost btn-sm" onclick={() => moveKid(match.idx, 1)}>↓</button>
                        <button
                          type="button"
                          class="btn btn-ghost btn-sm"
                          style="color: var(--danger)"
                          onclick={() => {
                            node.kids.splice(match.idx, 1)
                            onMutate()
                          }}
                        >
                          ×
                        </button>
                      </div>
                    {/if}
                  </div>
                {:else}
                  <ShortcodeNodeView
                    node={match.kid}
                    {schemas}
                    {readOnly}
                    breadcrumb={trail}
                    {onMutate}
                    onMove={(dir) => moveKid(match.idx, dir)}
                    onDuplicate={() => {
                      node.kids.splice(match.idx + 1, 0, '\n', cloneWithFreshIds(match.kid as ShortcodeNode))
                      onMutate()
                    }}
                    onRemove={() => {
                      node.kids.splice(match.idx, 1)
                      onMutate()
                    }}
                  />
                {/if}
              {/if}
            {/snippet}
          </NavContainer>

          {#if !readOnly}
            <div class="row" style="margin-top: 8px">
              <select class="select select-sm" style="max-width: 180px" bind:value={addChoice}>
                <option value="__text">Text block</option>
                {#each Object.keys(schemas) as name (name)}
                  <option value={name}>{name}</option>
                {/each}
              </select>
              <button type="button" class="btn btn-sm" onclick={addKid}>+ Add inside</button>
            </div>
          {/if}
        </div>
      {/if}
    {/if}
  {/if}
</div>
