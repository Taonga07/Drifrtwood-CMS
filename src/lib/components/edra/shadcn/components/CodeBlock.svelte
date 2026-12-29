<script lang="ts">
	import { Button, buttonVariants } from '$lib/components/ui/button/index.js';
	import { NodeViewContent, NodeViewWrapper, type NodeViewProps } from '../../tiptap/index.js';
	import * as Popover from '$lib/components/ui/popover/index.js';
	import Check from '@lucide/svelte/icons/check';
	import Copy from '@lucide/svelte/icons/copy';
	import * as Command from '$lib/components/ui/command/index.js';
	import { cn } from '$lib/utils.js';
	import strings from '../../strings.js';
	import { Sparkle } from '@lucide/svelte';
	import Tooltip from './Tooltip.svelte';

	const { editor, node, updateAttributes, extension, getPos }: NodeViewProps = $props();

	let preRef = $state<HTMLPreElement>();
	let isCopying = $state(false);
	const languages: string[] = $derived(extension.options.lowlight.listLanguages().sort());
	let defaultLanguage = $derived<string>(node.attrs.language ?? 'plaintext');
	const portal = { disabled: true, to: undefined };
	const langTriggerClass = buttonVariants({ variant: 'ghost', size: 'sm', class: 'text-muted-foreground capitalize' });

	const changeLanguage = (language: string) => {
		updateAttributes({ language });
		defaultLanguage = language;
	};

	function copyCode() {
		if (!preRef) return;
		isCopying = true;
		navigator.clipboard.writeText(preRef.innerText);
		setTimeout(() => (isCopying = false), 1000);
	}

	function stopEvent(e: Event) {
		e.preventDefault();
		e.stopPropagation();
	}

	function convertToMermaid() {
		const pos = getPos();
		if (typeof pos !== 'number') return;
		const content = [{ type: 'text', text: node.textContent || '' }];
		editor.chain().focus().deleteRange({ from: pos, to: pos + node.nodeSize }).insertContentAt(pos, { type: 'mermaid', content }).run();
	}
</script>

{#snippet langItem(language: string)}
	<Command.Item value={language} onSelect={() => changeLanguage(language)} onclick={() => changeLanguage(language)} class="text-primary capitalize">
		<Check class={cn(language !== defaultLanguage && 'invisible')} />
		{language}
	</Command.Item>
{/snippet}

{#snippet langGroup()}
	<Command.Group value="languages">
		{#each languages as language (language)}{@render langItem(language)}{/each}
	</Command.Group>
{/snippet}

{#snippet langCommand()}
	<Command.Root class="p-0!">
		<Command.Input placeholder={strings.extension.code.searchLanguagePlaceholder} />
		<Command.List>
			<Command.Empty>{strings.extension.code.searchLanguageEmpty}</Command.Empty>
			{@render langGroup()}
		</Command.List>
	</Command.Root>
{/snippet}

{#snippet langPicker()}
	<Popover.Root>
		<Tooltip tooltip="Change Language">
			<Popover.Trigger contenteditable="false" disabled={!editor.isEditable} class={langTriggerClass}>{defaultLanguage}</Popover.Trigger>
		</Tooltip>
		<Popover.Content class="max-h-96 w-42 p-0! text-primary!" portalProps={portal} onCloseAutoFocus={stopEvent} onEscapeKeydown={stopEvent}>
			{@render langCommand()}
		</Popover.Content>
	</Popover.Root>
{/snippet}

{#snippet mermaidButton()}
	{#if defaultLanguage.toLowerCase() === 'mermaid'}
		<Tooltip tooltip="Convert to Mermaid Diagram">
			<Button variant="ghost" size="icon-xs" class="print:hidden" onclick={convertToMermaid}><Sparkle /></Button>
		</Tooltip>
	{/if}
{/snippet}

{#snippet copyButton()}
	<Button variant="ghost" size="icon-xs" class="text-muted-foreground print:hidden" onclick={copyCode}>
		{#if isCopying}<Check class="text-green-500" />{:else}<Copy />{/if}
	</Button>
{/snippet}

<NodeViewWrapper class="my-4 rounded-lg bg-muted pb-4 dark:bg-muted/20">
	<div class="mx-2 flex items-center justify-end gap-2 print:justify-start" contenteditable="false">
		{@render mermaidButton()}
		{@render langPicker()}
		{@render copyButton()}
	</div>
	<pre bind:this={preRef} draggable={false} spellcheck="false">
		<NodeViewContent as="code" class={`language-${defaultLanguage}`} {...node.attrs} />
	</pre>
</NodeViewWrapper>
