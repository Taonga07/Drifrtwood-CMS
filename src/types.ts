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
  type: 'post' | 'page' | 'archetype' | 'config' | 'media' | 'other';
  section: string; // e.g. 'posts', 'pages', 'docs'
  frontmatter: HugoFrontmatter;
  content: string; // markdown body
  raw: string; // full raw content including delimiters
  format: 'yaml' | 'toml' | 'json';
  lastModified?: string;
}

export interface HugoDataFile {
  name: string;
  path: string;
  sha: string;
  size: number;
  format: 'yaml' | 'json' | 'toml';
  parsed: any;
  raw: string;
  lastModified?: string;
  hasSchema?: boolean;
  schema?: BlockSchemaDef;
  schemaError?: string;
}

export interface HugoArchetype {
  name: string;
  path: string;
  content: string;
  frontmatter: HugoFrontmatter;
}

export interface HugoConfig {
  baseURL?: string;
  title?: string;
  languageCode?: string;
  theme?: string | string[];
  paginate?: number;
  params?: Record<string, any>;
  raw?: string;
  path?: string;
}

export interface HugoMediaItem {
  name: string;
  path: string;
  sha: string;
  size: number;
  download_url?: string;
  url: string;
  dimensions?: { width: number; height: number };
}

export type DeploymentTarget = 'github_pages' | 'local';

export interface GitHubUser {
  login: string;
  id: number | string;
  avatar_url: string;
  name: string;
  email?: string;
  html_url?: string;
  role?: string;
}

export interface GitHubRepo {
  id: number | string;
  name: string;
  full_name: string;
  subdomain?: string;
  domains?: string[];
  owner: {
    login: string;
    avatar_url: string;
  };
  private: boolean;
  default_branch: string;
  description: string | null;
  html_url: string;
  updated_at: string;
  framework?: string;
}

export interface GitHubBranch {
  name: string;
  commitSha: string;
  isDefault?: boolean;
  environment?: 'production' | 'preview';
  deploymentUrl?: string;
}

export type WebsiteOnlineStatus = 'online' | 'building' | 'offline' | 'degraded';

export interface ConnectedWebsite {
  id: string;
  name: string;
  description: string;
  theme: string; // e.g. 'PaperMod', 'Congo', 'Blowfish', 'Hugo Book', 'Terminal'
  hugoVersion: string; // e.g. 'v0.124.0 Extended'
  releaseVersion: string; // e.g. 'v2.1.0'
  commitSha?: string;
  status: WebsiteOnlineStatus;
  statusCode: number; // 200, 301, 503, etc.
  latencyMs?: number;
  liveUrl: string; // e.g. 'https://owner.github.io/repo' or 'local://folder'
  previewUrl?: string;
  storageMode: 'local' | 'local_folder' | 'github';
  deploymentTarget: DeploymentTarget;
  buildCommand?: string;
  destinationDir?: string;
  localFolderName?: string;
  localFolderMode?: 'handle' | 'snapshot';
  repository?: {
    owner: string;
    name: string;
    full_name: string;
    branch: string;
  };
  lastDeployedAt: string;
  postCount: number;
  pageCount: number;
  dataFilesCount: number;
  mediaCount: number;
  sslEnabled: boolean;
  subdomain?: string;
  customDomain?: string;
  createdAt: string;
}

export interface CreateWebsiteInput {
  name: string;
  description?: string;
  subdomain: string;
  theme: string;
  hugoVersion: string;
  storageMode: 'local' | 'local_folder' | 'github';
  deploymentTarget: DeploymentTarget;
  siteTitle?: string;
  authorName?: string;
  languageCode?: string;
  baseURL?: string;
  seedTemplate?: 'blog' | 'docs' | 'portfolio' | 'minimal';
  repoPrivate?: boolean;
}

export interface EditorialBranch {
  name: string;
  title: string;
  associatedFilePath?: string;
  status: 'draft' | 'in_review' | 'ready_to_merge' | 'merged';
  createdAt: string;
  lastModified: string;
  author: string;
  previewUrl: string;
  baseBranch: string;
  diffSummary?: {
    additions: number;
    deletions: number;
  };
}

export interface CommitFileChange {
  filename: string;
  status: 'added' | 'modified' | 'deleted' | 'renamed';
  additions: number;
  deletions: number;
  patch?: string;
  previousContent?: string;
  currentContent?: string;
}

export interface CommitRecord {
  sha: string;
  message: string;
  author: string;
  avatarUrl?: string;
  date: string;
  branch: string;
  patch?: string;
  filesChanged?: string[];
  detailedFiles?: CommitFileChange[];
  stats?: {
    total: number;
    additions: number;
    deletions: number;
  };
  deployStatus?: 'success' | 'building' | 'queued';
  deploymentUrl?: string;
}

export interface DeploymentWorkflow {
  id: string;
  source: 'github_actions' | 'local';
  commitSha: string;
  commitMessage: string;
  branch: string;
  status: 'building' | 'success' | 'failed' | 'queued';
  startedAt: string;
  completedAt?: string;
  duration?: string;
  deployUrl?: string;
  logs?: string[];
}

export interface AuthState {
  isAuthenticated: boolean;
  mode: 'github_pat' | 'local' | 'demo';
  token?: string;
  user?: GitHubUser;
  commitAuthorName?: string;
  commitAuthorEmail?: string;
  selectedRepo?: GitHubRepo;
  selectedBranch: string;
}

