<script lang="ts">
	import { Button, buttonVariants } from '$lib/components/ui/button/index.js';
	import * as DropdownMenu from '$lib/components/ui/dropdown-menu/index.js';
	import { cn } from '$lib/utils.js';
	import AlignCenter from '@lucide/svelte/icons/text-align-center';
	import AlignLeft from '@lucide/svelte/icons/text-align-start';
	import AlignRight from '@lucide/svelte/icons/text-align-end';
	import Captions from '@lucide/svelte/icons/captions';
	import CopyIcon from '@lucide/svelte/icons/copy';
	import EllipsisVertical from '@lucide/svelte/icons/ellipsis-vertical';
	import Fullscreen from '@lucide/svelte/icons/fullscreen';
	import Trash from '@lucide/svelte/icons/trash-2';
	import type { NodeViewProps } from '@tiptap/core';
	import { onDestroy, onMount, type Snippet } from 'svelte';
	import { duplicateContent } from '../../utils.js';
	import strings from '../../strings.js';
	import { NodeViewWrapper } from '../../tiptap/index.js';

	interface MediaExtendedProps extends NodeViewProps {
		children: Snippet<[]>;
		mediaRef?: HTMLElement;
	}

	const { node, editor, selected, deleteNode, updateAttributes, children, mediaRef = $bindable() }: MediaExtendedProps = $props();

	const MIN_WIDTH = 20;
	const MAX_WIDTH = 100;
	const ALIGN_OPTIONS = [
		{ value: 'left', icon: AlignLeft, title: strings.extension.media.alignLeft },
		{ value: 'center', icon: AlignCenter, title: strings.extension.media.alignCenter },
		{ value: 'right', icon: AlignRight, title: strings.extension.media.alignRight }
	] as const;

	let nodeRef = $state<HTMLElement>();
	let resizing = $state(false);
	let resizingInitialWidthPercent = $state(0);
	let resizingInitialMouseX = $state(0);
	let resizingPosition = $state<'left' | 'right'>('left');
	let openedMore = $state(false);

	const wrapperClass = $derived(cn(
		'relative my-4! flex flex-col rounded-md border border-transparent',
		selected && 'is-media-selected',
		node.attrs.align === 'left' && 'left-0 translate-x-0',
		node.attrs.align === 'center' && 'left-1/2 -translate-x-1/2',
		node.attrs.align === 'right' && 'left-full -translate-x-full'
	));
	const toolbarClass = $derived(cn(
		'absolute -top-2 left-[calc(50%-3rem)] z-50! flex items-center gap-1 rounded-md border bg-background/50 p-1 opacity-0 backdrop-blur-sm transition-opacity',
		!resizing && 'group-hover:opacity-100',
		openedMore && 'opacity-100'
	));
	const moreTriggerClass = buttonVariants({ variant: 'ghost', size: 'icon-xs' });

	function captureInitialWidth(clientX: number) {
		resizing = true;
		resizingInitialMouseX = clientX;
		if (!mediaRef || !nodeRef?.parentElement) return;
		resizingInitialWidthPercent = (mediaRef.offsetWidth / nodeRef.parentElement.offsetWidth) * 100;
	}

	function applyResize(clientX: number) {
		if (!resizing || !nodeRef?.parentElement) return;
		const dx = resizingPosition === 'left' ? resizingInitialMouseX - clientX : clientX - resizingInitialMouseX;
		const delta = (dx / nodeRef.parentElement.offsetWidth) * 100;
		const next = Math.max(Math.min(resizingInitialWidthPercent + delta, MAX_WIDTH), MIN_WIDTH);
		updateAttributes({ width: `${next}%` });
	}

	function handleStart(e: MouseEvent, position: 'left' | 'right') {
		e.preventDefault();
		resizingPosition = position;
		captureInitialWidth(e.clientX);
	}

	function handleTouchStart(e: TouchEvent, position: 'left' | 'right') {
		e.preventDefault();
		resizingPosition = position;
		captureInitialWidth(e.touches[0].clientX);
	}

	function endResize() {
		resizing = false;
		resizingInitialMouseX = 0;
		resizingInitialWidthPercent = 0;
	}

	function handleMouseMove(e: MouseEvent) {
		applyResize(e.clientX);
	}

	function handleTouchMove(e: TouchEvent) {
		applyResize(e.touches[0].clientX);
	}

	function addCaption() {
		if (node.attrs.title !== null && node.attrs.title.trim() !== '') return;
		updateAttributes({ title: strings.extension.media.captionPlaceholder });
	}

	function handleTitleChange(e: Event) {
		updateAttributes({ title: (e.target as HTMLInputElement).value });
	}

	const MENU_ACTIONS = [
		{ icon: Captions, label: strings.extension.media.caption, danger: false, run: addCaption },
		{ icon: CopyIcon, label: strings.extension.media.duplicate, danger: false, run: () => duplicateContent(editor, node) },
		{ icon: Fullscreen, label: strings.extension.media.fullscreen, danger: false, run: () => updateAttributes({ width: '100%' }) },
		{ icon: Trash, label: strings.extension.media.delete, danger: true, run: () => deleteNode() }
	];

	onMount(() => {
		nodeRef = document.getElementById('resizable-container-media') as HTMLDivElement;
		window.addEventListener('mousemove', handleMouseMove);
		window.addEventListener('mouseup', endResize);
		window.addEventListener('touchmove', handleTouchMove);
		window.addEventListener('touchend', endResize);
	});

	onDestroy(() => {
		window.removeEventListener('mousemove', handleMouseMove);
		window.removeEventListener('mouseup', endResize);
		window.removeEventListener('touchmove', handleTouchMove);
		window.removeEventListener('touchend', endResize);
	});
