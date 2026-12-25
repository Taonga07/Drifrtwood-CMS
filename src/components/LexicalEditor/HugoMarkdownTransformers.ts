import {
  TRANSFORMERS,
  MultilineElementTransformer,
  ElementTransformer,
  Transformer
} from '@lexical/markdown';
import { LexicalNode } from 'lexical';
import {
  HugoShortcodeNode,
  $createHugoShortcodeNode,
  $isHugoShortcodeNode
} from './HugoShortcodeNode';

/**
 * Multiline Hugo Shortcode Transformer
 * Handles paired shortcodes like:
 * {{< notice info >}}
 * Content
 * {{< /notice >}}
 * and single-line paired shortcodes like:
 * {{< notice info >}}Content{{< /notice >}}
 */
export const PAIRED_SHORTCODE_TRANSFORMER: MultilineElementTransformer = {
  dependencies: [HugoShortcodeNode],
  type: 'multiline-element',
  regExpStart: /^[ \t]*(\{\{[<%]\s*([a-zA-Z0-9_-]+)[^>%]*[>%]\}\})/,
  regExpEnd: /(\{\{[<%]\s*\/([a-zA-Z0-9_-]+)\s*[>%]\}\})[ \t]*$/,
  replace: (rootNode, children, startMatch, endMatch, linesInBetween, isImport) => {
    // Validate tag matching if end tag exists
    if (endMatch && startMatch[2].toLowerCase() !== endMatch[2].toLowerCase()) {
      return false;
    }

    const cleanLines = (linesInBetween || []).filter(line => line !== undefined);
    const inner = cleanLines.join('\n').trim();
    const startTag = startMatch[1].trim();
    const endTag = endMatch ? endMatch[1].trim() : '';

    const raw = `${startTag}${inner ? '\n' + inner + '\n' : '\n'}${endTag}`;
    const node = $createHugoShortcodeNode(raw.trim());
    rootNode.append(node);
  },
  export: (node: LexicalNode) => {
    if ($isHugoShortcodeNode(node)) {
      return node.getRaw();
    }
    return null;
  }
};

/**
 * Single / Self-closing Hugo Shortcode Transformer
 * Handles standalone shortcodes like:
 * {{< figure src="/images/chart.png" title="Chart" >}}
 * {{< youtube id="dQw4w9WgXcQ" >}}
 * {{< relref "posts/hello.md" >}}
 */
export const SINGLE_SHORTCODE_TRANSFORMER: ElementTransformer = {
  dependencies: [HugoShortcodeNode],
  type: 'element',
  regExp: /^[ \t]*(\{\{[<%]\s*(?![\/])([a-zA-Z0-9_-]+)[^>%]*[>%]\}\})[ \t]*$/,
  replace: (parentNode, children, match, isImport) => {
    const raw = match[1].trim();
    const node = $createHugoShortcodeNode(raw);
    parentNode.replace(node);
  },
  export: (node: LexicalNode) => {
    if ($isHugoShortcodeNode(node)) {
      return node.getRaw();
    }
    return null;
  }
};

/**
 * Combined transformers list: Hugo shortcodes are placed first so they take precedence
 * over generic markdown block matching, followed by standard Lexical markdown transformers.
 */
export const HUGO_TRANSFORMERS: Transformer[] = [
  PAIRED_SHORTCODE_TRANSFORMER,
  SINGLE_SHORTCODE_TRANSFORMER,
  ...TRANSFORMERS
];
