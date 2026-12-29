<script lang="ts">
	import { Button } from '$lib/components/ui/button/index.js';
	import { Separator } from '$lib/components/ui/separator/index.js';
	import { commands } from '../../commands/index.js';
	import { addAIHighlight, getEditor, useEditorTransaction } from '../../tiptap/index.js';
	import { cn } from '$lib/utils.js';
	import { WandSparkles } from '@lucide/svelte';
	import Colors from './tools/Colors.svelte';
	import Export from './tools/Export.svelte';
	import Tooltip from './Tooltip.svelte';

	interface Props {
		class?: string;
	}
	type CommandItem = (typeof commands)[string][number];

	const { class: className }: Props = $props();
	const editor = getEditor();
	const transaction = useEditorTransaction(editor);
	const commandsKeys = Object.keys(commands);

	function useAI() {
		void transaction.version;
		return editor.extensionManager.extensions.some(
			(e) => e.name === 'ai-highlight' && e.options?.callAI != null
		);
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

{#snippet cmdGroup(key: string)}
	{#each commands[key] as command, idx (idx)}
		{@render cmdButton(command)}
	{/each}
	<Separator orientation="vertical" class="h-6!" />
{/snippet}

<div class={cn('flex h-full w-fit items-center gap-2', className)}>
	{@render aiButton()}
	{#each commandsKeys as key (key)}
		{@render cmdGroup(key)}
	{/each}
	<Colors />
	<Export />
</div>
