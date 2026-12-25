import { $convertFromMarkdownString, $convertToMarkdownString } from '@lexical/markdown';
import { $getRoot, LexicalNode } from 'lexical';
import { HUGO_TRANSFORMERS } from './HugoMarkdownTransformers';
import { $createHugoShortcodeNode } from './HugoShortcodeNode';
import { tokenizeShortcodes } from './HugoShortcodeParser';

/**
 * Loads Markdown containing arbitrary (including deeply nested or multiline) Hugo shortcodes
 * into the active Lexical editor without breaking formatting or splitting nested blocks.
 * Must be called inside `editor.update(...)`.
 */
export function loadHugoMarkdownIntoLexical(markdown: string): void {
  const root = $getRoot();
  root.clear();

  const segments = tokenizeShortcodes((markdown || '').replace(/\r\n/g, '\n'));
  if (segments.length === 0) return;

  // Replace each balanced shortcode with a unique placeholder token so Lexical parses
  // the surrounding Markdown structure cleanly in one pass, then swap placeholders for
  // real HugoShortcodeNodes (preserving nested shortcodes and surrounding formatting).
  const shortcodeMap = new Map<string, string>();
  const parts: string[] = [];

  segments.forEach((seg, idx) => {
    if (seg.kind === 'text') {
      parts.push(seg.value);
      return;
    }
    const token = `DRIFTWOODSCTOKEN${idx}END`;
    shortcodeMap.set(token, seg.raw.trim());
    parts.push(`\n\n${token}\n\n`);
  });

  const combined = parts.join('');
  $convertFromMarkdownString(combined, HUGO_TRANSFORMERS);

  if (shortcodeMap.size === 0) return;

  const replaceTokens = (node: LexicalNode) => {
    if ('getTextContent' in node) {
      const text = node.getTextContent().trim();
      const raw = shortcodeMap.get(text);
      if (raw !== undefined) {
        const scNode = $createHugoShortcodeNode(raw);
        node.replace(scNode);
        return;
      }
    }
    if ('getChildren' in node && typeof (node as any).getChildren === 'function') {
      const children: LexicalNode[] = [...(node as any).getChildren()];
      children.forEach(replaceTokens);
    }
  };

  [...root.getChildren()].forEach(replaceTokens);
}

/**
 * Exports the active Lexical editor back to clean Hugo Markdown with proper block spacing.
 * Must be called inside `editorState.read(...)`.
 */
export function exportLexicalToHugoMarkdown(): string {
  const raw = $convertToMarkdownString(HUGO_TRANSFORMERS);
  return raw.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n');
}
