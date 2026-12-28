<script lang="ts">
  import Field from './Field.svelte'
  import Icon from './Icon.svelte'
  import NavContainer from './NavContainer.svelte'
  import { clone } from './frontmatter'
  import { NAV_MODE_LABELS, type FieldSchema, type NavDisplayMode } from './types'

  let {
    title = '',
    description = '',
    display = 'list' as NavDisplayMode,
    fields = [] as FieldSchema[],
    kind = 'data' as 'data' | 'template' | 'shortcode',
    selfClosing = true,
  }: {
    title?: string
    description?: string
    display?: NavDisplayMode
    fields?: FieldSchema[]
    kind?: 'data' | 'template' | 'shortcode'
    selfClosing?: boolean
  } = $props()

  let sample = $state<Record<string, any>>({})
  let activeKey = $state('')
  let activeKid = $state('')
  let showJson = $state(false)

  let validFields = $derived((fields || []).filter((f) => f.key && f.key.trim().length > 0))
  let missingKeyCount = $derived((fields || []).length - validFields.length)
  let navItems = $derived(
    validFields.map((f) => ({
      key: f.key,
      label: f.label || f.key,
      schema: f,
    })),
  )

  const sampleKids = [
    { key: 'kid-1', label: 'Intro block', body: 'First sample inner block. Switch display mode to test how nested items navigate.' },
    { key: 'kid-2', label: 'Details block', body: 'Second sample inner block. Useful for testing Tabs, Steps, Collapse, or Carousel / Slides.' },
    { key: 'kid-3', label: 'Callout block', body: 'Third sample inner block to show multi-item navigation controls.' },
  ]

  function buildSampleValue(f: FieldSchema, idx = 0): any {
    if (f.default !== undefined && f.default !== '') return clone(f.default)
    const label = f.label || f.key || 'value'
    if (f.type === 'boolean') return idx % 2 === 0
    if (f.type === 'number') return idx === 0 ? 42 : 12
    if (f.type === 'date') return '2026-12-28'
    if (f.type === 'color') return idx === 0 ? '#1b6b74' : '#e0a648'
    if (f.type === 'select') {
      const choices = f.choices || []
      return choices.length ? choices[idx % choices.length] : ''
    }
    if (f.type === 'list') {
      if (f.fields?.length) {
        return [0, 1].map((n) => {
          const item: Record<string, any> = {}
          for (const sf of f.fields!) {
            if (sf.key && sf.key.trim()) item[sf.key] = buildSampleValue(sf, n)
          }
          return item
        })
      }
      return ['featured', 'guide']
    }
    if (f.type === 'object') {
      const obj: Record<string, any> = {}
      for (const sf of f.fields || []) {
        if (sf.key && sf.key.trim()) obj[sf.key] = buildSampleValue(sf, idx)
      }
      return obj
    }
    if (f.type === 'text') {
      return `Sample copy for ${label}. Try editing or testing validation rules.`
    }
    return f.placeholder || `Sample ${label}${idx > 0 ? ` ${idx + 1}` : ''}`
  }

  function buildAllSample(list: FieldSchema[]): Record<string, any> {
    const out: Record<string, any> = {}
    for (const f of list) {
      if (f.key && f.key.trim()) out[f.key] = buildSampleValue(f, 0)
    }
    return out
  }

  // Softly populate newly added field keys without overwriting user preview edits.
  $effect(() => {
    const list = validFields
    let changed = false
    const next = { ...sample }
    for (const f of list) {
      if (!(f.key in next)) {
        next[f.key] = buildSampleValue(f, 0)
        changed = true
      } else if (f.type === 'object' && (!next[f.key] || typeof next[f.key] !== 'object' || Array.isArray(next[f.key]))) {
        next[f.key] = buildSampleValue(f, 0)
        changed = true
      } else if (f.type === 'list' && !Array.isArray(next[f.key])) {
        next[f.key] = buildSampleValue(f, 0)
        changed = true
      }
    }
    if (changed) sample = next
  })

  function resetSample() {
    sample = buildAllSample(validFields)
    activeKey = navItems[0]?.key ?? ''
    activeKid = sampleKids[0].key
  }

  let previewJson = $derived.by(() => {
    const out: Record<string, any> = {}
    for (const f of validFields) {
      out[f.key] = sample[f.key]
    }
    return JSON.stringify(out, null, 2)
  })
