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

/* ==================== ADT BLOCK SCHEMAS & AST TYPES ==================== */

export type ShortcodeDelimiter = '<' | '%';

export type ContainerFormatVariant = 'nested-shortcodes' | 'indented-sections';

export interface FieldValidationRule {
  readonly required?: boolean;
  readonly pattern?: string;
  readonly patternMessage?: string;
  readonly min?: number;
  readonly max?: number;
  readonly minLength?: number;
  readonly maxLength?: number;
}

export interface ValidationIssue {
  readonly path: string;
  readonly field: string;
  readonly message: string;
}

export type BodyFormat =
  | {
      readonly kind: 'nested-shortcodes';
      readonly childShortcode: string;
      readonly indent?: string;
      readonly supportsIndentedFallback?: boolean;
    }
  | {
      readonly kind: 'indented-sections';
      readonly sectionPrefix: string;
      readonly indent?: string;
      readonly fieldSeparator?: string;
      readonly supportsNestedFallback?: boolean;
    }
  | {
      readonly kind: 'plain';
      readonly contentType: 'markdown' | 'text';
    };

export type SchemaField =
  | { readonly key: string; readonly label: string; readonly type: 'string'; readonly placeholder?: string; readonly description?: string; readonly validation?: FieldValidationRule }
  | { readonly key: string; readonly label: string; readonly type: 'text'; readonly placeholder?: string; readonly description?: string; readonly rows?: number; readonly validation?: FieldValidationRule }
  | { readonly key: string; readonly label: string; readonly type: 'number'; readonly placeholder?: string; readonly description?: string; readonly step?: number; readonly validation?: FieldValidationRule }
  | { readonly key: string; readonly label: string; readonly type: 'boolean'; readonly description?: string; readonly validation?: FieldValidationRule }
  | { readonly key: string; readonly label: string; readonly type: 'select'; readonly options: readonly string[]; readonly description?: string; readonly validation?: FieldValidationRule }
  | { readonly key: string; readonly label: string; readonly type: 'media'; readonly placeholder?: string; readonly description?: string; readonly validation?: FieldValidationRule }
  | { readonly key: string; readonly label: string; readonly type: 'url'; readonly placeholder?: string; readonly description?: string; readonly validation?: FieldValidationRule }
  | { readonly key: string; readonly label: string; readonly type: 'list'; readonly itemLabel?: string; readonly placeholder?: string; readonly description?: string; readonly validation?: FieldValidationRule }
  | { readonly key: string; readonly label: string; readonly type: 'nested-blocks'; readonly itemLabel: string; readonly childFields: readonly SchemaField[]; readonly description?: string; readonly validation?: FieldValidationRule };

export type PrimitiveFieldValue = string | number | boolean;

export type FieldValue =
  | PrimitiveFieldValue
  | readonly string[]
  | readonly StructuredItemRecord[];

export interface StructuredItemRecord {
  readonly id: string;
  readonly fields: Readonly<Record<string, PrimitiveFieldValue>>;
  readonly body: string;
}

export type BlockIconId = 'tabs' | 'slides' | 'quiz' | 'callout' | 'figure' | 'video' | 'container' | 'code';

export interface BlockSchemaDefinition<TType extends string = string> {
  readonly type: TType;
  readonly shortcodeName: string;
  readonly label: string;
  readonly icon: BlockIconId;
  readonly description: string;
  readonly category: 'Interactive' | 'Media' | 'Content' | 'Custom';
  readonly selfClosing?: boolean;
  readonly delimiter?: ShortcodeDelimiter;
  readonly bodyFormat: BodyFormat;
  readonly fields: readonly SchemaField[];
  readonly childFields?: readonly SchemaField[];
  readonly defaults: {
    readonly props: Readonly<Record<string, PrimitiveFieldValue>>;
    readonly body?: string;
    readonly items?: readonly StructuredItemRecord[];
  };
}

export interface TabItem {
  readonly id: string;
  readonly title: string;
  readonly content: string;
}

export interface SlideItem {
  readonly id: string;
  readonly title: string;
  readonly caption: string;
  readonly image: string;
  readonly content: string;
}

export interface QuizOptionItem {
  readonly id: string;
  readonly label: string;
  readonly correct: boolean;
  readonly score: number;
}

export interface TabsBlockInstance {
  readonly type: 'tabs';
  readonly id: string;
  readonly title: string;
  readonly defaultTab: number;
  readonly formatVariant: ContainerFormatVariant;
  readonly delimiter: ShortcodeDelimiter;
  readonly tabs: readonly TabItem[];
}

export interface SlidesBlockInstance {
  readonly type: 'slides';
  readonly id: string;
  readonly title: string;
  readonly autoplay: boolean;
  readonly showDots: boolean;
  readonly formatVariant: ContainerFormatVariant;
  readonly delimiter: ShortcodeDelimiter;
  readonly slides: readonly SlideItem[];
}

