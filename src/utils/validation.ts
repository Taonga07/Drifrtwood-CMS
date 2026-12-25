import { FrontmatterFilterRule, SchemaFieldDef } from '../types';
import { getNestedValue } from '../services/dataParser';

export const REGEX_PRESETS: { label: string; pattern: string; message: string }[] = [
  { label: 'Slug (lowercase-dashed)', pattern: '^[a-z0-9]+(?:-[a-z0-9]+)*$', message: 'Use lowercase letters, numbers, and hyphens only' },
  { label: 'Email', pattern: '^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$', message: 'Enter a valid email address' },
  { label: 'URL (http/https)', pattern: '^https?://\\S+$', message: 'Must start with http:// or https://' },
  { label: 'Date (YYYY-MM-DD)', pattern: '^\\d{4}-\\d{2}-\\d{2}', message: 'Use YYYY-MM-DD date format' },
  { label: 'SemVer (1.2.3)', pattern: '^v?\\d+\\.\\d+\\.\\d+(?:[-+][\\w.-]+)?$', message: 'Use semantic version format (e.g. 1.0.0)' },
  { label: 'Hex Color (#rrggbb)', pattern: '^#(?:[0-9a-fA-F]{3}){1,2}$', message: 'Use hex color format (e.g. #4f46e5)' },
  { label: 'Digits Only', pattern: '^\\d+$', message: 'Digits only' },
  { label: 'Path (/images/...)', pattern: '^\\/.+', message: 'Must be an absolute site path starting with /' }
];

export function compileSafeRegex(pattern: string, flags = ''): RegExp | null {
  if (!pattern) return null;
  try {
    // Support /pattern/flags literal notation
    const literal = pattern.match(/^\/(.+)\/([gimsuy]*)$/);
    if (literal) {
      return new RegExp(literal[1], literal[2] || flags);
    }
    return new RegExp(pattern, flags);
  } catch {
    return null;
  }
}

export function isValidRegexPattern(pattern?: string): boolean {
  if (!pattern || !pattern.trim()) return true;
  return compileSafeRegex(pattern.trim()) !== null;
}

