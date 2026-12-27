<script lang="ts">
  import Icon from './Icon.svelte'
  import NavContainer from './NavContainer.svelte'
  import DataTree from './DataTree.svelte'
  import { clone } from './frontmatter'
  import type { FieldSchema, NavDisplayMode } from './types'

  const NAV_MODES: NavDisplayMode[] = ['list', 'tabs', 'collapse', 'steps', 'menu', 'segmented']

  const DEFAULTS: Record<string, any> = {
    string: '',
    number: 0,
    boolean: false,
    array: [],
    object: {},
  }

  let {
    value,
    onchange,
    readOnly = false,
    compact = false,
    displayMode = 'list' as NavDisplayMode,
    schemaFields = undefined as FieldSchema[] | undefined,
    depth = 0,
  }: {
    value: any
    onchange: (next: any) => void
    readOnly?: boolean
    compact?: boolean
    displayMode?: NavDisplayMode
    schemaFields?: FieldSchema[]
    depth?: number
  } = $props()

  let path = $state<(string | number)[]>([])
  let viewModeOverride = $state<NavDisplayMode | null>(null)
  let viewMode = $derived<NavDisplayMode>(viewModeOverride ?? displayMode)
  let outlineOverride = $state<boolean | null>(null)
  let showOutline = $derived(outlineOverride ?? !compact)
  let newKey = $state('')
  let newType = $state('string')

  function hasAt(root: any, p: (string | number)[]): boolean {
    let cur = root
    for (const seg of p) {
      if (cur == null || typeof cur !== 'object' || !(seg in cur)) return false
      cur = cur[seg]
    }
    return true
  }

  function getAt(root: any, p: (string | number)[]) {
    let cur = root
    for (const seg of p) {
      if (cur == null || typeof cur !== 'object') return undefined
      cur = cur[seg]
    }
    return cur
  }

  function setAt(root: any, p: (string | number)[], nextVal: any): any {
    if (!p.length) return nextVal
    const [head, ...rest] = p
    const copy = Array.isArray(root) ? [...root] : { ...(root || {}) }
    copy[head as any] = setAt(copy[head as any], rest, nextVal)
    return copy
  }

  function schemaFieldsAt(p: (string | number)[]): FieldSchema[] | undefined {
    let fields = schemaFields
    for (const seg of p) {
      if (!fields?.length) return undefined
      if (typeof seg === 'number') continue
      const match = fields.find((f) => f.key === seg)
      fields = match?.fields
    }
    return fields
  }

  let effectivePath = $derived(path.length && hasAt(value, path) ? path : [])
  let current = $derived(effectivePath.length ? getAt(value, effectivePath) : value)
  let currentSchemaFields = $derived(schemaFieldsAt(effectivePath))

  function schemaForKey(rawKey: string | number): FieldSchema | undefined {
    if (!currentSchemaFields?.length) return undefined
    if (typeof rawKey === 'number') return undefined
    return currentSchemaFields.find((f) => f.key === rawKey)
  }

  function childSchemaFor(rawKey: string | number): FieldSchema[] | undefined {
    if (!currentSchemaFields?.length) return undefined
    if (typeof rawKey === 'number') return currentSchemaFields
    return currentSchemaFields.find((f) => f.key === rawKey)?.fields
  }

  function updateCurrent(nextVal: any) {
    onchange(setAt(value, effectivePath, nextVal))
  }

  function collectOutline(
    node: any,
    prefix: (string | number)[] = [],
    d = 0,
  ): { label: string; path: (string | number)[]; depth: number }[] {
    if (d > 6 || node == null || typeof node !== 'object') return []
    const out: { label: string; path: (string | number)[]; depth: number }[] = []
    for (const [k, v] of Object.entries(node)) {
      if (v !== null && typeof v === 'object') {
        const seg = Array.isArray(node) ? Number(k) : k
        const nextP = [...prefix, seg]
        out.push({ label: Array.isArray(node) ? `[${k}]` : k, path: nextP, depth: d })
        if (out.length < 100) out.push(...collectOutline(v, nextP, d + 1))
      }
    }
    return out
  }

  let outline = $derived(compact ? [] : collectOutline(value))
  let pathKey = (p: (string | number)[]) => JSON.stringify(p)

  function valueType(v: any): string {
    if (Array.isArray(v)) return 'array'
    if (v !== null && typeof v === 'object') return 'object'
    if (typeof v === 'boolean') return 'boolean'
    if (typeof v === 'number') return 'number'
    return 'string'
  }

  function convertValue(oldKey: string | number, nextType: string) {
    const nextVal = clone(DEFAULTS[nextType])
    if (Array.isArray(current)) {
      const next = [...current]
      next[Number(oldKey)] = nextVal
      updateCurrent(next)
    } else {
      updateCurrent({ ...current, [oldKey]: nextVal })
    }
  }

  function addEntry() {
    if (Array.isArray(current)) {
      updateCurrent([...current, clone(DEFAULTS[newType])])
    } else if (current && typeof current === 'object') {
      const k = newKey.trim()
      if (!k || k in current) return
      updateCurrent({ ...current, [k]: clone(DEFAULTS[newType]) })
      newKey = ''
    }
  }

  function deleteKey(k: string | number) {
    if (Array.isArray(current)) {
      updateCurrent(current.filter((_, i) => i !== k))
    } else {
      const copy = { ...current }
      delete copy[k]
      updateCurrent(copy)
    }
  }

  function moveItem(i: number, dir: -1 | 1) {
    if (!Array.isArray(current)) return
    const j = i + dir
    if (j < 0 || j >= current.length) return
    const next = [...current]
    ;[next[i], next[j]] = [next[j], next[i]]
    updateCurrent(next)
  }

  function renameKey(oldKey: string, nextKey: string) {
    const clean = nextKey.trim()
    if (!clean || clean === oldKey || !current || typeof current !== 'object' || clean in current) return
    const next: Record<string, any> = {}
    for (const [k, v] of Object.entries(current)) next[k === oldKey ? clean : k] = v
    updateCurrent(next)
  }
