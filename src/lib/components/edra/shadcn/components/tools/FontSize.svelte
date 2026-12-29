<script lang="ts">
	import { buttonVariants } from '$lib/components/ui/button/index.js';
	import * as DropdownMenu from '$lib/components/ui/dropdown-menu/index.js';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import Tooltip from '../Tooltip.svelte';
	import { getEditor, useEditorTransaction } from '../../../tiptap/index.js';

	const editor = getEditor();
	const transaction = useEditorTransaction(editor);
	const portal = { to: editor.view.dom.parentElement ?? undefined };

	const FONT_SIZES = [
		{ label: 'Tiny', value: '0.7rem' },
		{ label: 'Smaller', value: '0.75rem' },
		{ label: 'Small', value: '0.9rem' },
		{ label: 'Default', value: '' },
		{ label: 'Large', value: '1.25rem' },
		{ label: 'Extra Large', value: '1.5rem' }
	];

	const currentSize = () => {
		void transaction.version;
		return editor.getAttributes('textStyle').fontSize || '';
	};

	const currentLabel = $derived(
		FONT_SIZES.find((f) => f.value === currentSize())?.label.split(' ')[0] ?? 'Medium'
	);
</script>

{#snippet sizeTrigger()}
	<DropdownMenu.Trigger class={buttonVariants({ variant: 'ghost' })}>
		<span>{currentLabel}</span>
		<ChevronDown class="size-2! text-muted-foreground" />
	</DropdownMenu.Trigger>
{/snippet}

{#snippet sizeItem(fontSize: { label: string; value: string })}
	<DropdownMenu.Item onclick={() => editor.chain().focus().setFontSize(fontSize.value).run()}>
		{fontSize.label}
		<DropdownMenu.Shortcut>{fontSize.value}</DropdownMenu.Shortcut>
	</DropdownMenu.Item>
{/snippet}

<DropdownMenu.Root>
	<Tooltip tooltip="Font Size">{@render sizeTrigger()}</Tooltip>
	<DropdownMenu.Content class="w-fit" portalProps={portal}>
		<DropdownMenu.Label>Font Size</DropdownMenu.Label>
		{#each FONT_SIZES as fontSize (fontSize)}{@render sizeItem(fontSize)}{/each}
	</DropdownMenu.Content>
</DropdownMenu.Root>
