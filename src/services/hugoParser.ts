import { load as yamlLoad, dump as yamlDump } from 'js-yaml';
import { HugoFile, HugoFrontmatter } from '../types';

export function parseHugoFile(raw: string, filePath: string, sha: string = ''): HugoFile {
  const trimmed = raw.trimStart();
  let format: 'yaml' | 'toml' | 'json' = 'yaml';
  let frontmatter: HugoFrontmatter = {};
  let content = raw;

  if (trimmed.startsWith('---')) {
    format = 'yaml';
    const endDelim = trimmed.indexOf('---', 3);
    if (endDelim !== -1) {
      const yamlStr = trimmed.slice(3, endDelim).trim();
      try {
        const parsed = yamlLoad(yamlStr);
        if (parsed && typeof parsed === 'object') {
          frontmatter = parsed as HugoFrontmatter;
        }
      } catch (e) {
        console.warn('Failed to parse YAML frontmatter:', e);
      }
      content = trimmed.slice(endDelim + 3).replace(/^\r?\n/, '');
    }
  } else if (trimmed.startsWith('+++')) {
    format = 'toml';
    const endDelim = trimmed.indexOf('+++', 3);
    if (endDelim !== -1) {
      const tomlStr = trimmed.slice(3, endDelim).trim();
      frontmatter = parseSimpleToml(tomlStr);
      content = trimmed.slice(endDelim + 3).replace(/^\r?\n/, '');
    }
  } else if (trimmed.startsWith('{')) {
    format = 'json';
    try {
      const closeBrace = findMatchingBrace(trimmed);
      if (closeBrace !== -1) {
        frontmatter = JSON.parse(trimmed.slice(0, closeBrace + 1));
        content = trimmed.slice(closeBrace + 1).replace(/^\r?\n/, '');
      }
    } catch (e) {
      console.warn('Failed to parse JSON frontmatter:', e);
    }
  }

  // Derive section (e.g. content/posts/hello.md -> 'posts')
  const cleanPath = filePath.replace(/^content\//, '');
  const parts = cleanPath.split('/');
  const section = parts.length > 1 ? parts[0] : 'root';
  const name = parts[parts.length - 1] || filePath;

  let type: HugoFile['type'] = 'other';
  if (filePath.startsWith('archetypes/')) {
    type = 'archetype';
  } else if (section === 'posts' || section === 'post' || section === 'blog') {
    type = 'post';
  } else if (section === 'pages' || section === 'page' || section === 'about') {
    type = 'page';
  } else {
    type = 'post';
  }

  return {
    name,
    path: filePath,
    sha,
    size: new Blob([raw]).size,
    type,
    section,
    frontmatter,
    content,
    raw,
    format,
    lastModified: frontmatter.lastmod || frontmatter.date || new Date().toISOString()
  };
}

export function serializeHugoFile(frontmatter: HugoFrontmatter, content: string, format: 'yaml' | 'toml' | 'json' = 'yaml'): string {
  if (format === 'yaml') {
    const yamlString = yamlDump(frontmatter, {
      indent: 2,
      lineWidth: -1,
      noRefs: true,
      forceQuotes: false
    }).trim();
    return `---\n${yamlString}\n---\n\n${content.trim()}\n`;
  }

  if (format === 'toml') {
    const tomlString = serializeSimpleToml(frontmatter);
    return `+++\n${tomlString}\n+++\n\n${content.trim()}\n`;
  }

  const jsonString = JSON.stringify(frontmatter, null, 2);
  return `${jsonString}\n\n${content.trim()}\n`;
}

// Light TOML parser for common Hugo metadata
function parseSimpleToml(tomlStr: string): HugoFrontmatter {
  const result: Record<string, any> = {};
  const lines = tomlStr.split(/\r?\n/);

  for (const line of lines) {
    const clean = line.trim();
    if (!clean || clean.startsWith('#')) continue;

    const eqIdx = clean.indexOf('=');
    if (eqIdx === -1) continue;

    const key = clean.slice(0, eqIdx).trim();
    let val = clean.slice(eqIdx + 1).trim();

    if (val.startsWith('"') && val.endsWith('"')) {
      result[key] = val.slice(1, -1).replace(/\\"/g, '"');
    } else if (val.startsWith("'") && val.endsWith("'")) {
      result[key] = val.slice(1, -1);
    } else if (val === 'true') {
      result[key] = true;
    } else if (val === 'false') {
      result[key] = false;
    } else if (val.startsWith('[') && val.endsWith(']')) {
      const inner = val.slice(1, -1);
      result[key] = inner
        .split(',')
        .map(s => s.trim().replace(/^['"]|['"]$/g, ''))
        .filter(Boolean);
    } else if (!isNaN(Number(val))) {
      result[key] = Number(val);
    } else {
      result[key] = val;
    }
  }

  return result;
}

function serializeSimpleToml(obj: Record<string, any>): string {
  const lines: string[] = [];
  for (const [key, val] of Object.entries(obj)) {
    if (val === undefined || val === null) continue;
    if (typeof val === 'string') {
      lines.push(`${key} = "${val.replace(/"/g, '\\"')}"`);
    } else if (typeof val === 'boolean' || typeof val === 'number') {
      lines.push(`${key} = ${val}`);
    } else if (Array.isArray(val)) {
      const items = val.map(item => `"${String(item).replace(/"/g, '\\"')}"`).join(', ');
      lines.push(`${key} = [${items}]`);
    }
  }
  return lines.join('\n');
}

function findMatchingBrace(str: string): number {
  let depth = 0;
  let inString = false;
  let escape = false;

  for (let i = 0; i < str.length; i++) {
    const char = str[i];
    if (escape) {
      escape = false;
      continue;
    }
    if (char === '\\') {
      escape = true;
      continue;
    }
    if (char === '"') {
      inString = !inString;
      continue;
    }
    if (!inString) {
      if (char === '{') depth++;
      else if (char === '}') {
        depth--;
        if (depth === 0) return i;
      }
    }
  }
  return -1;
}

export function calculateHugoReadingStats(text: string) {
  // Strip shortcodes and markdown formatting for clean wordcount
  const clean = text
    .replace(/\{\{[<%].*?[>%]\}\}/g, ' ')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/#+\s+/g, ' ')
    .replace(/\[([^\]]+)\]\([^\)]+\)/g, '$1')
    .replace(/[*_~`]/g, '');

  const words = clean.trim().split(/\s+/).filter(Boolean).length;
  const chars = clean.length;
  const minutes = Math.max(1, Math.ceil(words / 200));

  return {
    words,
    chars,
    readingTimeMinutes: minutes,
    readingTimeString: `${minutes} min read`
  };
}

export const HUGO_SHORTCODES = [
  {
    name: 'Figure',
    snippet: '{{< figure src="/images/example.jpg" title="Figure Title" caption="Detailed caption text" alt="Alt text" >}}',
    description: 'Hugo built-in figure shortcode with caption and styling'
  },
  {
    name: 'YouTube',
    snippet: '{{< youtube id="dQw4w9WgXcQ" title="Video Title" >}}',
    description: 'Embed responsive YouTube video player'
  },
  {
    name: 'Highlight (Code)',
    snippet: '{{< highlight go "linenos=table,hl_lines=1 3" >}}\npackage main\n\nfunc main() {\n    println("Hello, Hugo!")\n}\n{{< /highlight >}}',
    description: 'Chroma syntax highlighter with line numbers'
  },
  {
    name: 'Notice / Callout',
    snippet: '{{< notice info >}}\nThis is an important callout note for Hugo readers.\n{{< /notice >}}',
    description: 'Theme callout box (info, warning, tip)'
  },
  {
    name: 'Ref / Relref',
    snippet: '{{< relref "posts/another-post.md" >}}',
    description: 'Canonical relative link to another Hugo content page'
  },
  {
    name: 'Gist',
    snippet: '{{< gist spf13 7896402 >}}',
    description: 'Embed a GitHub Gist snippet'
  }
];