</script>

<div>
  {#if !compact}
    <div class="spread" style="margin-bottom: 10px">
      <div class="breadcrumb" style="margin-bottom: 0">
        <button type="button" class="crumb-btn mono" onclick={() => (path = [])}>root</button>
        {#each effectivePath as seg, idx (`${idx}-${seg}`)}
          <span class="muted">/</span>
          <button
            type="button"
            class="crumb-btn mono"
            onclick={() => (path = effectivePath.slice(0, idx + 1))}
          >
            {seg}
          </button>
        {/each}
      </div>
      <div class="row" style="gap: 6px">
        {#if outline.length}
          <button type="button" class="btn btn-sm" onclick={() => (outlineOverride = !showOutline)}>
            {showOutline ? 'Hide tree' : 'Tree'}
          </button>
        {/if}
        <select
          class="select select-sm"
          style="width: 112px"
          aria-label="Data display mode"
          value={viewMode}
          onchange={(e) => (viewModeOverride = (e.currentTarget as HTMLSelectElement).value as NavDisplayMode)}
        >
          {#each NAV_MODES as m (m)}
            <option value={m}>{m}</option>
          {/each}
        </select>
      </div>
    </div>
  {/if}

  <div class:data-layout={!compact && showOutline && outline.length > 0}>
    {#if !compact && showOutline && outline.length > 0}
      <div class="data-outline">
        <button
          type="button"
          class="tree-link mono"
          class:active={effectivePath.length === 0}
          onclick={() => (path = [])}
        >
          root
        </button>
        {#each outline as node (pathKey(node.path))}
          <button
            type="button"
            class="tree-link mono"
            class:active={pathKey(effectivePath) === pathKey(node.path)}
            style="padding-left: {6 + node.depth * 10}px"
            onclick={() => (path = node.path)}
          >
            {node.label}
          </button>
        {/each}
      </div>
    {/if}

    <div>
      {#if current !== null && typeof current === 'object'}
        {@const entries = Array.isArray(current)
          ? current.map((v, i) => ({ key: String(i), label: `[${i}]`, rawKey: i as string | number, val: v }))
          : Object.entries(current).map(([k, v]) => ({ key: k, label: k, rawKey: k as string | number, val: v }))}
        <NavContainer mode={viewMode} items={entries}>
          {#snippet renderItem(item, i)}
            {@const entry = entries[i]}
            {@const isComplex = entry.val !== null && typeof entry.val === 'object'}
            {@const fieldDef = schemaForKey(entry.rawKey)}
            {@const childDisplay = fieldDef?.display || 'list'}
            {@const childSchema = childSchemaFor(entry.rawKey)}
            <div class="tree-row">
              <div class="spread" style="margin-bottom: {isComplex ? 6 : 0}px">
                <div class="row" style="flex: 1; min-width: 0; flex-wrap: nowrap">
                  {#if Array.isArray(current)}
                    <span class="mono muted small">[{entry.rawKey}]</span>
                  {:else if readOnly}
                    <span class="mono" style="font-weight: 600">{entry.rawKey}</span>
                  {:else}
                    <input
                      class="input input-sm mono"
                      style="max-width: 170px; font-weight: 600"
                      value={String(entry.rawKey)}
                      onblur={(e) => renameKey(String(entry.rawKey), (e.currentTarget as HTMLInputElement).value)}
                    />
                  {/if}

                  {#if !isComplex}
                    {#if fieldDef?.type === 'select' && fieldDef.choices?.length}
                      <select
                        class="select select-sm"
                        style="max-width: 200px"
                        disabled={readOnly}
                        value={entry.val ?? ''}
                        onchange={(e) => {
                          const txt = (e.currentTarget as HTMLSelectElement).value
                          if (Array.isArray(current)) {
                            const next = [...current]; next[i] = txt; updateCurrent(next)
                          } else {
                            updateCurrent({ ...current, [entry.rawKey]: txt })
                          }
                        }}
                      >
                        <option value="">Select...</option>
                        {#each fieldDef.choices as choice (choice)}
                          <option value={choice}>{choice}</option>
                        {/each}
                      </select>
                    {:else if typeof entry.val === 'boolean' || fieldDef?.type === 'boolean'}
                      <label class="row small" style="gap: 5px; cursor: pointer">
                        <input
                          type="checkbox"
                          disabled={readOnly}
                          checked={entry.val === true || String(entry.val) === 'true'}
                          onchange={(e) => {
                            const checked = (e.currentTarget as HTMLInputElement).checked
                            if (Array.isArray(current)) {
                              const next = [...current]; next[i] = checked; updateCurrent(next)
                            } else {
                              updateCurrent({ ...current, [entry.rawKey]: checked })
                            }
                          }}
                        />
                        <span>{entry.val === true || String(entry.val) === 'true' ? 'true' : 'false'}</span>
                      </label>
                    {:else if typeof entry.val === 'number' || fieldDef?.type === 'number'}
                      <input
                        type="number"
                        class="input input-sm"
                        style="max-width: 160px"
                        disabled={readOnly}
                        value={entry.val}
                        oninput={(e) => {
                          const num = Number((e.currentTarget as HTMLInputElement).value || 0)
                          if (Array.isArray(current)) {
                            const next = [...current]; next[i] = num; updateCurrent(next)
                          } else {
                            updateCurrent({ ...current, [entry.rawKey]: num })
                          }
                        }}
                      />
                    {:else if fieldDef?.type === 'color'}
                      <div class="row" style="gap: 4px; flex-wrap: nowrap">
                        <input
                          type="color"
                          disabled={readOnly}
                          style="width: 28px; height: 26px; padding: 1px; border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface)"
                          value={/^#[0-9a-fA-F]{6}$/.test(String(entry.val || '')) ? String(entry.val) : '#1f6f78'}
                          oninput={(e) => {
                            const txt = (e.currentTarget as HTMLInputElement).value
                            if (Array.isArray(current)) {
                              const next = [...current]; next[i] = txt; updateCurrent(next)
                            } else {
                              updateCurrent({ ...current, [entry.rawKey]: txt })
                            }
                          }}
                        />
                        <input
                          class="input input-sm mono"
                          style="max-width: 110px"
                          disabled={readOnly}
                          value={entry.val ?? ''}
                          oninput={(e) => {
                            const txt = (e.currentTarget as HTMLInputElement).value
                            if (Array.isArray(current)) {
                              const next = [...current]; next[i] = txt; updateCurrent(next)
                            } else {
                              updateCurrent({ ...current, [entry.rawKey]: txt })
                            }
                          }}
                        />
                      </div>
                    {:else if fieldDef?.type === 'date'}
                      <input
                        type="date"
                        class="input input-sm"
                        style="max-width: 170px"
                        disabled={readOnly}
                        value={typeof entry.val === 'string' ? entry.val.slice(0, 10) : ''}
                        oninput={(e) => {
                          const txt = (e.currentTarget as HTMLInputElement).value
                          if (Array.isArray(current)) {
                            const next = [...current]; next[i] = txt; updateCurrent(next)
                          } else {
                            updateCurrent({ ...current, [entry.rawKey]: txt })
                          }
                        }}
                      />
                    {:else if (typeof entry.val === 'string' && entry.val.includes('\n')) || fieldDef?.type === 'text'}
                      <textarea
                        class="textarea"
                        style="min-height: 54px"
                        disabled={readOnly}
                        value={entry.val == null ? '' : String(entry.val)}
                        oninput={(e) => {
                          const txt = (e.currentTarget as HTMLTextAreaElement).value
                          if (Array.isArray(current)) {
                            const next = [...current]; next[i] = txt; updateCurrent(next)
                          } else {
                            updateCurrent({ ...current, [entry.rawKey]: txt })
                          }
                        }}
                      ></textarea>
                    {:else}
                      <input
                        class="input input-sm"
                        disabled={readOnly}
                        value={entry.val == null ? '' : String(entry.val)}
                        placeholder={entry.val === null ? 'null' : fieldDef?.placeholder || ''}
                        oninput={(e) => {
                          const txt = (e.currentTarget as HTMLInputElement).value
                          if (Array.isArray(current)) {
                            const next = [...current]; next[i] = txt; updateCurrent(next)
                          } else {
                            updateCurrent({ ...current, [entry.rawKey]: txt })
                          }
                        }}
                      />
                    {/if}
                  {:else}
                    <div class="row" style="gap: 6px; flex-wrap: nowrap">
                      {#if fieldDef?.display}
                        <span class="small muted mono">{fieldDef.display}</span>
                      {/if}
                      {#if !compact}
                        <button
                          type="button"
                          class="btn btn-sm btn-ghost mono"
                          onclick={() => (path = [...effectivePath, entry.rawKey])}
                        >
                          Open →
                        </button>
                      {/if}
                    </div>
                  {/if}
                </div>

                {#if !readOnly}
                  <div class="row" style="gap: 2px; flex-wrap: nowrap">
                    <select
                      class="select select-sm mono"
                      style="width: 78px; font-size: 11px"
                      aria-label={`Type of ${entry.rawKey}`}
                      title="Change value type"
                      value={valueType(entry.val)}
                      onchange={(e) => convertValue(entry.rawKey, (e.currentTarget as HTMLSelectElement).value)}
                    >
                      {#each Object.keys(DEFAULTS) as k (k)}
                        <option value={k}>{k}</option>
                      {/each}
                    </select>
                    {#if Array.isArray(current)}
                      <button type="button" class="btn btn-ghost btn-sm btn-icon" aria-label="Move item up" title="Move up" disabled={i === 0} onclick={() => moveItem(i, -1)}>
                        <Icon name="arrow-up" size={12} />
                      </button>
                      <button type="button" class="btn btn-ghost btn-sm btn-icon" aria-label="Move item down" title="Move down" disabled={i === current.length - 1} onclick={() => moveItem(i, 1)}>
                        <Icon name="arrow-down" size={12} />
                      </button>
                    {/if}
                    <button type="button" class="btn btn-ghost btn-sm btn-icon" aria-label={`Delete ${entry.rawKey}`} title="Delete" style="color: var(--danger)" onclick={() => deleteKey(entry.rawKey)}>
                      <Icon name="trash" size={12} />
                    </button>
                  </div>
                {/if}
              </div>

              {#if isComplex && depth < 8}
                <div style="padding-left: 10px; border-left: 1px solid var(--border)">
                  <DataTree
                    value={entry.val}
                    {readOnly}
                    compact
                    depth={depth + 1}
                    displayMode={childDisplay}
                    schemaFields={childSchema}
                    onchange={(nextChild) => {
                      if (Array.isArray(current)) {
                        const next = [...current]
                        next[i] = nextChild
                        updateCurrent(next)
                      } else {
                        updateCurrent({ ...current, [entry.rawKey]: nextChild })
                      }
                    }}
                  />
                </div>
              {/if}
            </div>
          {/snippet}
        </NavContainer>

        {#if !readOnly}
          <div class="row" style="margin-top: 8px">
            {#if !Array.isArray(current)}
              <input
                class="input input-sm mono"
                style="max-width: 170px"
                placeholder="New key name"
                bind:value={newKey}
                onkeydown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    addEntry()
                  }
                }}
              />
            {/if}
            <select class="select select-sm" style="width: 100px" bind:value={newType}>
              {#each Object.keys(DEFAULTS) as k (k)}
                <option value={k}>{k}</option>
              {/each}
            </select>
            <button
              type="button"
              class="btn btn-sm"
              disabled={!Array.isArray(current) && !newKey.trim()}
              onclick={addEntry}
            >
              + Add {Array.isArray(current) ? 'item' : 'key'}
            </button>
          </div>
        {/if}
      {:else}
        <input
          class="input"
          disabled={readOnly}
          value={current == null ? '' : String(current)}
          oninput={(e) => updateCurrent((e.currentTarget as HTMLInputElement).value)}
        />
      {/if}
    </div>
  </div>
</div>
