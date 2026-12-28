<script lang="ts">
  import Icon from './Icon.svelte'
  import SchemaFieldList from './SchemaFieldList.svelte'
  import { clone } from './frontmatter'
  import {
    FIELD_TYPES,
    NAV_MODES,
    NAV_MODE_LABELS,
    type FieldSchema,
    type FieldType,
    type NavDisplayMode,
  } from './types'

  let {
    fields,
    depth = 0,
    showPlaceholder = true,
    showPattern = false,
    addLabel = 'Field',
  }: {
    fields: FieldSchema[]
    depth?: number
    showPlaceholder?: boolean
    showPattern?: boolean
    addLabel?: string
  } = $props()

  let expandedNested = $state<Record<number, boolean>>({})
  let expandedOptions = $state<Record<number, boolean>>({})

  function canNest(f: FieldSchema): boolean {
    return f.type === 'object' || f.type === 'list'
  }

  function showChildren(f: FieldSchema, idx: number): boolean {
    if (!canNest(f)) return false
    if (f.type === 'object') return expandedNested[idx] !== false
    return !!(f.fields?.length || expandedNested[idx])
  }

  function hasOptions(f: FieldSchema): boolean {
    return Boolean(
      f.required ||
      (showPlaceholder && f.placeholder) ||
      (showPattern && f.pattern) ||
      (f.default !== undefined && f.default !== ''),
    )
  }

  function addChild(f: FieldSchema, idx: number) {
    f.fields ||= []
    f.fields.push({ key: '', label: '', type: 'string', display: 'list' })
    expandedNested[idx] = true
  }

  function addField() {
    fields.push({ key: '', label: '', type: 'string', display: 'list' })
  }

  function duplicateField(idx: number) {
    const src = clone(fields[idx])
    src.key = src.key ? `${src.key}_copy` : ''
    src.label = src.label ? `${src.label} copy` : ''
    fields.splice(idx + 1, 0, src)
  }

  function moveField(idx: number, dir: -1 | 1) {
    const j = idx + dir
    if (j < 0 || j >= fields.length) return
    const [item] = fields.splice(idx, 1)
    fields.splice(j, 0, item)
  }

  function removeField(idx: number) {
    fields.splice(idx, 1)
    delete expandedNested[idx]
    delete expandedOptions[idx]
  }
</script>