</script>

<div class="schema-preview">
  <div class="schema-preview-head">
    <div class="row" style="gap: 6px; min-width: 0">
      <Icon name="eye" size={13} />
      <strong class="small">Live form preview</strong>
      <span class="tag">{NAV_MODE_LABELS[display] || display}</span>
    </div>
    <div class="row" style="gap: 4px; flex-wrap: nowrap">
      <button type="button" class="btn btn-ghost btn-sm" onclick={() => (showJson = !showJson)}>
        <Icon name="braces" size={12} />
        <span>{showJson ? 'Form' : 'JSON'}</span>
      </button>
      <button type="button" class="btn btn-ghost btn-sm" title="Reset sample values" onclick={resetSample}>
        <Icon name="revert" size={12} />
        <span>Reset</span>
      </button>
    </div>
  </div>

  <div class="schema-preview-body">
    {#if title || description}
      <div style="margin-bottom: 10px">
        {#if title}<div style="font-weight: 600; font-size: 13.5px">{title}</div>{/if}
        {#if description}<div class="muted small">{description}</div>{/if}
      </div>
    {/if}

    {#if missingKeyCount > 0}
      <div class="small" style="color: var(--warn); margin-bottom: 8px">
        {missingKeyCount} {missingKeyCount === 1 ? 'field needs' : 'fields need'} a key before appearing in the form.
      </div>
    {/if}

    {#if showJson}
      <pre class="schema-preview-json mono">{previewJson}</pre>
    {:else if !validFields.length && !(kind === 'shortcode' && !selfClosing)}
      <div class="muted small" style="padding: 18px 8px; text-align: center">
        Add a field with a key to preview the interactive form here.
      </div>
    {:else if kind === 'shortcode'}
      {#if validFields.length}
        <div class="grid-form" style="margin-bottom: {!selfClosing ? 12 : 0}px">
          {#each validFields as f (f.key)}
            <Field
              field={f}
              idPrefix={`prev-sc-${title}-`}
              bind:value={() => sample[f.key], (v) => (sample = { ...sample, [f.key]: v })}
            />
          {/each}
        </div>
      {/if}
      {#if !selfClosing}
        <div style="border-top: 1px solid var(--border); padding-top: 10px">
          <div class="field-label" style="margin-bottom: 6px">Inner content preview ({NAV_MODE_LABELS[display] || display})</div>
          <NavContainer mode={display} items={sampleKids} bind:activeKey={activeKid}>
            {#snippet renderItem(item)}
              {@const kid = sampleKids.find((k) => k.key === item.key)}
              <div class="nested-item-card">
                <div class="small" style="font-weight: 600; margin-bottom: 4px">{kid?.label}</div>
                <div class="small muted">{kid?.body}</div>
              </div>
            {/snippet}
          </NavContainer>
        </div>
      {/if}
    {:else if display === 'list'}
      <div class="grid-form">
        {#each validFields as f (f.key)}
          <Field
            field={f}
            idPrefix={`prev-${title}-`}
            bind:value={() => sample[f.key], (v) => (sample = { ...sample, [f.key]: v })}
          />
        {/each}
      </div>
    {:else}
      <NavContainer mode={display} items={navItems} bind:activeKey={activeKey}>
        {#snippet renderItem(item)}
          {@const field = navItems.find((n) => n.key === item.key)?.schema}
          {#if field}
            <Field
              {field}
              idPrefix={`prev-${title}-`}
              bind:value={() => sample[field.key], (v) => (sample = { ...sample, [field.key]: v })}
            />
          {/if}
        {/snippet}
      </NavContainer>
    {/if}
  </div>
</div>
