<script lang="ts">
	import { quickcolors } from '../../../utils.ts';
	import { buttonVariants } from '$lib/components/ui/button/index.js';
	import * as DropdownMenu from '$lib/components/ui/dropdown-menu/index.js';
	import { cn } from '$lib/utils.js';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import Check from '@lucide/svelte/icons/check';
	import Tooltip from '../Tooltip.svelte';
	import { getEditor, useEditorState } from '../../../tiptap/index.js';

	type QuickColor = (typeof quickcolors)[number];

	let open = $state(false);
	const editor = getEditor();
	const editorState = useEditorState({
		editor,
		selector: ({ editor }) => ({
			currentColor: editor.getAttributes('textStyle').color,
			currentHighlight: editor.getAttributes('highlight').color
		})
	});
	const triggerClass = buttonVariants({ variant: 'ghost', size: 'icon', class: cn('gap-0.5') });
	const triggerStyle = $derived(`color: ${$editorState.currentColor || ''}; background-color: ${$editorState.currentHighlight || ''};`);
	const portal = { to: editor.view.dom.parentElement ?? undefined };

	function isTextActive(color: QuickColor) {
		return color.value === '' ? !$editorState.currentColor : $editorState.currentColor === color.value;
	}

	function isBgActive(color: QuickColor) {
		return color.value === '' ? !$editorState.currentHighlight : $editorState.currentHighlight === `${color.value}50`;
	}

	function applyTextColor(color: QuickColor) {
		const chain = editor.chain().focus();
		if (color.value === '' || color.label === 'Default') chain.unsetColor().run();
		else chain.setColor(color.value).run();
	}

	function applyBgColor(color: QuickColor) {
		const chain = editor.chain().focus();
		if (color.value === '' || color.label === 'Default') chain.unsetHighlight().run();
		else chain.setHighlight({ color: `${color.value}50` }).run();
	}
</script>

{#snippet textColorItem(color: QuickColor)}
	<DropdownMenu.Item title={color.label} class="flex cursor-pointer items-center justify-between" onclick={() => applyTextColor(color)}>
		<div class="flex items-center gap-2">
			<span class="w-4 text-center font-bold" style={color.value ? `color: ${color.value};` : ''}>A</span>
			<span class="capitalize">{color.label}</span>
		</div>
		{#if isTextActive(color)}<Check class="size-4 text-muted-foreground" />{/if}
	</DropdownMenu.Item>
{/snippet}

{#snippet bgColorItem(color: QuickColor)}
	<DropdownMenu.Item title={color.label} class="flex cursor-pointer items-center justify-between" onclick={() => applyBgColor(color)}>
		<div class="flex items-center gap-2">
			<span class="size-4 rounded-full border" style={`background-color: ${color.value ? `${color.value}50` : 'transparent'};`}></span>
			<span class="capitalize">{color.label}</span>
		</div>
		{#if isBgActive(color)}<Check class="size-4 text-muted-foreground" />{/if}
	</DropdownMenu.Item>
{/snippet}

{#snippet colorGroups()}
	<DropdownMenu.Group>
		<DropdownMenu.Label>Text Colors</DropdownMenu.Label>
		{#each quickcolors as color (color.label)}{@render textColorItem(color)}{/each}
	</DropdownMenu.Group>
	<DropdownMenu.Separator />
	<DropdownMenu.Group>
		<DropdownMenu.Label>Background Colors</DropdownMenu.Label>
		{#each quickcolors as color (color.label)}{@render bgColorItem(color)}{/each}
	</DropdownMenu.Group>
{/snippet}

<DropdownMenu.Root bind:open>
	<Tooltip tooltip="Quick Colors">
		<DropdownMenu.Trigger class={triggerClass} style={triggerStyle}>
			<span>A</span>
			<ChevronDown class="size-2! text-muted-foreground" />
		</DropdownMenu.Trigger>
	</Tooltip>
	<DropdownMenu.Content class="max-h-96 min-w-48 overflow-auto rounded-lg duration-300" portalProps={portal}>
		{@render colorGroups()}
	</DropdownMenu.Content>
</DropdownMenu.Root>
