import {
  SiteSchemaBundle,
  SchemaFieldDef,
  ConfigSchema,
  PageSchema,
  ShortcodeSchema,
  DataSchema
} from '../types';
import { createDefaultSidebarItems } from '../utils/sidebarConfig';

const STORAGE_PREFIX = 'driftwood_site_schema_';

export const SCHEMA_FIELD_TYPES: { value: SchemaFieldDef['type']; label: string }[] = [
  { value: 'string', label: 'String' },
  { value: 'text', label: 'Text' },
  { value: 'boolean', label: 'Boolean' },
  { value: 'number', label: 'Number' },
  { value: 'date', label: 'Date' },
  { value: 'url', label: 'URL' },
  { value: 'list', label: 'List' },
  { value: 'select', label: 'Select' },
  { value: 'media', label: 'Media' }
];

export function createDefaultSchema(configPath = 'hugo.toml'): SiteSchemaBundle {
  const config: ConfigSchema = {
    mediaPath: 'static/images',
    contentPath: 'content',
    dataPath: 'data',
    configPath,
    layoutsPath: 'layouts',
    shortcodesPath: 'layouts/shortcodes',
    partialsPath: 'layouts/partials',
    archetypesPath: 'archetypes',
    enableDashboardPage: true,
    enablePagesPage: true,
    enableMediaPage: true,
    enableDataPage: true,
    sidebarItems: createDefaultSidebarItems('content', 'static/images', 'data'),
    productionBranch: 'main'
  };

  return { config, pages: [], shortcodes: [], templates: [], partials: [], dataSchemas: [] };
}

function matchPathPattern(filePath: string, pattern: string): boolean {
  const normFile = filePath.replace(/^\/+/, '').toLowerCase();
  const normPat = pattern.replace(/^\/+/, '').trim().toLowerCase();
  if (!normPat) return false;
  if (normPat === normFile) return true;
  if (normPat.includes('*')) {
    const escaped = normPat
      .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
      .replace(/\*/g, '.*');
    return new RegExp(`^${escaped}$`).test(normFile);
  }
  const stemFile = normFile.replace(/\.(ya?ml|json|toml)$/i, '');
  const stemPat = normPat.replace(/\.(ya?ml|json|toml)$/i, '');
  if (stemFile === stemPat) return true;
  return normFile.startsWith(normPat.replace(/\/+$/, '') + '/');
}

export function inferDataSchemaFromSample(filePath: string, parsed: any): DataSchema {
  const cleanName = filePath.split('/').pop()?.replace(/\.(ya?ml|json|toml)$/i, '') || 'dataset';
  const label = cleanName
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());

  const isList = Array.isArray(parsed);
  const sampleObj = isList
    ? parsed.find((item) => item && typeof item === 'object' && !Array.isArray(item)) || {}
    : parsed && typeof parsed === 'object'
    ? parsed
    : {};

  const fields: SchemaFieldDef[] = Object.entries(sampleObj).map(([key, val]) => {
    let type: SchemaFieldDef['type'] = 'string';
    if (typeof val === 'boolean') type = 'boolean';
    else if (typeof val === 'number') type = 'number';
    else if (Array.isArray(val)) type = 'list';
    else if (typeof val === 'string') {
      if (/^https?:\/\//i.test(val)) type = 'url';
      else if (/\.(png|jpe?g|webp|gif|svg)$/i.test(val) || key === 'avatar' || key === 'image') type = 'media';
      else if (/^\d{4}-\d{2}-\d{2}/.test(val)) type = 'date';
      else if (val.length > 80 || key === 'bio' || key === 'description' || key === 'quote') type = 'text';
    }
    return {
      key,
      label: key.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
      type
    };
  });

  return {
    id: `data-${cleanName}-${Date.now()}`,
    name: cleanName,
    label,
    description: `Schema for ${filePath}`,
    pathPattern: filePath,
    mode: isList ? 'list' : 'object',
    fields
  };
}

class SchemaService {
  private key(siteId: string): string {
    return `${STORAGE_PREFIX}${siteId || 'default'}`;
  }

  getSchema(siteId: string | undefined, configPath = 'hugo.toml'): SiteSchemaBundle {
    const defaults = createDefaultSchema(configPath);
    if (typeof window === 'undefined' || !siteId) {
      return defaults;
    }
    try {
      const raw = localStorage.getItem(this.key(siteId));
      if (!raw) return defaults;
      const parsed = JSON.parse(raw) as Partial<SiteSchemaBundle>;
      return {
        config: {
          ...defaults.config,
          ...(parsed.config || {})
        },
        pages: Array.isArray(parsed.pages) ? parsed.pages : defaults.pages,
        shortcodes: Array.isArray(parsed.shortcodes) ? parsed.shortcodes : defaults.shortcodes,
        templates: Array.isArray(parsed.templates) ? parsed.templates : defaults.templates,
        partials: Array.isArray(parsed.partials) ? parsed.partials : defaults.partials,
        dataSchemas: Array.isArray(parsed.dataSchemas) ? parsed.dataSchemas : defaults.dataSchemas
      };
    } catch {
      return defaults;
    }
  }

