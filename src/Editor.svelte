<script lang="ts">
  import Ui from './Ui.svelte'
  import EdraBody from './EdraBody.svelte'
  import {
    NAV_MODES,
    NAV_MODE_LABELS,
    blockId,
    blocksToMarkdown,
    clone,
    createSc,
    detectDataFormat,
    isSafeUrl,
    joinFrontmatter,
    liveUrlForPage,
    markdownToBlocks,
    pageStatus,
    parseDataFile,
    parseSc,
    printSc,
    scParams,
    splitFrontmatter,
    stringifyDataFile,
    type BlockType,
    type EditorBlock,
    type FieldSchema,
    type FrontmatterFormat,
    type NavDisplayMode,
    type ShortcodeNode,
  } from './core'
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

  let {
    path,
    initialMode = undefined,
  }: {
    path: string
    initialMode?: 'gui' | 'raw'
  } = $props()

  let schema = $derived(getEffectiveSchema())
  let paths = $derived(allPaths())
  let isReadOnly = $derived(!!app.repo?.at)
  let siteUrl = $derived(getEffectiveSiteUrl())
  let isMd = $derived(path.endsWith('.md'))
  let dataFmt = $derived(!isMd ? detectDataFormat(path) : null)
  let isData = $derived(!!dataFmt)

  // Mode: 'rich' (Edra), 'gui' (Blocks / Data form), 'tree' (Data tree), 'raw' (Source)
  let viewMode = $state<'rich' | 'gui' | 'tree' | 'raw'>('rich')
  let richBody = $state('')
  let richKey = $state(0)
  let rawSource = $state('')
  let loadedPath = $state('')
  let loading = $state(false)
  let dirty = $state(false)

  // Frontmatter & markdown block state
  let fmFormat = $state<FrontmatterFormat>('yaml')
  let meta = $state<Record<string, any>>({})
  let fmExpanded = $state(true)
  let fmDisplayOverride = $state<NavDisplayMode | null>(null)
  let fmActiveTab = $state('')
  let addingProp = $state(false)
  let newPropKey = $state('')
  let newPropVal = $state('')

  // Zero-Tiptap Notion-like block array
  let blocks = $state<EditorBlock[]>([])
  let past = $state<EditorBlock[][]>([])
  let future = $state<EditorBlock[][]>([])
  let astCache = $state<Record<string, ShortcodeNode>>({})
  let dragIdx = $state<number | null>(null)
  let dragOverIdx = $state<number | null>(null)
  let focusedBlockId = $state<string | null>(null)
  let fileInput = $state<HTMLInputElement | null>(null)

  // Popovers & menus
  let scPickerOpen = $state(false)
  let scPickerQuery = $state('')
  let slashState = $state<{ blockId: string; x: number; y: number; query: string; index: number } | null>(null)
  let blockMenuState = $state<{ blockId: string; x: number; y: number } | null>(null)
  let fmtBar = $state<{ blockId: string; el: HTMLTextAreaElement; start: number; end: number; x: number; y: number } | null>(null)
  let linkMode = $state(false)
  let linkUrl = $state('')

  // Data file state
  let dataActiveTab = $state('')
  let dataParsed = $derived(isData && dataFmt ? parseDataFile(rawSource, dataFmt) : { value: null, error: null })

  // Schema matching (collections, templates, data files)
  let matchedCol = $derived.by(() => {
    if (!isMd) return undefined
    return schema.collections
      .filter((c) => path.startsWith(c.pathPrefix.replace(/\/+$/, '') + '/'))
      .sort((a, b) => b.pathPrefix.length - a.pathPrefix.length)[0]
  })

  let matchedTemplateSchema = $derived.by(() => {
    if (!isMd || !schema.templateSchemas) return undefined
    const tpls = schema.templateSchemas
    const layouts = schema.layoutsPath.replace(/\/+$/, '')
    const isIndex = /\/_index\.md$/i.test(path)
    const kind = isIndex ? 'list' : 'single'
    const candidates: string[] = []
    if (meta.type) candidates.push(`${layouts}/${String(meta.type)}/${kind}.html`)
    if (meta.layout) {
      if (matchedCol) candidates.push(`${layouts}/${matchedCol.id}/${String(meta.layout)}.html`)
      candidates.push(`${layouts}/_default/${String(meta.layout)}.html`)
    }
    if (matchedCol) candidates.push(`${layouts}/${matchedCol.id}/${kind}.html`)
    candidates.push(`${layouts}/_default/${kind}.html`)
    for (const c of candidates) if (c in tpls) return tpls[c]
    return Object.entries(tpls).find(([k]) => matchedCol && k.endsWith(`/${matchedCol.id}/${kind}.html`))?.[1]
  })

  let fmDisplay = $derived<NavDisplayMode>(
    fmDisplayOverride ?? matchedTemplateSchema?.display ?? matchedCol?.display ?? 'list',
  )

  let matchedDataSchema = $derived.by(() => {
    if (!isData || !schema.dataSchemas) return undefined
    const ds = schema.dataSchemas
    const dataRoot = schema.dataPath.replace(/\/+$/, '') + '/'
    const rel = path.startsWith(dataRoot) ? path.slice(dataRoot.length) : path
    const stem = rel.replace(/\.(ya?ml|toml|json)$/i, '')
    return ds[path] || ds[rel] || ds[stem]
  })

  let dataDisplay = $derived<NavDisplayMode>(matchedDataSchema?.display || 'list')

  let fmSchemaFields = $derived<FieldSchema[]>(
    matchedTemplateSchema?.fields?.length ? matchedTemplateSchema.fields : matchedCol?.fields || [],
  )

  let allFmFields = $derived.by<FieldSchema[]>(() => {
    const out: FieldSchema[] = []
    const seen = new Set<string>(['title'])
    for (const f of fmSchemaFields) {
      if (!f.key || seen.has(f.key)) continue
      seen.add(f.key)
      out.push(f)
    }
    for (const k of Object.keys(meta)) {
      if (seen.has(k)) continue
      seen.add(k)
      const v = meta[k]
      const type = Array.isArray(v)
        ? 'list'
        : v !== null && typeof v === 'object'
          ? 'object'
          : typeof v === 'boolean'
            ? 'boolean'
            : typeof v === 'number'
              ? 'number'
              : /^\d{4}-\d{2}-\d{2}/.test(String(v || ''))
                ? 'date'
                : 'string'
      out.push({ key: k, label: k, type, display: 'list' })
    }
    return out
  })

  let fmNavItems = $derived(allFmFields.map((f) => ({ key: f.key, label: f.label || f.key })))
  let status = $derived(isMd ? pageStatus(meta) : null)
  let liveUrl = $derived(isMd ? liveUrlForPage(siteUrl, schema.contentPath, path) : null)
  let hasShortcodes = $derived(isMd && /\{\{[<%][\s\S]*?[%>]\}\}/.test(viewMode === 'rich' ? richBody : blocksToMarkdown(blocks)))
  let wordCount = $derived.by(() => {
    const bodyText =
      viewMode === 'rich'
        ? richBody
        : blocks
            .filter((b) => b.type !== 'divider')
            .map((b) => b.content)
            .join(' ')
    const txt = [meta.title || '', bodyText].join(' ')
    const m = txt.trim().match(/\S+/g)
    return m ? m.length : 0
  })
  let readMins = $derived(Math.max(1, Math.round(wordCount / 220)))

  // Available shortcodes for picker / slash menu
  let scNames = $derived(Object.keys(schema.shortcodeSchemas || {}).sort())
  let filteredScNames = $derived.by(() => {
    const q = scPickerQuery.trim().toLowerCase()
    return q ? scNames.filter((n) => n.toLowerCase().includes(q) || (schema.shortcodeSchemas[n]?.description || '').toLowerCase().includes(q)) : scNames
  })

  const BLOCK_TYPES: { type: BlockType; label: string; desc: string; hint: string }[] = [
    { type: 'text', label: 'Text', desc: 'Plain paragraph', hint: 'p' },
    { type: 'h1', label: 'Heading 1', desc: 'Large section title', hint: '#' },
    { type: 'h2', label: 'Heading 2', desc: 'Medium section heading', hint: '##' },
    { type: 'h3', label: 'Heading 3', desc: 'Small subsection heading', hint: '###' },
    { type: 'ul', label: 'Bullet list', desc: 'Unordered list items', hint: '-' },
    { type: 'ol', label: 'Numbered list', desc: 'Ordered list items', hint: '1.' },
    { type: 'quote', label: 'Quote', desc: 'Callout / blockquote', hint: '>' },
    { type: 'code', label: 'Code block', desc: 'Fenced source code', hint: '```' },
    { type: 'table', label: 'Table', desc: 'Markdown pipe table', hint: '|' },
    { type: 'divider', label: 'Divider', desc: 'Horizontal separator', hint: '---' },
    { type: 'html', label: 'Raw HTML', desc: 'Embedded HTML block', hint: '<>' },
    { type: 'data', label: 'Data ref', desc: 'Reference a Hugo data file', hint: 'data' },
  ]

  let slashItems = $derived.by(() => {
    if (!slashState) return []
    const q = slashState.query.trim().toLowerCase()
    const base = BLOCK_TYPES.map((b) => ({ id: `blk:${b.type}`, kind: 'block' as const, blockType: b.type, label: b.label, desc: b.desc, hint: b.hint }))
    const scs = scNames.map((n) => ({
      id: `sc:${n}`,
      kind: 'shortcode' as const,
      scName: n,
      label: `{{< ${n} >}}`,
      desc: schema.shortcodeSchemas[n]?.description || 'Hugo shortcode',
      hint: 'sc',
    }))
    const all = [...base, ...scs]
    return q ? all.filter((i) => i.label.toLowerCase().includes(q) || i.desc.toLowerCase().includes(q)) : all
  })

  // Load file on path change
  $effect(() => {
    const p = path
    if (!p || p === loadedPath) return
    loadedPath = p
    loading = true
    dirty = false
    fmDisplayOverride = null
    past = []
    future = []
    astCache = {}
    slashState = null
    blockMenuState = null
    fmtBar = null
    scPickerOpen = false
    const startMode = initialMode ?? (p.endsWith('.md') || detectDataFormat(p) ? schema.defaultEditorMode : 'raw')
    viewMode = startMode === 'raw' ? 'raw' : p.endsWith('.md') ? 'rich' : 'gui'
    readText(p).then((text) => {
      rawSource = text
      if (p.endsWith('.md')) {
        hydrateFromMarkdown(text)
        const hasSc = /\{\{[<%][\s\S]*?[%>]\}\}/.test(richBody)
        if (startMode !== 'raw') viewMode = hasSc ? 'gui' : 'rich'
        richKey += 1
      }
      loading = false
    })
  })

  function hydrateFromMarkdown(source: string) {
    const split = splitFrontmatter(source, schema.defaultFormat)
    fmFormat = split.format
    meta = clone(split.meta)
    richBody = split.body
    blocks = markdownToBlocks(split.body)
    astCache = {}
  }

  function serializeMarkdown(): string {
    const body = viewMode === 'rich' ? richBody : blocksToMarkdown(blocks)
    return joinFrontmatter(meta, body, fmFormat)
  }

  function switchViewMode(next: 'rich' | 'gui' | 'tree' | 'raw') {
    if (next === viewMode) return
    if (isMd) {
      if (viewMode === 'raw') {
        hydrateFromMarkdown(rawSource)
        if (next === 'rich') richKey += 1
      } else if (viewMode === 'rich') {
        const md = joinFrontmatter(meta, richBody, fmFormat)
        rawSource = md
        if (next === 'gui') {
          blocks = markdownToBlocks(richBody)
          astCache = {}
        }
      } else if (viewMode === 'gui') {
        const body = blocksToMarkdown(blocks)
        richBody = body
        rawSource = joinFrontmatter(meta, body, fmFormat)
        if (next === 'rich') richKey += 1
      }
    }
    viewMode = next
    fmtBar = null
    slashState = null
    blockMenuState = null
  }

  async function uploadEdraImage(file: File): Promise<string> {
    const md = await uploadImageAsset(file)
    const match = md?.match(/\(([^)]+)\)\s*$/)
    if (match?.[1]) return match[1]
    throw new Error('Image upload unavailable in read-only mode')
  }

  function persist(silent = false) {
    if (isReadOnly) return
    const nextText = isMd && (viewMode === 'gui' || viewMode === 'rich') ? serializeMarkdown() : rawSource
    if (isMd && (viewMode === 'gui' || viewMode === 'rich')) rawSource = nextText
    saveDraft(path, nextText)
    dirty = false
    if (!silent) notify(`Saved ${path} to drafts`, 'ok')
  }

  function markChanged(autosaveNow = false) {
    dirty = true
    if (schema.autosave && autosaveNow && !isReadOnly) persist(true)
  }

  function pushHistory() {
    past = [...past.slice(-59), clone(blocks)]
    future = []
  }

  function undo() {
    if (!past.length) return
    future = [clone(blocks), ...future.slice(0, 59)]
    blocks = past[past.length - 1]
    past = past.slice(0, -1)
    astCache = {}
    markChanged(true)
  }

  function redo() {
    if (!future.length) return
    past = [...past.slice(-59), clone(blocks)]
    blocks = future[0]
    future = future.slice(1)
    astCache = {}
    markChanged(true)
  }

  function updateBlock(id: string, patch: Partial<EditorBlock>) {
    const idx = blocks.findIndex((b) => b.id === id)
    if (idx === -1) return
    blocks[idx] = { ...blocks[idx], ...patch }
    markChanged(true)
  }

  function insertBlockAfter(afterIdx: number, block: EditorBlock) {
    pushHistory()
    blocks.splice(afterIdx + 1, 0, block)
    focusedBlockId = block.id
    markChanged(true)
    requestAnimationFrame(() => {
      document.getElementById(`blk-in-${block.id}`)?.focus()
    })
  }

  function removeBlock(idx: number) {
    pushHistory()
    if (blocks.length === 1) {
      blocks[0] = { id: blockId(), type: 'text', content: '' }
    } else {
      blocks.splice(idx, 1)
    }
    astCache = {}
    markChanged(true)
  }

  function duplicateBlock(idx: number) {
    pushHistory()
    const copy: EditorBlock = { ...clone(blocks[idx]), id: blockId() }
    blocks.splice(idx + 1, 0, copy)
    markChanged(true)
  }

  function moveBlock(from: number, to: number) {
    if (to < 0 || to >= blocks.length || from === to) return
    pushHistory()
    const [item] = blocks.splice(from, 1)
    blocks.splice(to, 0, item)
    markChanged(true)
  }

  function getOrParseAst(b: EditorBlock): ShortcodeNode | null {
    const cached = astCache[b.id]
    if (cached) return cached
    const parsed = parseSc(b.content).find((n): n is ShortcodeNode => typeof n !== 'string')
    if (parsed) {
      astCache[b.id] = parsed
      return parsed
    }
    return null
  }

  function syncShortcodeBlock(id: string) {
    const node = astCache[id]
    if (!node) return
    updateBlock(id, { content: printSc(node) })
  }

  function insertShortcodeBlock(name: string, afterIdx?: number) {
    const idx = afterIdx ?? (focusedBlockId ? blocks.findIndex((b) => b.id === focusedBlockId) : blocks.length - 1)
    const targetIdx = idx >= 0 ? idx : blocks.length - 1
    const scDef = schema.shortcodeSchemas[name]
    const node = createSc(name, scDef)
    const blk: EditorBlock = { id: blockId(), type: name === 'data' ? 'data' : 'shortcode', content: printSc(node) }
    astCache[blk.id] = node
    insertBlockAfter(targetIdx, blk)
    scPickerOpen = false
    scPickerQuery = ''
  }

  function autoGrow(el: HTMLTextAreaElement) {
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }

  function handleBlockInput(b: EditorBlock, idx: number, e: Event) {
    const el = e.currentTarget as HTMLTextAreaElement
    const val = el.value
    autoGrow(el)

    // Markdown typing shortcuts
    if (b.type === 'text') {
      if (val === '# ') { pushHistory(); updateBlock(b.id, { type: 'h1', content: '' }); return }
      if (val === '## ') { pushHistory(); updateBlock(b.id, { type: 'h2', content: '' }); return }
      if (val === '### ') { pushHistory(); updateBlock(b.id, { type: 'h3', content: '' }); return }
      if (val === '- ' || val === '* ') { pushHistory(); updateBlock(b.id, { type: 'ul', content: '' }); return }
      if (val === '1. ') { pushHistory(); updateBlock(b.id, { type: 'ol', content: '' }); return }
      if (val === '> ') { pushHistory(); updateBlock(b.id, { type: 'quote', content: '' }); return }
      if (val === '```') { pushHistory(); updateBlock(b.id, { type: 'code', lang: '', content: '' }); return }
      if (val === '---') { pushHistory(); updateBlock(b.id, { type: 'divider', content: '---' }); insertBlockAfter(idx, { id: blockId(), type: 'text', content: '' }); return }
      if (val.startsWith('/')) {
        const rect = el.getBoundingClientRect()
        slashState = { blockId: b.id, x: Math.min(rect.left, window.innerWidth - 330), y: Math.min(rect.bottom + 4, window.innerHeight - 340), query: val.slice(1), index: 0 }
      } else if (slashState?.blockId === b.id) {
        slashState = null
      }
    } else if (slashState?.blockId === b.id) {
      slashState = null
    }

    updateBlock(b.id, { content: val })
  }

  function applySlashItem(item: (typeof slashItems)[number]) {
    if (!slashState) return
    const idx = blocks.findIndex((b) => b.id === slashState!.blockId)
    if (idx === -1) return
    const target = blocks[idx]
    slashState = null
    pushHistory()
    if (item.kind === 'shortcode') {
      const node = createSc(item.scName, schema.shortcodeSchemas[item.scName])
      const blk: EditorBlock = { id: target.id, type: item.scName === 'data' ? 'data' : 'shortcode', content: printSc(node) }
      blocks[idx] = blk
      astCache[blk.id] = node
      markChanged(true)
    } else {
      const nextContent = item.blockType === 'divider' ? '---' : item.blockType === 'table' ? '| Column 1 | Column 2 |\n| --- | --- |\n| Value 1 | Value 2 |' : item.blockType === 'data' ? '{{< data file="example" >}}' : ''
      blocks[idx] = { id: target.id, type: item.blockType, content: nextContent, lang: item.blockType === 'code' ? '' : undefined }
      markChanged(true)
      requestAnimationFrame(() => document.getElementById(`blk-in-${target.id}`)?.focus())
    }
  }

  function handleBlockKeydown(b: EditorBlock, idx: number, e: KeyboardEvent) {
    if (slashState?.blockId === b.id && slashItems.length) {
      if (e.key === 'ArrowDown') { e.preventDefault(); slashState.index = (slashState.index + 1) % slashItems.length; return }
      if (e.key === 'ArrowUp') { e.preventDefault(); slashState.index = (slashState.index - 1 + slashItems.length) % slashItems.length; return }
      if (e.key === 'Enter') { e.preventDefault(); applySlashItem(slashItems[slashState.index]); return }
      if (e.key === 'Escape') { e.preventDefault(); slashState = null; return }
    }

    if (e.key === 'Enter' && !e.shiftKey && (b.type === 'text' || b.type === 'h1' || b.type === 'h2' || b.type === 'h3')) {
      e.preventDefault()
      insertBlockAfter(idx, { id: blockId(), type: 'text', content: '' })
      return
    }

    if (e.key === 'Backspace' && b.content === '' && blocks.length > 1) {
      e.preventDefault()
      const prevId = blocks[Math.max(0, idx - 1)]?.id
      removeBlock(idx)
      requestAnimationFrame(() => document.getElementById(`blk-in-${prevId}`)?.focus())
    }
  }

  async function handleBlockPaste(b: EditorBlock, idx: number, e: ClipboardEvent) {
    const items = e.clipboardData?.items
    if (items) {
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          e.preventDefault()
          const file = item.getAsFile()
          if (file) {
            const mdImg = await uploadImageAsset(file)
            if (mdImg) {
              pushHistory()
              updateBlock(b.id, { content: b.content ? `${b.content}\n${mdImg}` : mdImg })
            }
          }
          return
        }
      }
    }
    const text = e.clipboardData?.getData('text/plain') || ''
    if (/^\s*\{\{[<%][\s\S]*?[%>]\}\}\s*$/.test(text.trim())) {
      e.preventDefault()
      const parsed = parseSc(text.trim()).find((n): n is ShortcodeNode => typeof n !== 'string')
      if (parsed) {
        pushHistory()
        const blk: EditorBlock = { id: b.id, type: parsed.name === 'data' ? 'data' : 'shortcode', content: printSc(parsed) }
        blocks[idx] = blk
        astCache[blk.id] = parsed
        markChanged(true)
      }
    }
  }

  function handleBlockSelect(b: EditorBlock, e: Event) {
    const el = e.currentTarget as HTMLTextAreaElement
    const start = el.selectionStart
    const end = el.selectionEnd
    if (end > start && !isReadOnly && b.type !== 'code' && b.type !== 'html') {
      const rect = el.getBoundingClientRect()
      fmtBar = { blockId: b.id, el, start, end, x: Math.max(12, Math.min(rect.left + 20, window.innerWidth - 280)), y: Math.max(52, rect.top - 40) }
      linkMode = false
      linkUrl = ''
    } else if (fmtBar?.blockId === b.id) {
      fmtBar = null
    }
  }

  function wrapSelection(before: string, after = before) {
    if (!fmtBar) return
    const { blockId: bid, el, start, end } = fmtBar
    const b = blocks.find((x) => x.id === bid)
    if (!b) return
    pushHistory()
    const sel = b.content.slice(start, end)
    const next = b.content.slice(0, start) + before + sel + after + b.content.slice(end)
    updateBlock(bid, { content: next })
    fmtBar = null
    requestAnimationFrame(() => {
      el.focus()
      el.setSelectionRange(start + before.length, end + before.length)
    })
  }

  function applyLinkFormat(e: SubmitEvent) {
    e.preventDefault()
    if (!linkUrl.trim()) return
    wrapSelection('[', `](${linkUrl.trim()})`)
    linkMode = false
    linkUrl = ''
  }

  async function handleImagePick(e: Event) {
    const file = (e.currentTarget as HTMLInputElement).files?.[0]
    if (!file) return
    const mdImg = await uploadImageAsset(file)
    if (mdImg) {
      insertBlockAfter(blocks.length - 1, { id: blockId(), type: 'text', content: mdImg })
    }
    ;(e.currentTarget as HTMLInputElement).value = ''
  }

  function addProperty() {
    const k = newPropKey.trim()
    if (!k) return
    meta = { ...meta, [k]: newPropVal }
    newPropKey = ''
    newPropVal = ''
    addingProp = false
    markChanged(true)
  }

  function removeProperty(key: string) {
    const copy = { ...meta }
    delete copy[key]
    meta = copy
    markChanged(true)
  }

  async function copyFrontmatter() {
    try {
      const fm = joinFrontmatter(meta, '', fmFormat)
      await navigator.clipboard.writeText(fm)
      notify('Copied frontmatter to clipboard', 'ok')
    } catch {
      notify('Clipboard unavailable in this browser frame.', 'warn')
    }
  }

  function resolveDataFileFromBlock(content: string): string | null {
    const node = parseSc(content).find((n): n is ShortcodeNode => typeof n !== 'string')
    if (!node) return null
    const params = scParams(node)
    const target = params.file || params.src || params.path || Object.values(params)[0]
    if (!target) return null
    const dataRoot = schema.dataPath.replace(/\/+$/, '') + '/'
    return (
      paths.find((p) => p === target || p === `${dataRoot}${target}`) ||
      paths.find((p) => p.startsWith(dataRoot) && p.replace(/\.(ya?ml|toml|json)$/i, '').endsWith(`/${target}`)) ||
      null
    )
  }
