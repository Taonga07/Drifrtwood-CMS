<script lang="ts">
  import Icon, { type IconName } from './Icon.svelte'
  import { clone } from './frontmatter'
  import { inferSchemas } from './infer'
  import { isTemplateLayout } from './schema'
  import { allPaths, app, getEffectiveSchema, go, notify, readText, saveSchemaChanges } from './store.svelte'
  import type { CmsConfig, FieldSchema, FieldType, NavDisplayMode } from './types'

  const FIELD_TYPES: FieldType[] = ['string', 'text', 'number', 'boolean', 'date', 'list', 'select', 'color']
  const NAV_MODES: NavDisplayMode[] = ['list', 'tabs', 'collapse', 'steps', 'menu', 'segmented']

  let tab = $state<'collections' | 'data' | 'templates' | 'shortcodes' | 'raw'>('collections')
  let draft = $state<CmsConfig>(clone(getEffectiveSchema()))
  let rawJson = $state('')
  let inferring = $state(false)

  let newDataKey = $state('')
  let newTemplatePath = $state('')
  let newScName = $state('')

  let paths = $derived(allPaths())
  let dataEntries = $derived(Object.entries(draft.dataSchemas || {}))
  let templateEntries = $derived(Object.entries(draft.templateSchemas || {}))
  let scEntries = $derived(Object.entries(draft.shortcodeSchemas || {}))

  let discoveredDataFiles = $derived(
    paths.filter((p) => {
      const prefix = draft.dataPath.replace(/\/+$/, '') + '/'
      return p.startsWith(prefix) && /\.(ya?ml|toml|json)$/i.test(p)
    }),
  )
  let discoveredTemplates = $derived(paths.filter(isTemplateLayout))

  $effect(() => {
    if (tab === 'raw') rawJson = JSON.stringify(draft, null, 2)
  })

  function addField(list: FieldSchema[]) {
    list.push({ key: '', label: '', type: 'string' })
  }

  function addCollection() {
    draft.collections.push({
      id: `col-${draft.collections.length + 1}`,
      label: 'New collection',
      pathPrefix: draft.contentPath,
      visible: true,
      fields: [],
    })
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
    newScName = ''
  }

  async function runInfer() {
    inferring = true
    try {
      const next = await inferSchemas(app.repo!.files, clone(draft), (p) => readText(p))
      draft = next
      if (tab === 'raw') rawJson = JSON.stringify(next, null, 2)
      notify(
        `Inferred ${next.collections.length} collections, ${Object.keys(next.dataSchemas || {}).length} data schemas, and ${Object.keys(next.shortcodeSchemas).length} shortcodes.`,
        'ok',
      )
    } catch (e: any) {
      notify(e?.message || 'Inference failed.', 'err')
    } finally {
      inferring = false
    }
  }

  async function saveAll() {
    try {
      const toSave = tab === 'raw' ? JSON.parse(rawJson) : draft
      await saveSchemaChanges(toSave)
    } catch (e: any) {
      notify('Invalid JSON: ' + e.message, 'err')
    }
  }
</script>

