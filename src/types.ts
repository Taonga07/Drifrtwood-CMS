export type ThemeMode = 'light' | 'dark' | 'system';
export type AccentColor = 'indigo' | 'blue' | 'emerald' | 'amber' | 'purple' | 'rose';
export type EditorWidth = 'narrow' | 'standard' | 'full';
export type EditorFontFamily = 'sans' | 'serif' | 'mono';
export type EditorFontSize = 'sm' | 'md' | 'lg';
export type EditorLineHeight = 'compact' | 'normal' | 'relaxed';

export interface UserSettings {
  themeMode: ThemeMode;
  accentColor: AccentColor;
  editorWidth: EditorWidth;
  fontFamily: EditorFontFamily;
  fontSize: EditorFontSize;
  lineHeight: EditorLineHeight;
  showReadingStats: boolean;
  spellCheck: boolean;
}

export const DEFAULT_USER_SETTINGS: UserSettings = {
  themeMode: 'light',
  accentColor: 'indigo',
  editorWidth: 'standard',
  fontFamily: 'sans',
  fontSize: 'md',
  lineHeight: 'relaxed',
  showReadingStats: true,
  spellCheck: true
};

export const ACCENT_HEX: Record<AccentColor, string> = {
  indigo: '#4f46e5',
  blue: '#2563eb',
  emerald: '#059669',
  amber: '#d97706',
  purple: '#7c3aed',
  rose: '#e11d48'
};

export interface HugoFrontmatter {
  title?: string;
  date?: string;
  lastmod?: string;
  draft?: boolean;
  tags?: string[];
  categories?: string[];
  author?: string;
  description?: string;
  summary?: string;
  slug?: string;
  image?: string;
  weight?: number;
  layout?: string;
  type?: string;
  aliases?: string[];
  [key: string]: any;
}

export interface HugoFile {
  name: string;
  path: string;
  sha: string;
  size: number;
  type: 'post' | 'page' | 'archetype' | 'other';
  section: string;
  frontmatter: HugoFrontmatter;
  content: string;
  raw: string;
  format: 'yaml' | 'toml' | 'json';
}

export interface HugoDataFile {
  name: string;
  path: string;
  sha: string;
  size: number;
  format: 'yaml' | 'json' | 'toml';
  parsed: any;
  raw: string;
  hasSchema?: boolean;
  schema?: BlockSchemaDef;
  schemaError?: string;
}

export interface HugoMediaItem {
  name: string;
  path: string;
  sha: string;
  size: number;
  url: string;
}

export type HugoLayoutKind = 'shortcode' | 'partial' | 'template' | 'archetype';

export interface HugoLayoutFile {
  path: string;
  name: string;
  kind: HugoLayoutKind;
  sha: string;
  size: number;
  raw: string;
  hasSchema: boolean;
  schema?: BlockSchemaDef;
  schemaError?: string;
}

export type SchemaFieldType =
  | 'string'
  | 'text'
  | 'boolean'
  | 'number'
  | 'date'
  | 'url'
  | 'list'
  | 'select'
  | 'media';

export interface SchemaFieldDef {
  key: string;
  label: string;
  type: SchemaFieldType;
  required?: boolean;
  defaultValue?: any;
  options?: string[];
  section?: string;
  description?: string;
  pattern?: string;
  patternMessage?: string;
}

export type BlockDisplayMode = 'card' | 'callout' | 'inline' | 'media' | 'minimal';

export interface BlockSchemaDef {
  label?: string;
  description?: string;
  mode?: 'list' | 'object';
  display?: BlockDisplayMode;
  selfClosing?: boolean;
  allowedShortcodes?: string[];
  options?: {
    editable?: boolean;
    allowRawToggle?: boolean;
  };
  params?: SchemaFieldDef[];
}

export type FrontmatterFilterOperator = 'equals' | 'contains' | 'regex' | 'exists';

export interface FrontmatterFilterRule {
  id: string;
  field: string;
  operator: FrontmatterFilterOperator;
  value: string;
}

export type SidebarIconName =
  | 'file'
  | 'markdown'
  | 'picture'
  | 'database'
  | 'folder'
  | 'book'
  | 'tag'
  | 'code';