<div class="stack" style="gap: 6px">
  {#if fields.length}
    <div class="schema-field-cols small muted" aria-hidden="true">
      <span style="width: 118px">Key</span>
      <span style="width: 124px">Label</span>
      <span style="width: 96px">Type</span>
      <span style="width: 136px">Display mode</span>
      <span style="flex: 1">Details</span>
    </div>
  {:else if depth === 0}
    <div class="schema-empty-inline small muted">
      No {addLabel.toLowerCase()}s defined yet.
      <button type="button" class="btn btn-ghost btn-sm" onclick={addField}>
        <Icon name="plus" size={12} />
        <span>Add first {addLabel.toLowerCase()}</span>
      </button>
    </div>
  {/if}

  {#each fields as f, fi (fi)}
    {@const nestable = canNest(f)}
    {@const childrenOpen = showChildren(f, fi)}
    {@const optsOpen = !!expandedOptions[fi]}
    {@const optsSet = hasOptions(f)}
    <div class={['schema-field-item', depth > 0 && 'nested']}>
      <div class="schema-field-row">
        <input
          class="input input-sm mono"
          style="width: 118px"
          placeholder="field_key"
          aria-label="Field key"
          bind:value={f.key}
        />
        <input
          class="input input-sm"
          style="width: 124px"
          placeholder="Display label"
          aria-label="Field label"
          bind:value={f.label}
        />
        <select
          class="select select-sm"
          style="width: 96px"
          aria-label="Field type"
          value={f.type || 'string'}
          onchange={(e) => {
            const next = (e.currentTarget as HTMLSelectElement).value as FieldType
            f.type = next
            if (next === 'object') {
              f.fields ||= []
              expandedNested[fi] = true
            }
          }}
        >
          {#each FIELD_TYPES as t (t)}<option value={t}>{t}</option>{/each}
        </select>
        <select
          class="select select-sm"
          style="width: 136px"
          aria-label="Display mode"
          title="How this field or its children render"
          value={f.display || 'list'}
          onchange={(e) => {
            f.display = (e.currentTarget as HTMLSelectElement).value as NavDisplayMode
          }}
        >
          {#each NAV_MODES as m (m)}<option value={m}>{NAV_MODE_LABELS[m]}</option>{/each}
        </select>

        {#if f.type === 'select'}
          <input
            class="input input-sm"
            style="flex: 1; min-width: 120px"
            placeholder="Choices (comma-separated)"
            aria-label="Select choices"
            value={(f.choices || []).join(', ')}
            oninput={(e) => {
              const raw = (e.currentTarget as HTMLInputElement).value
              f.choices = raw
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean)
            }}
          />
        {:else if showPlaceholder && f.type !== 'object' && f.type !== 'boolean'}
          <input
            class="input input-sm"
            style="flex: 1; min-width: 110px"
            placeholder="Placeholder"
            aria-label="Field placeholder"
            bind:value={f.placeholder}
          />
        {:else}
          <div style="flex: 1; min-width: 8px"></div>
        {/if}

        <div class="row" style="gap: 2px; flex-wrap: nowrap; flex-shrink: 0; margin-left: auto">
          {#if f.required}
            <span class="tag tag-accent" title="Required field">Req</span>
          {/if}

          <button
            type="button"
            class={['btn btn-sm btn-ghost', (optsOpen || optsSet) && 'has-opts']}
            style="padding: 3px 6px"
            title="Default, required, validation options"
            aria-expanded={optsOpen}
            onclick={() => (expandedOptions[fi] = !optsOpen)}
          >
            <Icon name="sliders" size={12} />
            <span class="small">Opts</span>
          </button>

          {#if nestable && depth < 5}
            <button
              type="button"
              class="btn btn-sm btn-ghost"
              style="padding: 3px 6px"
              title={childrenOpen ? 'Hide nested fields' : 'Configure nested fields'}
              onclick={() => {
                expandedNested[fi] = !childrenOpen
              }}
            >
              <Icon name={childrenOpen ? 'chevron-down' : 'plus'} size={12} />
              <span>{f.fields?.length ? `${f.fields.length} sub` : 'Nest'}</span>
            </button>
          {/if}

          <button
            type="button"
            class="btn btn-ghost btn-sm btn-icon"
            title="Duplicate"
            aria-label={`Duplicate ${addLabel.toLowerCase()}`}
            onclick={() => duplicateField(fi)}
          >
            <Icon name="copy" size={12} />
          </button>
          <button
            type="button"
            class="btn btn-ghost btn-sm btn-icon"
            title="Move up"
            aria-label="Move field up"
            disabled={fi === 0}
            onclick={() => moveField(fi, -1)}
          >
            <Icon name="arrow-up" size={12} />
          </button>
          <button
            type="button"
            class="btn btn-ghost btn-sm btn-icon"
            title="Move down"
            aria-label="Move field down"
            disabled={fi === fields.length - 1}
            onclick={() => moveField(fi, 1)}
          >
            <Icon name="arrow-down" size={12} />
          </button>
          <button
            type="button"
            class="btn btn-ghost btn-sm btn-icon"
            title="Remove"
            aria-label={`Remove ${addLabel.toLowerCase()}`}
            style="color: var(--danger)"
            onclick={() => removeField(fi)}
          >
            <Icon name="x" size={13} />
          </button>
        </div>
      </div>

      {#if optsOpen}
        <div class="schema-field-opts">
          <div class="grid-form" style="gap: 8px; grid-template-columns: repeat(auto-fill, minmax(170px, 1fr))">
            {#if f.type !== 'object' && f.type !== 'list'}
              <div>
                <label class="field-label" for={`def-${depth}-${fi}`}>Default value</label>
                {#if f.type === 'boolean'}
                  <select
                    id={`def-${depth}-${fi}`}
                    class="select select-sm"
                    value={f.default === true ? 'true' : f.default === false ? 'false' : ''}
                    onchange={(e) => {
                      const v = (e.currentTarget as HTMLSelectElement).value
                      f.default = v === '' ? undefined : v === 'true'
                    }}
                  >
                    <option value="">None</option>
                    <option value="true">true</option>
                    <option value="false">false</option>
                  </select>
                {:else if f.type === 'number'}
                  <input
                    id={`def-${depth}-${fi}`}
                    type="number"
                    class="input input-sm"
                    placeholder="None"
                    value={f.default ?? ''}
                    oninput={(e) => {
                      const raw = (e.currentTarget as HTMLInputElement).value
                      f.default = raw === '' ? undefined : Number(raw)
                    }}
                  />
                {:else if f.type === 'select' && f.choices?.length}
                  <select
                    id={`def-${depth}-${fi}`}
                    class="select select-sm"
                    value={typeof f.default === 'string' ? f.default : ''}
                    onchange={(e) => {
                      const v = (e.currentTarget as HTMLSelectElement).value
                      f.default = v || undefined
                    }}
                  >
                    <option value="">None</option>
                    {#each f.choices as c (c)}<option value={c}>{c}</option>{/each}
                  </select>
                {:else if f.type === 'date'}
                  <input
                    id={`def-${depth}-${fi}`}
                    type="date"
                    class="input input-sm"
                    value={typeof f.default === 'string' ? f.default.slice(0, 10) : ''}
                    oninput={(e) => {
                      const v = (e.currentTarget as HTMLInputElement).value
                      f.default = v || undefined
                    }}
                  />
                {:else if f.type === 'color'}
                  <input
                    id={`def-${depth}-${fi}`}
                    class="input input-sm mono"
                    placeholder="#1b6b74"
                    value={typeof f.default === 'string' ? f.default : ''}
                    oninput={(e) => {
                      const v = (e.currentTarget as HTMLInputElement).value
                      f.default = v || undefined
                    }}
                  />
                {:else}
                  <input
                    id={`def-${depth}-${fi}`}
                    class="input input-sm"
                    placeholder="None"
                    value={typeof f.default === 'string' ? f.default : ''}
                    oninput={(e) => {
                      const v = (e.currentTarget as HTMLInputElement).value
                      f.default = v || undefined
                    }}
                  />
                {/if}
              </div>
            {/if}

            {#if showPlaceholder && f.type === 'select'}
              <div>
                <label class="field-label" for={`ph-${depth}-${fi}`}>Empty prompt</label>
                <input
                  id={`ph-${depth}-${fi}`}
                  class="input input-sm"
                  placeholder="Select..."
                  bind:value={f.placeholder}
                />
              </div>
            {/if}

            {#if showPattern && f.type !== 'object' && f.type !== 'boolean'}
              <div>
                <label class="field-label" for={`pat-${depth}-${fi}`}>Validation regex</label>
                <input
                  id={`pat-${depth}-${fi}`}
                  class="input input-sm mono"
                  placeholder="e.g. ^[a-z0-9-]+$"
                  bind:value={f.pattern}
                />
              </div>
            {/if}

            <div class="row" style="align-items: flex-end; padding-bottom: 4px">
              <label class="row small" style="gap: 6px; cursor: pointer">
                <input type="checkbox" bind:checked={f.required} />
                <span>Required field</span>
              </label>
            </div>
          </div>
        </div>
      {/if}

      {#if childrenOpen && depth < 5}
        <div class="nested-fields">
          <div class="spread" style="margin-bottom: 6px">
            <span class="small muted">
              {f.type === 'list' ? 'Item fields (repeating objects)' : 'Nested fields'}
              · <span class="mono">{NAV_MODE_LABELS[f.display || 'list']}</span>
            </span>
            <button type="button" class="btn btn-sm" onclick={() => addChild(f, fi)}>
              <Icon name="plus" size={12} />
              <span>Sub-field</span>
            </button>
          </div>
          {#if f.fields?.length}
            <SchemaFieldList
              fields={f.fields}
              depth={depth + 1}
              {showPlaceholder}
              {showPattern}
              addLabel="Sub-field"
            />
          {:else}
            <div class="small muted">No nested fields yet. Leave empty to allow free-form nested keys.</div>
          {/if}
        </div>
      {/if}
    </div>
  {/each}

  {#if depth > 0}
    <div>
      <button type="button" class="btn btn-ghost btn-sm" onclick={addField}>
        <Icon name="plus" size={12} />
        <span>Add {addLabel.toLowerCase()}</span>
      </button>
    </div>
  {/if}
</div>
