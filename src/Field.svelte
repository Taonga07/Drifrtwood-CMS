<script lang="ts">
  import DataTree from './DataTree.svelte'
  import Field from './Field.svelte'
  import Icon from './Icon.svelte'
  import NavContainer from './NavContainer.svelte'
  import { clone } from './frontmatter'
  import type { FieldSchema, NavDisplayMode } from './types'

  let {
    field,
    value = $bindable(),
    disabled = false,
    idPrefix = '',
  }: {
    field: FieldSchema
    value?: any
    disabled?: boolean
    idPrefix?: string
  } = $props()

  let tagDraft = $state('')
  let scalarOpen = $state(true)
  let nestedActive = $state('')

  let inputId = $derived(`fld-${idPrefix}${field.key}`)
  let displayMode = $derived<NavDisplayMode>(field.display || 'list')
  let isObject = $derived(field.type === 'object')
  let isStructuredList = $derived(field.type === 'list' && !!field.fields?.length)

  let err = $derived.by(() => {
    if (isObject || isStructuredList) return ''
    const str = value == null ? '' : Array.isArray(value) ? value.join(',') : String(value)
    if (field.required && !str.trim()) return 'Required'
    if (field.pattern && str) {
      try {
        if (!new RegExp(field.pattern).test(str)) return `Must match /${field.pattern}/`
      } catch {
        return 'Invalid pattern in schema'
      }
    }
    return ''
  })

  let listArr = $derived(
    Array.isArray(value)
      ? value
      : typeof value === 'string' && value
        ? value.split(',').map((s) => s.trim()).filter(Boolean)
        : [],
  )
  let listHasObjects = $derived(listArr.some((v) => v !== null && typeof v === 'object'))

  let objVal = $derived(
    value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, any>) : {},
  )
  let extraObjKeys = $derived(
    isObject && field.fields?.length
      ? Object.keys(objVal).filter((k) => !field.fields!.some((sf) => sf.key === k))
      : [],
  )

  let childNavItems = $derived(
    (field.fields || [])
      .filter((sf) => sf.key)
      .map((sf) => ({
        key: sf.key,
        label: sf.label || sf.key,
        schema: sf,
      })),
  )

  let listNavItems = $derived(
    listArr.map((item, idx) => {
      const hint =
        item && typeof item === 'object'
          ? item.title || item.label || item.name || item.key || ''
          : String(item ?? '')
      return {
        key: `item-${idx}`,
        label: hint ? `#${idx + 1} ${hint}` : `Item ${idx + 1}`,
        idx,
      }
    }),
  )

  function defaultForField(sf: FieldSchema): any {
    if (sf.default !== undefined) return clone(sf.default)
    if (sf.type === 'boolean') return false
    if (sf.type === 'number') return 0
    if (sf.type === 'list') return []
    if (sf.type === 'object') return {}
    return ''
  }

  function addTag() {
    const clean = tagDraft.trim()
    if (!clean) return
    const next = [...new Set([...listArr.map(String), clean])]
    value = next
    tagDraft = ''
  }

  function removeTag(idx: number) {
    value = listArr.filter((_, i) => i !== idx)
  }

  function addStructuredItem() {
    const item: Record<string, any> = {}
    for (const sf of field.fields || []) {
      if (sf.key) item[sf.key] = defaultForField(sf)
    }
    const next = [...listArr, item]
    value = next
    nestedActive = `item-${next.length - 1}`
  }

  function moveStructuredItem(idx: number, dir: -1 | 1) {
    const j = idx + dir
    if (j < 0 || j >= listArr.length) return
    const next = [...listArr]
    ;[next[idx], next[j]] = [next[j], next[idx]]
    value = next
    nestedActive = `item-${j}`
  }

  function updateObjField(key: string, nextVal: any) {
    value = { ...objVal, [key]: nextVal }
  }

  function updateListItemField(idx: number, key: string, nextVal: any) {
    const next = [...listArr]
    const cur = next[idx] && typeof next[idx] === 'object' ? next[idx] : {}
    next[idx] = { ...cur, [key]: nextVal }
    value = next
  }

  let isSpan = $derived(isObject || isStructuredList || listHasObjects || field.type === 'text')
</script>