export interface QuizBlockInstance {
  readonly type: 'quiz';
  readonly id: string;
  readonly question: string;
  readonly multiple: boolean;
  readonly explanation: string;
  readonly quizId: string;
  readonly formatVariant: ContainerFormatVariant;
  readonly delimiter: ShortcodeDelimiter;
  readonly options: readonly QuizOptionItem[];
}

export interface CalloutBlockInstance {
  readonly type: 'callout';
  readonly id: string;
  readonly tone: 'info' | 'tip' | 'warning' | 'danger';
  readonly title: string;
  readonly body: string;
  readonly delimiter: ShortcodeDelimiter;
}

export interface FigureBlockInstance {
  readonly type: 'figure';
  readonly id: string;
  readonly src: string;
  readonly alt: string;
  readonly caption: string;
  readonly delimiter: ShortcodeDelimiter;
}

export interface YouTubeBlockInstance {
  readonly type: 'youtube';
  readonly id: string;
  readonly videoId: string;
  readonly title: string;
  readonly delimiter: ShortcodeDelimiter;
}

export interface CustomShortcodeAstRef {
  readonly raw: string;
  readonly name: string;
  readonly delimiter: ShortcodeDelimiter;
  readonly args: Readonly<Record<string, string>>;
  readonly positionalArgs: readonly string[];
  readonly isPaired: boolean;
  readonly body: string;
  readonly children: readonly CustomShortcodeAstRef[];
}

export interface CustomBlockInstance {
  readonly type: 'custom';
  readonly id: string;
  readonly schemaType: string;
  readonly shortcodeName: string;
  readonly delimiter: ShortcodeDelimiter;
  readonly isPaired: boolean;
  readonly formatVariant: BodyFormat['kind'];
  readonly args: Readonly<Record<string, string>>;
  readonly positionalArgs: readonly string[];
  readonly body: string;
  readonly items: readonly StructuredItemRecord[];
  readonly children: readonly CustomShortcodeAstRef[];
}

export type BlockInstance =
  | TabsBlockInstance
  | SlidesBlockInstance
  | QuizBlockInstance
  | CalloutBlockInstance
  | FigureBlockInstance
  | YouTubeBlockInstance
  | CustomBlockInstance;

export interface FrontmatterFieldSchema {
  readonly key: string;
  readonly label: string;
  readonly type: 'string' | 'text' | 'boolean' | 'number' | 'date' | 'url' | 'list' | 'media';
  readonly placeholder?: string;
  readonly description?: string;
  readonly validation?: FieldValidationRule;
}

export const DEFAULT_FRONTMATTER_SCHEMA: readonly FrontmatterFieldSchema[] = [
  { key: 'title', label: 'Title', type: 'string', placeholder: 'Page title', validation: { required: true, minLength: 1, maxLength: 140 } },
  { key: 'slug', label: 'Slug', type: 'string', placeholder: 'my-page-slug', validation: { pattern: '^[a-z0-9]+(?:-[a-z0-9]+)*$', patternMessage: 'Use lowercase letters, numbers, and hyphens only.' } },
  { key: 'date', label: 'Publish Date', type: 'date', placeholder: '2026-12-27', validation: { pattern: '^\\d{4}-\\d{2}-\\d{2}(?:T.*)?$', patternMessage: 'Use ISO date format (YYYY-MM-DD).' } },
  { key: 'author', label: 'Author', type: 'string', placeholder: 'Author name' },
  { key: 'description', label: 'Description', type: 'text', placeholder: 'Brief summary for search and previews', validation: { maxLength: 320 } },
  { key: 'image', label: 'Cover Image', type: 'media', placeholder: '/images/cover.jpg', validation: { pattern: '^(?:https?://|/|data:image/).+$', patternMessage: 'Enter a valid site path (/images/...) or http(s) URL.' } },
  { key: 'layout', label: 'Layout Template', type: 'string', placeholder: 'single', validation: { pattern: '^[a-zA-Z0-9_-]+$', patternMessage: 'Layout name may contain letters, numbers, _ and -.' } },
  { key: 'tags', label: 'Tags', type: 'list', placeholder: 'Add tag and press Enter' },
  { key: 'weight', label: 'Weight', type: 'number', placeholder: '0', validation: { min: 0, max: 9999 } },
  { key: 'draft', label: 'Draft', type: 'boolean' }
];

export type FrontmatterValue =
  | string
  | number
  | boolean
  | null
  | readonly FrontmatterValue[]
  | { readonly [key: string]: FrontmatterValue };

export type FrontmatterMap = Record<string, FrontmatterValue>;

export type DocumentSegment =
  | { readonly kind: 'markdown'; readonly content: string }
  | { readonly kind: 'block'; readonly block: BlockInstance; readonly raw: string };

export interface ShortcodeAstNode extends CustomShortcodeAstRef {
  readonly children: readonly ShortcodeAstNode[];
}

export interface ParsedHugoDocument {
  readonly format: 'yaml' | 'toml' | 'json';
  readonly frontmatter: FrontmatterMap;
  readonly body: string;
  readonly segments: readonly DocumentSegment[];
}

export interface CompileResult {
  readonly valid: boolean;
  readonly markdown: string;
  readonly issues: readonly ValidationIssue[];
}

