<script lang="ts">
	import { buttonVariants, Button } from '$lib/components/ui/button/index.js';
	import { Input } from '$lib/components/ui/input/index.js';
	import * as Popover from '$lib/components/ui/popover/index.js';
	import Check from '@lucide/svelte/icons/check';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import Link from '@lucide/svelte/icons/link-2';
	import Tooltip from '../Tooltip.svelte';
	import { getEditor, useEditorTransaction } from '../../../tiptap/index.js';

	let open = $state(false);
	let value = $state<string>();
	const editor = getEditor();
	const transaction = useEditorTransaction(editor);
	const portal = { to: document.getElementById('nota-editor') ?? undefined };
	const triggerClass = buttonVariants({ variant: 'ghost', size: 'icon' });

	function isActive() {
		void transaction.version;
		return editor.isActive('link');
	}

	function handleSubmit(e: Event) {
		e.preventDefault();
		if (value === undefined || value.trim() === '') return;
		editor.chain().focus().setLink({ href: value }).run();
		value = undefined;
		open = false;
	}
</script>

{#snippet linkTrigger()}
	<div class={triggerClass} class:bg-muted={isActive()}>
		<Link />
		<ChevronDown class="size-2! text-muted-foreground" />
	</div>
{/snippet}

{#snippet linkForm()}
	<form class="flex items-center gap-0.5" onsubmit={handleSubmit}>
		<Input placeholder="Type or paste a link..." bind:value required type="url" />
		<Tooltip tooltip="Insert link">
			<Button type="submit" size="icon"><Check /></Button>
		</Tooltip>
	</form>
{/snippet}

<Popover.Root bind:open>
	<Popover.Trigger>
		<Tooltip tooltip="Link">{@render linkTrigger()}</Tooltip>
	</Popover.Trigger>
	<Popover.Content portalProps={portal} class="h-fit w-80 rounded-lg p-0!">
		{@render linkForm()}
	</Popover.Content>
</Popover.Root>
