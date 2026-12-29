<script lang="ts">
	import { buttonVariants } from '$lib/components/ui/button/index.js';
	import * as DropdownMenu from '$lib/components/ui/dropdown-menu/index.js';
	import { cn } from '$lib/utils.js';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import Minus from '@lucide/svelte/icons/minus';
	import { commands } from '../../../commands/index.js';
	import { getEditor, useEditorTransaction } from '../../../tiptap/index.js';
	import Tooltip from '../Tooltip.svelte';

	type ListItem = (typeof commands)['lists'][number];
	const lists = commands['lists'];
	const editor = getEditor();
	const transaction = useEditorTransaction(editor);
	const portal = { to: editor.view.dom.parentElement ?? undefined };

	const isActive = () => {
		void transaction.version;
		return lists.some((h) => h.isActive?.(editor));
	};

	const ListIcon = () => {
		void transaction.version;
		return lists.find((h) => h.isActive?.(editor))?.icon ?? Minus;
	};
</script>

{#snippet triggerButton()}
	{@const Icon = ListIcon()}
	<DropdownMenu.Trigger class={buttonVariants({ variant: 'ghost', size: 'icon', class: cn(isActive() && 'bg-muted') })}>
		<Icon />
		<ChevronDown class="size-2! text-muted-foreground" />
	</DropdownMenu.Trigger>
{/snippet}

{#snippet listItem(list: ListItem)}
	{@const Icon = list.icon}
	<DropdownMenu.Item onclick={() => list.onClick?.(editor)}>
		<Icon />
		{list.tooltip}
		<DropdownMenu.Shortcut>{list.shortCut}</DropdownMenu.Shortcut>
	</DropdownMenu.Item>
{/snippet}

<DropdownMenu.Root>
	<Tooltip tooltip="Lists">{@render triggerButton()}</Tooltip>
	<DropdownMenu.Content class="w-fit" portalProps={portal}>
		<DropdownMenu.Label>Lists</DropdownMenu.Label>
		{#each lists as list (list)}{@render listItem(list)}{/each}
	</DropdownMenu.Content>
</DropdownMenu.Root>
