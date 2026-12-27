<script lang="ts">
  import DataTree from './DataTree.svelte'
  import type { FieldSchema } from './types'

  let {
    field,
    value = $bindable(),
    disabled = false,
  }: {
    field: FieldSchema
    value?: any
    disabled?: boolean
  } = $props()

  let tagDraft = $state('')

  let err = $derived.by(() => {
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
</script>

<div>
  <label class="field-label" for={`fld-${field.key}`}>
    {field.label || field.key}{#if field.required}<span style="color: var(--danger)"> *</span>{/if}
  </label>

  {#if field.type === 'boolean'}
    <label class="row" style="gap: 6px; cursor: pointer; font-size: 13px">
      <input
        id={`fld-${field.key}`}
        type="checkbox"
        {disabled}
        checked={value === true || String(value) === 'true'}
        onchange={(e) => (value = (e.currentTarget as HTMLInputElement).checked)}
      />
      <span class="muted">{value === true || String(value) === 'true' ? 'Enabled' : 'Disabled'}</span>
    </label>
  {:else if field.type === 'select'}
    <select
      id={`fld-${field.key}`}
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
      id={`fld-${field.key}`}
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
      id={`fld-${field.key}`}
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
        id={`fld-${field.key}`}
        class="input mono"
        {disabled}
        placeholder="#1f6f78"
        value={value ?? ''}
        oninput={(e) => (value = (e.currentTarget as HTMLInputElement).value)}
      />
    </div>
  {:else if field.type === 'text'}
    <textarea
      id={`fld-${field.key}`}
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
              id={`fld-${field.key}`}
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
      id={`fld-${field.key}`}
      class="input"
      {disabled}
      placeholder={field.placeholder || ''}
      value={value ?? ''}
      oninput={(e) => (value = (e.currentTarget as HTMLInputElement).value)}
    />
  {/if}

  {#if err}
    <div class="field-err">{err}</div>
  {/if}
</div>
