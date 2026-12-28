<script lang="ts">
  import type { Component } from 'svelte'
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

  export type IconName =
    | 'sites'
    | 'dashboard'
    | 'folder'
    | 'folder-plus'
    | 'file'
    | 'file-plus'
    | 'files'
    | 'branch'
    | 'commit'
    | 'github'
    | 'search'
    | 'refresh'
    | 'sun'
    | 'moon'
    | 'settings'
    | 'layers'
    | 'lock'
    | 'logout'
    | 'menu'
    | 'more'
    | 'chevron-down'
    | 'chevron-left'
    | 'chevron-right'
    | 'plus'
    | 'trash'
    | 'edit'
    | 'code'
    | 'copy'
    | 'external'
    | 'back'
    | 'undo'
    | 'redo'
    | 'filter'
    | 'diff'
    | 'revert'
    | 'check'
    | 'x'
    | 'move'
    | 'arrow-up'
    | 'arrow-down'
    | 'sparkles'
    | 'save'
    | 'eye'
    | 'eye-off'
    | 'layout'
    | 'palette'
    | 'sliders'
    | 'braces'
    | 'alert'
    | 'globe'
    | 'upload'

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

  let {
    name,
    size = 15,
    class: className = '',
  }: {
    name: IconName
    size?: number
    class?: string
  } = $props()

  let Comp = $derived(ICONS[name])
</script>

<Comp
  class={['dw-icon shrink-0', className]}
  style={`width:${size}px;height:${size}px`}
  aria-hidden="true"
/>
