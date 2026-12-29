<script lang="ts">
	import { autoPlacement } from '@floating-ui/dom';
	import { Button } from '$lib/components/ui/button/index.js';
	import * as DropdownMenu from '$lib/components/ui/dropdown-menu/index.js';
	import { Braces, Sparkles, TextAlignCenter } from '@lucide/svelte';
	import Clipboard from '@lucide/svelte/icons/clipboard';
	import Duplicate from '@lucide/svelte/icons/copy';
	import GripVertical from '@lucide/svelte/icons/grip-vertical';
	import Palette from '@lucide/svelte/icons/palette';
	import Plus from '@lucide/svelte/icons/plus';
	import RemoveFormatting from '@lucide/svelte/icons/remove-formatting';
	import Repeat2 from '@lucide/svelte/icons/repeat-2';
	import Delete from '@lucide/svelte/icons/trash-2';
	import type { Editor } from '@tiptap/core';
	import { DragHandlePlugin } from '@tiptap/extension-drag-handle';
	import type { Node } from '@tiptap/pm/model';
	import { NodeSelection } from '@tiptap/pm/state';
	import { onMount } from 'svelte';
	import { commands, type EdraCommand } from '../commands/index.ts';
	import { quickcolors } from '../utils.ts';
	import { getEditor, useEditorTransaction } from '../tiptap/index.ts';
	import { cn } from '$lib/utils.js';

	interface Props {
		type?: 'simple' | 'extended';
		class?: string;
	}
	const { type = 'simple', class: className }: Props = $props();

	const alignments = commands.alignment;
	const turnIntos: Record<string, EdraCommand[]> = Object.entries(commands).reduce(
		(acc, [key, value]) => {
			if (key === 'alignment') return acc;
			const list = value.filter((c) => c.turnInto);
			if (list.length > 0) acc[key] = list;
			return acc;
		},
		{} as Record<string, EdraCommand[]>
	);
	const turnIntoKeys = Object.keys(turnIntos);

	let currentNode: Node | null = $state(null);
	let currentNodePos = $state(-1);
	let open = $state(false);
	let element = $state(document.createElement('div'));

	const pluginKey = 'globalDragHandle';
	const editor = getEditor();
	const transaction = useEditorTransaction(editor);

	function useAI() {
		void transaction.version;
		return editor.extensionManager.extensions.some((e) => e.name === 'ai-highlight' && e.options?.callAI != null);
	}

	const onNodeChange = (data: { editor: Editor; node: Node | null; pos: number }) => {
		if (data.node) currentNode = data.node;
		currentNodePos = data.pos;
	};

	onMount(() => {
		const plugin = DragHandlePlugin({
			element,
			pluginKey,
			editor,
			computePositionConfig: { strategy: 'absolute', middleware: [autoPlacement({ allowedPlacements: ['left', 'left-start'] })] },
			nestedOptions: { enabled: false, rules: [], defaultRules: true, allowedContainers: undefined, edgeDetection: { threshold: 1, edges: ['left', 'top'], strength: 1 } },
			onNodeChange
		});
		editor?.registerPlugin(plugin.plugin);
		return () => editor?.unregisterPlugin(pluginKey);
	});

	const handleRemoveFormatting = () => {
		editor?.chain().setNodeSelection(currentNodePos).unsetAllMarks().setParagraph().run();
	};

	const handleDuplicate = () => {
		editor?.commands.setNodeSelection(currentNodePos);
		const sel = editor?.state.selection;
		const selectedNode = sel?.$anchor.node(1) || (sel as NodeSelection)?.node;
		if (!selectedNode) return;
		editor?.chain().setMeta('hideDragHandle', true).insertContentAt(currentNodePos + (currentNode?.nodeSize || 0), selectedNode.toJSON()).run();
	};

	const handleCopyToClipboard = () => {
		editor?.chain().setMeta('hideDragHandle', true).setNodeSelection(currentNodePos).run();
		document.execCommand('copy');
	};

	const handleCopyContentAs = (as: 'markdown' | 'json') => {
		const nodeData = currentNode?.toJSON();
		const data = as === 'markdown' ? editor?.markdown?.serialize(nodeData) || '' : JSON.stringify(nodeData, null, 2) || '';
		if (data) navigator.clipboard.writeText(data);
	};

	const handleDelete = () => {
		editor?.chain().setMeta('hideDragHandle', true).setNodeSelection(currentNodePos).deleteSelection().run();
	};

	const handleAIHighlight = () => {
		if (currentNodePos === -1) return;
		editor.chain().setNodeSelection(currentNodePos).setAIHighlight({ color: 'var(--color-muted)' }).run();
	};

	const applyColor = (kind: 'text' | 'bg', value: string, label: string) => {
		const chain = editor?.chain().setNodeSelection(currentNodePos);
		const reset = value === '' || label === 'Default';
		if (kind === 'text') (reset ? chain?.unsetColor() : chain?.setColor(value))?.run();
		else (reset ? chain?.unsetHighlight() : chain?.setHighlight({ color: `${value}50` }))?.run();
	};

	const insertNode = () => {
		if (currentNodePos === -1) return;
		const insertPos = currentNodePos + (currentNode?.nodeSize || 0);
		const isEmpty = currentNode?.type.name === 'paragraph' && currentNode?.content?.size === 0;
		const focusPos = isEmpty ? currentNodePos + 2 : insertPos + 2;
		editor?.chain().command(({ dispatch, tr, state }) => {
			if (!dispatch) return true;
			if (isEmpty) tr.insertText('/', currentNodePos, currentNodePos + 1);
			else tr.insert(insertPos, state.schema.nodes.paragraph.create(null, [state.schema.text('/')]));
			return dispatch(tr);
		}).focus(focusPos).run();
	};
