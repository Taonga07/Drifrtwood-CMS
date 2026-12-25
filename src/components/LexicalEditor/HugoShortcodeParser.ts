export interface ParsedHugoShortcode {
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

export type ShortcodeSegment =
  | { kind: 'text'; value: string }
  | { kind: 'shortcode'; raw: string; name: string };

interface ShortcodeTag {
  start: number;
  end: number;
  raw: string;
  delimiter: '<' | '%';
  isClosing: boolean;
  isSelfClosingSlash: boolean;
  name: string;
  rawArgs: string;
}

const FENCE_LINE_RE = /^ {0,3}(`{3,}|~{3,})/;

/**
 * Finds the closing >}} or %}} of a shortcode opening/closing tag starting at `startIndex`,
 * respecting single/double quoted attributes so `>` or `%` inside quotes never break parsing.
 */
function findTagEnd(input: string, startIndex: number, delimiter: '<' | '%'): number {
  const closeToken = delimiter === '%' ? '%}}' : '>}}';
  let inQuote: '"' | "'" | null = null;

  for (let i = startIndex + 3; i < input.length; i++) {
    const ch = input[i];
    if (inQuote) {
      if (ch === '\\' && i + 1 < input.length) {
        i++;
      } else if (ch === inQuote) {
        inQuote = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      inQuote = ch;
      continue;
    }
    if (input.startsWith(closeToken, i)) {
      return i + closeToken.length;
    }
  }

  return -1;
}

/**
 * Parses a single shortcode tag (`{{< name args >}}` or `{{< /name >}}`).
 */
function readTagAt(input: string, index: number): ShortcodeTag | null {
  const isAngle = input.startsWith('{{<', index);
  const isPercent = !isAngle && input.startsWith('{{%', index);
  if (!isAngle && !isPercent) return null;

  const delimiter: '<' | '%' = isPercent ? '%' : '<';
  const end = findTagEnd(input, index, delimiter);
  if (end === -1) return null;

  const raw = input.slice(index, end);
  const inner = input.slice(index + 3, end - 3).trim();
  const isClosing = inner.startsWith('/');
  const cleanInner = isClosing ? inner.slice(1).trim() : inner;

  // Match shortcode name (letters, digits, _, -, .)
  const nameMatch = cleanInner.match(/^([a-zA-Z0-9_.-]+)([\s\S]*)$/);
  if (!nameMatch) return null;

  const name = nameMatch[1];
  let rawArgs = nameMatch[2].trim();
  const isSelfClosingSlash = !isClosing && rawArgs.endsWith('/');
  if (isSelfClosingSlash) {
    rawArgs = rawArgs.slice(0, -1).trim();
  }

  return { start: index, end, raw, delimiter, isClosing, isSelfClosingSlash, name, rawArgs };
}

/**
 * Scans all shortcode tags in `input`, skipping fenced code blocks (``` / ~~~)
 * and inline backtick spans so code examples aren't misinterpreted as shortcodes.
 */
function scanTagsOutsideCode(input: string): ShortcodeTag[] {
  const tags: ShortcodeTag[] = [];
  let i = 0;
  let activeFence: string | null = null;
  let atLineStart = true;

  while (i < input.length) {
    if (atLineStart) {
      const lineEnd = input.indexOf('\n', i);
      const line = lineEnd === -1 ? input.slice(i) : input.slice(i, lineEnd);
      const fenceMatch = line.match(FENCE_LINE_RE);
      if (fenceMatch) {
        const marker = fenceMatch[1];
        if (!activeFence) {
          activeFence = marker[0];
        } else if (marker[0] === activeFence && line.trim().length === marker.length) {
          activeFence = null;
        }
        i = lineEnd === -1 ? input.length : lineEnd + 1;
        atLineStart = true;
        continue;
      }
      if (activeFence) {
        i = lineEnd === -1 ? input.length : lineEnd + 1;
        atLineStart = true;
        continue;
      }
    }

    const ch = input[i];
    if (ch === '\n') {
      atLineStart = true;
      i++;
      continue;
    }

    // Skip inline code span `...`
    if (ch === '`') {
      let tickCount = 0;
      while (input[i + tickCount] === '`') tickCount++;
      const closeTicks = '`'.repeat(tickCount);
      const closeIdx = input.indexOf(closeTicks, i + tickCount);
      if (closeIdx !== -1 && !input.slice(i + tickCount, closeIdx).includes('\n')) {
        i = closeIdx + tickCount;
        atLineStart = false;
        continue;
      }
    }

    if (ch === '{' && input[i + 1] === '{' && (input[i + 2] === '<' || input[i + 2] === '%')) {
      const tag = readTagAt(input, i);
      if (tag) {
        tags.push(tag);
        atLineStart = tag.raw.endsWith('\n');
        i = tag.end;
        continue;
      }
    }

    atLineStart = false;
    i++;
  }

  return tags;
}

/**
 * Finds the balanced closing tag index matching `tags[openIndex]`,
 * properly supporting arbitrarily nested shortcodes (including same-name nesting).
 */
function findMatchingCloseIndex(tags: ShortcodeTag[], openIndex: number): number {
  const openTag = tags[openIndex];
  if (openTag.isClosing || openTag.isSelfClosingSlash) return -1;

  const targetName = openTag.name.toLowerCase();
  const stack: ShortcodeTag[] = [openTag];

  for (let i = openIndex + 1; i < tags.length; i++) {
    const tag = tags[i];
    if (tag.isSelfClosingSlash) continue;

    if (!tag.isClosing) {
      // Only push onto the nesting stack if same name (tracks same-name recursion accurately)
      if (tag.name.toLowerCase() === targetName) {
        stack.push(tag);
      }
      continue;
    }

    if (tag.name.toLowerCase() === targetName) {
      stack.pop();
      if (stack.length === 0) {
        return i;
      }
    }
  }

  return -1;
}

/**
 * Splits a markdown string into balanced top-level text and shortcode segments.
 * Nested shortcodes remain intact inside their parent shortcode segment's `raw`.
 */
export function tokenizeShortcodes(input: string): ShortcodeSegment[] {
  if (!input) return [];
  const tags = scanTagsOutsideCode(input);
  if (tags.length === 0) {
    return [{ kind: 'text', value: input }];
  }

  const segments: ShortcodeSegment[] = [];
  let cursor = 0;
  let i = 0;

  while (i < tags.length) {
    const tag = tags[i];
    if (tag.isClosing) {
      i++;
      continue;
    }

    const closeIdx = findMatchingCloseIndex(tags, i);
    const blockEnd = closeIdx !== -1 ? tags[closeIdx].end : tag.end;

    // Emit preceding text segment
    if (tag.start > cursor) {
      segments.push({ kind: 'text', value: input.slice(cursor, tag.start) });
    }

    segments.push({
      kind: 'shortcode',
      raw: input.slice(tag.start, blockEnd),
      name: tag.name
    });

    cursor = blockEnd;
    i = closeIdx !== -1 ? closeIdx + 1 : i + 1;
  }

  if (cursor < input.length) {
    segments.push({ kind: 'text', value: input.slice(cursor) });
  }

  return segments;
}

/**
 * Splits a paired shortcode's body into plain text/markdown chunks and child shortcode segments.
 */
export function splitBodySegments(body: string): ShortcodeSegment[] {
  return tokenizeShortcodes(body);
}

/**
 * Parses any Hugo shortcode string (single, multiline, paired, or nested)
 * into a structured object preserving inner formatting and nested shortcodes.
 */
export function parseHugoShortcode(raw: string): ParsedHugoShortcode {
  const trimmed = raw.trim();
  const tags = scanTagsOutsideCode(trimmed);

  if (tags.length > 0 && tags[0].start === 0 && !tags[0].isClosing) {
    const openTag = tags[0];
    const closeIdx = findMatchingCloseIndex(tags, 0);

    if (closeIdx !== -1 && tags[closeIdx].end === trimmed.length) {
      const closeTag = tags[closeIdx];
      // Preserve inner indentation — only remove a single leading/trailing wrapper newline
      const rawBody = trimmed.slice(openTag.end, closeTag.start);
      const body = rawBody.replace(/^\r?\n/, '').replace(/\r?\n$/, '');
      const { args, positionalArgs } = parseShortcodeArgs(openTag.rawArgs);
      const hasNestedShortcodes = tokenizeShortcodes(body).some((s) => s.kind === 'shortcode');

      return {
        raw: trimmed,
        name: openTag.name,
        isPaired: true,
        delimiter: openTag.delimiter,
        rawArgs: openTag.rawArgs,
        args,
        positionalArgs,
        body,
        hasNestedShortcodes
      };
    }

    if (openTag.end === trimmed.length) {
      const { args, positionalArgs } = parseShortcodeArgs(openTag.rawArgs);
      return {
        raw: trimmed,
        name: openTag.name,
        isPaired: false,
        delimiter: openTag.delimiter,
        rawArgs: openTag.rawArgs,
        args,
        positionalArgs,
        body: '',
        hasNestedShortcodes: false
      };
    }
  }

  return {
    raw: trimmed,
    name: 'shortcode',
    isPaired: false,
    delimiter: '<',
    rawArgs: '',
    args: {},
    positionalArgs: [],
    body: '',
    hasNestedShortcodes: false
  };
}

/**
 * Parses argument tokens from a Hugo shortcode argument string.
 * Supports named (`key="val"`, `key='val'`, `key=val`) and positional arguments.
 */
export function parseShortcodeArgs(rawArgs: string): {
  args: Record<string, string>;
  positionalArgs: string[];
} {
  const args: Record<string, string> = {};
  const positionalArgs: string[] = [];

  if (!rawArgs || !rawArgs.trim()) {
    return { args, positionalArgs };
  }

  const regex =
    /([a-zA-Z0-9_-]+)=(?:"((?:\\.|[^"\\])*)"|'([^']*)'|(\S+))|(?:"((?:\\.|[^"\\])*)"|'([^']*)'|(\S+))/g;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(rawArgs)) !== null) {
    if (match[1] !== undefined) {
      const val =
        match[2] !== undefined ? match[2] : match[3] !== undefined ? match[3] : match[4] || '';
      args[match[1]] = val;
    } else {
      const posVal = match[5] !== undefined ? match[5] : match[6] !== undefined ? match[6] : match[7];
      if (posVal !== undefined && posVal !== '') {
        positionalArgs.push(posVal);
      }
    }
  }

  return { args, positionalArgs };
}