export function validateFieldValue(field: SchemaFieldDef, value: any): string | null {
  const isEmpty =
    value === undefined ||
    value === null ||
    value === '' ||
    (Array.isArray(value) && value.length === 0);

  if (field.required && isEmpty) {
    return `${field.label || field.key} is required`;
  }
  if (isEmpty) return null;

  if (field.type === 'number' && Number.isNaN(Number(value))) {
    return `${field.label || field.key} must be a valid number`;
  }

  if (field.type === 'url' && !/^(https?:\/\/|\/|#)/i.test(String(value).trim())) {
    return `${field.label || field.key} must be a valid URL or path`;
  }

  if (field.pattern && field.pattern.trim()) {
    const regex = compileSafeRegex(field.pattern.trim());
    if (!regex) {
      return `Invalid schema regex: ${field.pattern}`;
    }
    if (Array.isArray(value)) {
      for (const item of value) {
        if (!regex.test(String(item))) {
          return field.patternMessage || `Items in ${field.label || field.key} must match /${field.pattern}/`;
        }
      }
    } else if (!regex.test(String(value))) {
      return field.patternMessage || `${field.label || field.key} must match /${field.pattern}/`;
    }
  }

  return null;
}

export function getFieldValidationRules(field: SchemaFieldDef): any[] {
  const rules: any[] = [];
  if (field.required) {
    rules.push({ required: true, message: `${field.label || field.key} is required` });
  }
  if (field.pattern && field.pattern.trim()) {
    rules.push({
      validator: async (_: any, value: any) => {
        if (value === undefined || value === null || value === '') return;
        const regex = compileSafeRegex(field.pattern!.trim());
        if (!regex) return;
        const items = Array.isArray(value) ? value : [value];
        for (const item of items) {
          if (!regex.test(String(item))) {
            throw new Error(
              field.patternMessage || `${field.label || field.key} must match /${field.pattern}/`
            );
          }
        }
      }
    });
  }
  return rules;
}

export function matchesSingleFilterRule(
  candidate: {
    name: string;
    path: string;
    kind: string;
    extension?: string;
    size?: number;
    frontmatter?: Record<string, any>;
    lastModified?: string;
  },
  rule: FrontmatterFilterRule
): boolean {
  const field = (rule.field || '').trim();
  if (!field) return true;

  let rawVal: any;
  if (field === 'path') rawVal = candidate.path;
  else if (field === 'name') rawVal = candidate.name;
  else if (field === 'kind') rawVal = candidate.kind;
  else if (field === 'extension') rawVal = candidate.extension || candidate.name.split('.').pop() || '';
  else if (field === 'size') rawVal = candidate.size ?? 0;
  else if (field === 'date' || field === 'created') {
    rawVal = candidate.frontmatter?.date ?? candidate.frontmatter?.created ?? candidate.lastModified;
  } else {
    rawVal = getNestedValue(candidate.frontmatter, field);
  }

  let matched = false;
  const target = (rule.value ?? '').trim();

  switch (rule.operator) {
    case 'exists': {
      matched =
        rawVal !== undefined &&
        rawVal !== null &&
        rawVal !== '' &&
        !(Array.isArray(rawVal) && rawVal.length === 0);
      break;
    }
    case 'equals': {
      if (Array.isArray(rawVal)) {
        matched = rawVal.some((v) => String(v).toLowerCase() === target.toLowerCase());
      } else if (typeof rawVal === 'boolean') {
        matched = String(rawVal).toLowerCase() === target.toLowerCase();
      } else if (rawVal !== undefined && rawVal !== null) {
        matched = String(rawVal).toLowerCase() === target.toLowerCase();
      }
      break;
    }
    case 'contains': {
      if (Array.isArray(rawVal)) {
        matched = rawVal.some((v) => String(v).toLowerCase().includes(target.toLowerCase()));
      } else if (rawVal !== undefined && rawVal !== null) {
        matched = String(rawVal).toLowerCase().includes(target.toLowerCase());
      }
      break;
    }
    case 'regex': {
      const re = compileSafeRegex(target, 'i');
      if (!re) return true; // ignore broken regex while typing
      if (Array.isArray(rawVal)) {
        matched = rawVal.some((v) => re.test(String(v)));
      } else if (rawVal !== undefined && rawVal !== null) {
        matched = re.test(String(rawVal));
      }
      break;
    }
    case 'before': {
      if (!rawVal || !target) return true;
      const d1 = Date.parse(String(rawVal));
      const d2 = Date.parse(target);
      matched = !Number.isNaN(d1) && !Number.isNaN(d2) && d1 <= d2;
      break;
    }
    case 'after': {
      if (!rawVal || !target) return true;
      const d1 = Date.parse(String(rawVal));
      const d2 = Date.parse(target);
      matched = !Number.isNaN(d1) && !Number.isNaN(d2) && d1 >= d2;
      break;
    }
    case 'gt': {
      const n1 = Number(rawVal);
      const n2 = Number(target);
      matched = !Number.isNaN(n1) && !Number.isNaN(n2) && n1 > n2;
      break;
    }
    case 'lt': {
      const n1 = Number(rawVal);
      const n2 = Number(target);
      matched = !Number.isNaN(n1) && !Number.isNaN(n2) && n1 < n2;
      break;
    }
  }

  return rule.exclude ? !matched : matched;
}

export function downloadTextFile(filename: string, content: string, mimeType = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export async function downloadMediaAsset(name: string, url: string) {
  if (!url) return;
  try {
    if (url.startsWith('data:') || url.startsWith('blob:')) {
      const link = document.createElement('a');
      link.href = url;
      link.download = name;
      document.body.appendChild(link);
      link.click();
      link.remove();
      return;
    }
    const resp = await fetch(url);
    const blob = await resp.blob();
    const objUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objUrl;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(objUrl);
  } catch {
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.target = '_blank';
    document.body.appendChild(link);
    link.click();
    link.remove();
  }
}

export function countHiddenFilters(item?: {
  excludePaths?: string;
  extensions?: string;
  searchFilter?: string;
  pathRegex?: string;
  statusFilter?: string;
  tagFilter?: string;
  formatFilter?: string;
  frontmatterFilters?: FrontmatterFilterRule[];
} | null): number {
  if (!item) return 0;
  let count = 0;
  if (item.excludePaths?.trim()) count++;
  if (item.extensions?.trim()) count++;
  if (item.searchFilter?.trim()) count++;
  if (item.pathRegex?.trim()) count++;
  if (item.statusFilter && item.statusFilter !== 'all') count++;
  if (item.tagFilter?.trim()) count++;
  if (item.formatFilter && item.formatFilter !== 'all') count++;
  if (item.frontmatterFilters?.length) count += item.frontmatterFilters.length;
  return count;
}
