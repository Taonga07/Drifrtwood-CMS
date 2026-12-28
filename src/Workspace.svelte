<script lang="ts">
  import { Button, Input, Modal } from 'flowbite-svelte'
  import Ui from './Ui.svelte'
  import {
    FIELD_TYPES,
    NAV_MODES,
    NAV_MODE_LABELS,
    clone,
    diffLines,
    evaluateFilters,
    inferSchemas,
    isSafeUrl,
    liveUrlForPage,
    pageStatus,
    slugify,
    type CmsConfig,
    type CollectionSchema,
    type FieldSchema,
    type FieldType,
    type FilterOp,
    type FilterRule,
    type FilterTarget,
    type NavDisplayMode,
    type ShortcodeNode,
  } from './core'
  import {
    allPaths,
    app,
    commitStaged,
    createFile,
    createFolder,
    deletePaths,
    duplicateFile,
    getConflicts,
    getEffectiveSchema,
    getEffectiveSiteUrl,
    go,
    initializeLocalGit,
    loadFrontmatterMeta,
    loadSite,
    notify,
    readText,
    renameOrMove,
    revertPaths,
    saveFilterAsCollection,
    saveSchemaChanges,
    setStaged,
    starterForNewFile,
    toggleStage,
  } from './store.svelte'

  let {
    view,
    title = '',
    collection = undefined,
  }: {
    view: 'dash' | 'files' | 'schemas'
    title?: string
    collection?: CollectionSchema
  } = $props()

  // ---------------- Shared derived ----------------
  let schema = $derived(getEffectiveSchema())
  let paths = $derived(allPaths())
  let isReadOnly = $derived(!!app.repo?.at)
  let siteUrl = $derived(getEffectiveSiteUrl())
  let draftKeys = $derived(Object.keys(app.bucket.drafts).sort())
  let conflicts = $derived(getConflicts())

  // ---------------- Dashboard state ----------------
  let commitMsg = $state('')
  let committing = $state(false)
  let diffPath = $state<string | null>(null)
  let diffRows = $state<{ type: 'same' | 'add' | 'del'; text: string }[]>([])

  function collectionCount(colId?: string) {
    if (!colId) return draftKeys.length
    const col = schema.collections.find((c) => c.id === colId)
    if (!col) return 0
    const prefix = col.pathPrefix.replace(/\/+$/, '') + '/'
    return paths.filter((p) => p.startsWith(prefix)).length
  }

  async function openDiff(p: string) {
    diffPath = p
    diffRows = []
    const entry = app.bucket.drafts[p]
    if (!entry || !app.repo) return
    const before = entry.baseSha ? await readTextFromBase(p, entry.baseSha) : ''
    const after = entry.kind === 'delete' ? '' : (entry.content ?? '')
    diffRows = diffLines(before, after)
  }

  async function readTextFromBase(p: string, sha: string): Promise<string> {
    // Use loadSite adapter indirectly via temporary draft bypass isn't exposed,
    // so show diff against current draft/empty if unavailable.
    try {
      const saved = app.bucket.drafts[p]
      if (!saved) return await readText(p)
      // Fallback: if baseSha differs, approximate using fetch via empty when created
      if (saved.kind === 'create') return ''
      return saved.fromPath ? `(moved from ${saved.fromPath})` : `(previous revision ${sha.slice(0, 7)})`
    } catch {
      return ''
    }
  }

  async function handleCommit(e?: SubmitEvent) {
    e?.preventDefault()
    if (!app.bucket.staged.length) {
      notify('Stage at least one change before committing.', 'warn')
      return
    }
    const msg = commitMsg.trim() || `Update ${app.bucket.staged.length} file(s)`
    committing = true
    try {
      const ok = await commitStaged(msg)
      if (ok) commitMsg = ''
    } finally {
      committing = false
    }
  }

  // ---------------- Files / FileFinder state ----------------
  let searchQuery = $state('')
  let useRegex = $state(false)
  let sortBy = $state<'path' | 'name' | 'date'>('path')
  let showFilters = $state(false)
  let filterRules = $state<FilterRule[]>([])
  let filterLogic = $state<'AND' | 'OR'>('AND')
  let saveColName = $state('')
  let collapsedFolders = $state<Record<string, boolean>>({})

  let newFileOpen = $state(false)
  let newFileFolder = $state('')
  let newFileName = $state('')
  let newFolderOpen = $state(false)
  let newFolderPath = $state('')
  let newFolderWithIndex = $state(true)
  let renameOpen = $state(false)
  let renameFrom = $state('')
  let renameTo = $state('')
  let deleteTargets = $state<string[] | null>(null)

  let lastCollectionKey = ''
  $effect(() => {
    const key = collection ? `${collection.id}:${JSON.stringify(collection.filters || [])}` : '__all__'
    if (key !== lastCollectionKey) {
      lastCollectionKey = key
      filterRules = collection?.filters ? clone(collection.filters) : []
      filterLogic = collection?.filterLogic || 'AND'
      newFileFolder = collection?.newFilePath || collection?.pathPrefix || schema.contentPath
    }
  })

  let scopedPaths = $derived.by(() => {
    if (!collection) return paths
    const prefix = collection.pathPrefix.replace(/\/+$/, '') + '/'
    return paths.filter((p) => p.startsWith(prefix))
  })

  $effect(() => {
    if (view === 'files' && scopedPaths.length) {
      void loadFrontmatterMeta(scopedPaths)
    }
  })

  let filteredFiles = $derived.by(() => {
    const q = searchQuery.trim()
    let re: RegExp | null = null
    if (q && useRegex) {
      try { re = new RegExp(q, 'i') } catch { re = null }
    }
    const low = q.toLowerCase()
    const list = scopedPaths.filter((p) => {
      const meta = app.metaCache[p] || {}
      if (q) {
        if (re) {
          if (!re.test(p) && !re.test(String(meta.title || ''))) return false
        } else {
          if (!p.toLowerCase().includes(low) && !String(meta.title || '').toLowerCase().includes(low)) return false
        }
      }
      if (filterRules.length) {
        const isMod = p in app.bucket.drafts
        const isStg = app.bucket.staged.includes(p)
        if (!evaluateFilters(p, meta, isMod, isStg, filterRules, filterLogic)) return false
      }
      return true
    })
    return list.sort((a, b) => {
      if (sortBy === 'name') {
        const na = a.split('/').pop() || a
        const nb = b.split('/').pop() || b
        return na.localeCompare(nb)
      }
      if (sortBy === 'date') {
        const da = String(app.metaCache[a]?.date || '')
        const db = String(app.metaCache[b]?.date || '')
        return db.localeCompare(da) || a.localeCompare(b)
      }
      return a.localeCompare(b)
    })
  })

  let groupedFiles = $derived.by(() => {
    const map = new Map<string, string[]>()
    for (const p of filteredFiles) {
      const idx = p.lastIndexOf('/')
      const folder = idx === -1 ? '/' : p.slice(0, idx)
      const list = map.get(folder) || []
      list.push(p)
      map.set(folder, list)
    }
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]))
  })

  function addFilterRule() {
    filterRules.push({
      id: `r_${Math.random().toString(36).slice(2, 7)}`,
      mode: 'include',
      target: 'path',
      op: 'contains',
      value: '',
    })
  }

  async function handleSaveFilterCollection() {
    const name = saveColName.trim()
    if (!name) return
    await saveFilterAsCollection(name, filterRules, filterLogic)
    saveColName = ''
  }

  function submitNewFile(e: SubmitEvent) {
    e.preventDefault()
    if (!newFileName.trim()) return
    const folder = (newFileFolder || collection?.newFilePath || collection?.pathPrefix || schema.contentPath).trim()
    const starter = starterForNewFile(folder, newFileName.trim(), collection?.fields || [])
    createFile(starter.path, starter.content)
    newFileOpen = false
    newFileName = ''
    go(`edit/${encodeURIComponent(starter.path)}`)
  }

  function submitNewFolder(e: SubmitEvent) {
    e.preventDefault()
    if (!newFolderPath.trim()) return
    createFolder(newFolderPath.trim(), newFolderWithIndex)
    newFolderOpen = false
    newFolderPath = ''
  }

  async function submitRename(e: SubmitEvent) {
    e.preventDefault()
    if (!renameFrom || !renameTo.trim()) return
    await renameOrMove(renameFrom, renameTo.trim())
    renameOpen = false
  }

  function openRename(path: string) {
    renameFrom = path
    renameTo = path
    renameOpen = true
  }

  function toggleFolderCollapse(folder: string) {
    collapsedFolders = { ...collapsedFolders, [folder]: !collapsedFolders[folder] }
  }

  // ---------------- Schemas state ----------------
  type SchemaTab = 'collections' | 'data' | 'templates' | 'shortcodes'
  type CardView = 'edit' | 'split' | 'preview'
  let schemaTab = $state<SchemaTab>('data')
  let schemaDraft = $state<CmsConfig>(clone(getEffectiveSchema()))
  let schemaFilter = $state('')
  let inferring = $state(false)
  let expandedCards = $state<Record<string, boolean>>({})
  let cardViews = $state<Record<string, CardView>>({})
  let fieldOptsOpen = $state<Record<string, boolean>>({})
  let previewValues = $state<Record<string, Record<string, any>>>({})
  let previewJsonOpen = $state<Record<string, boolean>>({})
  let previewNavActive = $state<Record<string, string>>({})
  let newSchemaKey = $state('')
  let lastSchemaRepoKey = ''

  $effect(() => {
    const rKey = app.repo ? `${app.repo.site.id}::${app.repo.branch}::${Object.keys(app.bucket.drafts).length}` : ''
    if (view === 'schemas' && rKey && rKey !== lastSchemaRepoKey) {
      lastSchemaRepoKey = rKey
      schemaDraft = clone(getEffectiveSchema())
    }
  })

  function isCardExpanded(id: string) {
    return id in expandedCards ? expandedCards[id] : true
  }
  function toggleCard(id: string) {
    expandedCards = { ...expandedCards, [id]: !isCardExpanded(id) }
  }
  function getCardView(id: string): CardView {
    return cardViews[id] || 'split'
  }
  function setCardView(id: string, v: CardView) {
    cardViews = { ...cardViews, [id]: v }
  }

  async function handleInfer() {
    if (!app.repo) return
    inferring = true
    try {
      schemaDraft = await inferSchemas(app.repo.files, schemaDraft, (p) => readText(p))
      notify('Inferred schemas from repository files.', 'ok')
    } catch (e: any) {
      notify(e?.message || 'Could not infer schemas.', 'err')
    } finally {
      inferring = false
    }
  }

  function addSchemaEntry() {
    const k = newSchemaKey.trim()
    if (!k) return
    if (schemaTab === 'data') {
      schemaDraft.dataSchemas ||= {}
      if (!(k in schemaDraft.dataSchemas)) {
        schemaDraft.dataSchemas[k] = { label: k, display: 'list', description: '', fields: [] }
      }
      expandedCards[`data:${k}`] = true
    } else if (schemaTab === 'templates') {
      schemaDraft.templateSchemas ||= {}
      if (!(k in schemaDraft.templateSchemas)) {
        schemaDraft.templateSchemas[k] = { label: k, display: 'list', description: '', fields: [] }
      }
      expandedCards[`tpl:${k}`] = true
    } else if (schemaTab === 'shortcodes') {
      if (!(k in schemaDraft.shortcodeSchemas)) {
        schemaDraft.shortcodeSchemas[k] = { selfClosing: true, display: 'list', description: '', params: [] }
      }
      expandedCards[`sc:${k}`] = true
    } else {
      const id = slugify(k)
      if (!schemaDraft.collections.some((c) => c.id === id)) {
        schemaDraft.collections.push({
          id,
          label: k,
          pathPrefix: `${schemaDraft.contentPath}/${id}`,
          visible: true,
          display: 'list',
          fields: [],
        })
      }
      expandedCards[`col:${id}`] = true
    }
    newSchemaKey = ''
  }

  function sampleForField(f: FieldSchema): any {
    if (f.default !== undefined && f.default !== '') return clone(f.default)
    if (f.type === 'boolean') return true
    if (f.type === 'number') return 42
    if (f.type === 'date') return new Date().toISOString().slice(0, 10)
    if (f.type === 'color') return '#1b6b74'
    if (f.type === 'select') return f.choices?.[0] || ''
    if (f.type === 'list') {
      if (f.fields?.length) {
        const obj: Record<string, any> = {}
        for (const sf of f.fields) if (sf.key) obj[sf.key] = sampleForField(sf)
        return [obj, clone(obj)]
      }
      return ['alpha', 'beta']
    }
    if (f.type === 'object') {
      const obj: Record<string, any> = {}
      for (const sf of f.fields || []) if (sf.key) obj[sf.key] = sampleForField(sf)
      return obj
    }
    return f.placeholder || `Sample ${f.label || f.key}`
  }

  function getPreviewData(cardId: string, fields: FieldSchema[] = []): Record<string, any> {
    if (!previewValues[cardId]) {
      const seed: Record<string, any> = {}
      for (const f of fields) if (f.key) seed[f.key] = sampleForField(f)
      previewValues[cardId] = seed
    }
    return previewValues[cardId]
  }

  function setPreviewField(cardId: string, key: string, val: any, fields: FieldSchema[] = []) {
    const cur = getPreviewData(cardId, fields)
    previewValues[cardId] = { ...cur, [key]: val }
  }

  let sampleKids = $derived<ShortcodeNode[]>([
    { id: 'prev_1', name: 'slide', open: '{{< slide title="First item" >}}', kids: ['First slide body copy.'], close: '{{< /slide >}}' },
    { id: 'prev_2', name: 'slide', open: '{{< slide title="Second item" >}}', kids: ['Second slide body copy.'], close: '{{< /slide >}}' },
    { id: 'prev_3', name: 'slide', open: '{{< slide title="Third item" >}}', kids: ['Third slide body copy.'], close: '{{< /slide >}}' },
  ])

  let filteredCollections = $derived.by(() => {
    const q = schemaFilter.trim().toLowerCase()
    return q ? schemaDraft.collections.filter((c) => c.label.toLowerCase().includes(q) || c.id.toLowerCase().includes(q) || c.pathPrefix.toLowerCase().includes(q)) : schemaDraft.collections
  })
  let filteredDataSchemas = $derived.by(() => {
    const q = schemaFilter.trim().toLowerCase()
    const entries = Object.entries(schemaDraft.dataSchemas || {})
    return (q ? entries.filter(([k, v]) => k.toLowerCase().includes(q) || (v.label || '').toLowerCase().includes(q)) : entries).sort((a, b) => a[0].localeCompare(b[0]))
  })
  let filteredTemplateSchemas = $derived.by(() => {
    const q = schemaFilter.trim().toLowerCase()
    const entries = Object.entries(schemaDraft.templateSchemas || {})
    return (q ? entries.filter(([k, v]) => k.toLowerCase().includes(q) || (v.label || '').toLowerCase().includes(q)) : entries).sort((a, b) => a[0].localeCompare(b[0]))
  })
  let filteredShortcodeSchemas = $derived.by(() => {
    const q = schemaFilter.trim().toLowerCase()
    const entries = Object.entries(schemaDraft.shortcodeSchemas || {})
    return (q ? entries.filter(([k, v]) => k.toLowerCase().includes(q) || (v.description || '').toLowerCase().includes(q)) : entries).sort((a, b) => a[0].localeCompare(b[0]))
  })

  function setAllExpanded(expanded: boolean) {
    const next = { ...expandedCards }
    if (schemaTab === 'collections') for (const c of filteredCollections) next[`col:${c.id}`] = expanded
    else if (schemaTab === 'data') for (const [k] of filteredDataSchemas) next[`data:${k}`] = expanded
    else if (schemaTab === 'templates') for (const [k] of filteredTemplateSchemas) next[`tpl:${k}`] = expanded
    else for (const [k] of filteredShortcodeSchemas) next[`sc:${k}`] = expanded
    expandedCards = next
  }

  function addFieldTo(fields: FieldSchema[]) {
    fields.push({ key: `field_${fields.length + 1}`, label: '', type: 'string', display: 'list' })
  }

  function moveField(fields: FieldSchema[], i: number, dir: -1 | 1) {
    const j = i + dir
    if (j < 0 || j >= fields.length) return
    ;[fields[i], fields[j]] = [fields[j], fields[i]]
  }