</script>

{#snippet captionInput()}
	{#if node.attrs.title !== null && node.attrs.title.trim() !== ''}
		<input value={node.attrs.title} type="text" class="my-1 w-full bg-transparent text-center text-sm text-muted-foreground outline-none" onchange={handleTitleChange} />
	{/if}
{/snippet}

{#snippet resizeHandle(side: 'left' | 'right')}
	{@const posClass = side === 'left' ? 'justify-start left-0' : 'justify-end right-0'}
	<div role="button" tabindex="0" aria-label={strings.extension.media.back} class={`absolute inset-y-0 z-20 flex w-5 cursor-col-resize items-center p-2 ${posClass}`} onmousedown={(e: MouseEvent) => handleStart(e, side)} ontouchstart={(e: TouchEvent) => handleTouchStart(e, side)}>
		<div class="z-20 h-16 w-1 rounded-xl border bg-muted opacity-0 transition-all group-hover:opacity-100"></div>
	</div>
{/snippet}

{#snippet alignButton(opt: (typeof ALIGN_OPTIONS)[number])}
	{@const Icon = opt.icon}
	<Button variant="ghost" size="icon-xs" class={cn(node.attrs.align === opt.value && 'bg-muted')} onclick={() => updateAttributes({ align: opt.value })} title={opt.title}>
		<Icon />
	</Button>
{/snippet}

{#snippet menuItem(action: (typeof MENU_ACTIONS)[number])}
	{@const Icon = action.icon}
	<DropdownMenu.Item onclick={action.run} class={action.danger ? 'text-destructive' : ''}>
		<Icon />
		{action.label}
	</DropdownMenu.Item>
{/snippet}

{#snippet moreMenu()}
	<DropdownMenu.Root bind:open={openedMore} onOpenChange={(v: boolean) => (openedMore = v)}>
		<DropdownMenu.Trigger class={moreTriggerClass} title={strings.extension.media.moreOptions}>
			<EllipsisVertical />
		</DropdownMenu.Trigger>
		<DropdownMenu.Content align="start" class="mt-1 overflow-auto text-sm">
			{#each MENU_ACTIONS as action (action.label)}{@render menuItem(action)}{/each}
		</DropdownMenu.Content>
	</DropdownMenu.Root>
{/snippet}

{#snippet editOverlay()}
	{#if editor.isEditable}
		{@render resizeHandle('left')}
		{@render resizeHandle('right')}
		<div class={toolbarClass}>
			{#each ALIGN_OPTIONS as opt (opt.value)}{@render alignButton(opt)}{/each}
			{@render moreMenu()}
		</div>
	{/if}
{/snippet}

<NodeViewWrapper id="resizable-container-media" class={wrapperClass} style={`width: ${node.attrs.width}`}>
	<div class="group relative flex flex-col rounded-md">
		{@render children()}
		{@render captionInput()}
		{@render editOverlay()}
	</div>
</NodeViewWrapper>
