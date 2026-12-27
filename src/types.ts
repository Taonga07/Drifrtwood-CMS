import type { ThemeConfig } from 'antd'

export type FieldType = 'string' | 'text' | 'number' | 'boolean' | 'date' | 'list' | 'select' | 'color'
export type FrontmatterFormat = 'yaml' | 'toml' | 'json'
export type EditorMode = 'gui' | 'raw'

export interface FieldSchema {
  key: string
  label?: string
  type?: FieldType
  options?: string[]
  defaultValue?: string | number | boolean | string[]
  placeholder?: string
  pattern?: string
  required?: boolean
}

export interface CollectionSchema {
  id: string
  label: string
  pathPrefix: string
  visible?: boolean
  group?: string
  description?: string
  fields?: FieldSchema[]
}

export interface DataFileSchema {
  label?: string
  description?: string
  fields?: FieldSchema[]
}

export interface TemplateSchema {
  id: string
  label: string
  match: string
  description?: string
  fields?: FieldSchema[]
}

export interface ShortcodeSchema {
  selfClosing?: boolean
  display?: 'list' | 'tabs' | 'collapse' | 'steps' | 'menu' | 'segmented'
  description?: string
  params?: FieldSchema[]
}

export interface DashboardWidget {
  title: string
  collectionId?: string
}

export interface CmsThemeConfig {
  compact?: boolean
  wireframe?: boolean
  token?: Record<string, string | number | boolean>
  darkToken?: Record<string, string | number | boolean>
  components?: ThemeConfig['components']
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
  templateSchemas?: TemplateSchema[]
  shortcodeSchemas: Record<string, ShortcodeSchema>
  dashboardWidgets: DashboardWidget[]
}

export interface SiteConfig {
  repo: string
  url?: string
  branch?: string
}

export interface GitHubBranch {
  name: string
  commit?: { sha: string }
}

export interface GitHubCommit {
  sha: string
  commit: { message: string; author?: { date?: string; name?: string } }
}

export interface RepoState {
  site: string
  branch: string
  at?: string
  branches: GitHubBranch[]
  commits: GitHubCommit[]
  layouts: Record<string, string>
  files: Record<string, string>
  sizes: Record<string, number>
  local?: boolean
  readonly?: boolean
  schema: CmsConfig
}

export interface ShortcodeNode {
  id: string
  name: string
  open: string
  kids: (string | ShortcodeNode)[]
  close: string
}

export interface DraftBucket {
  drafts: Record<string, string>
  baseShas: Record<string, string | null>
  staged: string[]
}

export const ANTD_COMPONENTS = [
  'Alert',
  'Avatar',
  'Badge',
  'Breadcrumb',
  'Button',
  'Card',
  'Checkbox',
  'Collapse',
  'DatePicker',
  'Descriptions',
  'Divider',
  'Drawer',
  'Dropdown',
  'Empty',
  'Form',
  'Input',
  'InputNumber',
  'Layout',
  'List',
  'Menu',
  'Message',
  'Modal',
  'Notification',
  'Pagination',
  'Popconfirm',
  'Popover',
  'Radio',
  'Segmented',
  'Select',
  'Skeleton',
  'Slider',
  'Space',
  'Spin',
  'Statistic',
  'Steps',
  'Switch',
  'Table',
  'Tabs',
  'Tag',
  'Tooltip',
  'Tree',
  'Typography',
  'Upload',
] as const
