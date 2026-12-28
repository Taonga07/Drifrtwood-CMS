<script lang="ts">
  import Icon, { type IconName } from './Icon.svelte'
  import SchemaFieldList from './SchemaFieldList.svelte'
  import SchemaPreview from './SchemaPreview.svelte'
  import { clone } from './frontmatter'
  import { inferSchemas } from './infer'
  import { isAnyTemplate } from './schema'
  import { allPaths, app, getEffectiveSchema, go, notify, readText, saveSchemaChanges } from './store.svelte'
  import { NAV_MODES, NAV_MODE_LABELS, type CmsConfig, type FieldSchema, type NavDisplayMode } from './types'

  type CardView = 'edit' | 'split' | 'preview'

  let tab = $state<'data' | 'templates' | 'shortcodes'>('data')
  let draft = $state<CmsConfig>(clone(getEffectiveSchema()))
  let inferring = $state(false)
  let query = $state('')

  let newDataKey = $state('')
  let newTemplatePath = $state('')
  let newScName = $state('')

  let expandedCards = $state<Record<string, boolean>>({})
  let cardViews = $state<Record<string, CardView>>({})

  let paths = $derived(allPaths())
  let dataEntries = $derived(Object.entries(draft.dataSchemas || {}))
  let templateEntries = $derived(Object.entries(draft.templateSchemas || {}))
  let scEntries = $derived(Object.entries(draft.shortcodeSchemas || {}))

  let q = $derived(query.trim().toLowerCase())
  let filteredData = $derived(
    q
      ? dataEntries.filter(([k, ds]) => k.toLowerCase().includes(q) || (ds.label || '').toLowerCase().includes(q))
      : dataEntries,
  )
  let filteredTemplates = $derived(
    q
      ? templateEntries.filter(([p, ts]) => p.toLowerCase().includes(q) || (ts.label || '').toLowerCase().includes(q))
      : templateEntries,
  )
  let filteredSc = $derived(
    q
      ? scEntries.filter(([n, sc]) => n.toLowerCase().includes(q) || (sc.description || '').toLowerCase().includes(q))
      : scEntries,
  )

  let activeKeys = $derived(
    tab === 'data'
      ? filteredData.map(([k]) => `data:${k}`)
      : tab === 'templates'
        ? filteredTemplates.map(([k]) => `tpl:${k}`)
        : filteredSc.map(([k]) => `sc:${k}`),
  )

  let discoveredDataFiles = $derived(
    paths.filter((p) => {
      const prefix = draft.dataPath.replace(/\/+$/, '') + '/'
      return p.startsWith(prefix) && /\.(ya?ml|toml|json)$/i.test(p)
    }),
  )
  let discoveredTemplates = $derived(paths.filter(isAnyTemplate))

  function isCardOpen(id: string, idx: number, total: number): boolean {
    if (id in expandedCards) return expandedCards[id]
    // Auto-open when only 1–2 items or just the first item for calm scannability.
    return total <= 2 || idx === 0
  }

  function getCardView(id: string): CardView {
    return cardViews[id] || 'split'
  }

  function setCardView(id: string, view: CardView) {
    cardViews[id] = view
    expandedCards[id] = true
  }

  function setAllExpanded(open: boolean) {
    for (const id of activeKeys) expandedCards[id] = open
  }

  function toggleCard(id: string, current: boolean) {
    expandedCards[id] = !current
  }

  function addField(list: FieldSchema[], cardId?: string) {
    list.push({ key: '', label: '', type: 'string', display: 'list' })
    if (cardId) expandedCards[cardId] = true
  }

  function addDataSchema(path?: string) {
    const clean = (path ?? newDataKey).trim()
    if (!clean) return
    draft.dataSchemas ||= {}
    if (draft.dataSchemas[clean]) {
      notify(`Schema for "${clean}" already exists.`, 'warn')
      return
    }
    const label = clean.split('/').pop()?.replace(/\.(ya?ml|toml|json)$/i, '') || clean
    draft.dataSchemas[clean] = { label, description: '', display: 'list', fields: [] }
    expandedCards[`data:${clean}`] = true
    cardViews[`data:${clean}`] = 'split'
    if (!path) newDataKey = ''
  }

  function addTemplateSchema(path?: string) {
    const clean = (path ?? newTemplatePath).trim()
    if (!clean) return
    draft.templateSchemas ||= {}
    if (draft.templateSchemas[clean]) {
      notify(`Schema for "${clean}" already exists.`, 'warn')
      return
    }
    const label = clean.replace(/^layouts\//, '').replace(/\.html$/i, '')
    draft.templateSchemas[clean] = { label, description: '', display: 'list', fields: [] }
    expandedCards[`tpl:${clean}`] = true
    cardViews[`tpl:${clean}`] = 'split'
    if (!path) newTemplatePath = ''
  }

  function addShortcode() {
    const name = newScName.trim().replace(/[^\w-]/g, '')
    if (!name) return
    if (draft.shortcodeSchemas[name]) {
      notify(`Shortcode "${name}" already exists.`, 'warn')
      return
    }
    draft.shortcodeSchemas[name] = { selfClosing: true, display: 'list', params: [] }
    expandedCards[`sc:${name}`] = true
    cardViews[`sc:${name}`] = 'split'
    newScName = ''
  }

  async function runInfer() {
    inferring = true
    try {
      const fileMap: Record<string, string> = { ...(app.repo?.files || {}) }
      for (const p of allPaths()) {
        if (!(p in fileMap)) fileMap[p] = ''
      }
      const next = await inferSchemas(fileMap, clone(draft), (p) => readText(p))
      draft = next
      notify(
        `Inferred ${Object.keys(next.dataSchemas || {}).length} data schemas, ${Object.keys(next.templateSchemas || {}).length} templates, and ${Object.keys(next.shortcodeSchemas).length} shortcodes.`,
        'ok',
      )
    } catch (e: any) {
      notify(e?.message || 'Inference failed.', 'err')
    } finally {
      inferring = false
    }
  }

  async function saveAll() {
    await saveSchemaChanges(draft)
  }

  const tabHint: Record<typeof tab, string> = {
    data: 'Control how YAML, TOML, and JSON files under your data folder render as structured forms.',
    templates: 'Define frontmatter fields for Hugo layout templates. Saves straight into the template comment header.',
    shortcodes: 'Configure parameters and inner block display mode for shortcodes inside the Markdown editor.',
  }
</script>

{#snippet cardModeSwitch(id: string)}
  {@const view = getCardView(id)}
  <div class="segmented" role="group" aria-label="Card view mode">
    {#each [['edit', 'Edit'], ['split', 'Split'], ['preview', 'Preview']] as [v, lbl] (v)}
      <button
        type="button"
        class="seg-btn"
        class:active={view === v}
        onclick={(e) => {
          e.stopPropagation()
          setCardView(id, v as CardView)
        }}
      >
        {lbl}
      </button>
    {/each}
  </div>
{/snippet}

<div class="container stack" style="gap: 12px">
  <div class="page-head" style="margin-bottom: 0">
    <div>
      <h1>Schemas</h1>
      <p class="page-sub">Design forms, choose display modes (including Carousel / Slides), and preview them live</p>
    </div>
    <div class="row">
      <button type="button" class="btn" disabled={inferring || !!app.repo?.at} onclick={runInfer}>
        <Icon name="sparkles" size={14} />
        <span>{inferring ? 'Inferring...' : 'Infer from repo'}</span>
      </button>
      <button type="button" class="btn btn-primary" disabled={!!app.repo?.at} onclick={saveAll}>
        <Icon name="save" size={14} />
        <span>Save to drafts</span>
      </button>
    </div>
  </div>

  <div class="spread" style="border-bottom: 1px solid var(--border); gap: 8px">
    <div class="tabs" style="margin-bottom: 0; border-bottom: 0">
      {#each [
        ['data', `Data files (${dataEntries.length})`, 'files'],
        ['templates', `Templates (${templateEntries.length})`, 'layout'],
        ['shortcodes', `Shortcodes (${scEntries.length})`, 'code'],
      ] as [id, lbl, ic] (id)}
        <button
          type="button"
          class={['tab-btn row', tab === id && 'active']}
          style="gap: 6px; flex-wrap: nowrap"
          onclick={() => {
            tab = id as typeof tab
            query = ''
          }}
        >
          <Icon name={ic as IconName} size={13} />
          <span>{lbl}</span>
        </button>
      {/each}
    </div>

    {#if activeKeys.length > 1 || query}
      <div class="row" style="gap: 6px; padding-bottom: 6px; flex-wrap: nowrap">
        <div class="schema-search">
          <Icon name="search" size={13} />
          <input class="input input-sm" placeholder="Filter..." bind:value={query} aria-label="Filter schemas" />
        </div>
        <button type="button" class="btn btn-ghost btn-sm" onclick={() => setAllExpanded(true)}>Expand all</button>
        <button type="button" class="btn btn-ghost btn-sm" onclick={() => setAllExpanded(false)}>Collapse all</button>
      </div>
    {/if}
  </div>

  <p class="small muted" style="margin: -4px 0 0">{tabHint[tab]}</p>

  {#if tab === 'data'}
    <div class="stack">
      <div class="card stack" style="padding: 12px; gap: 8px">
        <div class="row">
          <input
            class="input mono"
            style="max-width: 300px"
            placeholder={`${draft.dataPath}/site.yaml`}
            list="dw-data-files"
            bind:value={newDataKey}
            onkeydown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addDataSchema() } }}
          />
          <button type="button" class="btn btn-primary" disabled={!newDataKey.trim()} onclick={() => addDataSchema()}>
            <Icon name="plus" size={13} />
            <span>Add data schema</span>
          </button>
        </div>
        <datalist id="dw-data-files">
          {#each discoveredDataFiles as df (df)}
            <option value={df}></option>
          {/each}
        </datalist>

        {#if discoveredDataFiles.some((df) => !(draft.dataSchemas && df in draft.dataSchemas))}
          <div class="row" style="gap: 6px">
            <span class="muted small">Detected:</span>
            {#each discoveredDataFiles.filter((df) => !(draft.dataSchemas && df in draft.dataSchemas)).slice(0, 10) as df (df)}
              <button type="button" class="btn btn-ghost btn-sm mono" onclick={() => addDataSchema(df)}>
                <Icon name="plus" size={11} />
                <span>{df}</span>
              </button>
            {/each}
          </div>
        {/if}
      </div>

      {#if !dataEntries.length}
        <div class="card muted small" style="padding: 32px; text-align: center">
          No data file schemas yet. Add a file path above or click <strong>Infer from repo</strong>.
        </div>
      {:else if !filteredData.length}
        <div class="card muted small" style="padding: 20px; text-align: center">
          No data schemas match "{query}".
        </div>
      {/if}

      {#each filteredData as [key, ds], i (key)}
        {@const cardId = `data:${key}`}
        {@const open = isCardOpen(cardId, i, filteredData.length)}
        {@const view = getCardView(cardId)}
        {@const fieldCount = ds.fields?.length || 0}
        <div class="card schema-card">
          <div class="schema-card-head">
            <button
              type="button"
              class="schema-card-toggle"
              aria-expanded={open}
              onclick={() => toggleCard(cardId, open)}
            >
              <Icon name={open ? 'chevron-down' : 'chevron-right'} size={14} />
              <Icon name="files" size={14} />
              <span class="schema-card-title">{ds.label || key}</span>
              {#if ds.label}<span class="muted small mono schema-card-path">{key}</span>{/if}
              <span class="count tabular">{fieldCount} {fieldCount === 1 ? 'field' : 'fields'}</span>
              <span class="tag">{NAV_MODE_LABELS[ds.display || 'list']}</span>
            </button>
            <div class="row" style="gap: 4px; flex-wrap: nowrap">
              {@render cardModeSwitch(cardId)}
              {#if paths.includes(key)}
                <button
                  type="button"
                  class="btn btn-ghost btn-sm"
                  title="Open data file"
                  onclick={() => go(`edit/${encodeURIComponent(key)}`)}
                >
                  <Icon name="edit" size={13} />
                  <span>Open</span>
                </button>
              {/if}
              <button
                type="button"
                class="btn btn-ghost btn-sm btn-icon"
                title="Remove schema"
                aria-label={`Remove schema for ${key}`}
                style="color: var(--danger)"
                onclick={() => {
                  delete draft.dataSchemas![key]
                  delete expandedCards[cardId]
                }}
              >
                <Icon name="trash" size={13} />
              </button>
            </div>
          </div>

          {#if open}
            <div class={['schema-card-body', view === 'split' && 'schema-split']}>
              {#if view !== 'preview'}
                <div class="stack" style="min-width: 0">
                  <div class="grid-form">
                    <div>
                      <label class="field-label" for={`dl-${key}`}>Label</label>
                      <input id={`dl-${key}`} class="input" placeholder="e.g. Site Settings" bind:value={ds.label} />
                    </div>
                    <div>
                      <label class="field-label" for={`ddisp-${key}`}>Display mode</label>
                      <select
                        id={`ddisp-${key}`}
                        class="select"
                        value={ds.display || 'list'}
                        onchange={(e) => (ds.display = (e.currentTarget as HTMLSelectElement).value as NavDisplayMode)}
                      >
                        {#each NAV_MODES as m (m)}<option value={m}>{NAV_MODE_LABELS[m]}</option>{/each}
                      </select>
                    </div>
                    <div>
                      <label class="field-label" for={`ddesc-${key}`}>Description</label>
                      <input id={`ddesc-${key}`} class="input" placeholder="Shown above the form" bind:value={ds.description} />
                    </div>
                  </div>

                  <div style="border-top: 1px solid var(--border); padding-top: 10px">
                    <div class="spread" style="margin-bottom: 8px">
                      <span class="field-label" style="margin: 0">Fields ({fieldCount})</span>
                      <button type="button" class="btn btn-sm" onclick={() => addField((ds.fields ||= []), cardId)}>
                        <Icon name="plus" size={13} />
                        <span>Add field</span>
                      </button>
                    </div>
                    <SchemaFieldList fields={(ds.fields ||= [])} showPlaceholder showPattern addLabel="Field" />
                  </div>
                </div>
              {/if}

              {#if view !== 'edit'}
                <div style="min-width: 0">
                  <SchemaPreview
                    title={ds.label || key}
                    description={ds.description}
                    display={ds.display || 'list'}
                    fields={ds.fields || []}
                    kind="data"
                  />
                </div>
              {/if}
            </div>
          {/if}
        </div>
      {/each}
    </div>

  {:else if tab === 'templates'}
    <div class="stack">
      <div class="card stack" style="padding: 12px; gap: 8px">
        <div class="row">
          <input
            class="input mono"
            style="max-width: 320px"
            placeholder={`${draft.layoutsPath}/_default/single.html`}
            list="dw-template-files"
            bind:value={newTemplatePath}
            onkeydown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addTemplateSchema() } }}
          />
          <button type="button" class="btn btn-primary" disabled={!newTemplatePath.trim()} onclick={() => addTemplateSchema()}>
            <Icon name="plus" size={13} />
            <span>Add template schema</span>
          </button>
        </div>
        <datalist id="dw-template-files">
          {#each discoveredTemplates as tp (tp)}
            <option value={tp}></option>
          {/each}
        </datalist>

        {#if discoveredTemplates.some((tp) => !(draft.templateSchemas && tp in draft.templateSchemas))}
          <div class="row" style="gap: 6px">
            <span class="muted small">Detected:</span>
            {#each discoveredTemplates.filter((tp) => !(draft.templateSchemas && tp in draft.templateSchemas)).slice(0, 10) as tp (tp)}
              <button type="button" class="btn btn-ghost btn-sm mono" onclick={() => addTemplateSchema(tp)}>
                <Icon name="plus" size={11} />
                <span>{tp}</span>
              </button>
            {/each}
          </div>
        {/if}
      </div>

      {#if !templateEntries.length}
        <div class="card muted small" style="padding: 32px; text-align: center">
          No template schemas yet. Select a detected layout file above or click <strong>Infer from repo</strong>.
        </div>
      {:else if !filteredTemplates.length}
        <div class="card muted small" style="padding: 20px; text-align: center">
          No template schemas match "{query}".
        </div>
      {/if}

      {#each filteredTemplates as [path, ts], i (path)}
        {@const cardId = `tpl:${path}`}
        {@const open = isCardOpen(cardId, i, filteredTemplates.length)}
        {@const view = getCardView(cardId)}
        {@const fieldCount = ts.fields?.length || 0}
        <div class="card schema-card">
          <div class="schema-card-head">
            <button
              type="button"
              class="schema-card-toggle"
              aria-expanded={open}
              onclick={() => toggleCard(cardId, open)}
            >
              <Icon name={open ? 'chevron-down' : 'chevron-right'} size={14} />
              <Icon name="layout" size={14} />
              <span class="schema-card-title">{ts.label || path}</span>
              {#if ts.label}<span class="muted small mono schema-card-path">{path}</span>{/if}
              <span class="count tabular">{fieldCount} {fieldCount === 1 ? 'field' : 'fields'}</span>
              <span class="tag">{NAV_MODE_LABELS[ts.display || 'list']}</span>
            </button>
            <div class="row" style="gap: 4px; flex-wrap: nowrap">
              {@render cardModeSwitch(cardId)}
              {#if paths.includes(path)}
                <button
                  type="button"
                  class="btn btn-ghost btn-sm"
                  title="Edit template file"
                  onclick={() => go(`raw/${encodeURIComponent(path)}`)}
                >
                  <Icon name="code" size={13} />
                  <span>Open</span>
                </button>
              {/if}
              <button
                type="button"
                class="btn btn-ghost btn-sm btn-icon"
                title="Remove schema"
                aria-label={`Remove schema for ${path}`}
                style="color: var(--danger)"
                onclick={() => {
                  delete draft.templateSchemas![path]
                  delete expandedCards[cardId]
                }}
              >
                <Icon name="trash" size={13} />
              </button>
            </div>
          </div>

          {#if open}
            <div class={['schema-card-body', view === 'split' && 'schema-split']}>
              {#if view !== 'preview'}
                <div class="stack" style="min-width: 0">
                  <div class="grid-form">
                    <div>
                      <label class="field-label" for={`tl-${path}`}>Label</label>
                      <input id={`tl-${path}`} class="input" placeholder="e.g. Article" bind:value={ts.label} />
                    </div>
                    <div>
                      <label class="field-label" for={`tdisp-${path}`}>Display mode</label>
                      <select
                        id={`tdisp-${path}`}
                        class="select"
                        value={ts.display || 'list'}
                        onchange={(e) => (ts.display = (e.currentTarget as HTMLSelectElement).value as NavDisplayMode)}
                      >
                        {#each NAV_MODES as m (m)}<option value={m}>{NAV_MODE_LABELS[m]}</option>{/each}
                      </select>
                    </div>
                    <div>
                      <label class="field-label" for={`tdesc-${path}`}>Description</label>
                      <input id={`tdesc-${path}`} class="input" placeholder="Shown above frontmatter" bind:value={ts.description} />
                    </div>
                  </div>

                  <div style="border-top: 1px solid var(--border); padding-top: 10px">
                    <div class="spread" style="margin-bottom: 8px">
                      <span class="field-label" style="margin: 0">Template fields ({fieldCount})</span>
                      <button type="button" class="btn btn-sm" onclick={() => addField((ts.fields ||= []), cardId)}>
                        <Icon name="plus" size={13} />
                        <span>Add field</span>
                      </button>
                    </div>
                    <SchemaFieldList fields={(ts.fields ||= [])} showPlaceholder addLabel="Field" />
                  </div>
                </div>
              {/if}

              {#if view !== 'edit'}
                <div style="min-width: 0">
                  <SchemaPreview
                    title={ts.label || path}
                    description={ts.description}
                    display={ts.display || 'list'}
                    fields={ts.fields || []}
                    kind="template"
                  />
                </div>
              {/if}
            </div>
          {/if}
        </div>
      {/each}
    </div>

  {:else if tab === 'shortcodes'}
    <div class="stack">
      <div class="card" style="padding: 12px">
        <div class="row">
          <input
            class="input mono"
            style="max-width: 240px"
            placeholder="New shortcode name"
            bind:value={newScName}
            onkeydown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addShortcode() } }}
          />
          <button type="button" class="btn btn-primary" disabled={!newScName.trim()} onclick={addShortcode}>
            <Icon name="plus" size={13} />
            <span>Add shortcode</span>
          </button>
        </div>
      </div>

      {#if !scEntries.length}
        <div class="card muted small" style="padding: 32px; text-align: center">
          No shortcode schemas yet. Add a shortcode name above or click <strong>Infer from repo</strong>.
        </div>
      {:else if !filteredSc.length}
        <div class="card muted small" style="padding: 20px; text-align: center">
          No shortcodes match "{query}".
        </div>
      {/if}

      {#each filteredSc as [name, sc], i (name)}
        {@const cardId = `sc:${name}`}
        {@const open = isCardOpen(cardId, i, filteredSc.length)}
        {@const view = getCardView(cardId)}
        {@const paramCount = sc.params?.length || 0}
        <div class="card schema-card">
          <div class="schema-card-head">
            <button
              type="button"
              class="schema-card-toggle"
              aria-expanded={open}
              onclick={() => toggleCard(cardId, open)}
            >
              <Icon name={open ? 'chevron-down' : 'chevron-right'} size={14} />
              <Icon name="code" size={14} />
              <span class="schema-card-title mono">{name}</span>
              <span class="count tabular">{paramCount} {paramCount === 1 ? 'param' : 'params'}</span>
              <span class="tag">{sc.selfClosing ? 'Self-closing' : NAV_MODE_LABELS[sc.display || 'list']}</span>
            </button>
            <div class="row" style="gap: 4px; flex-wrap: nowrap">
              {@render cardModeSwitch(cardId)}
              <button
                type="button"
                class="btn btn-ghost btn-sm btn-icon"
                title="Remove shortcode"
                aria-label={`Remove shortcode ${name}`}
                style="color: var(--danger)"
                onclick={() => {
                  delete draft.shortcodeSchemas[name]
                  delete expandedCards[cardId]
                }}
              >
                <Icon name="trash" size={13} />
              </button>
            </div>
          </div>

          {#if open}
            <div class={['schema-card-body', view === 'split' && 'schema-split']}>
              {#if view !== 'preview'}
                <div class="stack" style="min-width: 0">
                  <div class="grid-form">
                    <div>
                      <label class="field-label" for={`sd-${name}`}>Child display mode</label>
                      <select
                        id={`sd-${name}`}
                        class="select"
                        value={sc.display || 'list'}
                        onchange={(e) => (sc.display = (e.currentTarget as HTMLSelectElement).value as NavDisplayMode)}
                      >
                        {#each NAV_MODES as m (m)}<option value={m}>{NAV_MODE_LABELS[m]}</option>{/each}
                      </select>
                    </div>
                    <div>
                      <label class="field-label" for={`sdesc-${name}`}>Description</label>
                      <input id={`sdesc-${name}`} class="input" placeholder="Short helper note" bind:value={sc.description} />
                    </div>
                    <label class="row small" style="padding-top: 20px; cursor: pointer">
                      <input type="checkbox" bind:checked={sc.selfClosing} />
                      <span>Self-closing</span>
                    </label>
                  </div>

                  <div style="border-top: 1px solid var(--border); padding-top: 10px">
                    <div class="spread" style="margin-bottom: 8px">
                      <span class="field-label" style="margin: 0">Parameters ({paramCount})</span>
                      <button type="button" class="btn btn-sm" onclick={() => addField((sc.params ||= []), cardId)}>
                        <Icon name="plus" size={13} />
                        <span>Add param</span>
                      </button>
                    </div>
                    <SchemaFieldList fields={(sc.params ||= [])} showPlaceholder={false} addLabel="Param" />
                  </div>
                </div>
              {/if}

              {#if view !== 'edit'}
                <div style="min-width: 0">
                  <SchemaPreview
                    title={name}
                    description={sc.description}
                    display={sc.display || 'list'}
                    fields={sc.params || []}
                    kind="shortcode"
                    selfClosing={sc.selfClosing !== false}
                  />
                </div>
              {/if}
            </div>
          {/if}
        </div>
      {/each}
    </div>
  {/if}
</div>