</script>

{#snippet fieldList(fields: FieldSchema[], prefix: string, depth: number, showPlaceholder: boolean, showPattern: boolean, addLabel: string)}
  <div class="stack" style="gap: 6px">
    {#if fields.length && depth === 0}
      <div class="schema-field-cols muted">
        <span style="width: 132px">Key</span>
        <span style="width: 132px">Label</span>
        <span style="width: 92px">Type</span>
        <span style="width: 122px">Display</span>
      </div>
    {/if}
    {#each fields as f, i (`${prefix}-${i}`)}
      {@const optKey = `${prefix}:${i}`}
      {@const hasOpts = !!(f.default !== undefined && f.default !== '' || f.choices?.length || f.placeholder || f.pattern || f.required)}
      <div class={['schema-field-item', depth > 0 && 'nested']}>
        <div class="schema-field-row">
          <input class="input input-sm mono" style="width: 132px" placeholder="key" bind:value={f.key} />
          <input class="input input-sm" style="width: 132px" placeholder="Label" bind:value={f.label} />
          <select class="select select-sm" style="width: 92px" bind:value={f.type}>
            {#each FIELD_TYPES as t (t)}<option value={t}>{t}</option>{/each}
          </select>
          <select class="select select-sm" style="width: 122px" aria-label="Field display mode" bind:value={f.display}>
            {#each NAV_MODES as m (m)}<option value={m}>{NAV_MODE_LABELS[m]}</option>{/each}
          </select>
          <button type="button" class={['btn btn-ghost btn-sm', hasOpts && 'has-opts']} title="Field options" onclick={() => (fieldOptsOpen = { ...fieldOptsOpen, [optKey]: !fieldOptsOpen[optKey] })}>
            <Ui kind="icon" name="sliders" size={12} /><span>Opts</span>
          </button>
          {#if (f.type === 'object' || f.type === 'list') && !f.fields?.length}
            <button type="button" class="btn btn-ghost btn-sm" onclick={() => (f.fields = [{ key: 'title', label: 'Title', type: 'string', display: 'list' }])}>
              <Ui kind="icon" name="plus" size={12} /><span>Nest</span>
            </button>
          {/if}
          <div class="row" style="gap: 1px; margin-left: auto; flex-wrap: nowrap">
            <button type="button" class="btn btn-ghost btn-sm btn-icon" title="Move up" disabled={i === 0} onclick={() => moveField(fields, i, -1)}><Ui kind="icon" name="arrow-up" size={12} /></button>
            <button type="button" class="btn btn-ghost btn-sm btn-icon" title="Move down" disabled={i === fields.length - 1} onclick={() => moveField(fields, i, 1)}><Ui kind="icon" name="arrow-down" size={12} /></button>
            <button type="button" class="btn btn-ghost btn-sm btn-icon" title="Duplicate" onclick={() => fields.splice(i + 1, 0, clone(f))}><Ui kind="icon" name="copy" size={12} /></button>
            <button type="button" class="btn btn-ghost btn-sm btn-icon" title="Remove" style="color: var(--danger)" onclick={() => fields.splice(i, 1)}><Ui kind="icon" name="trash" size={12} /></button>
          </div>
        </div>

        {#if fieldOptsOpen[optKey]}
          <div class="schema-field-opts grid-form">
            <div>
              <label class="field-label" for={`def-${optKey}`}>Default value</label>
              <input id={`def-${optKey}`} class="input input-sm" value={f.default == null ? '' : typeof f.default === 'object' ? JSON.stringify(f.default) : String(f.default)} oninput={(e) => (f.default = (e.currentTarget as HTMLInputElement).value)} />
            </div>
            {#if f.type === 'select'}
              <div>
                <label class="field-label" for={`ch-${optKey}`}>Choices (comma-separated)</label>
                <input id={`ch-${optKey}`} class="input input-sm" value={(f.choices || []).join(', ')} oninput={(e) => (f.choices = (e.currentTarget as HTMLInputElement).value.split(',').map((s) => s.trim()).filter(Boolean))} />
              </div>
            {/if}
            {#if showPlaceholder}
              <div>
                <label class="field-label" for={`ph-${optKey}`}>Placeholder</label>
                <input id={`ph-${optKey}`} class="input input-sm" bind:value={f.placeholder} />
              </div>
            {/if}
            {#if showPattern}
              <div>
                <label class="field-label" for={`pat-${optKey}`}>Regex pattern</label>
                <input id={`pat-${optKey}`} class="input input-sm mono" bind:value={f.pattern} />
              </div>
            {/if}
            <label class="row small" style="padding-top: 16px; cursor: pointer">
              <input type="checkbox" bind:checked={f.required} /><span>Required</span>
            </label>
          </div>
        {/if}

        {#if (f.type === 'object' || f.type === 'list') && f.fields?.length && depth < 6}
          <div class="nested-fields">
            {@render fieldList(f.fields, `${prefix}.${i}`, depth + 1, showPlaceholder, showPattern, 'Add sub-field')}
          </div>
        {/if}
      </div>
    {/each}
    {#if !fields.length}
      <div class="schema-empty-inline muted small">
        <span>No fields defined yet.</span>
        <button type="button" class="btn btn-sm" onclick={() => addFieldTo(fields)}><Ui kind="icon" name="plus" size={12} /><span>{addLabel}</span></button>
      </div>
    {:else}
      <div><button type="button" class="btn btn-sm" onclick={() => addFieldTo(fields)}><Ui kind="icon" name="plus" size={12} /><span>{addLabel}</span></button></div>
    {/if}
  </div>
{/snippet}

{#snippet schemaPreview(cardId: string, display: NavDisplayMode, fields: FieldSchema[], isShortcode: boolean, selfClosing: boolean)}
  {@const data = getPreviewData(cardId, fields)}
  {@const validFields = fields.filter((f) => f.key)}
  {@const navItems = validFields.map((f) => ({ key: f.key, label: f.label || f.key }))}
  <div class="schema-preview">
    <div class="schema-preview-head">
      <div class="row" style="gap: 6px">
        <span class="small" style="font-weight: 600">Live preview</span>
        <span class="tag tag-accent">{NAV_MODE_LABELS[display]}</span>
      </div>
      <button type="button" class="btn btn-ghost btn-sm mono" onclick={() => (previewJsonOpen = { ...previewJsonOpen, [cardId]: !previewJsonOpen[cardId] })}>
        {previewJsonOpen[cardId] ? 'Form' : 'JSON'}
      </button>
    </div>
    <div class="schema-preview-body">
      {#if previewJsonOpen[cardId]}
        <pre class="schema-preview-json mono">{JSON.stringify(data, null, 2)}</pre>
      {:else if isShortcode && !selfClosing}
        <div class="stack" style="gap: 10px">
          {#if validFields.length}
            <div class="grid-form">
              {#each validFields as f (f.key)}
                <Ui kind="field" field={f} idPrefix={`pv-${cardId}-`} bind:value={() => data[f.key], (v) => setPreviewField(cardId, f.key, v, fields)} />
              {/each}
            </div>
          {/if}
          <div style="border-top: 1px solid var(--border); padding-top: 8px">
            <div class="small muted" style="margin-bottom: 6px">Sample inner blocks ({NAV_MODE_LABELS[display]})</div>
            <Ui kind="nav" mode={display} items={sampleKids.map((k, idx) => ({ key: k.id, label: `Item ${idx + 1}` }))} bind:activeKey={previewNavActive[cardId]}>
              {#snippet renderItem(item)}
                {@const kid = sampleKids.find((k) => k.id === item.key)}
                {#if kid}<div class="sc-card small">{String(kid.kids[0] || '')}</div>{/if}
              {/snippet}
            </Ui>
          </div>
        </div>
      {:else if !validFields.length}
        <div class="muted small">Add fields to preview how this form renders in <strong>{NAV_MODE_LABELS[display]}</strong> mode.</div>
      {:else if display !== 'list'}
        <Ui kind="nav" mode={display} items={navItems} bind:activeKey={previewNavActive[cardId]}>
          {#snippet renderItem(item)}
            {@const f = validFields.find((x) => x.key === item.key)}
            {#if f}
              <Ui kind="field" field={f} idPrefix={`pv-${cardId}-`} bind:value={() => data[f.key], (v) => setPreviewField(cardId, f.key, v, fields)} />
            {/if}
          {/snippet}
        </Ui>
      {:else}
        <div class="grid-form">
          {#each validFields as f (f.key)}
            <Ui kind="field" field={f} idPrefix={`pv-${cardId}-`} bind:value={() => data[f.key], (v) => setPreviewField(cardId, f.key, v, fields)} />
          {/each}
        </div>
      {/if}
    </div>
  </div>
{/snippet}

{#if view === 'dash'}
  <div class="container stack" style="gap: 14px">
    <div class="page-head" style="margin-bottom: 0">
      <div>
        <h1>{schema.siteName || app.repo?.site.repo || 'Dashboard'}</h1>
        <p class="page-sub">
          {app.repo?.branch}{#if app.repo?.at} · viewing commit <span class="mono">{app.repo.at.slice(0, 7)}</span>{/if}
          · {paths.length} files · {draftKeys.length} pending draft{draftKeys.length === 1 ? '' : 's'}
        </p>
      </div>
      <div class="row">
        {#if app.repo?.at}
          <button type="button" class="btn btn-primary btn-sm" onclick={() => loadSite(app.repo!.site, app.repo!.branch, undefined)}>Return to latest</button>
        {/if}
        <button type="button" class="btn btn-sm" onclick={() => go('pages')}><Ui kind="icon" name="files" size={13} /><span>Browse files</span></button>
        <button type="button" class="btn btn-sm" onclick={() => go('schemas')}><Ui kind="icon" name="layers" size={13} /><span>Schemas</span></button>
      </div>
    </div>

    {#if app.repo?.site.mode === 'local' && !app.repo.hasGit && !app.repo.readonly}
      <div class="card spread">
        <div class="small">
          <strong>Local Git is not initialized</strong>
          <div class="muted">Initialize a local repository to track commits and history in this folder.</div>
        </div>
        <button type="button" class="btn btn-primary btn-sm" onclick={() => initializeLocalGit(true)}>
          <Ui kind="icon" name="branch" size={13} /><span>Initialize Git</span>
        </button>
      </div>
    {/if}

    <div class="grid-auto">
      {#each schema.widgets as w, wi (`${w.collectionId || 'pending'}-${wi}`)}
        <button type="button" class="stat-card" onclick={() => w.collectionId ? go(`col/${encodeURIComponent(w.collectionId)}`) : document.getElementById('dw-pending')?.scrollIntoView({ behavior: 'smooth' })}>
          <div class="stat-label">{w.title}</div>
          <div class="stat-value">{collectionCount(w.collectionId)}</div>
        </button>
      {/each}
    </div>

    {#if app.repo?.commits.length}
      <div class="card stack" style="gap: 8px">
        <div class="spread">
          <h2>Recent commits</h2>
          <span class="muted small mono">{app.repo.branch}</span>
        </div>
        <div class="table-wrap">
          <table class="dw-table">
            <tbody>
              {#each app.repo.commits.slice(0, 8) as c (c.sha)}
                <tr>
                  <td style="width: 82px"><button type="button" class="btn btn-ghost btn-sm mono" onclick={() => loadSite(app.repo!.site, app.repo!.branch, c.sha)}>{c.sha.slice(0, 7)}</button></td>
                  <td>{c.message.split('\n')[0]}</td>
                  <td class="muted small" style="text-align: right; white-space: nowrap">{c.author || ''}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      </div>
    {/if}

    {#if draftKeys.length}
      <div id="dw-pending" class="card pending-panel">
        <div class="spread" style="margin-bottom: 8px">
          <div class="row" style="gap: 8px">
            <h2>Pending changes</h2>
            <span class="count count-accent">{app.bucket.staged.length}/{draftKeys.length} staged</span>
            {#if conflicts.length}<span class="count count-warn">{conflicts.length} conflict{conflicts.length === 1 ? '' : 's'}</span>{/if}
          </div>
          <div class="row" style="gap: 4px">
            <button type="button" class="btn btn-ghost btn-sm" onclick={() => setStaged(draftKeys)}>Stage all</button>
            <button type="button" class="btn btn-ghost btn-sm" onclick={() => setStaged([])}>Unstage all</button>
            <button type="button" class="btn btn-ghost btn-sm" disabled={!app.bucket.staged.length} onclick={() => revertPaths([...app.bucket.staged])}>Revert staged</button>
            <button type="button" class="btn btn-ghost btn-sm" style="color: var(--danger)" onclick={() => revertPaths([...draftKeys])}>Revert all</button>
          </div>
        </div>

        <div class="table-wrap">
          <table class="dw-table">
            <thead>
              <tr>
                <th style="width: 30px"></th>
                <th>Path</th>
                <th style="width: 80px">Change</th>
                <th style="width: 190px; text-align: right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {#each draftKeys as p (p)}
                {@const entry = app.bucket.drafts[p]}
                {@const isConflict = conflicts.includes(p)}
                <tr class={[isConflict && 'conflict']}>
                  <td><input type="checkbox" checked={app.bucket.staged.includes(p)} onchange={() => toggleStage(p)} aria-label={`Stage ${p}`} /></td>
                  <td class="mono small">
                    {p}
                    {#if entry.fromPath}<span class="muted"> ← {entry.fromPath}</span>{/if}
                    {#if isConflict}<span class="tag tag-warn" style="margin-left: 6px">conflict</span>{/if}
                  </td>
                  <td><span class={['tag', entry.kind === 'delete' ? 'tag-danger' : entry.kind === 'create' ? 'tag-ok' : 'tag-accent']}>{entry.kind}</span></td>
                  <td style="text-align: right; white-space: nowrap">
                    <button type="button" class="btn btn-ghost btn-sm" onclick={() => openDiff(p)}><Ui kind="icon" name="diff" size={12} /><span>Diff</span></button>
                    {#if entry.kind !== 'delete'}
                      <button type="button" class="btn btn-ghost btn-sm" onclick={() => go(`edit/${encodeURIComponent(p)}`)}><Ui kind="icon" name="edit" size={12} /></button>
                    {/if}
                    <button type="button" class="btn btn-ghost btn-sm" style="color: var(--danger)" onclick={() => revertPaths([p])}><Ui kind="icon" name="revert" size={12} /></button>
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>

        <form class="row" style="margin-top: 10px; flex-wrap: nowrap" onsubmit={handleCommit}>
          <input class="input input-sm" style="flex: 1" placeholder="Commit message..." bind:value={commitMsg} disabled={isReadOnly || committing} />
          <button type="submit" class="btn btn-primary btn-sm" disabled={isReadOnly || committing || !app.bucket.staged.length}>
            <Ui kind="icon" name="check" size={13} />
            <span>
              {committing ? 'Saving...' : app.repo?.readonly ? 'Download staged' : app.repo?.site.mode === 'local' && !app.repo.hasGit ? 'Save to folder' : `Commit (${app.bucket.staged.length})`}
            </span>
          </button>
        </form>
      </div>
    {:else}
      <div class="card muted small" style="text-align: center; padding: 28px">
        No pending drafts. Open a collection or search with <span class="mono">⌘K</span> to start editing.
      </div>
    {/if}
  </div>

{:else if view === 'files'}
  <div class="container stack" style="gap: 10px">
    <div class="page-head" style="margin-bottom: 0">
      <div>
        <h1>{title || collection?.label || 'All files'}</h1>
        <p class="page-sub">
          {filteredFiles.length} of {scopedPaths.length} file{scopedPaths.length === 1 ? '' : 's'}
          {#if collection} · <span class="mono">{collection.pathPrefix}/</span>{/if}
        </p>
      </div>
      {#if !isReadOnly}
        <div class="row">
          <button type="button" class="btn btn-sm" onclick={() => { newFolderPath = collection?.pathPrefix || schema.contentPath; newFolderOpen = true }}>
            <Ui kind="icon" name="folder-plus" size={13} /><span>New folder</span>
          </button>
          <button type="button" class="btn btn-primary btn-sm" onclick={() => { newFileFolder = collection?.newFilePath || collection?.pathPrefix || schema.contentPath; newFileName = ''; newFileOpen = true }}>
            <Ui kind="icon" name="file-plus" size={13} /><span>New file</span>
          </button>
        </div>
      {/if}
    </div>

    <div class="card stack" style="gap: 8px; padding: 10px">
      <div class="row" style="flex-wrap: nowrap">
        <input class="input input-sm" style="flex: 1" placeholder="Search paths or titles..." bind:value={searchQuery} />
        <button type="button" class={['btn btn-sm mono', useRegex && 'btn-primary']} title="Toggle regex search" onclick={() => (useRegex = !useRegex)}>.*</button>
        <select class="select select-sm" style="width: 112px" aria-label="Sort files" bind:value={sortBy}>
          <option value="path">Sort: Path</option>
          <option value="name">Sort: Name</option>
          <option value="date">Sort: Date</option>
        </select>
        <button type="button" class={['btn btn-sm', (showFilters || filterRules.length > 0) && 'has-opts']} onclick={() => (showFilters = !showFilters)}>
          <Ui kind="icon" name="filter" size={13} /><span>Filters{#if filterRules.length} ({filterRules.length}){/if}</span>
        </button>
      </div>

      {#if showFilters}
        <div class="stack" style="gap: 6px; padding-top: 8px; border-top: 1px solid var(--border)">
          <div class="spread">
            <div class="row" style="gap: 6px">
              <span class="small muted">Match</span>
              <div class="segmented">
                <button type="button" class={['seg-btn', filterLogic === 'AND' && 'active']} onclick={() => (filterLogic = 'AND')}>AND</button>
                <button type="button" class={['seg-btn', filterLogic === 'OR' && 'active']} onclick={() => (filterLogic = 'OR')}>OR</button>
              </div>
            </div>
            <button type="button" class="btn btn-sm" onclick={addFilterRule}><Ui kind="icon" name="plus" size={12} /><span>Add rule</span></button>
          </div>

          {#each filterRules as r (r.id)}
            <div class="row" style="gap: 4px">
              <select class="select select-sm" style="width: 90px" bind:value={r.mode}>
                <option value="include">Include</option>
                <option value="exclude">Exclude</option>
              </select>
              <select class="select select-sm" style="width: 116px" bind:value={r.target}>
                {#each ['path', 'title', 'ext', 'status', 'frontmatter'] as FilterTarget[] as t (t)}<option value={t}>{t}</option>{/each}
              </select>
              {#if r.target === 'frontmatter'}
                <input class="input input-sm mono" style="width: 110px" placeholder="field" bind:value={r.field} />
              {/if}
              <select class="select select-sm" style="width: 112px" bind:value={r.op}>
                {#each ['contains', 'equals', 'not_equals', 'regex', 'exists'] as FilterOp[] as op (op)}<option value={op}>{op}</option>{/each}
              </select>
              {#if r.op !== 'exists'}
                <input class="input input-sm" style="flex: 1; min-width: 120px" placeholder="value..." bind:value={r.value} />
              {/if}
              <button type="button" class="btn btn-ghost btn-sm btn-icon" style="color: var(--danger)" onclick={() => (filterRules = filterRules.filter((x) => x.id !== r.id))}><Ui kind="icon" name="trash" size={12} /></button>
            </div>
          {/each}

          {#if filterRules.length}
            <div class="row" style="gap: 6px; padding-top: 4px">
              <input class="input input-sm" style="max-width: 220px" placeholder="Save as collection name..." bind:value={saveColName} />
              <button type="button" class="btn btn-sm" disabled={!saveColName.trim()} onclick={handleSaveFilterCollection}>Save as collection</button>
              <button type="button" class="btn btn-ghost btn-sm" onclick={() => (filterRules = [])}>Clear</button>
            </div>
          {/if}
        </div>
      {/if}
    </div>

    {#if !groupedFiles.length}
      <div class="card muted small" style="padding: 36px; text-align: center">No matching files found.</div>
    {:else}
      <div class="stack" style="gap: 8px">
        {#each groupedFiles as [folder, items] (folder)}
          {@const collapsed = !!collapsedFolders[folder]}
          <div class="card" style="padding: 0; overflow: hidden">
            <div class="folder-head" style="border: 0; border-radius: 0; border-bottom: {collapsed ? '0' : '1px solid var(--border)'}" role="button" tabindex="0" onclick={() => toggleFolderCollapse(folder)} onkeydown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleFolderCollapse(folder) } }}>
              <span class="row" style="gap: 6px">
                <Ui kind="icon" name="folder" size={13} />
                <span class="mono">{folder}</span>
                <span class="count">{items.length}</span>
              </span>
              {#if !isReadOnly && folder !== '/'}
                <span class="row" style="gap: 2px">
                  <button type="button" class="btn btn-ghost btn-sm btn-icon" title="Rename folder" onclick={(e) => { e.stopPropagation(); openRename(folder) }}><Ui kind="icon" name="move" size={12} /></button>
                  <button type="button" class="btn btn-ghost btn-sm btn-icon" title="Delete folder" style="color: var(--danger)" onclick={(e) => { e.stopPropagation(); deleteTargets = [folder] }}><Ui kind="icon" name="trash" size={12} /></button>
                </span>
              {/if}
            </div>

            {#if !collapsed}
              <div>
                {#each items as p (p)}
                  {@const meta = app.metaCache[p]}
                  {@const draft = app.bucket.drafts[p]}
                  {@const live = p.endsWith('.md') ? liveUrlForPage(siteUrl, schema.contentPath, p) : null}
                  {@const st = p.endsWith('.md') && meta ? pageStatus(meta) : null}
                  <div class="file-row">
                    <div style="min-width: 0; flex: 1">
                      <button type="button" class="site-title-btn" style="font-size: 13px" onclick={() => go(`edit/${encodeURIComponent(p)}`)}>
                        {meta?.title || p.split('/').pop()}
                      </button>
                      <div class="row small muted mono" style="gap: 6px; margin-top: 1px">
                        <span class="truncate">{p}</span>
                        {#if st}<span class={['tag', st === 'published' ? 'tag-ok' : st === 'scheduled' ? 'tag-warn' : '']}>{st}</span>{/if}
                        {#if draft}<span class="tag tag-accent">{draft.kind}</span>{/if}
                      </div>
                    </div>
                    <div class="row" style="gap: 2px; flex-wrap: nowrap">
                      {#if live && isSafeUrl(live)}
                        <a class="btn btn-ghost btn-sm btn-icon" href={live} target="_blank" rel="noopener" title="Open live page"><Ui kind="icon" name="external" size={12} /></a>
                      {/if}
                      <button type="button" class="btn btn-ghost btn-sm" onclick={() => go(`edit/${encodeURIComponent(p)}`)}><Ui kind="icon" name="edit" size={12} /><span>Edit</span></button>
                      <button type="button" class="btn btn-ghost btn-sm btn-icon" title="Raw source" onclick={() => go(`raw/${encodeURIComponent(p)}`)}><Ui kind="icon" name="code" size={12} /></button>
                      {#if !isReadOnly}
                        <button type="button" class="btn btn-ghost btn-sm btn-icon" title="Rename / Move" onclick={() => openRename(p)}><Ui kind="icon" name="move" size={12} /></button>
                        <button type="button" class="btn btn-ghost btn-sm btn-icon" title="Duplicate" onclick={() => duplicateFile(p)}><Ui kind="icon" name="copy" size={12} /></button>
                        <button type="button" class="btn btn-ghost btn-sm btn-icon" title="Delete" style="color: var(--danger)" onclick={() => (deleteTargets = [p])}><Ui kind="icon" name="trash" size={12} /></button>
                      {/if}
                    </div>
                  </div>
                {/each}
              </div>
            {/if}
          </div>
        {/each}
      </div>
    {/if}
  </div>

{:else if view === 'schemas'}
  <div class="container stack" style="gap: 10px">
    <div class="page-head" style="margin-bottom: 0">
      <div>
        <h1>Schemas</h1>
        <p class="page-sub">Configure fields and display modes ({NAV_MODES.map((m) => NAV_MODE_LABELS[m]).join(', ')}) for collections, data, templates, and shortcodes.</p>
      </div>
      <div class="row">
        <button type="button" class="btn btn-sm" disabled={inferring || isReadOnly} onclick={handleInfer}>
          <Ui kind="icon" name="sparkles" size={13} /><span>{inferring ? 'Inferring...' : 'Infer from repo'}</span>
        </button>
        <button type="button" class="btn btn-primary btn-sm" disabled={isReadOnly} onclick={() => saveSchemaChanges(schemaDraft)}>
          <Ui kind="icon" name="save" size={13} /><span>Save to drafts</span>
        </button>
      </div>
    </div>

    <div class="spread" style="gap: 8px">
      <div class="tabs" style="margin-bottom: 0">
        <button type="button" class={['tab-btn', schemaTab === 'data' && 'active']} onclick={() => (schemaTab = 'data')}>Data ({Object.keys(schemaDraft.dataSchemas || {}).length})</button>
        <button type="button" class={['tab-btn', schemaTab === 'templates' && 'active']} onclick={() => (schemaTab = 'templates')}>Templates ({Object.keys(schemaDraft.templateSchemas || {}).length})</button>
        <button type="button" class={['tab-btn', schemaTab === 'shortcodes' && 'active']} onclick={() => (schemaTab = 'shortcodes')}>Shortcodes ({Object.keys(schemaDraft.shortcodeSchemas || {}).length})</button>
        <button type="button" class={['tab-btn', schemaTab === 'collections' && 'active']} onclick={() => (schemaTab = 'collections')}>Collections ({schemaDraft.collections.length})</button>
      </div>
      <div class="row" style="gap: 4px">
        <div class="schema-search">
          <Ui kind="icon" name="search" size={13} />
          <input class="input input-sm" placeholder="Filter schemas..." bind:value={schemaFilter} />
        </div>
        <button type="button" class="btn btn-ghost btn-sm" onclick={() => setAllExpanded(true)}>Expand all</button>
        <button type="button" class="btn btn-ghost btn-sm" onclick={() => setAllExpanded(false)}>Collapse all</button>
      </div>
    </div>

    <div class="row" style="gap: 6px">
      <input class="input input-sm mono" style="max-width: 280px" placeholder={schemaTab === 'data' ? 'data/team.yaml' : schemaTab === 'templates' ? 'layouts/posts/single.html' : schemaTab === 'shortcodes' ? 'callout' : 'New collection name'} bind:value={newSchemaKey} onkeydown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addSchemaEntry() } }} />
      <button type="button" class="btn btn-sm" disabled={!newSchemaKey.trim()} onclick={addSchemaEntry}><Ui kind="icon" name="plus" size={12} /><span>Add</span></button>
    </div>

    {#if schemaTab === 'data'}
      <div class="stack" style="gap: 8px">
        {#each filteredDataSchemas as [key, def] (key)}
          {@const cardId = `data:${key}`}
          {@const open = isCardExpanded(cardId)}
          {@const cv = getCardView(cardId)}
          <div class="card schema-card">
            <div class="schema-card-head">
              <button type="button" class="schema-card-toggle" onclick={() => toggleCard(cardId)}>
                <span class="muted">{open ? '▾' : '▸'}</span>
                <span class="schema-card-title">{def.label || key}</span>
                <span class="schema-card-path mono muted small">{key}</span>
                {#if def.display && def.display !== 'list'}<span class="tag tag-accent">{NAV_MODE_LABELS[def.display]}</span>{/if}
                <span class="count">{def.fields?.length || 0}</span>
              </button>
              <div class="row" style="gap: 4px">
                <div class="segmented">
                  <button type="button" class={['seg-btn', cv === 'edit' && 'active']} onclick={() => setCardView(cardId, 'edit')}>Edit</button>
                  <button type="button" class={['seg-btn', cv === 'split' && 'active']} onclick={() => setCardView(cardId, 'split')}>Split</button>
                  <button type="button" class={['seg-btn', cv === 'preview' && 'active']} onclick={() => setCardView(cardId, 'preview')}>Preview</button>
                </div>
                <button type="button" class="btn btn-ghost btn-sm btn-icon" style="color: var(--danger)" onclick={() => { delete schemaDraft.dataSchemas![key] }}><Ui kind="icon" name="trash" size={13} /></button>
              </div>
            </div>
            {#if open}
              <div class="schema-card-body">
                <div class={[cv === 'split' && 'schema-split']}>
                  {#if cv !== 'preview'}
                    <div class="stack" style="gap: 10px">
                      <div class="grid-form">
                        <div><label class="field-label" for={`dl-${key}`}>Label</label><input id={`dl-${key}`} class="input input-sm" bind:value={def.label} /></div>
                        <div>
                          <label class="field-label" for={`dd-${key}`}>Display mode</label>
                          <select id={`dd-${key}`} class="select select-sm" bind:value={def.display}>
                            {#each NAV_MODES as m (m)}<option value={m}>{NAV_MODE_LABELS[m]}</option>{/each}
                          </select>
                        </div>
                        <div class="field-span"><label class="field-label" for={`dds-${key}`}>Description</label><input id={`dds-${key}`} class="input input-sm" bind:value={def.description} /></div>
                      </div>
                      {@render fieldList((def.fields ||= []), cardId, 0, true, true, 'Add field')}
                    </div>
                  {/if}
                  {#if cv !== 'edit'}
                    {@render schemaPreview(cardId, def.display || 'list', def.fields || [], false, true)}
                  {/if}
                </div>
              </div>
            {/if}
          </div>
        {/each}
        {#if !filteredDataSchemas.length}<div class="card muted small" style="padding: 28px; text-align: center">No data schemas yet. Click "Infer from repo" or add one above.</div>{/if}
      </div>

    {:else if schemaTab === 'templates'}
      <div class="stack" style="gap: 8px">
        {#each filteredTemplateSchemas as [key, def] (key)}
          {@const cardId = `tpl:${key}`}
          {@const open = isCardExpanded(cardId)}
          {@const cv = getCardView(cardId)}
          <div class="card schema-card">
            <div class="schema-card-head">
              <button type="button" class="schema-card-toggle" onclick={() => toggleCard(cardId)}>
                <span class="muted">{open ? '▾' : '▸'}</span>
                <span class="schema-card-title">{def.label || key}</span>
                <span class="schema-card-path mono muted small">{key}</span>
                {#if def.display && def.display !== 'list'}<span class="tag tag-accent">{NAV_MODE_LABELS[def.display]}</span>{/if}
                <span class="count">{def.fields?.length || 0}</span>
              </button>
              <div class="row" style="gap: 4px">
                <div class="segmented">
                  <button type="button" class={['seg-btn', cv === 'edit' && 'active']} onclick={() => setCardView(cardId, 'edit')}>Edit</button>
                  <button type="button" class={['seg-btn', cv === 'split' && 'active']} onclick={() => setCardView(cardId, 'split')}>Split</button>
                  <button type="button" class={['seg-btn', cv === 'preview' && 'active']} onclick={() => setCardView(cardId, 'preview')}>Preview</button>
                </div>
                <button type="button" class="btn btn-ghost btn-sm btn-icon" style="color: var(--danger)" onclick={() => { delete schemaDraft.templateSchemas![key] }}><Ui kind="icon" name="trash" size={13} /></button>
              </div>
            </div>
            {#if open}
              <div class="schema-card-body">
                <div class={[cv === 'split' && 'schema-split']}>
                  {#if cv !== 'preview'}
                    <div class="stack" style="gap: 10px">
                      <div class="grid-form">
                        <div><label class="field-label" for={`tl-${key}`}>Label</label><input id={`tl-${key}`} class="input input-sm" bind:value={def.label} /></div>
                        <div>
                          <label class="field-label" for={`td-${key}`}>Display mode</label>
                          <select id={`td-${key}`} class="select select-sm" bind:value={def.display}>
                            {#each NAV_MODES as m (m)}<option value={m}>{NAV_MODE_LABELS[m]}</option>{/each}
                          </select>
                        </div>
                        <div class="field-span"><label class="field-label" for={`tds-${key}`}>Description</label><input id={`tds-${key}`} class="input input-sm" bind:value={def.description} /></div>
                      </div>
                      {@render fieldList((def.fields ||= []), cardId, 0, true, true, 'Add field')}
                    </div>
                  {/if}
                  {#if cv !== 'edit'}
                    {@render schemaPreview(cardId, def.display || 'list', def.fields || [], false, true)}
                  {/if}
                </div>
              </div>
            {/if}
          </div>
        {/each}
        {#if !filteredTemplateSchemas.length}<div class="card muted small" style="padding: 28px; text-align: center">No template schemas yet. Click "Infer from repo" or add one above.</div>{/if}
      </div>

    {:else if schemaTab === 'shortcodes'}
      <div class="stack" style="gap: 8px">
        {#each filteredShortcodeSchemas as [key, def] (key)}
          {@const cardId = `sc:${key}`}
          {@const open = isCardExpanded(cardId)}
          {@const cv = getCardView(cardId)}
          <div class="card schema-card">
            <div class="schema-card-head">
              <button type="button" class="schema-card-toggle" onclick={() => toggleCard(cardId)}>
                <span class="muted">{open ? '▾' : '▸'}</span>
                <span class="schema-card-title mono">{`{{< ${key} >}}`}</span>
                {#if def.display && def.display !== 'list'}<span class="tag tag-accent">{NAV_MODE_LABELS[def.display]}</span>{/if}
                <span class="tag">{def.selfClosing !== false ? 'self-closing' : 'paired'}</span>
                <span class="count">{def.params?.length || 0}</span>
              </button>
              <div class="row" style="gap: 4px">
                <div class="segmented">
                  <button type="button" class={['seg-btn', cv === 'edit' && 'active']} onclick={() => setCardView(cardId, 'edit')}>Edit</button>
                  <button type="button" class={['seg-btn', cv === 'split' && 'active']} onclick={() => setCardView(cardId, 'split')}>Split</button>
                  <button type="button" class={['seg-btn', cv === 'preview' && 'active']} onclick={() => setCardView(cardId, 'preview')}>Preview</button>
                </div>
                <button type="button" class="btn btn-ghost btn-sm btn-icon" style="color: var(--danger)" onclick={() => { delete schemaDraft.shortcodeSchemas[key] }}><Ui kind="icon" name="trash" size={13} /></button>
              </div>
            </div>
            {#if open}
              <div class="schema-card-body">
                <div class={[cv === 'split' && 'schema-split']}>
                  {#if cv !== 'preview'}
                    <div class="stack" style="gap: 10px">
                      <div class="grid-form">
                        <div>
                          <label class="field-label" for={`sd-${key}`}>Display mode</label>
                          <select id={`sd-${key}`} class="select select-sm" bind:value={def.display}>
                            {#each NAV_MODES as m (m)}<option value={m}>{NAV_MODE_LABELS[m]}</option>{/each}
                          </select>
                        </div>
                        <label class="row small" style="padding-top: 18px; cursor: pointer">
                          <input type="checkbox" bind:checked={def.selfClosing} /><span>Self-closing</span>
                        </label>
                        <div class="field-span"><label class="field-label" for={`sds-${key}`}>Description</label><input id={`sds-${key}`} class="input input-sm" bind:value={def.description} /></div>
                      </div>
                      {@render fieldList((def.params ||= []), cardId, 0, true, false, 'Add param')}
                    </div>
                  {/if}
                  {#if cv !== 'edit'}
                    {@render schemaPreview(cardId, def.display || 'list', def.params || [], true, def.selfClosing !== false)}
                  {/if}
                </div>
              </div>
            {/if}
          </div>
        {/each}
        {#if !filteredShortcodeSchemas.length}<div class="card muted small" style="padding: 28px; text-align: center">No shortcode schemas yet. Click "Infer from repo" or add one above.</div>{/if}
      </div>

    {:else}
      <div class="stack" style="gap: 8px">
        {#each filteredCollections as col, ci (col.id)}
          {@const cardId = `col:${col.id}`}
          {@const open = isCardExpanded(cardId)}
          {@const cv = getCardView(cardId)}
          <div class="card schema-card">
            <div class="schema-card-head">
              <button type="button" class="schema-card-toggle" onclick={() => toggleCard(cardId)}>
                <span class="muted">{open ? '▾' : '▸'}</span>
                <span class="schema-card-title">{col.label}</span>
                <span class="schema-card-path mono muted small">{col.pathPrefix}/</span>
                {#if col.display && col.display !== 'list'}<span class="tag tag-accent">{NAV_MODE_LABELS[col.display]}</span>{/if}
                <span class="count">{col.fields?.length || 0}</span>
              </button>
              <div class="row" style="gap: 4px">
                <div class="segmented">
                  <button type="button" class={['seg-btn', cv === 'edit' && 'active']} onclick={() => setCardView(cardId, 'edit')}>Edit</button>
                  <button type="button" class={['seg-btn', cv === 'split' && 'active']} onclick={() => setCardView(cardId, 'split')}>Split</button>
                  <button type="button" class={['seg-btn', cv === 'preview' && 'active']} onclick={() => setCardView(cardId, 'preview')}>Preview</button>
                </div>
                <button type="button" class="btn btn-ghost btn-sm btn-icon" style="color: var(--danger)" onclick={() => schemaDraft.collections.splice(ci, 1)}><Ui kind="icon" name="trash" size={13} /></button>
              </div>
            </div>
            {#if open}
              <div class="schema-card-body">
                <div class={[cv === 'split' && 'schema-split']}>
                  {#if cv !== 'preview'}
                    <div class="stack" style="gap: 10px">
                      <div class="grid-form">
                        <div><label class="field-label" for={`cl-${col.id}`}>Label</label><input id={`cl-${col.id}`} class="input input-sm" bind:value={col.label} /></div>
                        <div><label class="field-label" for={`cp-${col.id}`}>Path prefix</label><input id={`cp-${col.id}`} class="input input-sm mono" bind:value={col.pathPrefix} /></div>
                        <div><label class="field-label" for={`cg-${col.id}`}>Group</label><input id={`cg-${col.id}`} class="input input-sm" bind:value={col.group} /></div>
                        <div>
                          <label class="field-label" for={`cd-${col.id}`}>Display mode</label>
                          <select id={`cd-${col.id}`} class="select select-sm" bind:value={col.display}>
                            {#each NAV_MODES as m (m)}<option value={m}>{NAV_MODE_LABELS[m]}</option>{/each}
                          </select>
                        </div>
                        <label class="row small" style="padding-top: 16px; cursor: pointer">
                          <input type="checkbox" bind:checked={col.visible} /><span>Visible in sidebar</span>
                        </label>
                      </div>
                      {@render fieldList((col.fields ||= []), cardId, 0, true, true, 'Add field')}
                    </div>
                  {/if}
                  {#if cv !== 'edit'}
                    {@render schemaPreview(cardId, col.display || 'list', col.fields || [], false, true)}
                  {/if}
                </div>
              </div>
            {/if}
          </div>
        {/each}
      </div>
    {/if}
  </div>
{/if}

<!-- Diff Modal -->
<Modal open={!!diffPath} size="lg" outsideclose title={`Diff: ${diffPath || ''}`} onclose={() => (diffPath = null)}>
  <div class="diff-box" style="max-height: 60vh; overflow-y: auto">
    {#each diffRows as row, i (i)}
      <div class={['diff-line', row.type === 'add' && 'diff-add', row.type === 'del' && 'diff-del']}>
        {row.type === 'add' ? '+' : row.type === 'del' ? '-' : ' '} {row.text}
      </div>
    {/each}
    {#if !diffRows.length}<div class="muted small" style="padding: 12px">No textual changes to display.</div>{/if}
  </div>
</Modal>

<!-- New File Modal -->
<Modal bind:open={newFileOpen} size="sm" outsideclose title="New file">
  <form class="flex flex-col gap-3" onsubmit={submitNewFile}>
    <div><label class="field-label" for="nf-folder">Folder</label><Input id="nf-folder" class="mono" bind:value={newFileFolder} /></div>
    <div><label class="field-label" for="nf-name">File name</label><Input id="nf-name" placeholder="my-post or team.yaml" bind:value={newFileName} required /></div>
    <div class="flex justify-end gap-2">
      <Button size="xs" color="alternative" onclick={() => (newFileOpen = false)}>Cancel</Button>
      <Button type="submit" size="xs" color="primary">Create</Button>
    </div>
  </form>
</Modal>

<!-- New Folder Modal -->
<Modal bind:open={newFolderOpen} size="sm" outsideclose title="New folder">
  <form class="flex flex-col gap-3" onsubmit={submitNewFolder}>
    <div><label class="field-label" for="nfo-path">Folder path</label><Input id="nfo-path" class="mono" bind:value={newFolderPath} required /></div>
    <label class="row small" style="cursor: pointer"><input type="checkbox" bind:checked={newFolderWithIndex} /><span>Create _index.md inside folder</span></label>
    <div class="flex justify-end gap-2">
      <Button size="xs" color="alternative" onclick={() => (newFolderOpen = false)}>Cancel</Button>
      <Button type="submit" size="xs" color="primary">Create</Button>
    </div>
  </form>
</Modal>

<!-- Rename / Move Modal -->
<Modal bind:open={renameOpen} size="sm" outsideclose title="Rename / Move">
  <form class="flex flex-col gap-3" onsubmit={submitRename}>
    <div class="small muted mono">{renameFrom}</div>
    <div><label class="field-label" for="rn-to">New path</label><Input id="rn-to" class="mono" bind:value={renameTo} required /></div>
    <div class="flex justify-end gap-2">
      <Button size="xs" color="alternative" onclick={() => (renameOpen = false)}>Cancel</Button>
      <Button type="submit" size="xs" color="primary">Move</Button>
    </div>
  </form>
</Modal>

<!-- Confirm Delete Modal -->
<Modal open={!!deleteTargets?.length} size="xs" outsideclose title="Stage deletion?" onclose={() => (deleteTargets = null)}>
  <p class="muted small m-0 mb-4">Delete <strong class="mono">{deleteTargets?.join(', ')}</strong>? Changes stay in drafts until committed.</p>
  <div class="flex justify-end gap-2">
    <Button size="xs" color="alternative" onclick={() => (deleteTargets = null)}>Cancel</Button>
    <Button size="xs" color="red" onclick={() => { const t = deleteTargets!; deleteTargets = null; deletePaths(t) }}>Delete</Button>
  </div>
</Modal>