</script>

{#snippet turnIntoItem(command: EdraCommand)}
	{@const Icon = command.icon}
	<DropdownMenu.Item onclick={() => { if (currentNode && currentNodePos && editor) command.turnInto?.(editor, currentNode, currentNodePos); }}>
		<Icon />
		<span>{command.tooltip}</span>
		{#if command.shortCut}<DropdownMenu.Shortcut class="rounded border bg-background p-0.5">{command.shortCut}</DropdownMenu.Shortcut>{/if}
	</DropdownMenu.Item>
{/snippet}

{#snippet turnIntoGroup(key: string)}
	<DropdownMenu.Group>
		<DropdownMenu.Label class="capitalize">{key}</DropdownMenu.Label>
		{#each turnIntos[key] as command (command)}{@render turnIntoItem(command)}{/each}
		{#if key !== turnIntoKeys.at(-1)}<DropdownMenu.Separator />{/if}
	</DropdownMenu.Group>
{/snippet}

{#snippet turnIntoMenu()}
	<DropdownMenu.Sub>
		<DropdownMenu.SubTrigger openDelay={300}><Repeat2 />Turn Into</DropdownMenu.SubTrigger>
		<DropdownMenu.SubContent class="max-h-96 w-fit overflow-y-scroll rounded-lg duration-300">
			{#each turnIntoKeys as key (key)}{@render turnIntoGroup(key)}{/each}
		</DropdownMenu.SubContent>
	</DropdownMenu.Sub>
{/snippet}

{#snippet colorItem(kind: 'text' | 'bg', color: (typeof quickcolors)[number])}
	<DropdownMenu.Item title={color.value} onclick={() => applyColor(kind, color.value, color.label)}>
		{#if kind === 'text'}<span style={`color: ${color.value};`}>A</span>{:else}<span class="size-4 rounded-full border" style={`background-color: ${color.value}50;`}></span>{/if}
		<span class="capitalize">{color.label}</span>
	</DropdownMenu.Item>
{/snippet}

{#snippet colorGroup(kind: 'text' | 'bg', label: string)}
	<DropdownMenu.Group class="min-w-fit">
		<DropdownMenu.Label>{label}</DropdownMenu.Label>
		{#each quickcolors as color (color.label)}{@render colorItem(kind, color)}{/each}
	</DropdownMenu.Group>
{/snippet}

{#snippet colorsMenu()}
	<DropdownMenu.Sub>
		<DropdownMenu.SubTrigger openDelay={300}><Palette />Colors</DropdownMenu.SubTrigger>
		<DropdownMenu.Content side="right" class="max-h-96 min-w-fit overflow-auto rounded-lg duration-300">
			{@render colorGroup('text', 'Texts')}
			<DropdownMenu.Separator />
			{@render colorGroup('bg', 'Background')}
		</DropdownMenu.Content>
	</DropdownMenu.Sub>
{/snippet}

{#snippet alignmentItem(alignment: EdraCommand)}
	{@const Icon = alignment.icon}
	<DropdownMenu.Item onclick={() => { if (currentNode && currentNodePos && editor) alignment.turnInto?.(editor, currentNode, currentNodePos); }}>
		<Icon />
		{alignment.tooltip}
		<DropdownMenu.Shortcut class="rounded border bg-background p-0.5">{alignment.shortCut}</DropdownMenu.Shortcut>
	</DropdownMenu.Item>
{/snippet}

{#snippet alignmentMenu()}
	<DropdownMenu.Sub>
		<DropdownMenu.SubTrigger openDelay={300}><TextAlignCenter />AlignMent</DropdownMenu.SubTrigger>
		<DropdownMenu.SubContent>
			<DropdownMenu.Label>Alignments</DropdownMenu.Label>
			{#each alignments as alignment (alignment)}{@render alignmentItem(alignment)}{/each}
		</DropdownMenu.SubContent>
	</DropdownMenu.Sub>
{/snippet}

{#snippet copyAsMenu()}
	<DropdownMenu.Sub>
		<DropdownMenu.SubTrigger><Clipboard />Copy to Clipboard</DropdownMenu.SubTrigger>
		<DropdownMenu.Content side="right">
			<DropdownMenu.Label>Copy as</DropdownMenu.Label>
			<DropdownMenu.Item onclick={handleCopyToClipboard}><Clipboard />Copy Content</DropdownMenu.Item>
			<DropdownMenu.Item onclick={() => handleCopyContentAs('markdown')}>MD Copy as Markdown</DropdownMenu.Item>
			<DropdownMenu.Item onclick={() => handleCopyContentAs('json')}><Braces />Copy as JSON</DropdownMenu.Item>
		</DropdownMenu.Content>
	</DropdownMenu.Sub>
{/snippet}

{#snippet aiMenuItem()}
	{#if useAI()}
		<DropdownMenu.Item onmousedown={(e: MouseEvent) => e.preventDefault()} onclick={handleAIHighlight}>
			<Sparkles />
			<span class="bg-linear-to-r from-blue-500 via-purple-500 to-pink-500 bg-clip-text font-bold text-transparent">Edit With AI</span>
		</DropdownMenu.Item>
	{/if}
{/snippet}

{#snippet dragMenuContent()}
	<DropdownMenu.Content class="w-fit" portalProps={{ to: element }}>
		<DropdownMenu.Group>
			<DropdownMenu.GroupHeading class="text-muted-foreground capitalize">{currentNode?.type.name}</DropdownMenu.GroupHeading>
			{@render aiMenuItem()}
			{@render turnIntoMenu()}
		</DropdownMenu.Group>
		{@render colorsMenu()}
		{@render alignmentMenu()}
		<DropdownMenu.Separator />
		<DropdownMenu.Item onclick={insertNode}><Plus />Insert Next</DropdownMenu.Item>
		<DropdownMenu.Item onclick={handleRemoveFormatting}><RemoveFormatting />Remove Formatting</DropdownMenu.Item>
		<DropdownMenu.Separator />
		<DropdownMenu.Item onclick={handleDuplicate}><Duplicate />Duplicate</DropdownMenu.Item>
		{@render copyAsMenu()}
		<DropdownMenu.Separator />
		<DropdownMenu.Item onclick={handleDelete}><Delete class="text-destructive" />Delete</DropdownMenu.Item>
	</DropdownMenu.Content>
{/snippet}

{#snippet extendedMenu()}
	<DropdownMenu.Root bind:open>
		<DropdownMenu.Trigger class="sr-only"><span>Drag Handle</span></DropdownMenu.Trigger>
		{@render dragMenuContent()}
	</DropdownMenu.Root>
{/snippet}

<div bind:this={element} class={cn('z-0!', className)} style="visibility: hidden;">
	<Button variant="ghost" class="z-0! size-7! rounded-sm opacity-60 hover:opacity-100 focus-visible:opacity-100 active:opacity-100" onclick={() => (open = !open)}>
		<GripVertical />
	</Button>
	{#if type === 'extended'}{@render extendedMenu()}{/if}
</div>