export type ThemeMode = 'light' | 'dark' | 'system';
export type EditorLayoutPreset = 'notion' | 'classic' | 'compact' | 'raw';
export type EditorFontFamily = 'sans' | 'serif' | 'mono';
export type EditorFontSize = 'sm' | 'md' | 'lg' | 'xl';
export type EditorLineHeight = 'compact' | 'normal' | 'relaxed';
export type ShortcodeBlockStyle = 'tinted' | 'notion' | 'outline';
export type EditorWidth = 'narrow' | 'standard' | 'full';

export interface UserSettings {
  themeMode: ThemeMode;
  accentColor: 'blue' | 'indigo' | 'emerald' | 'amber' | 'purple' | 'rose';
  editorLayout: EditorLayoutPreset;
  editorWidth: EditorWidth;
  fontFamily: EditorFontFamily;
  fontSize: EditorFontSize;
  lineHeight: EditorLineHeight;
  shortcodeBlockStyle: ShortcodeBlockStyle;
  showReadingStats: boolean;
  spellCheck: boolean;
  highlightActiveLine: boolean;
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

export type FrontmatterFilterOperator =
  | 'equals'
  | 'contains'
  | 'regex'
  | 'exists'
  | 'before'
  | 'after'
  | 'gt'
  | 'lt';

export interface FrontmatterFilterRule {
  id: string;
  field: string;
  operator: FrontmatterFilterOperator;
  value: string;
  exclude?: boolean;
}

export type SidebarIconName =
  | 'file'
  | 'markdown'
  | 'picture'
  | 'database'
  | 'folder'
  | 'book'
  | 'tag'
  | 'team'
  | 'table'
  | 'code'
  | 'shop'
  | 'calendar';

export interface SidebarItemConfig {
  id: string;
  label: string;
  icon: SidebarIconName;
  visible: boolean;
  kind: 'pages' | 'media' | 'data' | 'raw';
  pathPrefix: string;
  excludePaths?: string;
  extensions?: string;
  searchFilter?: string;
  pathRegex?: string;
  statusFilter?: 'all' | 'draft' | 'published';
  tagFilter?: string;
  formatFilter?: 'all' | 'yaml' | 'json' | 'toml';
  frontmatterFilters?: FrontmatterFilterRule[];
}

export interface ConfigSchema {
  mediaPath: string;
  contentPath: string;
  dataPath: string;
  configPath: string;
  layoutsPath: string;
  shortcodesPath: string;
  partialsPath: string;
  archetypesPath: string;
  enableDashboardPage: boolean;
  enablePagesPage: boolean;
  enableMediaPage: boolean;
  enableDataPage: boolean;
  sidebarItems?: SidebarItemConfig[];
  productionBranch?: string;
  configFields?: SchemaFieldDef[];
}

export interface PageSchema {
  id: string;
  name: string;
  section: string;
  folder: string;
  archetype: string;
  defaultLayout?: string;
  allowedTemplates: string[];
  allowedShortcodes: string[];
  allowedPartials: string[];
  fields: SchemaFieldDef[];
}

export interface ShortcodeSchema {
  id: string;
  name: string;
  label: string;
  description?: string;
  selfClosing: boolean;
  params: SchemaFieldDef[];
}

export interface TemplateSchema {
  id: string;
  name: string;
  label: string;
  path: string;
  description?: string;
  fields: SchemaFieldDef[];
}

export interface PartialSchema {
  id: string;
  name: string;
  label: string;
  path: string;
  description?: string;
  params: SchemaFieldDef[];
}

export interface DataSchema {
  id: string;
  name: string;
  label: string;
  description?: string;
  pathPattern: string;
  mode: 'list' | 'object';
  fields: SchemaFieldDef[];
}

export interface SiteSchemaBundle {
  config: ConfigSchema;
  pages: PageSchema[];
  shortcodes: ShortcodeSchema[];
  templates: TemplateSchema[];
  partials: PartialSchema[];
  dataSchemas: DataSchema[];
}

export interface SchemaExportBundle {
  format: 'driftwood-schemas';
  version: 1;
  exportedAt: string;
  workspaceSchema: ConfigSchema;
  dataSchemas: Record<string, BlockSchemaDef>;
  shortcodeSchemas: Record<string, BlockSchemaDef>;
}

export interface BranchComparisonResult {
  baseBranch: string;
  headBranch: string;
  status: 'ahead' | 'behind' | 'identical' | 'diverged';
  aheadBy: number;
  behindBy: number;
  totalCommits: number;
  files: CommitFileChange[];
}

export type LexicalBlockDisplay = 'card' | 'callout' | 'inline' | 'media' | 'code' | 'minimal' | 'label';
export type LexicalBlockAccent = 'slate' | 'blue' | 'emerald' | 'amber' | 'rose' | 'violet';

export interface LexicalBlockOptions {
  editable: boolean;
  allowRawToggle: boolean;
  allowDuplicate: boolean;
  allowDelete: boolean;
  allowInsertBelow: boolean;
  allowCopy: boolean;
  allowBodyEdit: boolean;
  previewMedia?: boolean;
  collapsedByDefault?: boolean;
}

export interface BlockSchemaDef {
  label?: string;
  description?: string;
  mode?: 'list' | 'object';
  display?: LexicalBlockDisplay;
  accent?: LexicalBlockAccent;
  selfClosing?: boolean;
  defaultLayout?: string;
  allowedTemplates?: string[];
  allowedShortcodes?: string[];
  allowedPartials?: string[];
  options?: Partial<LexicalBlockOptions>;
  params?: SchemaFieldDef[];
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

export interface LocalChangeItem {
  path: string;
  kind: 'content' | 'data' | 'config' | 'layout';
  status: 'added' | 'modified' | 'deleted';
  previousContent: string;
  currentContent: string;
  additions: number;
  deletions: number;
  patch: string;
}

