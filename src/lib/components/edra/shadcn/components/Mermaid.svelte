<script lang="ts">
	import { onMount, onDestroy, tick } from 'svelte';
	import type { NodeViewProps } from '@tiptap/core';
	import mermaid from 'mermaid';
	import { Button } from '$lib/components/ui/button/index.js';
	import * as Tabs from '$lib/components/ui/tabs/index.js';
	import { cn } from '$lib/utils.js';
	import Workflow from '@lucide/svelte/icons/workflow';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Copy from '@lucide/svelte/icons/copy';
	import Check from '@lucide/svelte/icons/check';
	import Eye from '@lucide/svelte/icons/eye';
	import Code from '@lucide/svelte/icons/code';
	import Columns2 from '@lucide/svelte/icons/columns-2';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import { NodeViewWrapper } from '../../tiptap/index.js';
	import Tooltip from './Tooltip.svelte';
	import { Download } from '@lucide/svelte';

	const { node, editor, getPos }: NodeViewProps = $props();
	const code = $derived(node.textContent);
	const MODES = [
		{ value: 'code', icon: Code },
		{ value: 'both', icon: Columns2 },
		{ value: 'preview', icon: Eye }
	] as const;

	let editCode = $state('');
	let isEditing = $state(false);
	let mode = $state<'both' | 'code' | 'preview'>('both');
	let copied = $state(false);
	let container: HTMLDivElement | null = $state(null);
	let previewContainer: HTMLDivElement | null = $state(null);
	let error: string | null = $state(null);
	let isRendering = $state(false);
	let debounceTimer: ReturnType<typeof setTimeout> | undefined;
	let renderCounter = 0;

	const lineCount = $derived((isEditing ? editCode : code)?.split('\n').length ?? 0);

	async function renderMermaid(target: HTMLDivElement | null, source: string) {
		if (!target || !source.trim()) {
			if (target) target.innerHTML = '';
			error = null;
			return;
		}
		const thisRender = ++renderCounter;
		isRendering = true;
		const id = `mermaid-${crypto.randomUUID().slice(0, 8)}`;
		try {
			const { svg, bindFunctions } = await mermaid.render(id, source);
			if (thisRender !== renderCounter) return;
			target.innerHTML = svg;
			bindFunctions?.(target);
			error = null;
		} catch (err) {
			if (thisRender !== renderCounter) return;
			const msg = (err as Error).message || '';
			error = msg.replace(/[\s\S]*?Syntax error in text[\s\S]*?mermaid version[\s\S]*$/m, '').trim() || msg || 'Failed to render diagram';
			document.getElementById(id)?.remove();
		} finally {
			if (thisRender === renderCounter) isRendering = false;
		}
	}

	function debouncedRender(target: HTMLDivElement | null, source: string, delay = 400) {
		if (debounceTimer) clearTimeout(debounceTimer);
		debounceTimer = setTimeout(() => renderMermaid(target, source), delay);
	}

	$effect(() => {
		if (!isEditing && code !== undefined && container) debouncedRender(container, code, 300);
	});

	$effect(() => {
		if (isEditing && (mode === 'both' || mode === 'preview') && previewContainer && editCode) debouncedRender(previewContainer, editCode, 500);
	});

	onMount(() => {
		if (container && code) renderMermaid(container, code);
	});

	onDestroy(() => {
		if (debounceTimer) clearTimeout(debounceTimer);
	});

	function enterEditMode() {
		if (!editor.isEditable) return;
		editCode = code;
		isEditing = true;
		error = null;
	}

	function handleSave() {
		const trimmed = editCode.trim();
		const from = getPos() ?? 0;
		const range = { from, to: from + node.nodeSize };
		if (!trimmed) editor.chain().focus().deleteRange(range).run();
		else editor.chain().focus().insertContentAt(range, { type: 'mermaid', content: [{ type: 'text', text: trimmed }] }).run();
		isEditing = false;
	}

	function handleCancel() {
		isEditing = false;
		error = null;
	}

	function handleEditorKeydown(e: KeyboardEvent) {
		if (e.key === 'Escape') { e.preventDefault(); handleCancel(); return; }
		if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); handleSave(); return; }
		if (e.key !== 'Tab') return;
		e.preventDefault();
		const el = e.target as HTMLTextAreaElement;
		const start = el.selectionStart;
		editCode = editCode.slice(0, start) + '  ' + editCode.slice(el.selectionEnd);
		tick().then(() => { el.selectionStart = el.selectionEnd = start + 2; });
	}

	async function copyCode() {
		const source = isEditing ? editCode : code;
		if (!source) return;
		await navigator.clipboard.writeText(source);
		copied = true;
		setTimeout(() => (copied = false), 2000);
	}

	function downloadImage() {
		const svgEl = container?.querySelector('svg');
		if (!svgEl) return;
		const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svgEl)], { type: 'image/svg+xml;charset=utf-8' }));
		const rect = svgEl.getBoundingClientRect();
		const width = svgEl.viewBox?.baseVal?.width || rect.width || 800;
		const height = svgEl.viewBox?.baseVal?.height || rect.height || 600;
		const dpr = window.devicePixelRatio || 1;
		const img = new Image();
		img.onload = () => exportCanvasPng(img, width, height, dpr, url);
		img.src = url;
	}

	function exportCanvasPng(img: HTMLImageElement, width: number, height: number, dpr: number, url: string) {
		const canvas = document.createElement('canvas');
		canvas.width = width * dpr;
		canvas.height = height * dpr;
		const ctx = canvas.getContext('2d');
		if (!ctx) return;
		ctx.scale(dpr, dpr);
		ctx.fillRect(0, 0, width, height);
		ctx.drawImage(img, 0, 0, width, height);
		const link = document.createElement('a');
		link.href = canvas.toDataURL('image/png');
		link.download = 'mermaid-diagram.png';
		document.body.appendChild(link);
		link.click();
		document.body.removeChild(link);
		URL.revokeObjectURL(url);
	}