<div class="container stack" style="gap: 10px">
  <div class="page-head" style="margin-bottom: 0">
    <div>
      <h1>Schemas</h1>
      <p class="page-sub">Define forms and structure for collections, data files, templates, and shortcodes</p>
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

  <div class="tabs">
    {#each [
      ['collections', 'Collections', 'folder'],
      ['data', 'Data files', 'files'],
      ['templates', 'Templates', 'layout'],
      ['shortcodes', 'Shortcodes', 'code'],
      ['raw', 'Raw JSON', 'braces'],
    ] as [id, lbl, ic] (id)}
      <button
        type="button"
        class={['tab-btn row', tab === id && 'active']}
        style="gap: 6px; flex-wrap: nowrap"
        onclick={() => (tab = id as typeof tab)}
      >
        <Icon name={ic as IconName} size={13} />
        <span>{lbl}</span>
      </button>
    {/each}
  </div>

  {#if tab === 'collections'}
    <div class="stack">
      {#each draft.collections as col, ci (ci)}
        <div class="card stack">
          <div class="spread">
            <strong>{col.label || col.id || `Collection ${ci + 1}`}</strong>
            <button type="button" class="btn btn-ghost btn-sm" style="color: var(--danger)" onclick={() => draft.collections.splice(ci, 1)}>
              <Icon name="trash" size={13} />
              <span>Remove</span>
            </button>
          </div>
          <div class="grid-form">
            <div><label class="field-label" for={`cid-${ci}`}>ID</label><input id={`cid-${ci}`} class="input mono" bind:value={col.id} /></div>
            <div><label class="field-label" for={`cl-${ci}`}>Label</label><input id={`cl-${ci}`} class="input" bind:value={col.label} /></div>
            <div><label class="field-label" for={`cp-${ci}`}>Path prefix</label><input id={`cp-${ci}`} class="input mono" bind:value={col.pathPrefix} /></div>
            <div><label class="field-label" for={`cg-${ci}`}>Group</label><input id={`cg-${ci}`} class="input" bind:value={col.group} placeholder="Optional group" /></div>
            <div><label class="field-label" for={`cn-${ci}`}>New file path</label><input id={`cn-${ci}`} class="input mono" bind:value={col.newFilePath} placeholder={col.pathPrefix} /></div>
            <label class="row small" style="padding-top: 20px; cursor: pointer">
              <input type="checkbox" checked={col.visible !== false} onchange={(e) => (col.visible = (e.currentTarget as HTMLInputElement).checked)} />
              <span>Visible in sidebar</span>
            </label>
          </div>

          <div style="border-top: 1px solid var(--border); padding-top: 10px">
            <div class="spread" style="margin-bottom: 8px">
              <span class="field-label" style="margin: 0">Frontmatter fields</span>
              <button type="button" class="btn btn-sm" onclick={() => addField((col.fields ||= []))}>
                <Icon name="plus" size={13} />
                <span>Field</span>
              </button>
            </div>
            <div class="stack" style="gap: 6px">
              {#each col.fields || [] as f, fi (fi)}
                <div class="row" style="gap: 6px">
                  <input class="input input-sm mono" style="width: 120px" placeholder="key" bind:value={f.key} />
                  <input class="input input-sm" style="width: 130px" placeholder="Label" bind:value={f.label} />
                  <select class="select select-sm" style="width: 105px" bind:value={f.type}>
                    {#each FIELD_TYPES as t (t)}<option value={t}>{t}</option>{/each}
                  </select>
                  <input class="input input-sm" style="flex: 1; min-width: 110px" placeholder="Placeholder" bind:value={f.placeholder} />
                  <input class="input input-sm mono" style="width: 120px" placeholder="Regex pattern" bind:value={f.pattern} />
                  <label class="row small muted"><input type="checkbox" bind:checked={f.required} /> Req</label>
                  <button type="button" class="btn btn-ghost btn-sm" aria-label="Remove field" style="color: var(--danger)" onclick={() => col.fields?.splice(fi, 1)}>
                    <Icon name="x" size={13} />
                  </button>
                </div>
              {/each}
            </div>
          </div>
        </div>
      {/each}
      <div>
        <button type="button" class="btn" onclick={addCollection}>
          <Icon name="plus" size={13} />
          <span>Add collection</span>
        </button>
      </div>
    </div>

  {:else if tab === 'data'}
    <div class="stack">
      <div class="card stack" style="padding: 12px">
        <div class="row">
          <input
            class="input mono"
            style="max-width: 300px"
            placeholder={`${draft.dataPath}/site.yaml`}
            list="dw-data-files"
            bind:value={newDataKey}
            onkeydown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addDataSchema() } }}
          />
          <button type="button" class="btn" disabled={!newDataKey.trim()} onclick={() => addDataSchema()}>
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
            <span class="muted small">Detected files:</span>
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
        <div class="card muted small" style="padding: 28px; text-align: center">
          No data file schemas yet. Add a file path above or click <strong>Infer from repo</strong>.
        </div>
      {/if}

      {#each dataEntries as [key, ds] (key)}
        <div class="card stack">
          <div class="spread">
            <div class="row">
              <Icon name="files" size={14} />
              <strong class="mono">{key}</strong>
            </div>
            <div class="row" style="gap: 4px">
              {#if paths.includes(key)}
                <button type="button" class="btn btn-ghost btn-sm" onclick={() => go(`edit/${encodeURIComponent(key)}`)}>
                  <Icon name="edit" size={13} />
                  <span>Open file</span>
                </button>
              {/if}
              <button type="button" class="btn btn-ghost btn-sm" style="color: var(--danger)" onclick={() => delete draft.dataSchemas![key]}>
                <Icon name="trash" size={13} />
                <span>Remove</span>
              </button>
            </div>
          </div>

          <div class="grid-form">
            <div><label class="field-label" for={`dl-${key}`}>Label</label><input id={`dl-${key}`} class="input" bind:value={ds.label} /></div>
            <div>
              <label class="field-label" for={`ddisp-${key}`}>Display mode</label>
              <select id={`ddisp-${key}`} class="select" bind:value={ds.display}>
                {#each NAV_MODES as m (m)}<option value={m}>{m}</option>{/each}
              </select>
            </div>
            <div><label class="field-label" for={`ddesc-${key}`}>Description</label><input id={`ddesc-${key}`} class="input" bind:value={ds.description} /></div>
          </div>

          <div style="border-top: 1px solid var(--border); padding-top: 10px">
            <div class="spread" style="margin-bottom: 8px">
              <span class="field-label" style="margin: 0">Fields</span>
              <button type="button" class="btn btn-sm" onclick={() => addField((ds.fields ||= []))}>
                <Icon name="plus" size={13} />
                <span>Field</span>
              </button>
            </div>
            <div class="stack" style="gap: 6px">
              {#each ds.fields || [] as f, fi (fi)}
                <div class="row" style="gap: 6px">
                  <input class="input input-sm mono" style="width: 120px" placeholder="key" bind:value={f.key} />
                  <input class="input input-sm" style="width: 130px" placeholder="Label" bind:value={f.label} />
                  <select class="select select-sm" style="width: 105px" bind:value={f.type}>
                    {#each FIELD_TYPES as t (t)}<option value={t}>{t}</option>{/each}
                  </select>
                  <input class="input input-sm" style="flex: 1; min-width: 110px" placeholder="Placeholder" bind:value={f.placeholder} />
                  <label class="row small muted"><input type="checkbox" bind:checked={f.required} /> Req</label>
                  <button type="button" class="btn btn-ghost btn-sm" aria-label="Remove field" style="color: var(--danger)" onclick={() => ds.fields?.splice(fi, 1)}>
                    <Icon name="x" size={13} />
                  </button>
                </div>
              {/each}
            </div>
          </div>
        </div>
      {/each}
    </div>

  {:else if tab === 'templates'}
    <div class="stack">
      <div class="card stack" style="padding: 12px">
        <div class="row">
          <input
            class="input mono"
            style="max-width: 320px"
            placeholder={`${draft.layoutsPath}/_default/single.html`}
            list="dw-template-files"
            bind:value={newTemplatePath}
            onkeydown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addTemplateSchema() } }}
          />
          <button type="button" class="btn" disabled={!newTemplatePath.trim()} onclick={() => addTemplateSchema()}>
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
            <span class="muted small">Detected templates:</span>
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
        <div class="card muted small" style="padding: 28px; text-align: center">
          No template schemas yet. Select a detected layout file above or add one manually. Schemas save directly into the template's Hugo comment header.
        </div>
      {/if}

      {#each templateEntries as [path, ts] (path)}
        <div class="card stack">
          <div class="spread">
            <div class="row">
              <Icon name="layout" size={14} />
              <strong class="mono">{path}</strong>
            </div>
            <div class="row" style="gap: 4px">
              {#if paths.includes(path)}
                <button type="button" class="btn btn-ghost btn-sm" onclick={() => go(`raw/${encodeURIComponent(path)}`)}>
                  <Icon name="code" size={13} />
                  <span>Edit template</span>
                </button>
              {/if}
              <button type="button" class="btn btn-ghost btn-sm" style="color: var(--danger)" onclick={() => delete draft.templateSchemas![path]}>
                <Icon name="trash" size={13} />
                <span>Remove</span>
              </button>
            </div>
          </div>

          <div class="grid-form">
            <div><label class="field-label" for={`tl-${path}`}>Label</label><input id={`tl-${path}`} class="input" bind:value={ts.label} /></div>
            <div>
              <label class="field-label" for={`tdisp-${path}`}>Display mode</label>
              <select id={`tdisp-${path}`} class="select" bind:value={ts.display}>
                {#each NAV_MODES as m (m)}<option value={m}>{m}</option>{/each}
              </select>
            </div>
            <div><label class="field-label" for={`tdesc-${path}`}>Description</label><input id={`tdesc-${path}`} class="input" bind:value={ts.description} /></div>
          </div>

          <div style="border-top: 1px solid var(--border); padding-top: 10px">
            <div class="spread" style="margin-bottom: 8px">
              <span class="field-label" style="margin: 0">Template fields</span>
              <button type="button" class="btn btn-sm" onclick={() => addField((ts.fields ||= []))}>
                <Icon name="plus" size={13} />
                <span>Field</span>
              </button>
            </div>
            <div class="stack" style="gap: 6px">
              {#each ts.fields || [] as f, fi (fi)}
                <div class="row" style="gap: 6px">
                  <input class="input input-sm mono" style="width: 120px" placeholder="key" bind:value={f.key} />
                  <input class="input input-sm" style="width: 130px" placeholder="Label" bind:value={f.label} />
                  <select class="select select-sm" style="width: 105px" bind:value={f.type}>
                    {#each FIELD_TYPES as t (t)}<option value={t}>{t}</option>{/each}
                  </select>
                  <input class="input input-sm" style="flex: 1; min-width: 110px" placeholder="Placeholder" bind:value={f.placeholder} />
                  <label class="row small muted"><input type="checkbox" bind:checked={f.required} /> Req</label>
                  <button type="button" class="btn btn-ghost btn-sm" aria-label="Remove field" style="color: var(--danger)" onclick={() => ts.fields?.splice(fi, 1)}>
                    <Icon name="x" size={13} />
                  </button>
                </div>
              {/each}
            </div>
          </div>
        </div>
      {/each}
    </div>

  {:else if tab === 'shortcodes'}
    <div class="stack">
      <div class="row">
        <input
          class="input mono"
          style="max-width: 220px"
          placeholder="New shortcode name"
          bind:value={newScName}
          onkeydown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addShortcode() } }}
        />
        <button type="button" class="btn" disabled={!newScName.trim()} onclick={addShortcode}>
          <Icon name="plus" size={13} />
          <span>Add shortcode</span>
        </button>
      </div>
      {#each scEntries as [name, sc] (name)}
        <div class="card stack">
          <div class="spread">
            <div class="row">
              <Icon name="code" size={14} />
              <strong class="mono">{name}</strong>
            </div>
            <button type="button" class="btn btn-ghost btn-sm" style="color: var(--danger)" onclick={() => delete draft.shortcodeSchemas[name]}>
              <Icon name="trash" size={13} />
              <span>Remove</span>
            </button>
          </div>
          <div class="grid-form">
            <div>
              <label class="field-label" for={`sd-${name}`}>Child display mode</label>
              <select id={`sd-${name}`} class="select" bind:value={sc.display}>
                {#each NAV_MODES as m (m)}<option value={m}>{m}</option>{/each}
              </select>
            </div>
            <div>
              <label class="field-label" for={`sdesc-${name}`}>Description</label>
              <input id={`sdesc-${name}`} class="input" bind:value={sc.description} />
            </div>
            <label class="row small" style="padding-top: 20px; cursor: pointer">
              <input type="checkbox" bind:checked={sc.selfClosing} />
              <span>Self-closing</span>
            </label>
          </div>
          <div style="border-top: 1px solid var(--border); padding-top: 10px">
            <div class="spread" style="margin-bottom: 8px">
              <span class="field-label" style="margin: 0">Parameters</span>
              <button type="button" class="btn btn-sm" onclick={() => addField((sc.params ||= []))}>
                <Icon name="plus" size={13} />
                <span>Param</span>
              </button>
            </div>
            <div class="stack" style="gap: 6px">
              {#each sc.params || [] as f, fi (fi)}
                <div class="row" style="gap: 6px">
                  <input class="input input-sm mono" style="width: 120px" placeholder="key" bind:value={f.key} />
                  <input class="input input-sm" style="width: 130px" placeholder="Label" bind:value={f.label} />
                  <select class="select select-sm" style="width: 105px" bind:value={f.type}>
                    {#each FIELD_TYPES as t (t)}<option value={t}>{t}</option>{/each}
                  </select>
                  <label class="row small muted"><input type="checkbox" bind:checked={f.required} /> Req</label>
                  <button type="button" class="btn btn-ghost btn-sm" aria-label="Remove parameter" style="color: var(--danger)" onclick={() => sc.params?.splice(fi, 1)}>
                    <Icon name="x" size={13} />
                  </button>
                </div>
              {/each}
            </div>
          </div>
        </div>
      {/each}
    </div>

  {:else}
    <textarea class="textarea textarea-mono" style="min-height: 60vh" bind:value={rawJson}></textarea>
  {/if}
</div>
