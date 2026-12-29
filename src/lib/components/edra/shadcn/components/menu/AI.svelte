<script lang="ts">
	import { BubbleMenu, getEditor, removeAIHighlight, useEditorTransaction } from '../../../tiptap/index.js';
	import { toast } from 'svelte-sonner';
	import {
		AIState,
		CONTINUE_WRITING_PROMPT,
		FIX_GRAMMAR_PROMPT,
		IMPROVE_WRITING_PROMPT,
		MAKE_LONGER_PROMPT,
		MAKE_SHORTER_PROMPT,
		SIMPLIFY_LANGUAGE_PROMPT,
		SOLVE_PROBLEM_PROMPT,
		SUMMARIZE_PROMPT
	} from '../../../commands/index.js';
	import { fade, slide } from 'svelte/transition';
	import {
		Sparkle, Check, CornerDownLeft, Copy, RotateCcw, Trash2, Brain,
		ArrowDownWideNarrow, CheckCheck, Feather, PenLine, RefreshCcwDot,
		Sparkles, TextWrap, Send
	} from '@lucide/svelte';
	import type { Editor as CoreEditor } from '@tiptap/core';
	import { Button } from '$lib/components/ui/button/index.js';

	type PromptKind = 'shorter' | 'longer' | 'summarize' | 'grammer' | 'continue' | 'solve' | 'improve' | 'simplify';
	const PROMPTS: Record<PromptKind, (text: string) => string> = {
		shorter: MAKE_SHORTER_PROMPT,
		longer: MAKE_LONGER_PROMPT,
		summarize: SUMMARIZE_PROMPT,
		grammer: FIX_GRAMMAR_PROMPT,
		continue: CONTINUE_WRITING_PROMPT,
		solve: SOLVE_PROBLEM_PROMPT,
		improve: IMPROVE_WRITING_PROMPT,
		simplify: SIMPLIFY_LANGUAGE_PROMPT
	};

	let inputTag = $state<HTMLTextAreaElement | null>(null);
	const editor = getEditor();
	const transaction = useEditorTransaction(editor);

	let inputValue = $state('');
	let aiState = $state(AIState.Idle);
	let aiResponse = $state('');
	let activeOptionIndex = $state(0);
	let generating = $state(false);
	let originalFrom = $state(0);
	let aiContentFrom = $state(0);
	let aiContentTo = $state(0);
	let lastPrompt = $state('');
	let updateTimer: ReturnType<typeof setTimeout> | null = null;

	const activeCallAI = $derived(
		editor.extensionManager.extensions.find((e) => e.name === 'ai-highlight')?.options?.callAI
	);
	const bubbleOptions = {
		strategy: 'absolute' as const,
		autoPlacement: { allowedPlacements: ['bottom-start', 'top-start'] as ('bottom-start' | 'top-start')[] },
		scrollTarget: editor.view.dom.parentElement ?? window,
		onShow() {
			activeOptionIndex = 0;
			inputTag?.focus({ preventScroll: true });
		},
		onHide() {
			inputTag?.blur();
		}
	};

	function isAIActive() {
		void transaction.version;
		return editor.isActive('ai-highlight');
	}

	function shouldShow(props: { editor: CoreEditor; view: unknown }) {
		if (!props.editor || !props.editor.isEditable || props.editor.isDestroyed) return false;
		if (!props.view || props.editor.view.dragging) return false;
		if (aiState === AIState.Confirmation || props.editor.isActive('ai-highlight')) return true;
		removeAIHighlight(props.editor);
		aiState = AIState.Idle;
		aiResponse = '';
		return false;
	}

	function getAIHighlightedText(): string | undefined {
		void transaction.version;
		const range = { from: -1, to: -1 };
		editor.state.doc.descendants((node, pos) => {
			if (!node.marks.some((mark) => mark.type.name === 'ai-highlight')) return;
			if (range.from === -1) range.from = pos;
			range.to = pos + node.nodeSize;
		});
		if (range.from === -1 || range.to === -1) return undefined;
		const slice = editor.view.state.doc.cut(range.from, range.to);
		return editor.markdown ? editor.markdown.serialize(slice.toJSON()) : editor.state.doc.textBetween(range.from, range.to);
	}

	async function processText(type: PromptKind) {
		const id = Symbol('AI_THINKING_TOAST').toString();
		const selectedText = getAIHighlightedText();
		if (!selectedText?.trim()) {
			toast.error('Can not get the selected content from editor', { id });
			return;
		}
		try {
			aiState = AIState.Confirmation;
			await generateAIContent(PROMPTS[type](selectedText));
		} catch (error) {
			aiState = AIState.Idle;
			console.error(error);
			toast.error('Something went wrong! Check console.', { id });
		}
	}

	async function handleSubmit(e?: Event) {
		e?.preventDefault();
		if (!inputValue.trim()) return;
		const text = getAIHighlightedText() || '';
		try {
			const prompt = `${text}\n\n\n${inputValue}`;
			inputValue = '';
			if (inputTag) inputTag.style.height = 'auto';
			aiState = AIState.Confirmation;
			await generateAIContent(prompt);
		} catch (error) {
			aiState = AIState.Idle;
			console.error(error);
			toast.error('Something went wrong! Check console.');
		}
	}

	function handleStreamError(error: Error) {
		toast.error('Something went wrong when calling AI.', { description: error.message });
		console.error(error);
		cleanupAIContent();
		aiState = AIState.Idle;
		aiResponse = '';
		generating = false;
	}

	function initStreamRange(isRetry: boolean) {
		if (isRetry) { aiContentTo = aiContentFrom; return; }
		const { from, to } = editor.state.selection;
		originalFrom = from;
		const resolved = editor.state.doc.resolve(to);
		aiContentFrom = resolved.after(Math.min(resolved.depth, 1) || 1);
		aiContentTo = aiContentFrom;
	}

	async function generateAIContent(prompt: string, isRetry = false) {
		void transaction.version;
		generating = true;
		lastPrompt = prompt;
		aiResponse = '';
		initStreamRange(isRetry);
		const onChunk = (chunk: string) => { aiResponse += chunk; scheduleEditorUpdate(); };
		try {
			if (activeCallAI) await activeCallAI(prompt, onChunk, handleStreamError);
			flushEditorUpdate();
		} finally {
			generating = false;
		}
	}

	function scheduleEditorUpdate() {
		if (updateTimer) return;
		updateTimer = setTimeout(() => { flushEditorUpdate(); updateTimer = null; }, 100);
	}

	function insertStreamingResponse() {
		const target = aiContentFrom >= aiContentTo ? aiContentFrom : { from: aiContentFrom, to: aiContentTo };
		editor.chain().command(({ tr }) => { tr.setMeta('addToHistory', false); return true; }).insertContentAt(target, aiResponse, { contentType: 'markdown' }).run();
	}

	function applyHighlightMark() {
		const tr = editor.state.tr;
		tr.setMeta('addToHistory', false);
		tr.addMark(aiContentFrom, aiContentTo, editor.state.schema.marks['ai-highlight'].create({ color: 'var(--color-muted)' }));
		editor.view.dispatch(tr);
		if (aiContentTo > 1) editor.commands.setTextSelection(aiContentTo - 1);
	}

	function flushEditorUpdate() {
		void transaction.version;
		if (updateTimer) { clearTimeout(updateTimer); updateTimer = null; }
		if (!aiResponse) return;
		try {
			const oldSize = editor.state.doc.content.size;
			insertStreamingResponse();
			aiContentTo = editor.state.doc.content.size - (oldSize - aiContentTo);
			applyHighlightMark();
		} catch (error) {
			console.error('Error updating editor with AI content:', error);
		}
	}

	function cleanupAIContent() {
		void transaction.version;
		if (aiContentFrom >= aiContentTo) return;
		try {
			editor.chain().command(({ tr }) => { tr.setMeta('addToHistory', false); return true; }).deleteRange({ from: aiContentFrom, to: aiContentTo }).run();
			aiContentTo = aiContentFrom;
		} catch (error) {
			console.error('Error cleaning up AI content:', error);
		}
	}

	function resetIdle() {
		removeAIHighlight(editor);
		aiState = AIState.Idle;
		aiResponse = '';
	}

	function replaceSelection() {
		void transaction.version;
		try {
			const response = aiResponse;
			editor.chain().deleteRange({ from: originalFrom, to: aiContentTo }).run();
			editor.chain().insertContentAt(originalFrom, response, { contentType: 'markdown' }).run();
			resetIdle();
		} catch (error) {
			console.error(error);
			toast.error('Unable to replace. Copy content and paste manually.');
		}
	}

	function copyToClipboard() {
		window.navigator.clipboard.writeText(aiResponse);
		toast.success('Copied to clipboard');
	}

	function retry() {
		cleanupAIContent();
		aiResponse = '';
		if (lastPrompt) generateAIContent(lastPrompt, true);
	}

	function discardChanges() {
		cleanupAIContent();
		resetIdle();
	}

	function closeAI() {
		generating = false;
		cleanupAIContent();
		resetIdle();
		lastPrompt = '';
	}

	const quickActions = [
		{ id: 'improve', label: 'Improve writing', icon: Sparkles, handler: () => processText('improve') },
		{ id: 'grammer', label: 'Fix spelling & grammar', icon: CheckCheck, handler: () => processText('grammer') },
		{ id: 'shorter', label: 'Make shorter', icon: ArrowDownWideNarrow, handler: () => processText('shorter') },
		{ id: 'longer', label: 'Make longer', icon: TextWrap, handler: () => processText('longer') },
		{ id: 'simplify', label: 'Simplify language', icon: Feather, handler: () => processText('simplify') },
		{ id: 'summarize', label: 'Summarize', icon: RefreshCcwDot, handler: () => processText('summarize') },
		{ id: 'continue', label: 'Continue writing', icon: PenLine, handler: () => processText('continue') },
		{ id: 'solve', label: 'Solve problem', icon: Brain, handler: () => processText('solve') }
	];

	const CONFIRM_ACTIONS = [
		{ label: 'Replace', icon: Check, variant: 'default' as const, run: replaceSelection },
		{ label: 'Insert', icon: CornerDownLeft, variant: 'outline' as const, run: resetIdle },
		{ label: 'Copy', icon: Copy, variant: 'outline' as const, run: copyToClipboard },
		{ label: 'Retry', icon: RotateCcw, variant: 'outline' as const, run: retry },
		{ label: 'Discard', icon: Trash2, variant: 'destructive' as const, run: discardChanges }
	];

	function scrollActiveOptionIntoView() {
		setTimeout(() => document.querySelector('.quick-action-active')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 0);
	}

	function handleQuickActionKey(event: KeyboardEvent) {
		if (event.key === 'ArrowDown') {
			event.preventDefault();
			activeOptionIndex = (activeOptionIndex + 1) % quickActions.length;
			scrollActiveOptionIntoView();
		} else if (event.key === 'ArrowUp') {
			event.preventDefault();
			activeOptionIndex = (activeOptionIndex - 1 + quickActions.length) % quickActions.length;
			scrollActiveOptionIntoView();
		} else if (event.key === 'Enter') {
			event.preventDefault();
			quickActions[activeOptionIndex].handler();
		}
	}

	function handleKeydown(event: KeyboardEvent) {
		if (!isAIActive() && aiState !== AIState.Confirmation) return;
		if (event.key === 'Escape') { event.preventDefault(); closeAI(); return; }
		if (aiState !== AIState.Idle) return;
		if (isAIActive() && !inputValue.trim().length) { handleQuickActionKey(event); return; }
		if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); handleSubmit(); }
	}

	function handleInput(e: Event) {
		const target = e.target as HTMLTextAreaElement;
		target.style.height = `${target.scrollHeight}px`;
	}