export interface CollectionSchema {
  id: string;
  label: string;
  icon: SidebarIconName;
  visible: boolean;
  pathPrefix: string;
  excludePaths?: string;
  extensions?: string;
  searchFilter?: string;
  pathRegex?: string;
  statusFilter?: 'all' | 'draft' | 'published';
  tagFilter?: string;
  formatFilter?: 'all' | 'yaml' | 'json' | 'toml';
  frontmatterFilters?: FrontmatterFilterRule[];
  archetype?: string;
  defaultLayout?: string;
  slugPattern?: string;
  fields?: SchemaFieldDef[];
}

export type DashboardMetricKey =
  | 'pages'
  | 'drafts'
  | 'media'
  | 'data'
  | 'shortcodes'
  | 'missingSchemas'
  | 'localChanges';

export interface DashboardWidgetSchema {
  id: string;
  title: string;
  kind: 'stat' | 'collection_shortcut';
  metric?: DashboardMetricKey;
  collectionId?: string;
  description?: string;
}

export interface SiteSchemaBundle {
  version: number;
  mediaPath: string;
  contentPath: string;
  dataPath: string;
  configPath: string;
  layoutsPath: string;
  shortcodesPath: string;
  partialsPath: string;
  archetypesPath: string;
  dashboardWidgets: DashboardWidgetSchema[];
  collections: CollectionSchema[];
  configFields: SchemaFieldDef[];
  dataSchemas: Record<string, BlockSchemaDef>;
  templateSchemas: Record<string, BlockSchemaDef>;
  shortcodeSchemas: Record<string, BlockSchemaDef>;
}

export interface RawFileEntry {
  path: string;
  name: string;
  kind: 'content' | 'data' | 'layout' | 'config' | 'schema';
  raw: string;
  size: number;
  sha?: string;
}

export interface GitHubUser {
  login: string;
  id: number | string;
  avatar_url: string;
  name: string;
  email?: string;
  html_url?: string;
}

export interface GitHubRepo {
  id: number | string;
  name: string;
  full_name: string;
  owner: { login: string; avatar_url: string };
  private: boolean;
  default_branch: string;
  description: string | null;
  html_url: string;
  updated_at: string;
}

export interface GitHubBranch {
  name: string;
  commitSha: string;
  isDefault?: boolean;
}

export interface ConnectedWebsite {
  id: string;
  name: string;
  description: string;
  theme: string;
  hugoVersion: string;
  liveUrl: string;
  storageMode: 'local' | 'local_folder' | 'github';
  localFolderName?: string;
  repository?: {
    owner: string;
    name: string;
    full_name: string;
    branch: string;
  };
  lastSyncedAt: string;
  postCount: number;
  pageCount: number;
  dataFilesCount: number;
  mediaCount: number;
  createdAt: string;
}

export interface CreateWebsiteInput {
  name: string;
  description?: string;
  subdomain: string;
  theme: string;
  storageMode: 'local' | 'local_folder' | 'github';
  seedTemplate?: 'blog' | 'docs' | 'portfolio' | 'minimal';
  repoPrivate?: boolean;
}

export interface DeviceCredentials {
  githubToken?: string;
  githubUser?: GitHubUser;
  commitAuthorName: string;
  commitAuthorEmail?: string;
}

export interface CommitFileChange {
  filename: string;
  status: 'added' | 'modified' | 'deleted' | 'renamed';
  additions: number;
  deletions: number;
  patch?: string;
}

export interface CommitRecord {
  sha: string;
  message: string;
  author: string;
  avatarUrl?: string;
  date: string;
  branch: string;
  filesChanged?: string[];
  detailedFiles?: CommitFileChange[];
  stats?: { total: number; additions: number; deletions: number };
}

export interface CommitTreeEntry {
  path: string;
  sha: string;
  size?: number;
  type: 'blob' | 'tree';
}

export interface LocalChangeItem {
  path: string;
  kind: 'content' | 'data' | 'config' | 'layout' | 'schema';
  status: 'added' | 'modified' | 'deleted';
  previousContent: string;
  currentContent: string;
  additions: number;
  deletions: number;
  patch: string;
}

export interface ParsedShortcode {
  raw: string;
  name: string;
  isPaired: boolean;
  delimiter: '<' | '%';
  rawArgs: string;
  args: Record<string, string>;
  positionalArgs: string[];
  body: string;
  hasNestedShortcodes: boolean;
}

export type BodySegment =
  | { kind: 'text'; value: string }
  | { kind: 'shortcode'; raw: string; name: string };

export interface DataKeyEntry {
  key: string;
  source: string;
  value: any;
  preview: string;
}
