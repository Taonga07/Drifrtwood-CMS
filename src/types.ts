export type FieldType =
  | 'string'
  | 'text'
  | 'number'
  | 'boolean'
  | 'date'
  | 'list'
  | 'select'
  | 'color'
  | 'object'

export const FIELD_TYPES: FieldType[] = [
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

export type FrontmatterFormat = 'yaml' | 'toml' | 'json'
export type EditorMode = 'gui' | 'raw'
export type NavDisplayMode =
  | 'list'
  | 'tabs'
  | 'collapse'
  | 'steps'
  | 'menu'
  | 'segmented'
  | 'carousel'

export const NAV_MODES: NavDisplayMode[] = [
  'list',
  'tabs',
  'collapse',
  'steps',
  'menu',
  'segmented',
  'carousel',
]

export const NAV_MODE_LABELS: Record<NavDisplayMode, string> = {
  list: 'List',
  tabs: 'Tabs',
  collapse: 'Collapse',
  steps: 'Steps',
  menu: 'Menu',
  segmented: 'Segmented',
  carousel: 'Carousel / Slides',
}

export interface FieldSchema {
  key: string
  label?: string
  type?: FieldType
  display?: NavDisplayMode
  choices?: string[]
  default?: string | number | boolean | any[] | Record<string, any>
  placeholder?: string
  pattern?: string
  required?: boolean
  fields?: FieldSchema[]
}

export type FilterOp = 'contains' | 'equals' | 'not_equals' | 'regex' | 'exists'
export type FilterTarget = 'path' | 'title' | 'ext' | 'status' | 'frontmatter'

export interface FilterRule {
  id: string
  mode: 'include' | 'exclude'
  target: FilterTarget
  field?: string // used when target === 'frontmatter'
  op: FilterOp
  value: string
  isRegex?: boolean
}

export interface CollectionSchema {
  id: string
  label: string
  group?: string
  visible?: boolean
  pathPrefix: string
  newFilePath?: string
  exclude?: string[]
  filters?: FilterRule[]
  filterLogic?: 'AND' | 'OR'
  description?: string
  fields?: FieldSchema[]
}

export interface ShortcodeSchema {
  selfClosing?: boolean
  display?: NavDisplayMode
  description?: string
  params?: FieldSchema[]
}

export interface DataFileSchema {
  label?: string
  description?: string
  display?: NavDisplayMode
  fields?: FieldSchema[]
}

export interface TemplateSchema {
  label?: string
  description?: string
  display?: NavDisplayMode
  fields?: FieldSchema[]
}

export interface DashboardWidget {
  title: string
  collectionId?: string
}

export interface CmsThemeConfig {
  compact?: boolean
  wireframe?: boolean
  accent?: string
  darkAccent?: string
  radius?: number
  spacing?: number
  fontSize?: number
  fontFamily?: string
  token?: Record<string, string | number>
  darkToken?: Record<string, string | number>
}

export interface CmsConfig {
  siteName?: string
  contentPath: string
  dataPath: string
  layoutsPath: string
  defaultFormat: FrontmatterFormat
  defaultEditorMode: EditorMode
  autosave: boolean
  theme?: CmsThemeConfig
  collections: CollectionSchema[]
  dataSchemas?: Record<string, DataFileSchema>
  templateSchemas?: Record<string, TemplateSchema>
  shortcodeSchemas: Record<string, ShortcodeSchema>
  widgets: DashboardWidget[]
}

export interface SiteConfig {
  id: string
  mode: 'github' | 'local'
  repo: string // owner/repo for GitHub, or folder name for local
  url?: string
  branch?: string
  hasGit?: boolean
}

export interface BranchInfo {
  name: string
  sha?: string
}

export interface CommitInfo {
  sha: string
  message: string
  author?: string
  date?: string
}

export interface GitHubRepoInfo {
  id: number
  full_name: string
  name: string
  owner: string
  private: boolean
  default_branch: string
  description?: string | null
  homepage?: string | null
  updated_at?: string | null
  permissions?: {
    admin?: boolean
    push?: boolean
    pull?: boolean
  }
}

export type DraftKind = 'edit' | 'create' | 'delete' | 'move'

export interface DraftEntry {
  kind: DraftKind
  content?: string
  base64?: boolean // for pasted/uploaded binary assets
  baseSha: string | null
  fromPath?: string // for moves/renames
  updatedAt: number
}

export interface DraftBucket {
  drafts: Record<string, DraftEntry>
  staged: string[]
}

export interface RepoState {
  site: SiteConfig
  branch: string
  at?: string // commit SHA when viewing history read-only
  branches: BranchInfo[]
  commits: CommitInfo[]
  files: Record<string, string> // path -> sha
  sizes: Record<string, number>
  layouts: Record<string, string>
  hasGit?: boolean
  readonly?: boolean
  schema: CmsConfig
  hugoBaseUrl?: string
  hugoConfigPath?: string
}

export interface RepoAdapter {
  readonly mode: 'github' | 'local'
  readFile(path: string, sha?: string): Promise<string>
  writeFile(path: string, content: string, base64?: boolean): Promise<void>
  deleteFile(path: string): Promise<void>
  listTree(branch?: string, at?: string): Promise<{
    branch: string
    branches: BranchInfo[]
    commits: CommitInfo[]
    files: Record<string, string>
    sizes: Record<string, number>
    hasGit?: boolean
    readonly?: boolean
  }>
  commit(drafts: Record<string, DraftEntry>, staged: string[], message: string): Promise<string>
  history(branch: string): Promise<CommitInfo[]>
}

export interface ShortcodeNode {
  id: string
  name: string
  open: string
  kids: (string | ShortcodeNode)[]
  close: string
}

export type BlockType =
  | 'text'
  | 'h1'
  | 'h2'
  | 'h3'
  | 'ul'
  | 'ol'
  | 'quote'
  | 'code'
  | 'table'
  | 'divider'
  | 'html'
  | 'shortcode'
  | 'data'

export interface EditorBlock {
  id: string
  type: BlockType
  content: string
  lang?: string
}

export interface FileMeta {
  title?: string
  date?: string
  draft?: boolean
  [key: string]: any
}