</script>

<svelte:document onkeydown={handleKeydown} />

{#snippet MenuButton(action: (typeof quickActions)[0], idx: number)}
	{@const Icon = action.icon}
	{@const activeClass = activeOptionIndex === idx ? 'quick-action-active bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'}
	<button onclick={action.handler} class={`group/dropdown-menu-item relative flex w-full cursor-default items-center gap-1.5 rounded-md px-1.5 py-1 text-sm outline-hidden transition-colors select-none focus:bg-accent focus:text-accent-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 ${activeClass}`}>
		<Icon />
		<span class="ml-2 flex-1 text-start font-medium">{action.label}</span>
		{#if activeOptionIndex === idx}<span class="rounded-sm bg-muted/75 px-1 text-muted-foreground">Enter</span>{/if}
	</button>
{/snippet}

{#snippet quickActionList()}
	<div transition:slide={{ axis: 'y', duration: 250 }} class="flex max-h-72 flex-col overflow-y-auto p-1.5">
		{#each quickActions as action, idx (action.id)}{@render MenuButton(action, idx)}{/each}
	</div>
{/snippet}

{#snippet idlePanel()}
	<div class="flex w-xl flex-col overflow-hidden rounded-xl border shadow-2xl backdrop-blur-2xl">
		<form class="flex items-start px-3 py-3" onsubmit={handleSubmit}>
			<textarea bind:value={inputValue} bind:this={inputTag} oninput={handleInput} rows={1} placeholder="Ask AI anything..." class="h-auto max-h-40 w-full resize-none border-0 outline-hidden"></textarea>
			<Button type="submit" size="icon-lg" class="rounded-full"><Send /></Button>
		</form>
		{#if isAIActive() && !inputValue.trim().length}{@render quickActionList()}{/if}
	</div>
{/snippet}

{#snippet loadingDots()}
	<div class="flex h-5 items-center space-x-0.5">
		{#each Array(3) as id, i (i)}<div data-ball-number={id} class="dot h-1.25 w-1.25 rounded-full bg-primary" style:animation-delay="{i * 160}ms"></div>{/each}
		<span class="sr-only">Loading</span>
	</div>
{/snippet}

{#snippet streamingBadge()}
	<div transition:fade class="animated-gradient-border rounded p-0.5">
		<div class="flex items-center gap-2 rounded-md bg-popover p-1">
			<Sparkle class="size-4!" />
			<span class="bg-linear-to-r from-blue-500 via-purple-500 to-pink-500 bg-clip-text font-semibold text-transparent">AI is writing</span>
			{@render loadingDots()}
		</div>
	</div>
{/snippet}

{#snippet confirmBar()}
	<div transition:fade class="flex items-center justify-between gap-2 rounded-lg border p-2 shadow-2xl">
		{#each CONFIRM_ACTIONS as act (act.label)}
			{@const Icon = act.icon}
			<Button variant={act.variant} size="sm" onclick={act.run}><Icon />{act.label}</Button>
		{/each}
	</div>
{/snippet}

<BubbleMenu {editor} pluginKey="ai-bubble-menu" {shouldShow} class="absolute z-100 flex max-h-120 max-w-3xl flex-col rounded-lg bg-popover/75 p-0 backdrop-blur-2xl transition-[height] duration-500" options={bubbleOptions}>
	{#if aiState === AIState.Idle}
		{@render idlePanel()}
	{:else if generating}
		{@render streamingBadge()}
	{:else}
		{@render confirmBar()}
	{/if}
</BubbleMenu>

<style>
	@property --angle {
		syntax: '<angle>';
		inherits: false;
		initial-value: 0deg;
	}
	@keyframes rotate {
		to { --angle: 360deg; }
	}
	.animated-gradient-border {
		background: conic-gradient(from var(--angle), #e50909, #c8b207, #e608e6, #6eec07);
		animation: rotate 3s linear infinite;
		border-radius: 12px !important;
	}
	.dot {
		animation: bounce-dots 1.4s ease-in-out infinite;
	}
	@keyframes bounce-dots {
		0%, 100% { transform: translateY(0); opacity: 0.35; }
		50% { transform: translateY(-4px); opacity: 1; }
	}
</style>
