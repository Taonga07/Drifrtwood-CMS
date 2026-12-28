<script lang="ts">
  import type { Component, Snippet } from 'svelte'
  import { Badge, Button, ButtonGroup } from 'flowbite-svelte'
  import {
    AdjustmentsHorizontalOutline,
    ArrowDownOutline,
    ArrowLeftOutline,
    ArrowRightToBracketOutline,
    ArrowUpOutline,
    ArrowUpRightFromSquareOutline,
    BarsOutline,
    CheckOutline,
    ChevronDownOutline,
    ChevronLeftOutline,
    ChevronRightOutline,
    CloseOutline,
    CodeBranchOutline,
    CodeOutline,
    CogOutline,
    DotsHorizontalOutline,
    EditOutline,
    ExclamationCircleOutline,
    EyeOutline,
    EyeSlashOutline,
    FileCopyOutline,
    FileLinesOutline,
    FileOutline,
    FilterOutline,
    FloppyDiskOutline,
    FolderDuplicateOutline,
    FolderOutline,
    FolderPlusOutline,
    GithubSolid,
    GlobeOutline,
    GridOutline,
    LayersOutline,
    ListOutline,
    LockOutline,
    MoonOutline,
    PaletteOutline,
    PlusOutline,
    RedoOutline,
    RefreshOutline,
    ScaleBalancedOutline,
    SearchOutline,
    SunOutline,
    TrashBinOutline,
    UndoOutline,
    UploadOutline,
    WandMagicSparklesOutline,
    WindowOutline,
  } from 'flowbite-svelte-icons'
  import Ui from './Ui.svelte'
  import {
    NAV_MODES,
    NAV_MODE_LABELS,
    clone,
    createSc,
    printSc,
    scParams,
    setScParams,
    type FieldSchema,
    type IconName,
    type NavDisplayMode,
    type ShortcodeNode,
    type ShortcodeSchema,
  } from './core'
  import { notify } from './store.svelte'

  export interface NavItem {
    key: string
    label: string
  }

  const ICONS: Record<IconName, Component<any>> = {
    sites: GridOutline,
    dashboard: WindowOutline,
    folder: FolderOutline,
    'folder-plus': FolderPlusOutline,
    file: FileOutline,
    'file-plus': FileLinesOutline,
    files: FileLinesOutline,
    branch: CodeBranchOutline,
    commit: ListOutline,
    github: GithubSolid,
    search: SearchOutline,
    refresh: RefreshOutline,
    sun: SunOutline,
    moon: MoonOutline,
    settings: CogOutline,
    layers: LayersOutline,
    lock: LockOutline,
    logout: ArrowRightToBracketOutline,
    menu: BarsOutline,
    more: DotsHorizontalOutline,
    'chevron-down': ChevronDownOutline,
    'chevron-left': ChevronLeftOutline,
    'chevron-right': ChevronRightOutline,
    plus: PlusOutline,
    trash: TrashBinOutline,
    edit: EditOutline,
    code: CodeOutline,
    copy: FileCopyOutline,
    external: ArrowUpRightFromSquareOutline,
    back: ArrowLeftOutline,
    undo: UndoOutline,
    redo: RedoOutline,
    filter: FilterOutline,
    diff: ScaleBalancedOutline,
    revert: UndoOutline,
    check: CheckOutline,
    x: CloseOutline,
    move: FolderDuplicateOutline,
    'arrow-up': ArrowUpOutline,
    'arrow-down': ArrowDownOutline,
    sparkles: WandMagicSparklesOutline,
    save: FloppyDiskOutline,
    eye: EyeOutline,
    'eye-off': EyeSlashOutline,
    layout: WindowOutline,
    palette: PaletteOutline,
    sliders: AdjustmentsHorizontalOutline,
    braces: CodeOutline,
    alert: ExclamationCircleOutline,
    globe: GlobeOutline,
    upload: UploadOutline,
  }

  const TREE_DEFAULTS: Record<string, any> = {
    string: '',
    number: 0,
    boolean: false,
    array: [],
    object: {},
  }

  let {
    kind,
    // icon
    name = 'file' as IconName,
    size = 15,
    class: className = '',
    // nav
    mode = 'list' as NavDisplayMode,
    items = [] as NavItem[],
    activeKey = $bindable(''),
    renderItem = undefined as Snippet<[NavItem, number]> | undefined,
    // field
    field = undefined as FieldSchema | undefined,
    value = $bindable<any>(undefined),
    disabled = false,
    idPrefix = '',
    // tree
    onchange = undefined as ((next: any) => void) | undefined,
    readOnly = false,
    compact = false,
    displayMode = 'list' as NavDisplayMode,
    schemaFields = undefined as FieldSchema[] | undefined,
    depth = 0,
    // shortcode
    node = undefined as ShortcodeNode | undefined,
    schemas = {} as Record<string, ShortcodeSchema>,
    onMutate = undefined as (() => void) | undefined,
    onRemove = undefined as (() => void) | undefined,
    onMove = undefined as ((dir: -1 | 1) => void) | undefined,
    onDuplicate = undefined as (() => void) | undefined,
    breadcrumb = [] as string[],
  }: {
    kind: 'icon' | 'nav' | 'field' | 'tree' | 'shortcode'
    name?: IconName
    size?: number
    class?: string
    mode?: NavDisplayMode
    items?: NavItem[]
    activeKey?: string
    renderItem?: Snippet<[NavItem, number]>
    field?: FieldSchema
    value?: any
    disabled?: boolean
    idPrefix?: string
    onchange?: (next: any) => void
    readOnly?: boolean
    compact?: boolean
    displayMode?: NavDisplayMode
    schemaFields?: FieldSchema[]
    depth?: number
    node?: ShortcodeNode
    schemas?: Record<string, ShortcodeSchema>
    onMutate?: () => void
    onRemove?: () => void
    onMove?: (dir: -1 | 1) => void
    onDuplicate?: () => void
    breadcrumb?: string[]
  } = $props()

  // ---------------- Icon state ----------------
  let IconComp = $derived(ICONS[name] || FileOutline)

  // ---------------- Nav state ----------------
  let openMap = $state<Record<string, boolean>>({})
  let navCurrentKey = $derived(items.some((i) => i.key === activeKey) ? activeKey : (items[0]?.key ?? ''))
  let navCurrentIdx = $derived(Math.max(0, items.findIndex((i) => i.key === navCurrentKey)))
  const isPanelOpen = (key: string, idx: number) => (key in openMap ? openMap[key] : idx === 0)
  const togglePanel = (key: string, idx: number) => { openMap = { ...openMap, [key]: !isPanelOpen(key, idx) } }
  function goToSlide(idx: number) {
    if (!items.length) return
    activeKey = items[((idx % items.length) + items.length) % items.length].key
  }
  function handleCarouselKey(e: KeyboardEvent) {
    const tag = (e.target as HTMLElement | null)?.tagName
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
    if (e.key === 'ArrowLeft') { e.preventDefault(); goToSlide(navCurrentIdx - 1) }
    else if (e.key === 'ArrowRight') { e.preventDefault(); goToSlide(navCurrentIdx + 1) }
  }

  // ---------------- Field state ----------------
  let tagDraft = $state('')
  let scalarOpen = $state(true)
  let nestedActive = $state('')

  let inputId = $derived(`fld-${idPrefix}${field?.key || ''}`)
  let fldDisplay = $derived<NavDisplayMode>(field?.display || 'list')
  let isObject = $derived(field?.type === 'object')
  let isStructuredList = $derived(field?.type === 'list' && !!field?.fields?.length)
  let fldErr = $derived.by(() => {
    if (!field || isObject || isStructuredList) return ''
    const str = value == null ? '' : Array.isArray(value) ? value.join(',') : String(value)
    if (field.required && !str.trim()) return 'Required'
    if (field.pattern && str) {
      try { if (!new RegExp(field.pattern).test(str)) return `Must match /${field.pattern}/` }
      catch { return 'Invalid pattern in schema' }
    }
    return ''
  })
  let listArr = $derived(
    Array.isArray(value) ? value : typeof value === 'string' && value ? value.split(',').map((s) => s.trim()).filter(Boolean) : [],
  )
  let listHasObjects = $derived(listArr.some((v) => v !== null && typeof v === 'object'))
  let objVal = $derived(value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, any>) : {})
  let extraObjKeys = $derived(
    isObject && field?.fields?.length ? Object.keys(objVal).filter((k) => !field!.fields!.some((sf) => sf.key === k)) : [],
  )
  let childNavItems = $derived((field?.fields || []).filter((sf) => sf.key).map((sf) => ({ key: sf.key, label: sf.label || sf.key, schema: sf })))
  let listNavItems = $derived(
    listArr.map((item, idx) => {
      const hint = item && typeof item === 'object' ? item.title || item.label || item.name || item.key || '' : String(item ?? '')
      return { key: `item-${idx}`, label: hint ? `#${idx + 1} ${hint}` : `Item ${idx + 1}`, idx }
    }),
  )
  let isSpan = $derived(isObject || isStructuredList || listHasObjects || field?.type === 'text')

  function defaultForField(sf: FieldSchema): any {
    if (sf.default !== undefined) return clone(sf.default)
    if (sf.type === 'boolean') return false
    if (sf.type === 'number') return 0
    if (sf.type === 'list') return []
    if (sf.type === 'object') return {}
    return ''
  }
  function addTag() {
    const clean = tagDraft.trim()
    if (!clean) return
    value = [...new Set([...listArr.map(String), clean])]
    tagDraft = ''
  }
  function removeTag(idx: number) { value = listArr.filter((_, i) => i !== idx) }
  function addStructuredItem() {
    const item: Record<string, any> = {}
    for (const sf of field?.fields || []) if (sf.key) item[sf.key] = defaultForField(sf)
    const next = [...listArr, item]
    value = next
    nestedActive = `item-${next.length - 1}`
  }
  function moveStructuredItem(idx: number, dir: -1 | 1) {
    const j = idx + dir
    if (j < 0 || j >= listArr.length) return
    const next = [...listArr]
    ;[next[idx], next[j]] = [next[j], next[idx]]
    value = next
    nestedActive = `item-${j}`
  }

  // ---------------- DataTree state ----------------
  let treePath = $state<(string | number)[]>([])
  let viewModeOverride = $state<NavDisplayMode | null>(null)
  let viewMode = $derived<NavDisplayMode>(viewModeOverride ?? displayMode)
  let outlineOverride = $state<boolean | null>(null)
  let showOutline = $derived(outlineOverride ?? !compact)
  let newTreeKey = $state('')
  let newTreeType = $state('string')

  function hasAt(root: any, p: (string | number)[]): boolean {
    let cur = root
    for (const seg of p) { if (cur == null || typeof cur !== 'object' || !(seg in cur)) return false; cur = cur[seg] }
    return true
  }
  function getAt(root: any, p: (string | number)[]) {
    let cur = root
    for (const seg of p) { if (cur == null || typeof cur !== 'object') return undefined; cur = cur[seg] }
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
      fields = fields.find((f) => f.key === seg)?.fields
    }
    return fields
  }
  let effectivePath = $derived(kind === 'tree' && treePath.length && hasAt(value, treePath) ? treePath : [])
  let current = $derived(kind === 'tree' ? (effectivePath.length ? getAt(value, effectivePath) : value) : null)
  let currentSchemaFields = $derived(kind === 'tree' ? schemaFieldsAt(effectivePath) : undefined)
  const schemaForKey = (rawKey: string | number) => (!currentSchemaFields?.length || typeof rawKey === 'number' ? undefined : currentSchemaFields.find((f) => f.key === rawKey))
  const childSchemaFor = (rawKey: string | number) => (!currentSchemaFields?.length ? undefined : typeof rawKey === 'number' ? currentSchemaFields : currentSchemaFields.find((f) => f.key === rawKey)?.fields)
  const updateCurrent = (nextVal: any) => onchange?.(setAt(value, effectivePath, nextVal))

  function collectOutline(n: any, prefix: (string | number)[] = [], d = 0): { label: string; path: (string | number)[]; depth: number }[] {
    if (d > 6 || n == null || typeof n !== 'object') return []
    const out: { label: string; path: (string | number)[]; depth: number }[] = []
    for (const [k, v] of Object.entries(n)) {
      if (v !== null && typeof v === 'object') {
        const nextP = [...prefix, Array.isArray(n) ? Number(k) : k]
        out.push({ label: Array.isArray(n) ? `[${k}]` : k, path: nextP, depth: d })
        if (out.length < 100) out.push(...collectOutline(v, nextP, d + 1))
      }
    }
    return out
  }
  let outline = $derived(kind === 'tree' && !compact ? collectOutline(value) : [])
  const pathKey = (p: (string | number)[]) => JSON.stringify(p)
  const valueType = (v: any) => (Array.isArray(v) ? 'array' : v !== null && typeof v === 'object' ? 'object' : typeof v === 'boolean' ? 'boolean' : typeof v === 'number' ? 'number' : 'string')

  function convertTreeValue(oldKey: string | number, nextType: string) {
    const nextVal = clone(TREE_DEFAULTS[nextType])
    if (Array.isArray(current)) { const next = [...current]; next[Number(oldKey)] = nextVal; updateCurrent(next) }
    else updateCurrent({ ...current, [oldKey]: nextVal })
  }
  function addTreeEntry() {
    if (Array.isArray(current)) updateCurrent([...current, clone(TREE_DEFAULTS[newTreeType])])
    else if (current && typeof current === 'object') {
      const k = newTreeKey.trim()
      if (!k || k in current) return
      updateCurrent({ ...current, [k]: clone(TREE_DEFAULTS[newTreeType]) })
      newTreeKey = ''
    }
  }
  function deleteTreeKey(k: string | number) {
    if (Array.isArray(current)) updateCurrent(current.filter((_, i) => i !== k))
    else { const copy = { ...current }; delete copy[k]; updateCurrent(copy) }
  }
  function moveTreeItem(i: number, dir: -1 | 1) {
    if (!Array.isArray(current)) return
    const j = i + dir
    if (j < 0 || j >= current.length) return
    const next = [...current]; [next[i], next[j]] = [next[j], next[i]]; updateCurrent(next)
  }
  function renameTreeKey(oldKey: string, nextKey: string) {
    const clean = nextKey.trim()
    if (!clean || clean === oldKey || !current || typeof current !== 'object' || clean in current) return
    const next: Record<string, any> = {}
    for (const [k, v] of Object.entries(current)) next[k === oldKey ? clean : k] = v
    updateCurrent(next)
  }
  function updateTreeScalar(entryKey: string | number, i: number, val: any) {
    if (Array.isArray(current)) { const next = [...current]; next[i] = val; updateCurrent(next) }
    else updateCurrent({ ...current, [entryKey]: val })
  }

  // ---------------- Shortcode state ----------------
  let newParam = $state('')
  let addChoice = $state('__text')
  let scExpanded = $state(true)
  let rawMode = $state(false)
  let activeKid = $state('')
  let scDisplayOverride = $state<NavDisplayMode | null>(null)

  let currentParams = $derived(kind === 'shortcode' && node ? scParams(node) : {})
  let scSchema = $derived(kind === 'shortcode' && node ? schemas[node.name] : undefined)
  let scEffectiveDisplay = $derived<NavDisplayMode>(scDisplayOverride ?? scSchema?.display ?? 'list')
  let scFields = $derived<FieldSchema[]>(
    kind === 'shortcode' && node
      ? [
          ...(scSchema?.params || []),
          ...Object.keys(currentParams)
            .filter((k) => !(scSchema?.params || []).some((f) => f.key === k))
            .map((key) => ({ key, label: key, type: 'string' as const })),
        ]
      : [],
  )
  let trail = $derived(kind === 'shortcode' && node ? [...breadcrumb, node.name] : [])
  let kidItems = $derived(
    kind === 'shortcode' && node
      ? node.kids
          .map((kid, i) => ({
            key: typeof kid === 'string' ? `t-${i}` : kid.id,
            label: typeof kid === 'string' ? 'Text' : scParams(kid).title || kid.name,
            idx: i,
            kid,
          }))
          .filter((x) => typeof x.kid !== 'string' || x.kid.trim() !== '' || node!.kids.length === 1)
      : [],
  )

  let prevScDisplay: NavDisplayMode | undefined = undefined
  $effect(() => {
    if (kind !== 'shortcode') return
    const nextD = scSchema?.display
    if (prevScDisplay !== undefined && nextD !== prevScDisplay) scDisplayOverride = null
    prevScDisplay = nextD
  })

  function updateScParam(key: string, val: any) {
    if (!node) return
    setScParams(node, { ...scParams(node), [key]: val })
    onMutate?.()
  }
  function addScParam() {
    const k = newParam.trim().replace(/[^\w-]/g, '')
    if (!k) return
    updateScParam(k, '')
    newParam = ''
  }
  function addScKid() {
    if (!node) return
    node.kids.push('\n', addChoice === '__text' ? 'Content here' : createSc(addChoice, schemas[addChoice]), '\n')
    onMutate?.()
  }
  function moveScKid(i: number, dir: -1 | 1) {
    if (!node) return
    const j = i + dir
    if (j < 0 || j >= node.kids.length) return
    ;[node.kids[i], node.kids[j]] = [node.kids[j], node.kids[i]]
    onMutate?.()
  }
  async function copyScSource() {
    if (!node) return
    try { await navigator.clipboard.writeText(printSc(node)); notify('Copied shortcode to clipboard', 'ok') }
    catch { notify('Clipboard unavailable in this browser frame.', 'warn') }
  }
  function cloneWithFreshIds(n: ShortcodeNode): ShortcodeNode {
    const copy = clone(n)
    const reId = (item: ShortcodeNode) => {
      item.id = `sc_${Math.random().toString(36).slice(2, 8)}`
      for (const k of item.kids) if (k && typeof k === 'object') reId(k)
    }
    reId(copy)
    return copy
  }