</script>

{#snippet modeTrigger(m: (typeof MODES)[number])}
	{@const Icon = m.icon}
	<Tabs.Trigger value={m.value} class="px-2 py-1"><Icon /></Tabs.Trigger>
{/snippet}

{#snippet modeTabs()}
	<Tabs.Root bind:value={mode}>
		<Tabs.List>
			{#each MODES as m (m.value)}{@render modeTrigger(m)}{/each}
		</Tabs.List>
	</Tabs.Root>
{/snippet}

{#snippet copyIcon()}
	{#if copied}<Check class="text-green-500" />{:else}<Copy />{/if}
{/snippet}

{#snippet editToolbar()}
	<div class="flex items-center justify-between border-b bg-muted/30 px-3 py-1.5">
		<div class="flex items-center gap-2">
			<Workflow class="size-3.5 text-primary" />
			<span class="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">Mermaid</span>
			<span class="text-[10px] text-muted-foreground/50">{lineCount} lines</span>
		</div>
		<div class="flex items-center gap-1">
			{@render modeTabs()}
			<Button size="icon-sm" variant="ghost" onclick={copyCode} title="Copy code">{@render copyIcon()}</Button>
			<div class="mx-1 h-4 w-px bg-border"></div>
			<Button size="sm" variant="ghost" onclick={handleCancel}>Cancel</Button>
			<Button size="sm" onclick={handleSave}>Apply</Button>
		</div>
	</div>
{/snippet}

{#snippet codePane()}
	<div class={cn('relative min-h-0 flex-1', mode === 'both' && 'border-r')}>
		<textarea bind:value={editCode} onkeydown={handleEditorKeydown} placeholder="graph TD&#10;  A[Start] --> B[End]" spellcheck={false} class="mermaid-code-editor size-full resize-none border-none bg-muted/20 p-4 font-mono text-[13px] leading-relaxed text-foreground outline-none placeholder:text-muted-foreground/40"></textarea>
		<div class="absolute right-2 bottom-2 flex items-center gap-2 text-[9px] text-muted-foreground/50">
			<span>⌘↵ Apply</span>
			<span>Esc Cancel</span>
		</div>
	</div>
{/snippet}

{#snippet previewStatus()}
	{#if error}
		<div class="flex max-w-xs flex-col items-center gap-2 text-center">
			<div class="flex size-8 items-center justify-center rounded-lg bg-destructive/10"><TriangleAlert class="size-4 text-destructive" /></div>
			<p class="text-xs font-medium text-destructive">Syntax Error</p>
			<p class="max-h-24 overflow-auto font-mono text-[10px] leading-relaxed text-muted-foreground">{error}</p>
		</div>
	{:else if isRendering && !previewContainer?.innerHTML}
		<div class="flex flex-col items-center gap-2">
			<div class="size-5 animate-spin rounded-full border-2 border-muted-foreground/20 border-t-primary"></div>
			<span class="text-[10px] text-muted-foreground">Rendering...</span>
		</div>
	{/if}
{/snippet}

{#snippet previewPane()}
	<div class="relative flex min-h-0 flex-1 items-center justify-center overflow-auto bg-background p-6">
		{@render previewStatus()}
		<div bind:this={previewContainer} class={cn('mermaid-preview flex items-center justify-center [&_svg]:h-auto [&_svg]:max-w-full', error && 'hidden')}></div>
	</div>
{/snippet}

{#snippet editView()}
	<div class="flex h-112 w-full flex-col overflow-hidden rounded-lg border bg-background">
		{@render editToolbar()}
		<div class="flex min-h-0 flex-1 overflow-hidden">
			{#if mode === 'both' || mode === 'code'}{@render codePane()}{/if}
			{#if mode === 'both' || mode === 'preview'}{@render previewPane()}{/if}
		</div>
	</div>
{/snippet}

{#snippet hoverActions()}
	{#if editor.isEditable}
		<div class="absolute top-2 right-2 flex items-center gap-1 opacity-0 transition-opacity group-hover/preview:opacity-100">
			<Tooltip tooltip="Download Image"><Button size="icon-sm" variant="ghost" onclick={downloadImage} title="Download Image"><Download class="text-muted-foreground" /></Button></Tooltip>
			<Tooltip tooltip="Copy Code"><Button size="icon-sm" variant="ghost" onclick={copyCode} title="Copy code">{#if copied}<Check class="text-green-500" />{:else}<Copy class="text-muted-foreground" />{/if}</Button></Tooltip>
			<Tooltip tooltip="Edit Mode"><Button size="icon-sm" variant="ghost" onclick={enterEditMode} title="Edit diagram"><Pencil class="text-muted-foreground" /></Button></Tooltip>
		</div>
	{/if}
{/snippet}

{#snippet errorBanner()}
	<div class="flex items-center gap-2 border-t bg-destructive/5 px-4 py-2">
		<TriangleAlert class="size-3.5 shrink-0 text-destructive" />
		<p class="truncate text-xs text-destructive">{error}</p>
	</div>
{/snippet}

{#snippet diagramCard()}
	<div class="overflow-hidden rounded-lg border">
		<div bind:this={container} class="mermaid-container flex min-h-24 w-full items-center justify-center overflow-x-auto p-6 [&_svg]:mx-auto [&_svg]:h-auto [&_svg]:max-w-full"></div>
		{#if error}{@render errorBanner()}{/if}
	</div>
	{@render hoverActions()}
{/snippet}

{#snippet emptyDiagramBtn()}
	<button class="flex min-h-14 w-full items-center gap-2 rounded-lg border border-dashed bg-muted/30 p-4 transition-colors hover:bg-muted/50" onclick={enterEditMode}>
		<Workflow class="size-4 text-muted-foreground" />
		<span class="text-sm text-muted-foreground" contenteditable={false}>Click to add a Mermaid diagram</span>
	</button>
{/snippet}

{#snippet previewView()}
	<div class="group/preview relative w-full">
		{#if !code || code.trim() === ''}{@render emptyDiagramBtn()}{:else}{@render diagramCard()}{/if}
	</div>
{/snippet}

<NodeViewWrapper class="group relative my-4! flex w-full flex-col items-center overflow-hidden rounded-lg transition-all duration-200" contenteditable={false}>
	{#if isEditing}{@render editView()}{:else}{@render previewView()}{/if}
</NodeViewWrapper>
