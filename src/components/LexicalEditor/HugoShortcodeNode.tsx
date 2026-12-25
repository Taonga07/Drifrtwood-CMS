import React from 'react';
import {
  DecoratorNode,
  LexicalNode,
  NodeKey,
  SerializedLexicalNode,
  Spread,
  EditorConfig
} from 'lexical';
import { HugoShortcodeBlock } from './HugoShortcodeBlock';

export type SerializedHugoShortcodeNode = Spread<
  {
    raw: string;
  },
  SerializedLexicalNode
>;

export class HugoShortcodeNode extends DecoratorNode<React.ReactNode> {
  __raw: string;

  static getType(): string {
    return 'hugo-shortcode';
  }

  static clone(node: HugoShortcodeNode): HugoShortcodeNode {
    return new HugoShortcodeNode(node.__raw, node.__key);
  }

  constructor(raw: string, key?: NodeKey) {
    super(key);
    this.__raw = raw;
  }

  getRaw(): string {
    return this.__raw;
  }

  setRaw(raw: string): void {
    const writable = this.getWritable();
    writable.__raw = raw;
  }

  createDOM(config: EditorConfig): HTMLElement {
    const div = document.createElement('div');
    div.className = 'lexical-hugo-shortcode-wrapper my-2 select-none';
    return div;
  }

  updateDOM(): boolean {
    return false;
  }

  decorate(): React.ReactNode {
    return <HugoShortcodeBlock nodeKey={this.getKey()} raw={this.__raw} />;
  }

  isInline(): boolean {
    return false;
  }

  isKeyboardSelectable(): boolean {
    return true;
  }

  getTextContent(): string {
    return this.__raw;
  }

  exportJSON(): SerializedHugoShortcodeNode {
    return {
      type: 'hugo-shortcode',
      raw: this.__raw,
      version: 1
    };
  }

  static importJSON(serializedNode: SerializedHugoShortcodeNode): HugoShortcodeNode {
    return new HugoShortcodeNode(serializedNode.raw);
  }
}

export function $createHugoShortcodeNode(raw: string): HugoShortcodeNode {
  return new HugoShortcodeNode(raw);
}

export function $isHugoShortcodeNode(
  node: LexicalNode | null | undefined
): node is HugoShortcodeNode {
  return node instanceof HugoShortcodeNode;
}