</script>

{#snippet scalarControl()}
  {#if field}
    {#if field.type === 'boolean'}
      <label class="row" style="gap: 6px; cursor: pointer; font-size: 13px">
        <input id={inputId} type="checkbox" {disabled} checked={value === true || String(value) === 'true'} onchange={(e) => (value = (e.currentTarget as HTMLInputElement).checked)} />
        <span class="muted">{value === true || String(value) === 'true' ? 'Enabled' : 'Disabled'}</span>
      </label>
    {:else if field.type === 'select'}
      <select id={inputId} class="select" {disabled} value={value ?? ''} onchange={(e) => (value = (e.currentTarget as HTMLSelectElement).value)}>
        <option value="">{field.placeholder || 'Select...'}</option>
        {#each field.choices || [] as choice (choice)}<option value={choice}>{choice}</option>{/each}
      </select>
    {:else if field.type === 'number'}
      <input id={inputId} type="number" class="input" {disabled} placeholder={field.placeholder || ''} value={value === '' || value == null ? '' : Number(value)} oninput={(e) => { const r = (e.currentTarget as HTMLInputElement).value; value = r === '' ? '' : Number(r) }} />
    {:else if field.type === 'date'}
      <input id={inputId} type="date" class="input" {disabled} value={typeof value === 'string' ? value.slice(0, 10) : ''} oninput={(e) => (value = (e.currentTarget as HTMLInputElement).value)} />
    {:else if field.type === 'color'}
      <div class="row" style="flex-wrap: nowrap">
        <input type="color" {disabled} style="width: 34px; height: 30px; padding: 1px; border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface)" value={/^#[0-9a-fA-F]{6}$/.test(String(value || '')) ? String(value) : '#1f6f78'} oninput={(e) => (value = (e.currentTarget as HTMLInputElement).value)} />
        <input id={inputId} class="input mono" {disabled} placeholder="#1f6f78" value={value ?? ''} oninput={(e) => (value = (e.currentTarget as HTMLInputElement).value)} />
      </div>
    {:else if field.type === 'text'}
      <textarea id={inputId} class="textarea" {disabled} placeholder={field.placeholder || ''} value={value ?? ''} oninput={(e) => (value = (e.currentTarget as HTMLTextAreaElement).value)}></textarea>
    {:else if field.type === 'list'}
      {#if listHasObjects}
        <Ui kind="tree" value={listArr} readOnly={disabled} compact displayMode={fldDisplay} schemaFields={field.fields} onchange={(next) => (value = next)} />
      {:else}
        <div class="stack" style="gap: 6px">
          {#if listArr.length}
            <div class="row" style="gap: 4px">
              {#each listArr as item, i (`${i}-${item}`)}
                <span class="tag">
                  {String(item)}
                  {#if !disabled}
                    <button type="button" style="border: 0; background: transparent; padding: 0 0 0 4px; cursor: pointer; color: inherit" onclick={() => removeTag(i)}>×</button>
                  {/if}
                </span>
              {/each}
            </div>
          {/if}
          {#if !disabled}
            <div class="row" style="flex-wrap: nowrap">
              <input id={inputId} class="input input-sm" placeholder={field.placeholder || 'Add item & press Enter'} bind:value={tagDraft} onkeydown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addTag() } }} />
              <button type="button" class="btn btn-sm" onclick={addTag}>Add</button>
            </div>
          {/if}
        </div>
      {/if}
    {:else}
      <input id={inputId} class="input" {disabled} placeholder={field.placeholder || ''} value={value ?? ''} oninput={(e) => (value = (e.currentTarget as HTMLInputElement).value)} />
    {/if}
  {/if}
{/snippet}

{#if kind === 'icon'}
  <IconComp class={['dw-icon shrink-0', className]} style={`width:${size}px;height:${size}px`} aria-hidden="true" />

{:else if kind === 'nav'}
  {#if !items.length}
    <div class="muted small">Empty</div>
  {:else if mode === 'list'}
    <div class="flex flex-col gap-2.5">
      {#each items as item, i (item.key)}
        <div>{@render renderItem?.(item, i)}</div>
      {/each}
    </div>
  {:else if mode === 'collapse'}
    <div class="flex flex-col gap-1.5">
      {#each items as item, i (item.key)}
        {@const open = isPanelOpen(item.key, i)}
        <div class="collapse-item">
          <button type="button" class="collapse-head" style="width: 100%; border: 0; text-align: left" aria-expanded={open} onclick={() => togglePanel(item.key, i)}>
            <span>{open ? '▾' : '▸'} {item.label}</span>
          </button>
          {#if open}
            <div class="collapse-body">{@render renderItem?.(item, i)}</div>
          {/if}
        </div>
      {/each}
    </div>
  {:else if mode === 'tabs'}
    <div>
      <div class="tabs" role="tablist">
        {#each items as item (item.key)}
          <button type="button" role="tab" class={['tab-btn', item.key === navCurrentKey && 'active']} aria-selected={item.key === navCurrentKey} onclick={() => (activeKey = item.key)}>
            {item.label}
          </button>
        {/each}
      </div>
      <div role="tabpanel">{@render renderItem?.(items[navCurrentIdx], navCurrentIdx)}</div>
    </div>
  {:else if mode === 'steps'}
    <div>
      <div class="steps-bar">
        {#each items as item, i (item.key)}
          <Button size="xs" color={item.key === navCurrentKey ? 'primary' : 'alternative'} onclick={() => (activeKey = item.key)}>
            <span class="mono mr-1">{i + 1}</span><span>{item.label}</span>
          </Button>
        {/each}
      </div>
      {@render renderItem?.(items[navCurrentIdx], navCurrentIdx)}
    </div>
  {:else if mode === 'menu'}
    <div class="grid gap-3" style="grid-template-columns: minmax(120px, 160px) 1fr">
      <div class="flex flex-col gap-0.5 border-r border-gray-200 pr-2 dark:border-gray-700">
        {#each items as item (item.key)}
          <button type="button" class={['nav-item', item.key === navCurrentKey && 'active']} onclick={() => (activeKey = item.key)}>{item.label}</button>
        {/each}
      </div>
      <div>{@render renderItem?.(items[navCurrentIdx], navCurrentIdx)}</div>
    </div>
  {:else if mode === 'segmented'}
    <div>
      <div class="mb-2.5">
        <ButtonGroup>
          {#each items as item (item.key)}
            <Button size="xs" color={item.key === navCurrentKey ? 'primary' : 'alternative'} onclick={() => (activeKey = item.key)}>{item.label}</Button>
          {/each}
        </ButtonGroup>
      </div>
      {@render renderItem?.(items[navCurrentIdx], navCurrentIdx)}
    </div>
  {:else if mode === 'carousel'}
    <div class="carousel" role="region" aria-roledescription="carousel" aria-label="Slides" onkeydown={handleCarouselKey}>
      <div class="carousel-head">
        <Button size="xs" color="alternative" class="!p-1.5" aria-label="Previous slide" disabled={items.length <= 1} onclick={() => goToSlide(navCurrentIdx - 1)}>
          <Ui kind="icon" name="chevron-left" size={14} />
        </Button>
        <div class="carousel-meta">
          <span class="carousel-title">{items[navCurrentIdx].label}</span>
          <Badge color="gray" class="tabular mono">{navCurrentIdx + 1} / {items.length}</Badge>
        </div>
        <Button size="xs" color="alternative" class="!p-1.5" aria-label="Next slide" disabled={items.length <= 1} onclick={() => goToSlide(navCurrentIdx + 1)}>
          <Ui kind="icon" name="chevron-right" size={14} />
        </Button>
      </div>
      <div class="carousel-body" role="group" aria-roledescription="slide" aria-label={`Slide ${navCurrentIdx + 1} of ${items.length}`}>
        {@render renderItem?.(items[navCurrentIdx], navCurrentIdx)}
      </div>
      {#if items.length > 1}
        <div class="carousel-dots" role="tablist" aria-label="Choose slide">
          {#each items as item, i (item.key)}
            <button type="button" role="tab" class={['carousel-dot', i === navCurrentIdx && 'active']} aria-selected={i === navCurrentIdx} aria-label={`Slide ${i + 1}: ${item.label}`} title={item.label} onclick={() => (activeKey = item.key)}></button>
          {/each}
        </div>
      {/if}
    </div>
  {/if}

{:else if kind === 'field' && field}
  <div class={[isSpan && 'field-span']}>
    {#if isObject}
      <div class="nested-field-box">
        <div class="spread" style="margin-bottom: 8px">
          <span class="field-label" style="margin: 0">{field.label || field.key}{#if field.required}<span style="color: var(--danger)"> *</span>{/if}</span>
          <span class="small muted mono">{fldDisplay}</span>
        </div>
        {#if childNavItems.length}
          <Ui kind="nav" mode={fldDisplay} items={childNavItems} bind:activeKey={nestedActive}>
            {#snippet renderItem(item)}
              {@const child = childNavItems.find((c) => c.key === item.key)?.schema}
              {#if child}
                <Ui kind="field" field={child} {disabled} idPrefix={`${idPrefix}${field!.key}.`} bind:value={() => objVal[child.key], (v) => (value = { ...objVal, [child.key]: v })} />
              {/if}
            {/snippet}
          </Ui>
          {#if extraObjKeys.length}
            <div style="margin-top: 8px; padding-top: 8px; border-top: 1px solid var(--border)">
              <div class="small muted" style="margin-bottom: 6px">Additional keys</div>
              <Ui kind="tree" value={Object.fromEntries(extraObjKeys.map((k) => [k, objVal[k]]))} readOnly={disabled} compact displayMode="list" onchange={(nextExtra) => {
                const base: Record<string, any> = {}
                for (const sf of field!.fields || []) if (sf.key && sf.key in objVal) base[sf.key] = objVal[sf.key]
                value = { ...base, ...(nextExtra || {}) }
              }} />
            </div>
          {/if}
        {:else}
          <Ui kind="tree" value={objVal} readOnly={disabled} compact displayMode={fldDisplay} onchange={(next) => (value = next)} />
        {/if}
      </div>
    {:else if isStructuredList}
      <div class="nested-field-box">
        <div class="spread" style="margin-bottom: 8px">
          <span class="field-label" style="margin: 0">{field.label || field.key} ({listArr.length}){#if field.required}<span style="color: var(--danger)"> *</span>{/if}</span>
          <div class="row" style="gap: 6px">
            <span class="small muted mono">{fldDisplay}</span>
            {#if !disabled}
              <button type="button" class="btn btn-sm" onclick={addStructuredItem}>
                <Ui kind="icon" name="plus" size={12} /><span>Add item</span>
              </button>
            {/if}
          </div>
        </div>
        {#if listArr.length}
          <Ui kind="nav" mode={fldDisplay} items={listNavItems} bind:activeKey={nestedActive}>
            {#snippet renderItem(_item, i)}
              {@const entry = listArr[i]}
              {@const itemObj = entry && typeof entry === 'object' ? entry : {}}
              <div class="nested-item-card">
                <div class="spread" style="margin-bottom: 8px">
                  <span class="small mono muted">#{i + 1}</span>
                  {#if !disabled}
                    <div class="row" style="gap: 2px; flex-wrap: nowrap">
                      <button type="button" class="btn btn-ghost btn-sm btn-icon" title="Move up" aria-label="Move item up" disabled={i === 0} onclick={() => moveStructuredItem(i, -1)}><Ui kind="icon" name="arrow-up" size={12} /></button>
                      <button type="button" class="btn btn-ghost btn-sm btn-icon" title="Move down" aria-label="Move item down" disabled={i === listArr.length - 1} onclick={() => moveStructuredItem(i, 1)}><Ui kind="icon" name="arrow-down" size={12} /></button>
                      <button type="button" class="btn btn-ghost btn-sm btn-icon" title="Remove item" aria-label="Remove item" style="color: var(--danger)" onclick={() => removeTag(i)}><Ui kind="icon" name="trash" size={12} /></button>
                    </div>
                  {/if}
                </div>
                <div class="grid-form">
                  {#each field!.fields!.filter((sf) => sf.key) as sf (sf.key)}
                    <Ui kind="field" field={sf} {disabled} idPrefix={`${idPrefix}${field!.key}.${i}.`} bind:value={() => itemObj[sf.key], (v) => { const next = [...listArr]; next[i] = { ...itemObj, [sf.key]: v }; value = next }} />
                  {/each}
                </div>
              </div>
            {/snippet}
          </Ui>
        {:else}
          <div class="small muted">No items yet.</div>
        {/if}
      </div>
    {:else if fldDisplay === 'collapse'}
      <div class="collapse-item">
        <button type="button" class="collapse-head" style="width: 100%; border: 0; text-align: left" onclick={() => (scalarOpen = !scalarOpen)}>
          <span class="small" style="font-weight: 500">{scalarOpen ? '▾' : '▸'} {field.label || field.key}{#if field.required}<span style="color: var(--danger)"> *</span>{/if}</span>
        </button>
        {#if scalarOpen}
          <div class="collapse-body">{@render scalarControl()}{#if fldErr}<div class="field-err">{fldErr}</div>{/if}</div>
        {/if}
      </div>
    {:else}
      <label class="field-label" for={inputId}>{field.label || field.key}{#if field.required}<span style="color: var(--danger)"> *</span>{/if}</label>
      {@render scalarControl()}
      {#if fldErr}<div class="field-err">{fldErr}</div>{/if}
    {/if}
  </div>

{:else if kind === 'tree'}
  <div>
    {#if !compact}
      <div class="spread" style="margin-bottom: 10px">
        <div class="breadcrumb" style="margin-bottom: 0">
          <button type="button" class="crumb-btn mono" onclick={() => (treePath = [])}>root</button>
          {#each effectivePath as seg, idx (`${idx}-${seg}`)}
            <span class="muted">/</span>
            <button type="button" class="crumb-btn mono" onclick={() => (treePath = effectivePath.slice(0, idx + 1))}>{seg}</button>
          {/each}
        </div>
        <div class="row" style="gap: 6px">
          {#if outline.length}
            <button type="button" class="btn btn-sm" onclick={() => (outlineOverride = !showOutline)}>{showOutline ? 'Hide tree' : 'Tree'}</button>
          {/if}
          <select class="select select-sm" style="width: 142px" aria-label="Data display mode" value={viewMode} onchange={(e) => (viewModeOverride = (e.currentTarget as HTMLSelectElement).value as NavDisplayMode)}>
            {#each NAV_MODES as m (m)}<option value={m}>{NAV_MODE_LABELS[m]}</option>{/each}
          </select>
        </div>
      </div>
    {/if}

    <div class={[!compact && showOutline && outline.length > 0 && 'data-layout']}>
      {#if !compact && showOutline && outline.length > 0}
        <div class="data-outline">
          <button type="button" class={['tree-link mono', effectivePath.length === 0 && 'active']} onclick={() => (treePath = [])}>root</button>
          {#each outline as oNode (pathKey(oNode.path))}
            <button type="button" class={['tree-link mono', pathKey(effectivePath) === pathKey(oNode.path) && 'active']} style={`padding-left: ${6 + oNode.depth * 10}px`} onclick={() => (treePath = oNode.path)}>{oNode.label}</button>
          {/each}
        </div>
      {/if}

      <div>
        {#if current !== null && typeof current === 'object'}
          {@const entries = Array.isArray(current)
            ? current.map((v, i) => ({ key: String(i), label: `[${i}]`, rawKey: i as string | number, val: v }))
            : Object.entries(current).map(([k, v]) => ({ key: k, label: k, rawKey: k as string | number, val: v }))}
          <Ui kind="nav" mode={viewMode} items={entries}>
            {#snippet renderItem(_item, i)}
              {@const entry = entries[i]}
              {@const isComplex = entry.val !== null && typeof entry.val === 'object'}
              {@const fieldDef = schemaForKey(entry.rawKey)}
              {@const childDisplay = fieldDef?.display || 'list'}
              {@const childSchema = childSchemaFor(entry.rawKey)}
              <div class="tree-row">
                <div class="spread" style={`margin-bottom: ${isComplex ? 6 : 0}px`}>
                  <div class="row" style="flex: 1; min-width: 0; flex-wrap: nowrap">
                    {#if Array.isArray(current)}
                      <span class="mono muted small">[{entry.rawKey}]</span>
                    {:else if readOnly}
                      <span class="mono" style="font-weight: 600">{entry.rawKey}</span>
                    {:else}
                      <input class="input input-sm mono" style="max-width: 170px; font-weight: 600" value={String(entry.rawKey)} onblur={(e) => renameTreeKey(String(entry.rawKey), (e.currentTarget as HTMLInputElement).value)} />
                    {/if}
                    {#if !isComplex}
                      {#if fieldDef?.type === 'select' && fieldDef.choices?.length}
                        <select class="select select-sm" style="max-width: 200px" disabled={readOnly} value={entry.val ?? ''} onchange={(e) => updateTreeScalar(entry.rawKey, i, (e.currentTarget as HTMLSelectElement).value)}>
                          <option value="">Select...</option>
                          {#each fieldDef.choices as choice (choice)}<option value={choice}>{choice}</option>{/each}
                        </select>
                      {:else if typeof entry.val === 'boolean' || fieldDef?.type === 'boolean'}
                        <label class="row small" style="gap: 5px; cursor: pointer">
                          <input type="checkbox" disabled={readOnly} checked={entry.val === true || String(entry.val) === 'true'} onchange={(e) => updateTreeScalar(entry.rawKey, i, (e.currentTarget as HTMLInputElement).checked)} />
                          <span>{entry.val === true || String(entry.val) === 'true' ? 'true' : 'false'}</span>
                        </label>
                      {:else if typeof entry.val === 'number' || fieldDef?.type === 'number'}
                        <input type="number" class="input input-sm" style="max-width: 160px" disabled={readOnly} value={entry.val} oninput={(e) => updateTreeScalar(entry.rawKey, i, Number((e.currentTarget as HTMLInputElement).value || 0))} />
                      {:else if fieldDef?.type === 'color'}
                        <div class="row" style="gap: 4px; flex-wrap: nowrap">
                          <input type="color" disabled={readOnly} style="width: 28px; height: 26px; padding: 1px; border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface)" value={/^#[0-9a-fA-F]{6}$/.test(String(entry.val || '')) ? String(entry.val) : '#1f6f78'} oninput={(e) => updateTreeScalar(entry.rawKey, i, (e.currentTarget as HTMLInputElement).value)} />
                          <input class="input input-sm mono" style="max-width: 110px" disabled={readOnly} value={entry.val ?? ''} oninput={(e) => updateTreeScalar(entry.rawKey, i, (e.currentTarget as HTMLInputElement).value)} />
                        </div>
                      {:else if fieldDef?.type === 'date'}
                        <input type="date" class="input input-sm" style="max-width: 170px" disabled={readOnly} value={typeof entry.val === 'string' ? entry.val.slice(0, 10) : ''} oninput={(e) => updateTreeScalar(entry.rawKey, i, (e.currentTarget as HTMLInputElement).value)} />
                      {:else if (typeof entry.val === 'string' && entry.val.includes('\n')) || fieldDef?.type === 'text'}
                        <textarea class="textarea" style="min-height: 54px" disabled={readOnly} value={entry.val == null ? '' : String(entry.val)} oninput={(e) => updateTreeScalar(entry.rawKey, i, (e.currentTarget as HTMLTextAreaElement).value)}></textarea>
                      {:else}
                        <input class="input input-sm" disabled={readOnly} value={entry.val == null ? '' : String(entry.val)} placeholder={entry.val === null ? 'null' : fieldDef?.placeholder || ''} oninput={(e) => updateTreeScalar(entry.rawKey, i, (e.currentTarget as HTMLInputElement).value)} />
                      {/if}
                    {:else}
                      <div class="row" style="gap: 6px; flex-wrap: nowrap">
                        {#if fieldDef?.display}<span class="small muted mono">{fieldDef.display}</span>{/if}
                        {#if !compact}<button type="button" class="btn btn-sm btn-ghost mono" onclick={() => (treePath = [...effectivePath, entry.rawKey])}>Open →</button>{/if}
                      </div>
                    {/if}
                  </div>
                  {#if !readOnly}
                    <div class="row" style="gap: 2px; flex-wrap: nowrap">
                      <select class="select select-sm mono" style="width: 78px; font-size: 11px" aria-label={`Type of ${entry.rawKey}`} value={valueType(entry.val)} onchange={(e) => convertTreeValue(entry.rawKey, (e.currentTarget as HTMLSelectElement).value)}>
                        {#each Object.keys(TREE_DEFAULTS) as k (k)}<option value={k}>{k}</option>{/each}
                      </select>
                      {#if Array.isArray(current)}
                        <button type="button" class="btn btn-ghost btn-sm btn-icon" aria-label="Move item up" disabled={i === 0} onclick={() => moveTreeItem(i, -1)}><Ui kind="icon" name="arrow-up" size={12} /></button>
                        <button type="button" class="btn btn-ghost btn-sm btn-icon" aria-label="Move item down" disabled={i === current.length - 1} onclick={() => moveTreeItem(i, 1)}><Ui kind="icon" name="arrow-down" size={12} /></button>
                      {/if}
                      <button type="button" class="btn btn-ghost btn-sm btn-icon" aria-label={`Delete ${entry.rawKey}`} style="color: var(--danger)" onclick={() => deleteTreeKey(entry.rawKey)}><Ui kind="icon" name="trash" size={12} /></button>
                    </div>
                  {/if}
                </div>
                {#if isComplex && depth < 8}
                  <div style="padding-left: 10px; border-left: 1px solid var(--border)">
                    <Ui kind="tree" value={entry.val} {readOnly} compact depth={depth + 1} displayMode={childDisplay} schemaFields={childSchema} onchange={(nextChild) => updateTreeScalar(entry.rawKey, i, nextChild)} />
                  </div>
                {/if}
              </div>
            {/snippet}
          </Ui>

          {#if !readOnly}
            <div class="row" style="margin-top: 8px">
              {#if !Array.isArray(current)}
                <input class="input input-sm mono" style="max-width: 170px" placeholder="New key name" bind:value={newTreeKey} onkeydown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addTreeEntry() } }} />
              {/if}
              <select class="select select-sm" style="width: 100px" bind:value={newTreeType}>
                {#each Object.keys(TREE_DEFAULTS) as k (k)}<option value={k}>{k}</option>{/each}
              </select>
              <button type="button" class="btn btn-sm" disabled={!Array.isArray(current) && !newTreeKey.trim()} onclick={addTreeEntry}>+ Add {Array.isArray(current) ? 'item' : 'key'}</button>
            </div>
          {/if}
        {:else}
          <input class="input" disabled={readOnly} value={current == null ? '' : String(current)} oninput={(e) => updateCurrent((e.currentTarget as HTMLInputElement).value)} />
        {/if}
      </div>
    </div>
  </div>

{:else if kind === 'shortcode' && node}
  <div class="sc-card">
    <div class="spread" style={`margin-bottom: ${scExpanded ? 8 : 0}px`}>
      <div class="row" style="gap: 6px">
        <button type="button" class="btn btn-ghost btn-sm mono" style="padding: 2px 6px" onclick={() => (scExpanded = !scExpanded)}>
          {scExpanded ? '▾' : '▸'} {node.name}
        </button>
        {#if trail.length > 1}<span class="muted small mono">{trail.join(' / ')}</span>{/if}
      </div>
      <div class="row" style="gap: 2px">
        <button type="button" class="btn btn-ghost btn-sm" title="Copy shortcode" onclick={copyScSource}><Ui kind="icon" name="copy" size={13} /></button>
        <button type="button" class="btn btn-ghost btn-sm" onclick={() => (rawMode = !rawMode)}>
          <Ui kind="icon" name={rawMode ? 'edit' : 'code'} size={13} /><span>{rawMode ? 'Form' : 'Raw'}</span>
        </button>
        {#if !readOnly}
          {#if onMove}
            <button type="button" class="btn btn-ghost btn-sm" title="Move up" onclick={() => onMove(-1)}><Ui kind="icon" name="arrow-up" size={13} /></button>
            <button type="button" class="btn btn-ghost btn-sm" title="Move down" onclick={() => onMove(1)}><Ui kind="icon" name="arrow-down" size={13} /></button>
          {/if}
          {#if onDuplicate}<button type="button" class="btn btn-ghost btn-sm" title="Duplicate" onclick={onDuplicate}><Ui kind="icon" name="copy" size={13} /></button>{/if}
          {#if onRemove}<button type="button" class="btn btn-ghost btn-sm" title="Delete" style="color: var(--danger)" onclick={onRemove}><Ui kind="icon" name="trash" size={13} /></button>{/if}
        {/if}
      </div>
    </div>

    {#if scExpanded}
      {#if rawMode}
        <textarea class="textarea textarea-mono" readonly={readOnly} value={printSc(node)} oninput={(e) => {
          const val = (e.currentTarget as HTMLTextAreaElement).value
          const m = val.match(/^\{\{[<%]\s*([\w./-]+)/)
          if (m) node!.name = m[1]
          node!.open = val; node!.kids = []; node!.close = ''
          onMutate?.()
        }}></textarea>
      {:else}
        {#if scFields.length}
          <div class="grid-form" style="margin-bottom: 10px">
            {#each scFields as f (f.key)}
              <Ui kind="field" field={f} disabled={readOnly} bind:value={() => currentParams[f.key] ?? f.default ?? '', (v) => updateScParam(f.key, v)} />
            {/each}
          </div>
        {/if}
        {#if !readOnly}
          <div class="row" style="margin-bottom: 10px">
            <input class="input input-sm mono" style="max-width: 160px" placeholder="Param name" bind:value={newParam} onkeydown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addScParam() } }} />
            <button type="button" class="btn btn-sm" disabled={!newParam.trim()} onclick={addScParam}>+ Param</button>
          </div>
        {/if}
        {#if node.close}
          <div style="border-top: 1px solid var(--border); padding-top: 10px; margin-top: 6px">
            <div class="spread" style="margin-bottom: 8px; gap: 8px; flex-wrap: wrap">
              <div class="row" style="gap: 6px">
                <span class="field-label" style="margin: 0">Inner content</span>
                <select class="notion-fmt-select mono" aria-label="Shortcode display mode" value={scEffectiveDisplay} onchange={(e) => (scDisplayOverride = (e.currentTarget as HTMLSelectElement).value as NavDisplayMode)}>
                  {#each NAV_MODES as m (m)}<option value={m}>{NAV_MODE_LABELS[m]}</option>{/each}
                </select>
              </div>
              {#if kidItems.length > 1 && scEffectiveDisplay === 'list'}
                <div class="row" style="gap: 4px">
                  {#each kidItems as item (item.key)}
                    <button type="button" class="crumb-btn small mono" onclick={() => (activeKid = item.key)}>{item.label}</button>
                  {/each}
                </div>
              {/if}
            </div>
            <Ui kind="nav" mode={scEffectiveDisplay} items={kidItems} bind:activeKey={activeKid}>
              {#snippet renderItem(item)}
                {@const match = kidItems.find((k) => k.key === item.key)}
                {#if match}
                  {#if typeof match.kid === 'string'}
                    <div class="row" style="align-items: flex-start; flex-wrap: nowrap">
                      <textarea class="textarea" readonly={readOnly} value={match.kid} oninput={(e) => { node!.kids[match.idx] = (e.currentTarget as HTMLTextAreaElement).value; onMutate?.() }}></textarea>
                      {#if !readOnly}
                        <div class="row" style="flex-direction: column; gap: 2px">
                          <button type="button" class="btn btn-ghost btn-sm" onclick={() => moveScKid(match.idx, -1)}>↑</button>
                          <button type="button" class="btn btn-ghost btn-sm" onclick={() => moveScKid(match.idx, 1)}>↓</button>
                          <button type="button" class="btn btn-ghost btn-sm" style="color: var(--danger)" onclick={() => { node!.kids.splice(match.idx, 1); onMutate?.() }}>×</button>
                        </div>
                      {/if}
                    </div>
                  {:else}
                    <Ui kind="shortcode" node={match.kid} {schemas} {readOnly} breadcrumb={trail} {onMutate} onMove={(dir) => moveScKid(match.idx, dir)} onDuplicate={() => { node!.kids.splice(match.idx + 1, 0, '\n', cloneWithFreshIds(match.kid as ShortcodeNode)); onMutate?.() }} onRemove={() => { node!.kids.splice(match.idx, 1); onMutate?.() }} />
                  {/if}
                {/if}
              {/snippet}
            </Ui>
            {#if !readOnly}
              <div class="row" style="margin-top: 8px">
                <select class="select select-sm" style="max-width: 180px" bind:value={addChoice}>
                  <option value="__text">Text block</option>
                  {#each Object.keys(schemas) as sName (sName)}<option value={sName}>{sName}</option>{/each}
                </select>
                <button type="button" class="btn btn-sm" onclick={addScKid}>+ Add inside</button>
              </div>
            {/if}
          </div>
        {/if}
      {/if}
    {/if}
  </div>
{/if}
