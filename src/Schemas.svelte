<script lang="ts">
  import DataTree from './DataTree.svelte'
  import { HUGO_CONFIG_FILES, detectDataFormat, parseDataFile, stringifyDataFile } from './frontmatter'
  import { inferSchemas } from './infer'
  import { allPaths, app, getEffectiveSchema, notify, readText, saveDraft, saveSchemaChanges } from './store.svelte'
  import type { CmsConfig, FieldSchema, FieldType, NavDisplayMode } from './types'

  const FIELD_TYPES: FieldType[] = ['string', 'text', 'number', 'boolean', 'date', 'list', 'select', 'color']
  const NAV_MODES: NavDisplayMode[] = ['list', 'tabs', 'collapse', 'steps', 'menu', 'segmented']

  let tab = $state<'collections' | 'shortcodes' | 'dashboard' | 'cms' | 'theme' | 'hugo' | 'raw'>('collections')
  let draft = $state<CmsConfig>(structuredClone(getEffectiveSchema()))
  let rawJson = $state('')
  let inferring = $state(false)

  // Hugo config state
  let hugoFiles = $derived(
    HUGO_CONFIG_FILES.filter((p) => allPaths().includes(p)),
  )
  let activeHugoPath = $state('')
  let hugoText = $state('')
  let hugoMode = $state<'gui' | 'raw'>('gui')

  $effect(() => {
    const first = hugoFiles[0] || ''
    if (!activeHugoPath && first) activeHugoPath = first
  })

  $effect(() => {
    if (tab === 'hugo' && activeHugoPath) {
      readText(activeHugoPath).then((t) => (hugoText = t))
    }
  })

  $effect(() => {
    if (tab === 'raw') rawJson = JSON.stringify(draft, null, 2)
  })

  let scEntries = $derived(Object.entries(draft.shortcodeSchemas || {}))
  let newScName = $state('')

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

  function addShortcode() {
    const name = newScName.trim().replace(/[^\w-]/g, '')
    if (!name || draft.shortcodeSchemas[name]) return
    draft.shortcodeSchemas[name] = { selfClosing: true, display: 'list', params: [] }
    newScName = ''
  }

  async function runInfer() {
    inferring = true
    try {
      const next = await inferSchemas(app.repo!.files, structuredClone(draft), (p) => readText(p))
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

  function saveHugo() {
    if (!activeHugoPath) return
    saveDraft(activeHugoPath, hugoText)
    notify(`Saved ${activeHugoPath} to drafts`, 'ok')
  }

  function createHugoToml() {
    const starter = `baseURL = "https://example.org/"\nlanguageCode = "en-us"\ntitle = "My Hugo Site"\n`
    saveDraft('hugo.toml', starter)
    activeHugoPath = 'hugo.toml'
    hugoText = starter
    notify('Created hugo.toml in drafts', 'ok')
  }

  let hugoFormat = $derived(activeHugoPath ? detectDataFormat(activeHugoPath) || 'toml' : 'toml')
  let hugoParsed = $derived(activeHugoPath ? parseDataFile(hugoText, hugoFormat) : null)
</script>

<div class="container stack" style="gap: 14px">
  <div class="page-head" style="margin-bottom: 0">
    <div>
      <h1>Schemas & Config</h1>
      <p class="page-sub">Collections, shortcodes, dashboard widgets, CMS settings, theme tokens, and Hugo config</p>
    </div>
    <div class="row">
      <button type="button" class="btn" disabled={inferring || !!app.repo?.at} onclick={runInfer}>
        {inferring ? 'Inferring...' : 'Infer from repo'}
      </button>
      <button type="button" class="btn btn-primary" disabled={!!app.repo?.at} onclick={saveAll}>
        Save to drafts
      </button>
    </div>
  </div>

  <div class="tabs">
    {#each [
      ['collections', 'Collections'],
      ['shortcodes', 'Shortcodes'],
      ['dashboard', 'Dashboard'],
      ['cms', 'CMS Config'],
      ['theme', 'Theme'],
      ['hugo', 'Hugo Config'],
      ['raw', 'Raw JSON'],
    ] as [id, lbl] (id)}
      <button type="button" class="tab-btn" class:active={tab === id} onclick={() => (tab = id as typeof tab)}>
        {lbl}
      </button>
    {/each}
  </div>

  {#if tab === 'collections'}
    <div class="stack">
      {#each draft.collections as col, ci (ci)}
        <div class="card stack">
          <div class="spread">
            <strong>{col.label || col.id || `Collection ${ci + 1}`}</strong>
            <button type="button" class="btn btn-ghost btn-sm" style="color: var(--danger)" onclick={() => draft.collections.splice(ci, 1)}>Remove</button>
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
              <button type="button" class="btn btn-sm" onclick={() => addField((col.fields ||= []))}>+ Field</button>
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
                  <button type="button" class="btn btn-ghost btn-sm" style="color: var(--danger)" onclick={() => col.fields?.splice(fi, 1)}>×</button>
                </div>
              {/each}
            </div>
          </div>
        </div>
      {/each}
      <div><button type="button" class="btn" onclick={addCollection}>+ Add collection</button></div>
    </div>

  {:else if tab === 'shortcodes'}
    <div class="stack">
      <div class="row">
        <input class="input mono" style="max-width: 220px" placeholder="New shortcode name" bind:value={newScName} />
        <button type="button" class="btn" disabled={!newScName.trim()} onclick={addShortcode}>+ Add shortcode</button>
      </div>
      {#each scEntries as [name, sc] (name)}
        <div class="card stack">
          <div class="spread">
            <strong class="mono">{name}</strong>
            <button type="button" class="btn btn-ghost btn-sm" style="color: var(--danger)" onclick={() => delete draft.shortcodeSchemas[name]}>Remove</button>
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
              <button type="button" class="btn btn-sm" onclick={() => addField((sc.params ||= []))}>+ Param</button>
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
                  <button type="button" class="btn btn-ghost btn-sm" style="color: var(--danger)" onclick={() => sc.params?.splice(fi, 1)}>×</button>
                </div>
              {/each}
            </div>
          </div>
        </div>
      {/each}
    </div>

  {:else if tab === 'dashboard'}
    <div class="stack">
      {#each draft.widgets as w, wi (wi)}
        <div class="card row">
          <div style="flex: 1"><label class="field-label" for={`wt-${wi}`}>Title</label><input id={`wt-${wi}`} class="input" bind:value={w.title} /></div>
          <div style="flex: 1">
            <label class="field-label" for={`wc-${wi}`}>Collection</label>
            <select id={`wc-${wi}`} class="select" bind:value={w.collectionId}>
              <option value="">Pending changes</option>
              {#each draft.collections as c (c.id)}<option value={c.id}>{c.label}</option>{/each}
            </select>
          </div>
          <button type="button" class="btn btn-ghost btn-sm" style="color: var(--danger); margin-top: 18px" onclick={() => draft.widgets.splice(wi, 1)}>Remove</button>
        </div>
      {/each}
      <div><button type="button" class="btn" onclick={() => draft.widgets.push({ title: 'New widget' })}>+ Add widget</button></div>
    </div>

  {:else if tab === 'cms'}
    <div class="card grid-form">
      <div><label class="field-label" for="cms-name">Site name</label><input id="cms-name" class="input" bind:value={draft.siteName} /></div>
      <div><label class="field-label" for="cms-content">Content folder</label><input id="cms-content" class="input mono" bind:value={draft.contentPath} /></div>
      <div><label class="field-label" for="cms-data">Data folder</label><input id="cms-data" class="input mono" bind:value={draft.dataPath} /></div>
      <div><label class="field-label" for="cms-layouts">Layouts folder</label><input id="cms-layouts" class="input mono" bind:value={draft.layoutsPath} /></div>
      <div>
        <label class="field-label" for="cms-fmt">Default frontmatter</label>
        <select id="cms-fmt" class="select" bind:value={draft.defaultFormat}>
          <option value="yaml">YAML</option>
          <option value="toml">TOML</option>
          <option value="json">JSON</option>
        </select>
      </div>
      <div>
        <label class="field-label" for="cms-mode">Default editor mode</label>
        <select id="cms-mode" class="select" bind:value={draft.defaultEditorMode}>
          <option value="gui">GUI</option>
          <option value="raw">Raw</option>
        </select>
      </div>
      <label class="row small" style="padding-top: 18px; cursor: pointer">
        <input type="checkbox" bind:checked={draft.autosave} />
        <span>Autosave drafts</span>
      </label>
    </div>

  {:else if tab === 'theme'}
    <div class="card stack">
      <div class="row">
        <label class="row small" style="cursor: pointer"><input type="checkbox" bind:checked={draft.theme!.compact} /><span>Compact mode</span></label>
        <label class="row small" style="cursor: pointer"><input type="checkbox" bind:checked={draft.theme!.wireframe} /><span>Wireframe mode</span></label>
      </div>
      <div class="grid-form">
        <div><label class="field-label" for="th-acc">Accent (light)</label><input id="th-acc" class="input mono" bind:value={draft.theme!.accent} placeholder="#1f6f78" /></div>
        <div><label class="field-label" for="th-dacc">Accent (dark)</label><input id="th-dacc" class="input mono" bind:value={draft.theme!.darkAccent} placeholder="#2ea1ae" /></div>
        <div><label class="field-label" for="th-rad">Border radius (px)</label><input id="th-rad" type="number" class="input" bind:value={draft.theme!.radius} placeholder="7" /></div>
        <div><label class="field-label" for="th-sp">Spacing unit (px)</label><input id="th-sp" type="number" class="input" bind:value={draft.theme!.spacing} placeholder="16" /></div>
        <div><label class="field-label" for="th-fs">Base font size (px)</label><input id="th-fs" type="number" class="input" bind:value={draft.theme!.fontSize} placeholder="14" /></div>
        <div><label class="field-label" for="th-ff">Font family</label><input id="th-ff" class="input" bind:value={draft.theme!.fontFamily} placeholder="Plus Jakarta Sans" /></div>
      </div>
    </div>

  {:else if tab === 'hugo'}
    <div class="card stack">
      {#if !activeHugoPath}
        <div class="muted small">No <code>hugo.toml</code> or config file detected.</div>
        <div><button type="button" class="btn btn-primary" onclick={createHugoToml}>Create hugo.toml</button></div>
      {:else}
        <div class="spread">
          <select class="select select-sm mono" style="max-width: 240px" bind:value={activeHugoPath}>
            {#each hugoFiles as hf (hf)}<option value={hf}>{hf}</option>{/each}
          </select>
          <div class="row">
            <div class="segmented">
              <button type="button" class="seg-btn" class:active={hugoMode === 'gui'} onclick={() => (hugoMode = 'gui')}>GUI</button>
              <button type="button" class="seg-btn" class:active={hugoMode === 'raw'} onclick={() => (hugoMode = 'raw')}>Raw</button>
            </div>
            <button type="button" class="btn btn-primary btn-sm" onclick={saveHugo}>Save {activeHugoPath}</button>
          </div>
        </div>
        {#if hugoMode === 'raw'}
          <textarea class="textarea textarea-mono" style="min-height: 46vh" bind:value={hugoText}></textarea>
        {:else if hugoParsed?.error}
          <div style="color: var(--danger)">{hugoParsed.error}</div>
        {:else if hugoParsed}
          <DataTree value={hugoParsed.value} onchange={(v) => (hugoText = stringifyDataFile(v, hugoFormat))} />
        {/if}
      {/if}
    </div>

  {:else}
    <textarea class="textarea textarea-mono" style="min-height: 60vh" bind:value={rawJson}></textarea>
  {/if}
</div>