{#snippet scalarControl()}
  {#if field.type === 'boolean'}
    <label class="row" style="gap: 6px; cursor: pointer; font-size: 13px">
      <input
        id={inputId}
        type="checkbox"
        {disabled}
        checked={value === true || String(value) === 'true'}
        onchange={(e) => (value = (e.currentTarget as HTMLInputElement).checked)}
      />
      <span class="muted">{value === true || String(value) === 'true' ? 'Enabled' : 'Disabled'}</span>
    </label>
  {:else if field.type === 'select'}
    <select
      id={inputId}
      class="select"
      {disabled}
      value={value ?? ''}
      onchange={(e) => (value = (e.currentTarget as HTMLSelectElement).value)}
    >
      <option value="">{field.placeholder || 'Select...'}</option>
      {#each field.choices || [] as choice (choice)}
        <option value={choice}>{choice}</option>
      {/each}
    </select>
  {:else if field.type === 'number'}
    <input
      id={inputId}
      type="number"
      class="input"
      {disabled}
      placeholder={field.placeholder || ''}
      value={value === '' || value == null ? '' : Number(value)}
      oninput={(e) => {
        const raw = (e.currentTarget as HTMLInputElement).value
        value = raw === '' ? '' : Number(raw)
      }}
    />
  {:else if field.type === 'date'}
    <input
      id={inputId}
      type="date"
      class="input"
      {disabled}
      value={typeof value === 'string' ? value.slice(0, 10) : ''}
      oninput={(e) => (value = (e.currentTarget as HTMLInputElement).value)}
    />
  {:else if field.type === 'color'}
    <div class="row" style="flex-wrap: nowrap">
      <input
        type="color"
        {disabled}
        style="width: 34px; height: 30px; padding: 1px; border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface)"
        value={/^#[0-9a-fA-F]{6}$/.test(String(value || '')) ? String(value) : '#1f6f78'}
        oninput={(e) => (value = (e.currentTarget as HTMLInputElement).value)}
      />
      <input
        id={inputId}
        class="input mono"
        {disabled}
        placeholder="#1f6f78"
        value={value ?? ''}
        oninput={(e) => (value = (e.currentTarget as HTMLInputElement).value)}
      />
    </div>
  {:else if field.type === 'text'}
    <textarea
      id={inputId}
      class="textarea"
      {disabled}
      placeholder={field.placeholder || ''}
      value={value ?? ''}
      oninput={(e) => (value = (e.currentTarget as HTMLTextAreaElement).value)}
    ></textarea>
  {:else if field.type === 'list'}
    {#if listHasObjects}
      <DataTree
        value={listArr}
        readOnly={disabled}
        compact
        displayMode={displayMode}
        schemaFields={field.fields}
        onchange={(next) => (value = next)}
      />
    {:else}
      <div class="stack" style="gap: 6px">
        {#if listArr.length}
          <div class="row" style="gap: 4px">
            {#each listArr as item, i (`${i}-${item}`)}
              <span class="tag">
                {String(item)}
                {#if !disabled}
                  <button
                    type="button"
                    style="border: 0; background: transparent; padding: 0 0 0 4px; cursor: pointer; color: inherit"
                    onclick={() => removeTag(i)}
                  >
                    ×
                  </button>
                {/if}
              </span>
            {/each}
          </div>
        {/if}
        {#if !disabled}
          <div class="row" style="flex-wrap: nowrap">
            <input
              id={inputId}
              class="input input-sm"
              placeholder={field.placeholder || 'Add item & press Enter'}
              bind:value={tagDraft}
              onkeydown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  addTag()
                }
              }}
            />
            <button type="button" class="btn btn-sm" onclick={addTag}>Add</button>
          </div>
        {/if}
      </div>
    {/if}
  {:else}
    <input
      id={inputId}
      class="input"
      {disabled}
      placeholder={field.placeholder || ''}
      value={value ?? ''}
      oninput={(e) => (value = (e.currentTarget as HTMLInputElement).value)}
    />
  {/if}
{/snippet}

<div class:field-span={isSpan}>
  {#if isObject}
    <div class="nested-field-box">
      <div class="spread" style="margin-bottom: 8px">
        <span class="field-label" style="margin: 0">
          {field.label || field.key}{#if field.required}<span style="color: var(--danger)"> *</span>{/if}
        </span>
        <span class="small muted mono">{displayMode}</span>
      </div>

      {#if childNavItems.length}
        <NavContainer mode={displayMode} items={childNavItems} bind:activeKey={nestedActive}>
          {#snippet renderItem(item)}
            {@const child = childNavItems.find((c) => c.key === item.key)?.schema}
            {#if child}
              <Field
                field={child}
                {disabled}
                idPrefix={`${idPrefix}${field.key}.`}
                bind:value={() => objVal[child.key], (v) => updateObjField(child.key, v)}
              />
            {/if}
          {/snippet}
        </NavContainer>
        {#if extraObjKeys.length}
          <div style="margin-top: 8px; padding-top: 8px; border-top: 1px solid var(--border)">
            <div class="small muted" style="margin-bottom: 6px">Additional keys</div>
            <DataTree
              value={Object.fromEntries(extraObjKeys.map((k) => [k, objVal[k]]))}
              readOnly={disabled}
              compact
              displayMode="list"
              onchange={(nextExtra) => {
                const base: Record<string, any> = {}
                for (const sf of field.fields || []) {
                  if (sf.key && sf.key in objVal) base[sf.key] = objVal[sf.key]
                }
                value = { ...base, ...(nextExtra || {}) }
              }}
            />
          </div>
        {/if}
      {:else}
        <DataTree
          value={objVal}
          readOnly={disabled}
          compact
          {displayMode}
          onchange={(next) => (value = next)}
        />
      {/if}
    </div>

  {:else if isStructuredList}
    <div class="nested-field-box">
      <div class="spread" style="margin-bottom: 8px">
        <span class="field-label" style="margin: 0">
          {field.label || field.key} ({listArr.length}){#if field.required}<span style="color: var(--danger)"> *</span>{/if}
        </span>
        <div class="row" style="gap: 6px">
          <span class="small muted mono">{displayMode}</span>
          {#if !disabled}
            <button type="button" class="btn btn-sm" onclick={addStructuredItem}>
              <Icon name="plus" size={12} />
              <span>Add item</span>
            </button>
          {/if}
        </div>
      </div>

      {#if listArr.length}
        <NavContainer mode={displayMode} items={listNavItems} bind:activeKey={nestedActive}>
          {#snippet renderItem(item, i)}
            {@const entry = listArr[i]}
            {@const itemObj = entry && typeof entry === 'object' ? entry : {}}
            <div class="nested-item-card">
              <div class="spread" style="margin-bottom: 8px">
                <span class="small mono muted">#{i + 1}</span>
                {#if !disabled}
                  <div class="row" style="gap: 2px; flex-wrap: nowrap">
                    <button
                      type="button"
                      class="btn btn-ghost btn-sm btn-icon"
                      title="Move up"
                      aria-label="Move item up"
                      disabled={i === 0}
                      onclick={() => moveStructuredItem(i, -1)}
                    >
                      <Icon name="arrow-up" size={12} />
                    </button>
                    <button
                      type="button"
                      class="btn btn-ghost btn-sm btn-icon"
                      title="Move down"
                      aria-label="Move item down"
                      disabled={i === listArr.length - 1}
                      onclick={() => moveStructuredItem(i, 1)}
                    >
                      <Icon name="arrow-down" size={12} />
                    </button>
                    <button
                      type="button"
                      class="btn btn-ghost btn-sm btn-icon"
                      title="Remove item"
                      aria-label="Remove item"
                      style="color: var(--danger)"
                      onclick={() => removeTag(i)}
                    >
                      <Icon name="trash" size={12} />
                    </button>
                  </div>
                {/if}
              </div>
              <div class="grid-form">
                {#each field.fields!.filter((sf) => sf.key) as sf (sf.key)}
                  <Field
                    field={sf}
                    {disabled}
                    idPrefix={`${idPrefix}${field.key}.${i}.`}
                    bind:value={() => itemObj[sf.key], (v) => updateListItemField(i, sf.key, v)}
                  />
                {/each}
              </div>
            </div>
          {/snippet}
        </NavContainer>
      {:else}
        <div class="small muted">No items yet.</div>
      {/if}
    </div>

  {:else if displayMode === 'collapse'}
    <div class="collapse-item">
      <button
        type="button"
        class="collapse-head"
        style="width: 100%; border: 0; text-align: left"
        onclick={() => (scalarOpen = !scalarOpen)}
      >
        <span class="small" style="font-weight: 500">
          {scalarOpen ? '▾' : '▸'} {field.label || field.key}{#if field.required}<span style="color: var(--danger)"> *</span>{/if}
        </span>
      </button>
      {#if scalarOpen}
        <div class="collapse-body">
          {@render scalarControl()}
          {#if err}<div class="field-err">{err}</div>{/if}
        </div>
      {/if}
    </div>

  {:else}
    <label class="field-label" for={inputId}>
      {field.label || field.key}{#if field.required}<span style="color: var(--danger)"> *</span>{/if}
    </label>
    {@render scalarControl()}
    {#if err}
      <div class="field-err">{err}</div>
    {/if}
  {/if}
</div>
