<script lang="ts">
	import { buttonVariants } from '$lib/components/ui/button/index.js';
	import * as DropdownMenu from '$lib/components/ui/dropdown-menu/index.js';
	import { cn } from '$lib/utils.js';
	import AlignLeft from '@lucide/svelte/icons/align-left';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import Tooltip from '../Tooltip.svelte';
	import { commands } from '../../../commands/index.js';
	import { getEditor, useEditorTransaction } from '../../../tiptap/index.js';

	type AlignItem = (typeof commands)['alignment'][number];
	const alignments = commands['alignment'];
	const editor = getEditor();
	const transaction = useEditorTransaction(editor);
	const portal = { to: editor.view.dom.parentElement ?? undefined };

	const isActive = () => {
		void transaction.version;
		return alignments.some((h) => h.isActive?.(editor));
	};

	const AlignmentIcon = () => {
		void transaction.version;
		return alignments.find((h) => h.isActive?.(editor))?.icon ?? AlignLeft;
	};
</script>

{#snippet triggerButton()}
	{@const Icon = AlignmentIcon()}
	<DropdownMenu.Trigger class={buttonVariants({ variant: 'ghost', size: 'icon', class: cn(isActive() && 'bg-muted') })}>
		<Icon />
		<ChevronDown class="size-2! text-muted-foreground" />
	</DropdownMenu.Trigger>
{/snippet}

{#snippet alignItem(alignment: AlignItem)}
	{@const Icon = alignment.icon}
	<DropdownMenu.Item onclick={() => alignment.onClick?.(editor)}>
		<Icon />
		{alignment.tooltip}
		<DropdownMenu.Shortcut>{alignment.shortCut}</DropdownMenu.Shortcut>
	</DropdownMenu.Item>
{/snippet}

<DropdownMenu.Root>
	<Tooltip tooltip="Alignment">{@render triggerButton()}</Tooltip>
	<DropdownMenu.Content class="w-fit" portalProps={portal}>
		<DropdownMenu.Label>Alignments</DropdownMenu.Label>
		{#each alignments as alignment (alignment)}{@render alignItem(alignment)}{/each}
	</DropdownMenu.Content>
</DropdownMenu.Root>