</script>

<svelte:window onkeydown={(e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') { e.preventDefault(); persist(false) }
  else if (isMd && viewMode === 'gui' && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName || '')) {
    e.preventDefault()
    if (e.shiftKey) redo(); else undo()
  } else if (e.key === 'Escape') {
    slashState = null; blockMenuState = null; fmtBar = null; scPickerOpen = false
  }
}} onclick={(e) => {
  const t = e.target as HTMLElement | null
  if (!t?.closest('.notion-block-menu')) blockMenuState = null
  if (!t?.closest('.fmt-bar') && !t?.closest('textarea')) fmtBar = null
}} />

<input bind:this={fileInput} type="file" accept="image/*" style="display: none" onchange={handleImagePick} />

<div class="container-narrow">
  <div class="editor-topbar">
    <div class="row" style="gap: 6px; min-width: 0; flex: 1; flex-wrap: nowrap">
      <button type="button" class="btn btn-ghost btn-sm" onclick={() => history.back()}>
        <Ui kind="icon" name="back" size={14} /><span>Back</span>
      </button>
      <span class="editor-path mono small">{path}</span>
      {#if status}<span class={['tag', status === 'published' ? 'tag-ok' : status === 'scheduled' ? 'tag-warn' : '']}>{status}</span>{/if}
      {#if isReadOnly}<span class="tag tag-warn">Read-only</span>{/if}
    </div>

    <div class="row" style="gap: 6px; flex-wrap: nowrap">
      {#if liveUrl && isSafeUrl(liveUrl)}
        <a class="btn btn-ghost btn-sm" href={liveUrl} target="_blank" rel="noopener"><Ui kind="icon" name="external" size={13} /><span>Live</span></a>
      {/if}
      {#if isMd}
        <button type="button" class="btn btn-ghost btn-sm" onclick={copyFrontmatter}><Ui kind="icon" name="copy" size={13} /><span>Copy FM</span></button>
      {/if}
      <div class="segmented">
        {#if isMd}
          <button type="button" class={['seg-btn', viewMode === 'rich' && 'active']} onclick={() => switchViewMode('rich')}>Rich</button>
          <button type="button" class={['seg-btn', viewMode === 'gui' && 'active']} onclick={() => switchViewMode('gui')}>Blocks</button>
        {:else if isData}
          <button type="button" class={['seg-btn', viewMode === 'gui' && 'active']} onclick={() => switchViewMode('gui')}>Form</button>
          <button type="button" class={['seg-btn', viewMode === 'tree' && 'active']} onclick={() => switchViewMode('tree')}>Tree</button>
        {/if}
        <button type="button" class={['seg-btn', viewMode === 'raw' && 'active']} onclick={() => switchViewMode('raw')}>Raw</button>
      </div>
      {#if !isReadOnly}
        <button type="button" class="btn btn-primary btn-sm" onclick={() => persist(false)}>
          <Ui kind="icon" name="save" size={13} /><span>{dirty ? 'Save*' : 'Save'}</span>
        </button>
      {/if}
    </div>
  </div>

  {#if loading}
    <div class="card muted small" style="padding: 48px; text-align: center">Loading file...</div>

  {:else if viewMode === 'raw' || (!isMd && !isData)}
    <div class="editor-raw-wrap">
      <div class="editor-raw-head">
        <span class="mono">{path}</span>
        <span class="tabular">{rawSource.split(/\r?\n/).length} lines · {rawSource.length} chars</span>
      </div>
      <textarea class="textarea textarea-mono editor-raw-area" readonly={isReadOnly} bind:value={rawSource} oninput={() => markChanged(true)}></textarea>
    </div>

  {:else if isData && dataFmt}
    <div class="editor-sheet editor-sheet-data stack" style="gap: 12px">
      <div class="spread">
        <div class="row" style="gap: 8px">
          <h2>{matchedDataSchema?.label || path.split('/').pop()}</h2>
          <span class="tag mono">{dataFmt.toUpperCase()}</span>
          {#if matchedDataSchema?.display && matchedDataSchema.display !== 'list'}
            <span class="tag tag-accent">{NAV_MODE_LABELS[matchedDataSchema.display]}</span>
          {/if}
        </div>
        {#if matchedDataSchema?.description}<span class="muted small">{matchedDataSchema.description}</span>{/if}
      </div>

      {#if dataParsed.error}
        <div class="card" style="color: var(--danger); border-color: var(--danger)">{dataParsed.error}</div>
      {:else if viewMode === 'gui' && matchedDataSchema?.fields?.length && dataParsed.value && typeof dataParsed.value === 'object' && !Array.isArray(dataParsed.value)}
        {@const fields = matchedDataSchema.fields.filter((f) => f.key)}
        {@const obj = dataParsed.value as Record<string, any>}
        {#if dataDisplay !== 'list'}
          <Ui kind="nav" mode={dataDisplay} items={fields.map((f) => ({ key: f.key, label: f.label || f.key }))} bind:activeKey={dataActiveTab}>
            {#snippet renderItem(item)}
              {@const f = fields.find((x) => x.key === item.key)}
              {#if f}
                <Ui kind="field" field={f} disabled={isReadOnly} bind:value={() => obj[f.key], (v) => { rawSource = stringifyDataFile({ ...obj, [f.key]: v }, dataFmt!); markChanged(true) }} />
              {/if}
            {/snippet}
          </Ui>
        {:else}
          <div class="grid-form">
            {#each fields as f (f.key)}
              <Ui kind="field" field={f} disabled={isReadOnly} bind:value={() => obj[f.key], (v) => { rawSource = stringifyDataFile({ ...obj, [f.key]: v }, dataFmt!); markChanged(true) }} />
            {/each}
          </div>
        {/if}
      {:else}
        <Ui kind="tree" value={dataParsed.value} readOnly={isReadOnly} displayMode={dataDisplay} schemaFields={matchedDataSchema?.fields} onchange={(next) => { rawSource = stringifyDataFile(next, dataFmt!); markChanged(true) }} />
      {/if}
    </div>

  {:else}
    <!-- Markdown Editor: Frontmatter Properties + Edra Rich Text or Blocks -->
    <div class="editor-sheet notion-sheet">
      {#if !isReadOnly}
        <div class="notion-page-actions">
          <button type="button" class="notion-action-btn" onclick={() => { fmExpanded = true; addingProp = true }}><Ui kind="icon" name="plus" size={12} /><span>Add property</span></button>
          {#if viewMode === 'gui'}
            <button type="button" class="notion-action-btn" onclick={() => (scPickerOpen = !scPickerOpen)}><Ui kind="icon" name="braces" size={12} /><span>Insert shortcode</span></button>
            <button type="button" class="notion-action-btn" onclick={() => insertBlockAfter(blocks.length - 1, { id: blockId(), type: 'text', content: '' })}><Ui kind="icon" name="plus" size={12} /><span>Add block</span></button>
            <button type="button" class="notion-action-btn" onclick={() => fileInput?.click()}><Ui kind="icon" name="upload" size={12} /><span>Upload image</span></button>
          {:else}
            <button type="button" class="notion-action-btn" onclick={() => { switchViewMode('gui'); scPickerOpen = true }}><Ui kind="icon" name="braces" size={12} /><span>Shortcode blocks</span></button>
          {/if}
        </div>
      {/if}

      <input class="title-input notion-title" readonly={isReadOnly} placeholder="Untitled page" value={meta.title ?? ''} oninput={(e) => { meta = { ...meta, title: (e.currentTarget as HTMLInputElement).value }; markChanged(true) }} />

      <!-- Frontmatter Properties with full display mode support -->
      <div class="notion-props">
        <div class="notion-props-head">
          <button type="button" class="notion-props-toggle" onclick={() => (fmExpanded = !fmExpanded)}>
            <span>{fmExpanded ? '▾' : '▸'} Properties ({allFmFields.length})</span>
          </button>
          <div class="row" style="gap: 4px; flex-wrap: nowrap">
            <select class="notion-fmt-select" aria-label="Frontmatter display mode" value={fmDisplay} onchange={(e) => (fmDisplayOverride = (e.currentTarget as HTMLSelectElement).value as NavDisplayMode)}>
              {#each NAV_MODES as m (m)}<option value={m}>{NAV_MODE_LABELS[m]}</option>{/each}
            </select>
            <select class="notion-fmt-select mono" aria-label="Frontmatter format" disabled={isReadOnly} value={fmFormat} onchange={(e) => { fmFormat = (e.currentTarget as HTMLSelectElement).value as FrontmatterFormat; markChanged(true) }}>
              <option value="yaml">YAML</option>
              <option value="toml">TOML</option>
              <option value="json">JSON</option>
            </select>
          </div>
        </div>

        {#if fmExpanded}
          {#if fmDisplay !== 'list' && fmNavItems.length}
            <div style="padding: 8px 0 4px">
              <Ui kind="nav" mode={fmDisplay} items={fmNavItems} bind:activeKey={fmActiveTab}>
                {#snippet renderItem(item)}
                  {@const f = allFmFields.find((x) => x.key === item.key)}
                  {#if f}
                    <Ui kind="field" field={f} disabled={isReadOnly} idPrefix="fm-" bind:value={() => meta[f.key], (v) => { meta = { ...meta, [f.key]: v }; markChanged(true) }} />
                  {/if}
                {/snippet}
              </Ui>
            </div>
          {:else}
            <div class="notion-props-list">
              {#each allFmFields as f (f.key)}
                {@const isSchemaKey = fmSchemaFields.some((sf) => sf.key === f.key)}
                <div class="notion-prop-row">
                  <div class="notion-prop-key">
                    <span class="notion-prop-name" title={f.key}>{f.label || f.key}</span>
                    {#if !isReadOnly && !isSchemaKey}
                      <button type="button" class="notion-prop-del" title={`Remove ${f.key}`} onclick={() => removeProperty(f.key)}>×</button>
                    {/if}
                  </div>
                  <div class="notion-prop-val">
                    <Ui kind="field" field={f} disabled={isReadOnly} idPrefix="fm-" bind:value={() => meta[f.key], (v) => { meta = { ...meta, [f.key]: v }; markChanged(true) }} />
                  </div>
                </div>
              {/each}
              {#if !allFmFields.length && !addingProp}
                <div class="notion-props-empty muted small">
                  No extra properties yet.
                  {#if !isReadOnly}<button type="button" class="notion-inline-link" onclick={() => (addingProp = true)}>Add one</button>{/if}
                </div>
              {/if}
            </div>
          {/if}

          {#if addingProp && !isReadOnly}
            <div class="notion-prop-add-row">
              <input class="input input-sm mono" style="max-width: 140px" placeholder="key" bind:value={newPropKey} />
              <input class="input input-sm" style="flex: 1; min-width: 140px" placeholder="value" bind:value={newPropVal} onkeydown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addProperty() } }} />
              <button type="button" class="btn btn-primary btn-sm" disabled={!newPropKey.trim()} onclick={addProperty}>Add</button>
              <button type="button" class="btn btn-ghost btn-sm" onclick={() => (addingProp = false)}>Cancel</button>
            </div>
          {:else if !isReadOnly}
            <button type="button" class="notion-add-prop-btn" onclick={() => (addingProp = true)}><Ui kind="icon" name="plus" size={12} /><span>Add a property</span></button>
          {/if}
        {/if}
      </div>

      <div class="notion-divider"></div>

      {#if scPickerOpen && !isReadOnly}
        <div class="card sc-picker-popover stack" style="gap: 8px">
          <div class="spread">
            <span class="small" style="font-weight: 600">Insert Hugo shortcode</span>
            <button type="button" class="btn btn-ghost btn-sm btn-icon" onclick={() => (scPickerOpen = false)}><Ui kind="icon" name="x" size={13} /></button>
          </div>
          <input class="input input-sm" placeholder="Filter shortcodes..." bind:value={scPickerQuery} />
          <div class="insert-grid">
            <button type="button" class="btn btn-sm" style="justify-content: flex-start" onclick={() => insertShortcodeBlock('data')}>
              <Ui kind="icon" name="braces" size={12} /><span class="mono">data</span>
            </button>
            {#each filteredScNames as n (n)}
              <button type="button" class="btn btn-sm" style="justify-content: flex-start" onclick={() => insertShortcodeBlock(n)}>
                <Ui kind="icon" name="code" size={12} /><span class="mono truncate">{n}</span>
              </button>
            {/each}
          </div>
        </div>
      {/if}

      {#if viewMode === 'rich'}
        {#if hasShortcodes}
          <div class="card small muted" style="padding: 8px 12px; margin-bottom: 10px; border-color: var(--warn); color: var(--warn)">
            This page contains Hugo shortcodes. Switch to <strong>Blocks</strong> to edit shortcodes visually without modifying their syntax.
          </div>
        {/if}
        {#key `${loadedPath}:${richKey}`}
          <EdraBody
            content={richBody}
            readOnly={isReadOnly}
            onUpdate={(md) => { richBody = md; markChanged(true) }}
            onUploadImage={uploadEdraImage}
          />
        {/key}
      {:else}
      <!-- Block Array Canvas -->
      <div class="stack" style="gap: 6px">
        {#each blocks as b, idx (b.id)}
          <div
            class={['block-row', dragOverIdx === idx && 'drag-over', (b.type === 'h1' || b.type === 'h2' || b.type === 'h3') && 'is-heading']}
            draggable={!isReadOnly}
            role="listitem"
            ondragstart={(e) => {
              if ((e.target as HTMLElement)?.closest('input, textarea, select')) { e.preventDefault(); return }
              dragIdx = idx
              e.dataTransfer?.setData('text/plain', String(idx))
            }}
            ondragover={(e) => { if (dragIdx !== null && dragIdx !== idx) { e.preventDefault(); dragOverIdx = idx } }}
            ondragleave={() => { if (dragOverIdx === idx) dragOverIdx = null }}
            ondrop={(e) => {
              e.preventDefault()
              if (dragIdx !== null && dragIdx !== idx) moveBlock(dragIdx, idx)
              dragIdx = null; dragOverIdx = null
            }}
            ondragend={() => { dragIdx = null; dragOverIdx = null }}
          >
            {#if !isReadOnly}
              <div class="block-handle">
                <button type="button" class="notion-gutter-btn" title="Insert block below" onclick={() => insertBlockAfter(idx, { id: blockId(), type: 'text', content: '' })}>+</button>
                <button type="button" class="notion-gutter-btn" title="Block menu" onclick={(e) => {
                  const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
                  blockMenuState = { blockId: b.id, x: Math.min(r.left, window.innerWidth - 200), y: Math.min(r.bottom + 4, window.innerHeight - 280) }
                }}>⋮⋮</button>
              </div>
            {/if}

            <div class="block-content">
              {#if b.type === 'divider'}
                <div style="padding: 10px 0"><hr style="border: 0; border-top: 1px solid var(--border); margin: 0" /></div>

              {:else if b.type === 'code'}
                <div class="block-code-wrap">
                  <div class="block-code-bar">
                    <input class="block-code-lang" readonly={isReadOnly} placeholder="language" value={b.lang || ''} oninput={(e) => updateBlock(b.id, { lang: (e.currentTarget as HTMLInputElement).value })} />
                    <span class="small muted mono">CODE</span>
                  </div>
                  <textarea id={`blk-in-${b.id}`} class="block-input block-code" readonly={isReadOnly} rows={Math.max(2, b.content.split('\n').length)} value={b.content} onfocus={() => (focusedBlockId = b.id)} oninput={(e) => handleBlockInput(b, idx, e)} onkeydown={(e) => handleBlockKeydown(b, idx, e)}></textarea>
                </div>

              {:else if b.type === 'table'}
                <div class="block-code-wrap">
                  <div class="block-code-bar">
                    <span class="small muted mono">TABLE</span>
                    {#if !isReadOnly}
                      <button type="button" class="btn btn-ghost btn-sm" style="height: 22px; min-height: 22px" onclick={() => {
                        const cols = Math.max(1, (b.content.split('\n')[0] || '| |').split('|').filter((s) => s.trim() !== '').length)
                        updateBlock(b.id, { content: `${b.content}\n| ${Array(cols).fill('cell').join(' | ')} |` })
                      }}>+ Row</button>
                    {/if}
                  </div>
                  <textarea id={`blk-in-${b.id}`} class="block-input block-code" readonly={isReadOnly} rows={Math.max(3, b.content.split('\n').length)} value={b.content} onfocus={() => (focusedBlockId = b.id)} oninput={(e) => handleBlockInput(b, idx, e)}></textarea>
                </div>

              {:else if b.type === 'html'}
                <div class="block-code-wrap">
                  <div class="block-code-bar"><span class="small muted mono">RAW HTML</span></div>
                  <textarea id={`blk-in-${b.id}`} class="block-input block-code" readonly={isReadOnly} rows={Math.max(2, b.content.split('\n').length)} value={b.content} onfocus={() => (focusedBlockId = b.id)} oninput={(e) => handleBlockInput(b, idx, e)}></textarea>
                </div>

              {:else if b.type === 'shortcode'}
                {@const ast = getOrParseAst(b)}
                {#if ast}
                  <Ui
                    kind="shortcode"
                    node={ast}
                    schemas={schema.shortcodeSchemas}
                    readOnly={isReadOnly}
                    onMutate={() => syncShortcodeBlock(b.id)}
                    onMove={(dir) => moveBlock(idx, idx + dir)}
                    onDuplicate={() => duplicateBlock(idx)}
                    onRemove={() => removeBlock(idx)}
                  />
                {:else}
                  <div class="sc-card">
                    <div class="spread" style="margin-bottom: 4px"><span class="tag tag-warn">Invalid shortcode</span></div>
                    <textarea class="textarea textarea-mono" readonly={isReadOnly} value={b.content} oninput={(e) => { astCache = { ...astCache }; delete astCache[b.id]; updateBlock(b.id, { content: (e.currentTarget as HTMLTextAreaElement).value }) }}></textarea>
                  </div>
                {/if}

              {:else if b.type === 'data'}
                {@const targetFile = resolveDataFileFromBlock(b.content)}
                <div class="sc-card spread" style="gap: 8px">
                  <div class="row" style="gap: 8px; min-width: 0; flex: 1">
                    <span class="tag tag-accent mono">DATA</span>
                    <input class="input input-sm mono" style="flex: 1" readonly={isReadOnly} value={b.content} oninput={(e) => updateBlock(b.id, { content: (e.currentTarget as HTMLInputElement).value })} />
                  </div>
                  <div class="row" style="gap: 4px; flex-wrap: nowrap">
                    {#if targetFile}
                      <button type="button" class="btn btn-sm" onclick={() => go(`edit/${encodeURIComponent(targetFile)}`)}>Edit data file →</button>
                    {/if}
                    {#if !isReadOnly}
                      <button type="button" class="btn btn-ghost btn-sm btn-icon" style="color: var(--danger)" onclick={() => removeBlock(idx)}><Ui kind="icon" name="trash" size={13} /></button>
                    {/if}
                  </div>
                </div>

              {:else}
                {#if b.type === 'ul' || b.type === 'ol' || b.type === 'quote'}
                  <span class="block-type-pill">{b.type === 'ul' ? 'bullet list' : b.type === 'ol' ? 'numbered list' : 'quote'}</span>
                {/if}
                <textarea
                  id={`blk-in-${b.id}`}
                  class={['block-input', b.type === 'h1' && 'block-h1', b.type === 'h2' && 'block-h2', b.type === 'h3' && 'block-h3', b.type === 'quote' && 'block-quote']}
                  readonly={isReadOnly}
                  rows={Math.max(1, b.content.split('\n').length)}
                  placeholder={b.type === 'text' ? "Type '/' for commands, or write Markdown..." : `Write ${b.type}...`}
                  value={b.content}
                  onfocus={() => (focusedBlockId = b.id)}
                  oninput={(e) => handleBlockInput(b, idx, e)}
                  onkeydown={(e) => handleBlockKeydown(b, idx, e)}
                  onpaste={(e) => handleBlockPaste(b, idx, e)}
                  onselect={(e) => handleBlockSelect(b, e)}
                ></textarea>
              {/if}
            </div>
          </div>
        {/each}
      </div>
      {/if}
    </div>

    <div class="editor-footer">
      <div class="row" style="gap: 4px">
        {#if viewMode === 'gui'}
          <button type="button" class="btn btn-ghost btn-sm" disabled={!past.length || isReadOnly} onclick={undo}><Ui kind="icon" name="undo" size={13} /><span>Undo</span></button>
          <button type="button" class="btn btn-ghost btn-sm" disabled={!future.length || isReadOnly} onclick={redo}><Ui kind="icon" name="redo" size={13} /><span>Redo</span></button>
          <button type="button" class="btn btn-ghost btn-sm" disabled={isReadOnly} onclick={() => insertBlockAfter(blocks.length - 1, { id: blockId(), type: 'text', content: '' })}><Ui kind="icon" name="plus" size={13} /><span>Block</span></button>
          <button type="button" class="btn btn-ghost btn-sm" disabled={isReadOnly} onclick={() => (scPickerOpen = !scPickerOpen)}><Ui kind="icon" name="braces" size={13} /><span>Shortcode</span></button>
        {:else}
          <span class="small muted">Rich editor · type <span class="mono">/</span> for commands</span>
        {/if}
      </div>
      <div class="row small tabular" style="gap: 8px">
        {#if viewMode === 'gui'}
          <span>{blocks.length} blocks</span>
          <span class="meta-sep">·</span>
        {/if}
        <span>{wordCount} words</span>
        <span class="meta-sep">·</span>
        <span>{readMins} min read</span>
      </div>
    </div>
  {/if}
</div>

<!-- Inline Selection Formatting Bar -->
{#if fmtBar}
  <div class="fmt-bar notion-bubble" style={`left:${fmtBar.x}px;top:${fmtBar.y}px`}>
    {#if linkMode}
      <form class="row" style="gap: 4px; flex-wrap: nowrap" onsubmit={applyLinkFormat}>
        <input class="notion-bubble-input" placeholder="https://..." bind:value={linkUrl} />
        <button type="submit" class="btn btn-ghost btn-sm">Apply</button>
        <button type="button" class="btn btn-ghost btn-sm" onclick={() => (linkMode = false)}>×</button>
      </form>
    {:else}
      <button type="button" class="btn btn-ghost btn-sm" title="Bold" onclick={() => wrapSelection('**')}><strong>B</strong></button>
      <button type="button" class="btn btn-ghost btn-sm" title="Italic" onclick={() => wrapSelection('*')}><em>I</em></button>
      <button type="button" class="btn btn-ghost btn-sm" title="Strikethrough" onclick={() => wrapSelection('~~')}><s>S</s></button>
      <button type="button" class="btn btn-ghost btn-sm mono" title="Inline code" onclick={() => wrapSelection('`')}>` `</button>
      <span class="notion-bubble-sep"></span>
      <button type="button" class="btn btn-ghost btn-sm" title="Link" onclick={() => (linkMode = true)}>Link</button>
    {/if}
  </div>
{/if}

<!-- Slash Command Menu -->
{#if slashState && slashItems.length}
  <div class="notion-slash-menu" style={`left:${slashState.x}px;top:${slashState.y}px`}>
    <div class="notion-slash-scroll">
      {#each slashItems as item, i (item.id)}
        <button type="button" class={['notion-slash-item', i === slashState.index && 'active']} onclick={() => applySlashItem(item)}>
          <div class="notion-slash-item-main">
            <strong>{item.label}</strong>
            <span class="muted">{item.desc}</span>
          </div>
          <span class="notion-slash-hint mono muted">{item.hint}</span>
        </button>
      {/each}
    </div>
  </div>
{/if}

<!-- Block Actions Menu -->
{#if blockMenuState}
  {@const mIdx = blocks.findIndex((b) => b.id === blockMenuState!.blockId)}
  {#if mIdx >= 0}
    <div class="notion-block-menu" style={`left:${blockMenuState.x}px;top:${blockMenuState.y}px`}>
      <button type="button" class="notion-menu-item" disabled={mIdx === 0} onclick={() => { moveBlock(mIdx, mIdx - 1); blockMenuState = null }}>Move up</button>
      <button type="button" class="notion-menu-item" disabled={mIdx === blocks.length - 1} onclick={() => { moveBlock(mIdx, mIdx + 1); blockMenuState = null }}>Move down</button>
      <button type="button" class="notion-menu-item" onclick={() => { duplicateBlock(mIdx); blockMenuState = null }}>Duplicate</button>
      <div class="notion-menu-sep"></div>
      {#each ['text', 'h1', 'h2', 'h3', 'ul', 'ol', 'quote', 'code'] as BlockType[] as bt (bt)}
        <button type="button" class="notion-menu-item" onclick={() => { pushHistory(); updateBlock(blockMenuState!.blockId, { type: bt }); blockMenuState = null }}>Turn into {bt}</button>
      {/each}
      <div class="notion-menu-sep"></div>
      <button type="button" class="notion-menu-item danger" onclick={() => { removeBlock(mIdx); blockMenuState = null }}>Delete block</button>
    </div>
  {/if}
{/if}