/**
 * Reconstructs a Hugo shortcode string from structured data, preserving body indentation.
 */
export function buildHugoShortcode(options: {
  name: string;
  isPaired: boolean;
  delimiter?: '<' | '%';
  args?: Record<string, string>;
  positionalArgs?: string[];
  rawArgs?: string;
  body?: string;
}): string {
  const delim = options.delimiter === '%' ? '%' : '<';
  const openTag = delim === '%' ? '{{%' : '{{<';
  const closeTag = delim === '%' ? '%}}' : '>}}';

  let argString = '';
  if (options.rawArgs !== undefined) {
    argString = options.rawArgs.trim();
  } else {
    const parts: string[] = [];
    if (options.positionalArgs?.length) parts.push(...options.positionalArgs);
    if (options.args) {
      for (const [k, v] of Object.entries(options.args)) {
        if (v !== undefined && v !== '') {
          parts.push(`${k}="${v}"`);
        }
      }
    }
    argString = parts.join(' ');
  }

  const start = `${openTag} ${options.name}${argString ? ' ' + argString : ''} ${closeTag}`;
  if (!options.isPaired) return start;

  const end = `${openTag} /${options.name} ${closeTag}`;
  const rawBody = options.body ?? '';
  if (!rawBody) return `${start}\n${end}`;
  return `${start}\n${rawBody.replace(/^\r?\n/, '').replace(/\r?\n$/, '')}\n${end}`;
}
