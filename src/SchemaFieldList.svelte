<script lang="ts">
  import Icon from './Icon.svelte'
  import SchemaFieldList from './SchemaFieldList.svelte'
  import type { FieldSchema, FieldType, NavDisplayMode } from './types'

  const FIELD_TYPES: FieldType[] = [
    'string',
    'text',
    'number',
    'boolean',
    'date',
    'list',
    'select',
    'color',
    'object',
  ]
  const NAV_MODES: NavDisplayMode[] = ['list', 'tabs', 'collapse', 'steps', 'menu', 'segmented']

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

  function canNest(f: FieldSchema): boolean {
    return f.type === 'object' || f.type === 'list'
  }

  function showChildren(f: FieldSchema, idx: number): boolean {
    if (!canNest(f)) return false
    if (f.type === 'object') return expandedNested[idx] !== false
    return !!(f.fields?.length || expandedNested[idx])
  }

  function addChild(f: FieldSchema, idx: number) {
    f.fields ||= []
    f.fields.push({ key: '', label: '', type: 'string', display: 'list' })
    expandedNested[idx] = true
  }

  function addField() {
    fields.push({ key: '', label: '', type: 'string', display: 'list' })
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
  }
</script>

<div class="stack" style="gap: 6px">
  {#each fields as f, fi (fi)}
    {@const nestable = canNest(f)}
    {@const childrenOpen = showChildren(f, fi)}
    <div class={['schema-field-item', depth > 0 && 'nested']}>
      <div class="row" style="gap: 6px; align-items: center">
        <input
          class="input input-sm mono"
          style="width: 112px"
          placeholder="key"
          aria-label="Field key"
          bind:value={f.key}
        />
        <input
          class="input input-sm"
          style="width: 116px"
          placeholder="Label"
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
          style="width: 108px"
          aria-label="Display mode"
          title="Display mode"
          value={f.display || 'list'}
          onchange={(e) => {
            f.display = (e.currentTarget as HTMLSelectElement).value as NavDisplayMode
          }}
        >
          {#each NAV_MODES as m (m)}<option value={m}>{m}</option>{/each}
        </select>

        {#if f.type === 'select'}
          <input
            class="input input-sm"
            style="flex: 1; min-width: 110px"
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
            style="flex: 1; min-width: 100px"
            placeholder="Placeholder"
            aria-label="Field placeholder"
            bind:value={f.placeholder}
          />
        {:else}
          <div style="flex: 1"></div>
        {/if}

        {#if showPattern && f.type !== 'object' && f.type !== 'boolean'}
          <input
            class="input input-sm mono"
            style="width: 108px"
            placeholder="Regex"
            aria-label="Regex pattern"
            bind:value={f.pattern}
          />
        {/if}

        <label class="row small muted" style="gap: 4px; cursor: pointer; flex-shrink: 0">
          <input type="checkbox" bind:checked={f.required} />
          <span>Req</span>
        </label>

        {#if nestable && depth < 5}
          <button
            type="button"
            class="btn btn-sm btn-ghost"
            style="padding: 3px 6px"
            title={childrenOpen ? 'Hide nested fields' : 'Configure nested fields'}
            onclick={() => {
              if (childrenOpen) {
                expandedNested[fi] = false
              } else {
                expandedNested[fi] = true
              }
            }}
          >
            <Icon name={childrenOpen ? 'chevron-down' : 'plus'} size={12} />
            <span>{f.fields?.length ? `${f.fields.length} sub` : 'Nest'}</span>
          </button>
        {/if}

        <div class="row" style="gap: 1px; flex-wrap: nowrap; flex-shrink: 0">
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
            aria-label={`Remove ${addLabel.toLowerCase()}`}
            style="color: var(--danger)"
            onclick={() => removeField(fi)}
          >
            <Icon name="x" size={13} />
          </button>
        </div>
      </div>

      {#if childrenOpen && depth < 5}
        <div class="nested-fields">
          <div class="spread" style="margin-bottom: 6px">
            <span class="small muted">
              {f.type === 'list' ? 'Item fields (nested objects in list)' : 'Nested fields'}
              · display: <span class="mono">{f.display || 'list'}</span>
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
