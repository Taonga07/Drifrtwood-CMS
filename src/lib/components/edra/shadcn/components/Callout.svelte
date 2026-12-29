<script lang="ts">
	import { NodeViewContent, NodeViewWrapper, type NodeViewProps } from '../../tiptap/index.js';
	import * as Popover from '$lib/components/ui/popover/index.js';
	import { Input } from '$lib/components/ui/input/index.js';
	import { cn } from '$lib/utils.js';
	import { buttonVariants } from '$lib/components/ui/button/button.svelte';

	const { node, updateAttributes }: NodeViewProps = $props();
	const triggerClass = buttonVariants({ variant: 'ghost', size: 'icon', class: 'p-0! text-lg' });
	let emoji = $derived(node.attrs.emoji ?? '💡');

	function handleEmojiInput(e: Event) {
		const target = e.target as HTMLInputElement;
		if (!target.value) return;
		updateAttributes({ emoji: Array.from(target.value)[0] || '💡' });
	}
</script>

{#snippet emojiForm()}
	<div class="flex flex-col gap-1.5">
		<label for="emoji" class="text-[10px] font-bold text-muted-foreground uppercase">Emoji Icon</label>
		<Input id="emoji" value={emoji} oninput={handleEmojiInput} placeholder="Paste or type an emoji..." class="h-8 text-sm" maxlength={10} />
	</div>
{/snippet}

{#snippet emojiPicker()}
	<Popover.Root>
		<Popover.Trigger class={triggerClass}>{emoji}</Popover.Trigger>
		<Popover.Content class="flex w-48 flex-col gap-2 shadow-lg" side="bottom" align="start">
			{@render emojiForm()}
		</Popover.Content>
	</Popover.Root>
{/snippet}

<NodeViewWrapper class={cn('my-4 flex gap-3 rounded-lg border bg-muted p-4 transition-colors dark:bg-muted/50')}>
	<div contenteditable="false" class="mt-0.5 flex items-start select-none">{@render emojiPicker()}</div>
	<div class="min-w-2 flex-1 leading-relaxed"><NodeViewContent class="edra-callout-content" /></div>
</NodeViewWrapper>
