<script lang="ts">
  import DataTree from './DataTree.svelte'
  import Field from './Field.svelte'
  import Icon from './Icon.svelte'
  import NavContainer from './NavContainer.svelte'
  import ShortcodeNodeView from './ShortcodeNode.svelte'
  import {
    clone,
    detectDataFormat,
    joinFrontmatter,
    liveUrlForPage,
    pageStatus,
    parseDataFile,
    splitFrontmatter,
    stringifyDataFile,
  } from './frontmatter'
  import { create, params, parse as parseSc, print as printSc } from './shortcodes'
  import {
    allPaths,
    app,
    getEffectiveSchema,
    getEffectiveSiteUrl,
    go,
    notify,
    readText,
    saveDraft,
    uploadImageAsset,
  } from './store.svelte'
  import type { BlockType, EditorBlock, EditorMode, FrontmatterFormat, ShortcodeNode } from './types'

  let {
    path,
    initialMode = undefined,
  }: {
    path: string
    initialMode?: EditorMode
  } = $props()

  const uid = () => `b_${Math.random().toString(36).slice(2, 8)}`
  const BLOCK_LABELS: Record<BlockType, string> = {
    text: 'Text',
    h1: 'Heading 1',
    h2: 'Heading 2',
    h3: 'Heading 3',
    ul: 'Bullet list',
    ol: 'Numbered list',
    quote: 'Quote',
    code: 'Code block',
    table: 'Table (raw)',
    divider: 'Divider',
    html: 'Raw HTML',
    shortcode: 'Shortcode',
    data: 'Data block',
  }

  let schema = $derived(getEffectiveSchema())
  let isMd = $derived(path.endsWith('.md'))
  let dataFormat = $derived(!isMd ? detectDataFormat(path) : null)
  let hasGui = $derived(isMd || !!dataFormat)
  let readOnly = $derived(!!app.repo?.at)

  let loading = $state(true)
  let rawText = $state('')
  let mode = $state<EditorMode>('gui')
  let dataView = $state<'form' | 'tree'>('tree')
  let dirty = $state(false)

  // Markdown state
  let fmFormat = $state<FrontmatterFormat>('yaml')
  let meta = $state<Record<string, any>>({})
  let blocks = $state<EditorBlock[]>([])
  let scAsts = $state<Record<string, ShortcodeNode | null>>({})

  // Undo/redo history
  let undoStack = $state<EditorBlock[][]>([])
  let redoStack = $state<EditorBlock[][]>([])

  // Block UI state
  let dragIdx = $state<number | null>(null)
  let overIdx = $state<number | null>(null)
  let insertAt = $state<number | null>(null)
  let insertQuery = $state('')
  let fmOpen = $state(true)
  let fmtBar = $state<{ x: number; y: number; blockIdx: number; start: number; end: number } | null>(null)

  const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

  let dataFiles = $derived(
    allPaths().flatMap((p) => {
      const m = p.match(new RegExp(`^${escRe(schema.dataPath)}/(.+)\\.(ya?ml|toml|json)$`))
      return m ? [{ name: m[1], path: p }] : []
    }),
  )

  let matchedDataSchema = $derived.by(() => {
    if (!dataFormat || !schema.dataSchemas) return null
    const rel = path.startsWith(schema.dataPath + '/') ? path.slice(schema.dataPath.length + 1) : path
    const stem = rel.replace(/\.(ya?ml|toml|json)$/i, '')
    return schema.dataSchemas[path] || schema.dataSchemas[rel] || schema.dataSchemas[stem] || null
  })

  let matchedCol = $derived(
    schema.collections
      .filter((c) => path.startsWith(c.pathPrefix + '/'))
      .sort((a, b) => b.pathPrefix.length - a.pathPrefix.length)[0],
  )
  let extraFields = $derived((matchedCol?.fields || []).filter((f) => f.key !== 'title'))
  let liveUrl = $derived(liveUrlForPage(getEffectiveSiteUrl(app.repo?.site), schema.contentPath, path))
  let status = $derived(isMd ? pageStatus(meta) : null)

  function parseMarkdownToBlocks(md: string): EditorBlock[] {
    if (!md.trim()) return [{ id: uid(), type: 'text', content: '' }]
    const out: EditorBlock[] = []
    const lines = md.replace(/\r\n/g, '\n').split('\n')
    let i = 0
    while (i < lines.length) {
      const line = lines[i]
      if (!line.trim()) {
        i++
        continue
      }
      if (/^```/.test(line)) {
        const lang = line.slice(3).trim()
        const buf: string[] = []
        i++
        while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++])
        i++
        out.push({ id: uid(), type: 'code', content: buf.join('\n'), lang })
        continue
      }
      if (/^(\*{3,}|-{3,}|_{3,})\s*$/.test(line.trim())) {
        out.push({ id: uid(), type: 'divider', content: '---' })
        i++
        continue
      }
      if (/^\{\{[<%]/.test(line.trim())) {
        const openName = line.trim().match(/^\{\{[<%]\s*([\w./-]+)/)?.[1]
        const isSelf = /\/\s*[%>]\}\}$/.test(line.trim())
        const buf = [line]
        i++
        if (openName && !isSelf) {
          const safeName = escRe(openName)
          if (!new RegExp(`\\{\\{[<%]\\s*/\\s*${safeName}\\s*[%>]\\}\\}`).test(line)) {
            let depth = 1
            while (i < lines.length && depth > 0) {
              const cur = lines[i++]
              buf.push(cur)
              if (new RegExp(`\\{\\{[<%]\\s*${safeName}\\b`).test(cur) && !/\/\s*[%>]\}\}$/.test(cur)) depth++
              if (new RegExp(`\\{\\{[<%]\\s*/\\s*${safeName}\\b`).test(cur)) depth--
            }
          }
        }
        const src = buf.join('\n')
        const isData = openName === 'data'
        out.push({ id: uid(), type: isData ? 'data' : 'shortcode', content: src })
        continue
      }
      if (/^###\s+/.test(line)) {
        out.push({ id: uid(), type: 'h3', content: line.slice(4) })
        i++
        continue
      }
      if (/^##\s+/.test(line)) {
        out.push({ id: uid(), type: 'h2', content: line.slice(3) })
        i++
        continue
      }
      if (/^#\s+/.test(line)) {
        out.push({ id: uid(), type: 'h1', content: line.slice(2) })
        i++
        continue
      }
      if (/^>\s?/.test(line)) {
        const buf: string[] = []
        while (i < lines.length && /^>\s?/.test(lines[i])) buf.push(lines[i++].replace(/^>\s?/, ''))
        out.push({ id: uid(), type: 'quote', content: buf.join('\n') })
        continue
      }
      if (/^[-*+]\s+/.test(line)) {
        const buf: string[] = []
        while (i < lines.length && /^[-*+]\s+/.test(lines[i])) buf.push(lines[i++].replace(/^[-*+]\s+/, ''))
        out.push({ id: uid(), type: 'ul', content: buf.join('\n') })
        continue
      }
      if (/^\d+\.\s+/.test(line)) {
        const buf: string[] = []
        while (i < lines.length && /^\d+\.\s+/.test(lines[i])) buf.push(lines[i++].replace(/^\d+\.\s+/, ''))
        out.push({ id: uid(), type: 'ol', content: buf.join('\n') })
        continue
      }
      if (/^\|/.test(line.trim())) {
        const buf: string[] = []
        while (i < lines.length && /^\|/.test(lines[i].trim())) buf.push(lines[i++])
        out.push({ id: uid(), type: 'table', content: buf.join('\n') })
        continue
      }
      if (/^<[a-zA-Z]/.test(line.trim())) {
        const buf: string[] = []
        while (i < lines.length && lines[i].trim()) buf.push(lines[i++])
        out.push({ id: uid(), type: 'html', content: buf.join('\n') })
        continue
      }
      const buf: string[] = []
      while (
        i < lines.length &&
        lines[i].trim() &&
        !/^(#{1,3}\s+|```|>|[-*+]\s+|\d+\.\s+|\||\{\{[<%]|---$)/.test(lines[i].trim())
      ) {
        buf.push(lines[i++])
      }
      out.push({ id: uid(), type: 'text', content: buf.join('\n') })
    }
    return out.length ? out : [{ id: uid(), type: 'text', content: '' }]
  }

  function serializeBlocks(list: EditorBlock[]): string {
    return list
      .map((b) => {
        if (b.type === 'h1') return `# ${b.content}`
        if (b.type === 'h2') return `## ${b.content}`
        if (b.type === 'h3') return `### ${b.content}`
        if (b.type === 'quote') return b.content.split('\n').map((l) => `> ${l}`).join('\n')
        if (b.type === 'ul') return b.content.split('\n').filter((l) => l.length).map((l) => `- ${l}`).join('\n')
        if (b.type === 'ol') return b.content.split('\n').filter((l) => l.length).map((l, idx) => `${idx + 1}. ${l}`).join('\n')
        if (b.type === 'code') return `\`\`\`${b.lang || ''}\n${b.content}\n\`\`\``
        if (b.type === 'divider') return '---'
        return b.content
      })
      .filter((s) => s.trim() !== '')
      .join('\n\n')
  }

  function syncScAst(list: EditorBlock[]) {
    const next: Record<string, ShortcodeNode | null> = {}
    for (const b of list) {
      if (b.type === 'shortcode' || b.type === 'data') {
        const parsed = parseSc(b.content)
        next[b.id] = typeof parsed[0] === 'object' ? parsed[0] : null
      }
    }
    scAsts = next
  }

  function loadFromRaw(source: string) {
    rawText = source
    if (isMd) {
      const split = splitFrontmatter(source, schema.defaultFormat)
      fmFormat = split.format
      meta = { ...split.meta }
      const parsed = parseMarkdownToBlocks(split.body)
      blocks = parsed
      syncScAst(parsed)
      undoStack = []
      redoStack = []
    }
  }

  $effect(() => {
    const targetPath = path
    loading = true
    readText(targetPath).then((src) => {
      if (path !== targetPath) return
      loadFromRaw(src)
      mode = !hasGui ? 'raw' : initialMode || schema.defaultEditorMode || 'gui'
      dataView = matchedDataSchema?.fields?.length ? 'form' : 'tree'
      dirty = false
      loading = false
    })
  })

  function persistText(next: string) {
    rawText = next
    if (readOnly) return
    if (schema.autosave !== false) {
      saveDraft(path, next)
      dirty = false
    } else {
      dirty = true
    }
  }

  function pushUndo() {
    undoStack = [...undoStack.slice(-40), clone(blocks)]
    redoStack = []
  }

  function commitBlocks() {
    persistText(joinFrontmatter(meta, serializeBlocks(blocks), fmFormat))
  }

  function undo() {
    if (!undoStack.length) return
    redoStack = [...redoStack, clone(blocks)]
    blocks = undoStack[undoStack.length - 1]
    undoStack = undoStack.slice(0, -1)
    syncScAst(blocks)
    commitBlocks()
  }

  function redo() {
    if (!redoStack.length) return
    undoStack = [...undoStack, clone(blocks)]
    blocks = redoStack[redoStack.length - 1]
    redoStack = redoStack.slice(0, -1)
    syncScAst(blocks)
    commitBlocks()
  }

  function switchMode(next: EditorMode) {
    if (next === 'gui' && isMd) loadFromRaw(rawText)
    mode = next
  }

  function insertBlock(at: number, type: BlockType, extra = '') {
    pushUndo()
    let content = ''
    if (type === 'divider') content = '---'
    else if (type === 'table') content = '| Col 1 | Col 2 |\n| --- | --- |\n| Val 1 | Val 2 |'
    else if (type === 'shortcode') {
      const name = extra || Object.keys(schema.shortcodeSchemas)[0] || 'callout'
      content = printSc(create(name, schema.shortcodeSchemas[name]))
    } else if (type === 'data') {
      const file = extra || dataFiles[0]?.name || 'site'
      content = `{{< data file="${file}" >}}`
    }
    const blk: EditorBlock = { id: uid(), type, content }
    blocks = [...blocks.slice(0, at + 1), blk, ...blocks.slice(at + 1)]
    if (type === 'shortcode' || type === 'data') syncScAst(blocks)
    insertAt = null
    insertQuery = ''
    commitBlocks()
  }

  function moveBlock(i: number, dir: -1 | 1) {
    const j = i + dir
    if (j < 0 || j >= blocks.length) return
    pushUndo()
    const next = [...blocks]
    ;[next[i], next[j]] = [next[j], next[i]]
    blocks = next
    commitBlocks()
  }

  function duplicateBlock(i: number) {
    pushUndo()
    const copy = { ...clone(blocks[i]), id: uid() }
    blocks = [...blocks.slice(0, i + 1), copy, ...blocks.slice(i + 1)]
    syncScAst(blocks)
    commitBlocks()
  }

  function deleteBlock(i: number) {
    pushUndo()
    const next = blocks.filter((_, idx) => idx !== i)
    blocks = next.length ? next : [{ id: uid(), type: 'text', content: '' }]
    commitBlocks()
  }

  function handleBlockInput(i: number, el: HTMLTextAreaElement) {
    const val = el.value
    const blk = blocks[i]
    // Markdown typing shortcuts on text blocks
    if (blk.type === 'text') {
      if (val === '# ') { blk.type = 'h1'; blk.content = '' }
      else if (val === '## ') { blk.type = 'h2'; blk.content = '' }
      else if (val === '### ') { blk.type = 'h3'; blk.content = '' }
      else if (val === '- ' || val === '* ') { blk.type = 'ul'; blk.content = '' }
      else if (val === '1. ') { blk.type = 'ol'; blk.content = '' }
      else if (val === '> ') { blk.type = 'quote'; blk.content = '' }
      else if (val === '```') { blk.type = 'code'; blk.content = '' }
      else if (val === '---') { blk.type = 'divider'; blk.content = '---' }
      else if (val === '/') { blk.content = ''; insertAt = i; insertQuery = '' }
      else blk.content = val
    } else {
      blk.content = val
    }
    el.style.height = 'auto'
    el.style.height = el.scrollHeight + 'px'
    commitBlocks()
  }

  function handleSelectText(i: number, e: MouseEvent | KeyboardEvent) {
    const el = e.currentTarget as HTMLTextAreaElement
    if (el.selectionStart === el.selectionEnd) {
      fmtBar = null
      return
    }
    const rect = el.getBoundingClientRect()
    fmtBar = {
      x: Math.max(12, Math.min(window.innerWidth - 220, rect.left + 20)),
      y: Math.max(54, rect.top - 38),
      blockIdx: i,
      start: el.selectionStart,
      end: el.selectionEnd,
    }
  }

  function wrapSelection(before: string, after = before) {
    if (!fmtBar) return
    const blk = blocks[fmtBar.blockIdx]
    const sel = blk.content.slice(fmtBar.start, fmtBar.end)
    pushUndo()
    blk.content = blk.content.slice(0, fmtBar.start) + before + sel + after + blk.content.slice(fmtBar.end)
    fmtBar = null
    commitBlocks()
  }

  async function handlePasteOrDrop(e: ClipboardEvent | DragEvent, i: number) {
    const files = 'clipboardData' in e ? e.clipboardData?.files : e.dataTransfer?.files
    const img = files && [...files].find((f) => f.type.startsWith('image/'))
    if (!img || readOnly) return
    e.preventDefault()
    const md = await uploadImageAsset(img)
    if (md) {
      pushUndo()
      blocks[i].content = blocks[i].content ? `${blocks[i].content}\n${md}` : md
      commitBlocks()
    }
  }

  function autosize(el: HTMLTextAreaElement) {
    const fit = () => {
      el.style.height = 'auto'
      el.style.height = el.scrollHeight + 'px'
    }
    fit()
    return { update: fit }
  }

  function saveNow() {
    if (readOnly) return
    saveDraft(path, rawText)
    dirty = false
    notify('Saved draft', 'ok')
  }

  async function copyFrontmatter() {
    try {
      await navigator.clipboard.writeText(joinFrontmatter(meta, '', fmFormat).trim())
      notify('Copied frontmatter', 'ok')
    } catch {
      notify('Clipboard unavailable in this browser frame.', 'warn')
    }
  }

  let wordCount = $derived.by(() => {
    if (!isMd) return 0
    const txt = serializeBlocks(blocks).replace(/[#>*_`~-]/g, ' ').trim()
    return txt ? txt.split(/\s+/).length : 0
  })
  let readMins = $derived(Math.max(1, Math.round(wordCount / 220)))

  let dataParsed = $derived(dataFormat ? parseDataFile(rawText, dataFormat) : null)
  let dataFileRef = (src: string) => {
    const ast = parseSc(src)[0]
    if (ast && typeof ast === 'object') {
      const f = params(ast).file
      return dataFiles.find((d) => d.name === f || d.path.endsWith(`/${f}`))?.path || (f ? `${schema.dataPath}/${f}.yaml` : null)
    }
    return null
  }
</script>

<svelte:window
  onkeydown={(e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
      e.preventDefault()
      saveNow()
    } else if (e.key === 'Escape') {
      insertAt = null
      fmtBar = null
    }
  }}
/>

<div class={mode === 'gui' && isMd ? 'container-narrow' : 'container'}>
  <div class="editor-topbar">
    <div class="row" style="min-width: 0; flex: 1; flex-wrap: nowrap">
      <button
        type="button"
        class="btn btn-ghost btn-sm"
        onclick={() => {
          if (history.length > 1 && document.referrer.startsWith(location.origin)) history.back()
          else go('pages')
        }}
      >
        <Icon name="back" size={14} />
        <span>Back</span>
      </button>
      <span class="mono small muted editor-path" title={path}>{path}</span>
      {#if status === 'draft'}
        <span class="tag tag-warn">Draft</span>
      {:else if status === 'scheduled'}
        <span class="tag tag-accent">Scheduled</span>
      {:else if status === 'published'}
        <span class="tag tag-ok">Published</span>
      {/if}
      {#if readOnly}
        <span class="tag">Read-only</span>
      {/if}
    </div>

    <div class="row">
      {#if liveUrl}
        <a class="btn btn-ghost btn-sm" href={liveUrl} target="_blank" rel="noopener">
          <Icon name="external" size={13} />
          <span>Open live</span>
        </a>
      {/if}
      {#if isMd && mode === 'gui'}
        <button type="button" class="btn btn-ghost btn-sm" onclick={copyFrontmatter}>
          <Icon name="copy" size={13} />
          <span>Copy FM</span>
        </button>
      {/if}
      {#if dirty && !readOnly}
        <button type="button" class="btn btn-primary btn-sm" onclick={saveNow}>
          <Icon name="save" size={13} />
          <span>Save draft</span>
        </button>
      {/if}
      {#if hasGui}
        <div class="segmented">
          {#if dataFormat && matchedDataSchema?.fields?.length}
            <button type="button" class="seg-btn" class:active={mode === 'gui' && dataView === 'form'} onclick={() => { dataView = 'form'; switchMode('gui') }}>Form</button>
            <button type="button" class="seg-btn" class:active={mode === 'gui' && dataView === 'tree'} onclick={() => { dataView = 'tree'; switchMode('gui') }}>Tree</button>
          {:else}
            <button type="button" class="seg-btn" class:active={mode === 'gui'} onclick={() => switchMode('gui')}>GUI</button>
          {/if}
          <button type="button" class="seg-btn" class:active={mode === 'raw'} onclick={() => switchMode('raw')}>Raw</button>
        </div>
      {/if}
    </div>
  </div>

  {#if loading}
    <div class="card muted small" style="padding: 40px; text-align: center">Loading file...</div>

  {:else if !hasGui || mode === 'raw'}
    {#if dataParsed?.error}
      <div class="card" style="border-color: var(--danger); color: var(--danger); margin-bottom: 10px; padding: 10px">
        {dataParsed.error}
      </div>
    {/if}
    <div class="editor-raw-wrap">
      <div class="editor-raw-head">
        <span class="mono">{dataFormat ? dataFormat.toUpperCase() : path.split('.').pop()?.toUpperCase() || 'TEXT'} source</span>
        <span class="mono tabular">{rawText.split('\n').length} lines</span>
      </div>
      <textarea
        class="textarea textarea-mono editor-raw-area"
        readonly={readOnly}
        value={rawText}
        oninput={(e) => persistText((e.currentTarget as HTMLTextAreaElement).value)}
      ></textarea>
    </div>

  {:else if dataFormat && dataParsed}
    <div class="editor-sheet editor-sheet-data">
      <div class="spread" style="margin-bottom: 12px; padding-bottom: 10px; border-bottom: 1px solid var(--border)">
        <div class="row" style="gap: 8px">
          <Icon name="files" size={14} />
          <strong>{matchedDataSchema?.label || path.split('/').pop()}</strong>
          <span class="tag mono">{dataFormat.toUpperCase()}</span>
          {#if matchedDataSchema?.description}
            <span class="small muted">{matchedDataSchema.description}</span>
          {/if}
        </div>
      </div>
      {#if dataParsed.error}
        <div style="color: var(--danger); margin-bottom: 10px">
          Cannot parse {dataFormat.toUpperCase()}: {dataParsed.error}
          <button type="button" class="btn btn-sm" style="margin-left: 8px" onclick={() => (mode = 'raw')}>Fix in Raw</button>
        </div>
      {:else if dataView === 'form' && matchedDataSchema?.fields?.length && dataParsed.value && typeof dataParsed.value === 'object' && !Array.isArray(dataParsed.value)}
        {@const formItems = matchedDataSchema.fields.filter((f) => f.key).map((f) => ({ key: f.key, label: f.label || f.key, field: f }))}
        {#if (matchedDataSchema.display || 'list') === 'list'}
          <div class="grid-form">
            {#each formItems as item (item.key)}
              <Field
                field={item.field}
                disabled={readOnly}
                bind:value={
                  () => dataParsed!.value[item.key],
                  (v) => persistText(stringifyDataFile({ ...dataParsed!.value, [item.key]: v }, dataFormat!))
                }
              />
            {/each}
          </div>
        {:else}
          <NavContainer mode={matchedDataSchema.display || 'list'} items={formItems}>
            {#snippet renderItem(item)}
              {@const f = formItems.find((x) => x.key === item.key)?.field}
              {#if f}
                <Field
                  field={f}
                  disabled={readOnly}
                  bind:value={
                    () => dataParsed!.value[f.key],
                    (v) => persistText(stringifyDataFile({ ...dataParsed!.value, [f.key]: v }, dataFormat!))
                  }
                />
              {/if}
            {/snippet}
          </NavContainer>
        {/if}
      {:else}
        <DataTree
          value={dataParsed.value}
          {readOnly}
          displayMode={matchedDataSchema?.display || 'list'}
          schemaFields={matchedDataSchema?.fields}
          onchange={(next) => persistText(stringifyDataFile(next, dataFormat!))}
        />
      {/if}
    </div>

  {:else}
    <!-- Markdown GUI Editor -->
    <div class="editor-sheet">
      <input
        class="title-input"
        placeholder="Untitled"
        disabled={readOnly}
        value={meta.title ?? ''}
        oninput={(e) => {
          meta.title = (e.currentTarget as HTMLInputElement).value
          commitBlocks()
        }}
      />

      {#if extraFields.length}
        <div class="fm-panel">
          <button type="button" class="fm-head" onclick={() => (fmOpen = !fmOpen)}>
            <span class="row" style="gap: 6px">
              <Icon name={fmOpen ? 'chevron-down' : 'layers'} size={13} />
              <span>Frontmatter</span>
              <span class="muted mono" style="font-weight: 400">({extraFields.length})</span>
            </span>
            <span class="small mono" style="font-weight: 400">{fmFormat.toUpperCase()}</span>
          </button>
          {#if fmOpen}
            <div class="fm-body">
              <div class="grid-form">
                {#each extraFields as f (f.key)}
                  <Field
                    field={f}
                    disabled={readOnly}
                    bind:value={() => meta[f.key], (v) => { meta[f.key] = v; commitBlocks() }}
                  />
                {/each}
              </div>
            </div>
          {/if}
        </div>
      {/if}

      <div class="stack" style="gap: 6px">
        {#each blocks as blk, i (blk.id)}
          <!-- svelte-ignore a11y_no_static_element_interactions -->
          <div
            class="block-row"
            class:drag-over={overIdx === i && dragIdx !== i}
            class:is-heading={blk.type === 'h1' || blk.type === 'h2' || blk.type === 'h3'}
            draggable={!readOnly}
            ondragstart={() => (dragIdx = i)}
            ondragover={(e) => { e.preventDefault(); overIdx = i }}
            ondragleave={() => (overIdx = null)}
            ondrop={(e) => {
              if (e.dataTransfer?.files?.length) {
                handlePasteOrDrop(e, i)
              } else if (dragIdx !== null && dragIdx !== i) {
                e.preventDefault()
                pushUndo()
                const next = [...blocks]
                const [moved] = next.splice(dragIdx, 1)
                next.splice(i, 0, moved)
                blocks = next
                commitBlocks()
              }
              dragIdx = null
              overIdx = null
            }}
          >
            {#if !readOnly}
              <div class="block-handle">
                <button
                  type="button"
                  class="btn btn-ghost btn-sm btn-icon"
                  title="Insert block below"
                  aria-label="Insert block below"
                  onclick={() => { insertAt = insertAt === i ? null : i; insertQuery = '' }}
                >
                  <Icon name="plus" size={12} />
                </button>
                <button
                  type="button"
                  class="btn btn-ghost btn-sm btn-icon"
                  title="Move up"
                  aria-label="Move block up"
                  disabled={i === 0}
                  onclick={() => moveBlock(i, -1)}
                >
                  <Icon name="arrow-up" size={12} />
                </button>
                <button
                  type="button"
                  class="btn btn-ghost btn-sm btn-icon"
                  title="Move down"
                  aria-label="Move block down"
                  disabled={i === blocks.length - 1}
                  onclick={() => moveBlock(i, 1)}
                >
                  <Icon name="arrow-down" size={12} />
                </button>
              </div>
            {/if}

            <div class="block-content">
              {#if blk.type === 'divider'}
                <hr style="border: 0; border-top: 1px solid var(--border); margin: 12px 0" />
              {:else if blk.type === 'data'}
                {@const target = dataFileRef(blk.content)}
                <div class="sc-card spread">
                  <span class="mono small">{blk.content.trim()}</span>
                  {#if target}
                    <button type="button" class="btn btn-sm" onclick={() => go(`edit/${encodeURIComponent(target)}`)}>
                      Edit data file →
                    </button>
                  {/if}
                </div>
              {:else if blk.type === 'shortcode' && scAsts[blk.id]}
                <ShortcodeNodeView
                  node={scAsts[blk.id]!}
                  schemas={schema.shortcodeSchemas}
                  {readOnly}
                  onMutate={() => {
                    blocks[i].content = printSc(scAsts[blk.id]!)
                    commitBlocks()
                  }}
                  onMove={(dir) => moveBlock(i, dir)}
                  onDuplicate={() => duplicateBlock(i)}
                  onRemove={() => deleteBlock(i)}
                />
              {:else if blk.type === 'code'}
                <div class="block-code-wrap">
                  <div class="block-code-bar">
                    <input
                      class="block-code-lang"
                      placeholder="language (e.g. ts)"
                      disabled={readOnly}
                      value={blk.lang || ''}
                      oninput={(e) => { blk.lang = (e.currentTarget as HTMLInputElement).value; commitBlocks() }}
                    />
                    <span class="mono small muted" style="font-size: 10.5px">CODE</span>
                  </div>
                  <textarea
                    use:autosize
                    rows="2"
                    class="block-input block-code"
                    readonly={readOnly}
                    placeholder="Write code..."
                    value={blk.content}
                    oninput={(e) => handleBlockInput(i, e.currentTarget as HTMLTextAreaElement)}
                    onmouseup={(e) => handleSelectText(i, e)}
                    onkeyup={(e) => handleSelectText(i, e)}
                    onpaste={(e) => handlePasteOrDrop(e, i)}
                    onkeydown={(e) => {
                      if (e.key === 'Backspace' && !blk.content && blocks.length > 1) {
                        e.preventDefault()
                        deleteBlock(i)
                      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
                        e.preventDefault()
                        if (e.shiftKey) redo()
                        else undo()
                      }
                    }}
                  ></textarea>
                </div>
              {:else}
                {#if blk.type === 'table' || blk.type === 'html' || blk.type === 'ul' || blk.type === 'ol'}
                  <span class="block-type-pill">{BLOCK_LABELS[blk.type]}</span>
                {/if}
                <textarea
                  use:autosize
                  rows="1"
                  class="block-input"
                  class:block-h1={blk.type === 'h1'}
                  class:block-h2={blk.type === 'h2'}
                  class:block-h3={blk.type === 'h3'}
                  class:block-quote={blk.type === 'quote'}
                  class:block-code-standalone={blk.type === 'table' || blk.type === 'html'}
                  readonly={readOnly}
                  placeholder={i === 0 ? "Type '/' for blocks, paste an image, or write..." : 'Write...'}
                  value={blk.content}
                  oninput={(e) => handleBlockInput(i, e.currentTarget as HTMLTextAreaElement)}
                  onmouseup={(e) => handleSelectText(i, e)}
                  onkeyup={(e) => handleSelectText(i, e)}
                  onpaste={(e) => handlePasteOrDrop(e, i)}
                  onkeydown={(e) => {
                    if (e.key === 'Backspace' && !blk.content && blocks.length > 1) {
                      e.preventDefault()
                      deleteBlock(i)
                    } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
                      e.preventDefault()
                      if (e.shiftKey) redo()
                      else undo()
                    }
                  }}
                ></textarea>
              {/if}
            </div>

            {#if !readOnly && blk.type !== 'shortcode'}
              <div class="block-handle">
                <button type="button" class="btn btn-ghost btn-sm btn-icon" title="Duplicate block" aria-label="Duplicate block" onclick={() => duplicateBlock(i)}>
                  <Icon name="copy" size={12} />
                </button>
                <button type="button" class="btn btn-ghost btn-sm btn-icon" style="color: var(--danger)" title="Delete block" aria-label="Delete block" onclick={() => deleteBlock(i)}>
                  <Icon name="trash" size={12} />
                </button>
              </div>
            {/if}
          </div>

          {#if insertAt === i}
            <div class="insert-menu">
              <div class="row" style="margin-bottom: 8px; flex-wrap: nowrap">
                <input class="input input-sm" placeholder="Filter blocks..." bind:value={insertQuery} />
                <button type="button" class="btn btn-ghost btn-sm btn-icon" aria-label="Close block menu" onclick={() => (insertAt = null)}>
                  <Icon name="x" size={13} />
                </button>
              </div>
              <div class="insert-section-label">Blocks</div>
              <div class="insert-grid">
                {#each Object.entries(BLOCK_LABELS) as [type, lbl] (type)}
                  {#if type !== 'shortcode' && type !== 'data' && (!insertQuery || lbl.toLowerCase().includes(insertQuery.toLowerCase()))}
                    <button type="button" class="btn btn-sm" style="justify-content: flex-start" onclick={() => insertBlock(i, type as BlockType)}>{lbl}</button>
                  {/if}
                {/each}
              </div>
              {#if Object.keys(schema.shortcodeSchemas).some((s) => !insertQuery || s.toLowerCase().includes(insertQuery.toLowerCase()))}
                <div class="insert-section-label">Shortcodes</div>
                <div class="insert-grid">
                  {#each Object.keys(schema.shortcodeSchemas) as scName (scName)}
                    {#if !insertQuery || scName.toLowerCase().includes(insertQuery.toLowerCase())}
                      <button type="button" class="btn btn-sm mono" style="justify-content: flex-start" onclick={() => insertBlock(i, 'shortcode', scName)}>{scName}</button>
                    {/if}
                  {/each}
                </div>
              {/if}
              {#if dataFiles.some((d) => !insertQuery || d.name.toLowerCase().includes(insertQuery.toLowerCase()))}
                <div class="insert-section-label">Data files</div>
                <div class="insert-grid">
                  {#each dataFiles as df (df.path)}
                    {#if !insertQuery || df.name.toLowerCase().includes(insertQuery.toLowerCase())}
                      <button type="button" class="btn btn-sm mono" style="justify-content: flex-start" onclick={() => insertBlock(i, 'data', df.name)}>{df.name}</button>
                    {/if}
                  {/each}
                </div>
              {/if}
            </div>
          {/if}
        {/each}
      </div>

      {#if !readOnly}
        <button
          type="button"
          class="btn btn-ghost btn-sm muted"
          style="margin-top: 16px"
          onclick={() => insertBlock(blocks.length - 1, 'text')}
        >
          <Icon name="plus" size={13} />
          <span>Add block</span>
        </button>
      {/if}
    </div>

    <!-- Bottom Bar -->
    <div class="editor-footer">
      <div class="row" style="gap: 4px">
        <button type="button" class="btn btn-ghost btn-sm" disabled={!undoStack.length} onclick={undo}>
          <Icon name="undo" size={13} />
          <span>Undo</span>
        </button>
        <button type="button" class="btn btn-ghost btn-sm" disabled={!redoStack.length} onclick={redo}>
          <Icon name="redo" size={13} />
          <span>Redo</span>
        </button>
        {#if !readOnly}
          <button type="button" class="btn btn-ghost btn-sm" onclick={() => insertBlock(blocks.length - 1, 'text')}>
            <Icon name="plus" size={13} />
            <span>Block</span>
          </button>
        {/if}
      </div>
      <div class="row mono small tabular" style="gap: 8px">
        <span>{wordCount} words</span>
        <span>·</span>
        <span>{readMins} min read</span>
      </div>
    </div>
  {/if}
</div>

{#if fmtBar}
  <div class="fmt-bar" style="left: {fmtBar.x}px; top: {fmtBar.y}px">
    <button type="button" class="btn btn-ghost btn-sm" title="Bold" onmousedown={(e) => e.preventDefault()} onclick={() => wrapSelection('**')}><strong>B</strong></button>
    <button type="button" class="btn btn-ghost btn-sm" title="Italic" onmousedown={(e) => e.preventDefault()} onclick={() => wrapSelection('*')}><em>I</em></button>
    <button type="button" class="btn btn-ghost btn-sm mono" title="Inline code" onmousedown={(e) => e.preventDefault()} onclick={() => wrapSelection('`')}>{'<>'}</button>
    <button type="button" class="btn btn-ghost btn-sm" title="Insert link" onmousedown={(e) => e.preventDefault()} onclick={() => wrapSelection('[', '](https://)')}>Link</button>
  </div>
{/if}
