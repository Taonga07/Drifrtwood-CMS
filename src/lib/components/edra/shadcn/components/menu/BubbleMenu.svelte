<script lang="ts">
	import { Button } from '$lib/components/ui/button/index.js';
	import { Separator } from '$lib/components/ui/separator/index.js';
	import { commands } from '../../../commands/index.js';
	import { addAIHighlight, BubbleMenu, getEditor, isTextSelection, useEditorTransaction } from '../../../tiptap/index.js';
	import { cn } from '$lib/utils.js';
	import { WandSparkles } from '@lucide/svelte';
	import Colors from '../tools/Colors.svelte';
	import Tooltip from '../Tooltip.svelte';
	import Link from '../tools/Link.svelte';
	import Lists from '../tools/Lists.svelte';
	import FontSize from '../tools/FontSize.svelte';
	import AlignMent from '../tools/AlignMent.svelte';
	import type { EditorView } from '@tiptap/pm/view';
	import type { EditorState } from '@tiptap/pm/state';
	import type { Editor } from '@tiptap/core';

	interface Props {
		class?: string;
	}
	type CommandItem = (typeof commands)[string][number];
	const EXCLUDED_GROUPS = ['media', 'table', 'diagram', 'undo-redo', 'headings'];
	const EXCLUDED_NODES = ['link', 'codeBlock', 'image-placeholder', 'video-placeholder', 'audio-placeholder', 'iframe-placeholder', 'image', 'video', 'iframe', 'audio', 'blockMath', 'inlineMath', 'ai-highlight', 'mermaid'];

	const { class: className }: Props = $props();
	const editor = getEditor();
	const transaction = useEditorTransaction(editor);
	const commandsKeys = Object.keys(commands).filter((c) => !EXCLUDED_GROUPS.includes(c));
	const bubbleOptions = {
		shift: true,
		autoPlacement: { allowedPlacements: ['top', 'top-end', 'top-start'] as ('top' | 'top-end' | 'top-start')[] },
		strategy: 'absolute' as const,
		scrollTarget: editor.view.dom.parentElement ?? window
	};

	function useAI() {
		void transaction.version;
		return editor.extensionManager.extensions.some((e) => e.name === 'ai-highlight' && e.options?.callAI != null);
	}

	function isActive(command: CommandItem): boolean {
		void transaction.version;
		return command.isActive?.(editor) ?? false;
	}

	function isClickable(command: CommandItem): boolean {
		void transaction.version;
		return command.clickable?.(editor) ?? true;
	}

	function handleAI(e: MouseEvent) {
		e.preventDefault();
		addAIHighlight(editor);
	}

	const isTableGripSelected = (node: HTMLElement) => {
		let el: HTMLElement | null = node;
		while (el && !['TD', 'TH'].includes(el.tagName)) el = el.parentElement;
		return !!(el?.querySelector('a.grip-column.selected') || el?.querySelector('a.grip-row.selected'));
	};

	const shouldShow = (props: { editor: Editor; element: HTMLElement; view: EditorView; state: EditorState; oldState?: EditorState; from: number; to: number }) => {
		const { editor: propsEditor, view, state } = props;
		if (!propsEditor || !propsEditor.isEditable || !view || view.dragging) return false;
		if (EXCLUDED_NODES.some((n) => propsEditor.isActive(n))) return false;
		const { selection, doc } = state;
		if (selection.empty) return false;
		const node = (view.nodeDOM(selection.from || 0) || view.domAtPos(selection.from || 0).node) as HTMLElement;
		if (isTableGripSelected(node)) return false;
		return doc.textBetween(selection.from, selection.to).length > 0 || !isTextSelection(selection);
	};
</script>

{#snippet aiButton()}
	{#if useAI()}
		<Tooltip tooltip="Use AI">
			<Button onmousedown={handleAI} variant="ghost" size="icon"><WandSparkles /></Button>
		</Tooltip>
	{/if}
{/snippet}

{#snippet cmdButton(command: CommandItem)}
	{@const Icon = command.icon}
	{@const activeClass = cn(isActive(command) && 'bg-muted text-primary')}
	<Tooltip tooltip={command.tooltip} shortCut={command.shortCut ?? ''}>
		<Button variant="ghost" size="icon" class={activeClass} disabled={!isClickable(command)} onclick={() => command.onClick?.(editor)}>
			<Icon />
		</Button>
	</Tooltip>
{/snippet}

{#snippet cmdEntry(command: CommandItem)}
	{#if command.name === 'paragraph'}
		<span></span>
	{:else if command.name === 'link'}
		<Link />
	{:else}
		{@render cmdButton(command)}
	{/if}
{/snippet}

{#snippet cmdGroup(key: string)}
	{#if key === 'lists'}
		<Lists />
	{:else if key === 'alignment'}
		<AlignMent />
	{:else}
		{#each commands[key] as command, idx (idx)}{@render cmdEntry(command)}{/each}
		<Separator orientation="vertical" class="h-4!" />
	{/if}
{/snippet}

<BubbleMenu pluginKey="edra-bubble-menu" {editor} {shouldShow} options={bubbleOptions} class={cn('flex w-fit items-center rounded-lg border bg-popover', className)}>
	{@render aiButton()}
	<Separator orientation="vertical" class="h-4!" />
	{#each commandsKeys as key (key)}{@render cmdGroup(key)}{/each}
	<FontSize />
	<Colors />
</BubbleMenu>
