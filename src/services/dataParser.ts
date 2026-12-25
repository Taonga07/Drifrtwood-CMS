import { load as yamlLoad, dump as yamlDump } from 'js-yaml';
import { parse as tomlParse, stringify as tomlStringify } from 'smol-toml';

export type DataFormat = 'yaml' | 'json' | 'toml';

export function inferDataFormat(filePath: string): DataFormat {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.json')) return 'json';
  if (lower.endsWith('.toml')) return 'toml';
  return 'yaml';
}

export function parseDataFileContent(raw: string, format: DataFormat): { parsed: any; error?: string } {
  if (!raw.trim()) {
    return { parsed: {} };
  }

  try {
    if (format === 'json') {
      const parsed = JSON.parse(raw);
      return { parsed };
    }
    if (format === 'toml') {
      const parsed = tomlParse(raw);
      return { parsed };
    }
    // yaml default
    const parsed = yamlLoad(raw);
    return { parsed: parsed ?? {} };
  } catch (err: any) {
    return {
      parsed: null,
      error: err.message || 'Syntax parsing error'
    };
  }
}

export function serializeDataFileContent(data: any, format: DataFormat): string {
  if (data === undefined || data === null) {
    return '';
  }

  if (format === 'json') {
    return JSON.stringify(data, null, 2) + '\n';
  }

  if (format === 'toml') {
    try {
      // smol-toml expects an object at the top level
      if (typeof data === 'object' && !Array.isArray(data)) {
        return tomlStringify(data).trim() + '\n';
      }
      if (Array.isArray(data)) {
        // Wrap array in a table if root is an array for TOML
        return tomlStringify({ items: data }).trim() + '\n';
      }
      return tomlStringify({ value: data }).trim() + '\n';
    } catch (e) {
      // Fallback
      return JSON.stringify(data, null, 2);
    }
  }

  // yaml default
  return yamlDump(data, {
    indent: 2,
    lineWidth: -1,
    noRefs: true,
    forceQuotes: false
  }).trim() + '\n';
}

export function toHugoDataAccessor(filePath: string): string {
  const clean = filePath
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .replace(/^data\//i, '')
    .replace(/\.(yaml|yml|json|toml)$/i, '');
  return clean
    .split('/')
    .filter(Boolean)
    .map((part) => (/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(part) ? `.${part}` : ` (index "${part}")`))
    .join('');
}

export function generateHugoSnippet(filePath: string, parsedData: any): {
  dotPath: string;
  templateExample: string;
} {
  const dotPath = `site.Data${toHugoDataAccessor(filePath)}`;

  const isArray = Array.isArray(parsedData);
  let templateExample = '';

  if (isArray) {
    const firstItem = parsedData[0];
    const keys = firstItem && typeof firstItem === 'object' ? Object.keys(firstItem).slice(0, 3) : [];
    
    if (keys.length > 0) {
      templateExample = `{{ range ${dotPath} }}\n  <div class="card">\n    <h3>{{ .${keys[0]} }}</h3>\n    ${
        keys[1] ? `<p>{{ .${keys[1]} }}</p>\n` : ''
      }  </div>\n{{ end }}`;
    } else {
      templateExample = `{{ range ${dotPath} }}\n  <li>{{ . }}</li>\n{{ end }}`;
    }
  } else if (typeof parsedData === 'object' && parsedData !== null) {
    const keys = Object.keys(parsedData).slice(0, 3);
    templateExample = `{{/* Accessing ${dotPath} */}}\n<h1>{{ ${dotPath}.${keys[0] || 'title'} }}</h1>\n<p>{{ ${dotPath}.${keys[1] || 'description'} }}</p>`;
  } else {
    templateExample = `{{ ${dotPath} }}`;
  }

  return { dotPath, templateExample };
}

export function getNestedValue(obj: any, path?: string): any {
  if (!path || !path.trim()) return obj;
  if (obj && typeof obj === 'object' && path in obj) return obj[path];
  const parts = path.trim().replace(/^\./, '').split('.').filter(Boolean);
  let curr = obj;
  for (const part of parts) {
    if (curr === null || curr === undefined) return undefined;
    if (Array.isArray(curr) && /^\d+$/.test(part)) curr = curr[Number(part)];
    else if (typeof curr === 'object') curr = curr[part];
    else return undefined;
  }
  return curr;
}

export function setNestedValue(obj: Record<string, any>, path: string, value: any): Record<string, any> {
  const clone: Record<string, any> = JSON.parse(JSON.stringify(obj || {}));
  const parts = path.split('.').filter(Boolean);
  if (parts.length === 0) return clone;
  let curr: Record<string, any> = clone;
  for (let i = 0; i < parts.length - 1; i++) {
    const part = parts[i];
    if (!curr[part] || typeof curr[part] !== 'object' || Array.isArray(curr[part])) {
      curr[part] = {};
    }
    curr = curr[part];
  }
  const last = parts[parts.length - 1];
  if (value === undefined || value === '') {
    delete curr[last];
  } else {
    curr[last] = value;
  }
  return clone;
}

export function parseHugoConfigMeta(
  raw: string,
  filePath = 'hugo.toml'
): { baseURL?: string; title?: string; theme?: string; languageCode?: string; parsed?: Record<string, any>; error?: string } {
  const format = inferDataFormat(filePath);
  const { parsed, error } = parseDataFileContent(raw, format);
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    const themeVal = Array.isArray(parsed.theme) ? parsed.theme[0] : parsed.theme;
    return {
      baseURL: typeof parsed.baseURL === 'string' ? parsed.baseURL : undefined,
      title: typeof parsed.title === 'string' ? parsed.title : undefined,
      theme: typeof themeVal === 'string' ? themeVal : undefined,
      languageCode: typeof parsed.languageCode === 'string' ? parsed.languageCode : undefined,
      parsed,
      error
    };
  }
  return { error };
}