  saveSchema(siteId: string | undefined, bundle: SiteSchemaBundle): SiteSchemaBundle {
    if (typeof window !== 'undefined' && siteId) {
      localStorage.setItem(this.key(siteId), JSON.stringify(bundle));
    }
    return bundle;
  }

  resetSchema(siteId: string | undefined, configPath = 'hugo.toml'): SiteSchemaBundle {
    const defaults = createDefaultSchema(configPath);
    if (typeof window !== 'undefined' && siteId) {
      localStorage.setItem(this.key(siteId), JSON.stringify(defaults));
    }
    return defaults;
  }

  findPageSchemaForPath(bundle: SiteSchemaBundle, filePath: string): PageSchema | undefined {
    const normalized = filePath.replace(/^\/+/, '');
    const byFolder = [...bundle.pages]
      .filter((p) => p.folder && normalized.startsWith(p.folder.replace(/^\/+|\/+$/g, '') + '/'))
      .sort((a, b) => b.folder.length - a.folder.length);
    if (byFolder.length > 0) return byFolder[0];
    return bundle.pages.find((p) => normalized.includes(`/${p.section}/`));
  }

  findDataSchemaForPath(bundle: SiteSchemaBundle, filePath: string): DataSchema | undefined {
    const list = bundle.dataSchemas || [];
    const exact = list.find((s) => s.pathPattern.replace(/^\/+/, '').toLowerCase() === filePath.replace(/^\/+/, '').toLowerCase());
    if (exact) return exact;
    return list.find((s) => matchPathPattern(filePath, s.pathPattern));
  }

  buildDefaultDataRecord(schema: DataSchema | undefined): Record<string, any> {
    const record: Record<string, any> = {};
    if (!schema) return record;
    for (const field of schema.fields) {
      if (field.defaultValue !== undefined && field.defaultValue !== '') {
        record[field.key] = Array.isArray(field.defaultValue)
          ? [...field.defaultValue]
          : field.type === 'number'
          ? Number(field.defaultValue) || 0
          : field.type === 'boolean'
          ? field.defaultValue === true || field.defaultValue === 'true'
          : field.defaultValue;
      } else if (field.type === 'boolean') {
        record[field.key] = false;
      } else if (field.type === 'number') {
        record[field.key] = 0;
      } else if (field.type === 'list') {
        record[field.key] = [];
      } else if (field.type === 'select' && field.options?.length) {
        record[field.key] = field.options[0];
      } else {
        record[field.key] = '';
      }
    }
    return record;
  }

  buildDefaultFrontmatter(
    schema: PageSchema | undefined,
    title: string,
    authorName?: string
  ): Record<string, any> {
    const fm: Record<string, any> = {
      title,
      date: new Date().toISOString(),
      draft: true
    };
    if (authorName) fm.author = authorName;
    if (!schema) return fm;

    if (schema.defaultLayout) fm.layout = schema.defaultLayout;
    for (const field of schema.fields) {
      if (field.key === 'title' || field.key === 'date') continue;
      if (field.defaultValue !== undefined) {
        fm[field.key] = Array.isArray(field.defaultValue)
          ? [...field.defaultValue]
          : field.defaultValue;
      } else if (field.type === 'list') {
        fm[field.key] = [];
      } else if (field.type === 'boolean') {
        fm[field.key] = field.key === 'draft';
      }
    }
    return fm;
  }

  formatShortcodeSnippet(sc: ShortcodeSchema, values: Record<string, any>): string {
    const body = values.body !== undefined ? String(values.body) : '';
    const attrs: string[] = [];

    if (sc.name === 'notice' && values.type) {
      return `{{< notice ${values.type} >}}\n${body}\n{{< /notice >}}`;
    }
    if (sc.name === 'highlight' && values.lang) {
      return `{{< highlight ${values.lang} "linenos=table" >}}\n${body}\n{{< /highlight >}}`;
    }
    if (sc.name === 'relref' && values.path) {
      return `{{< relref "${values.path}" >}}`;
    }

    for (const param of sc.params) {
      if (param.key === 'body') continue;
      const val = values[param.key];
      if (val === undefined || val === null || val === '') continue;
      if (param.type === 'boolean' || param.type === 'number') {
        attrs.push(`${param.key}=${val}`);
      } else if (param.type === 'list' && Array.isArray(val)) {
        attrs.push(`${param.key}="${val.join(',')}"`);
      } else {
        attrs.push(`${param.key}="${String(val).replace(/"/g, '\\"')}"`);
      }
    }

    const attrStr = attrs.length > 0 ? ' ' + attrs.join(' ') : '';
    if (sc.selfClosing) {
      return `{{< ${sc.name}${attrStr} >}}`;
    }
    return `{{< ${sc.name}${attrStr} >}}\n${body}\n{{< /${sc.name} >}}`;
  }
}

export const schemaService = new SchemaService();
