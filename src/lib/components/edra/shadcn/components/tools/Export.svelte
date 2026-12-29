<script lang="ts">
	import { buttonVariants } from '$lib/components/ui/button/button.svelte';
	import * as DropdownMenu from '$lib/components/ui/dropdown-menu/index.js';
	import { getEditor } from '../../../tiptap/index.js';
	import { ChevronDown, Download } from '@lucide/svelte';

	type Format = 'markdown' | 'html' | 'json';
	const FORMATS: { id: Format; label: string; mime: string; ext: string }[] = [
		{ id: 'markdown', label: 'Markdown', mime: 'text/markdown;charset=utf-8', ext: 'md' },
		{ id: 'html', label: 'HTML', mime: 'text/html;charset=utf-8', ext: 'html' },
		{ id: 'json', label: 'JSON', mime: 'application/json;charset=utf-8', ext: 'json' }
	];

	const editor = getEditor();
	const triggerClass = buttonVariants({ variant: 'ghost', size: 'icon' });

	function deriveFilename() {
		const first = editor.state.doc.firstChild;
		if (!first || first.type.name !== 'heading') return 'document';
		const slug = first.textContent.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
		return slug || 'document';
	}

	function handleExport(as: Format) {
		const meta = FORMATS.find((f) => f.id === as)!;
		const text = as === 'markdown' ? editor.getMarkdown() : as === 'html' ? editor.getHTML() : JSON.stringify(editor.getJSON(), null, 2);
		const url = URL.createObjectURL(new Blob([text], { type: meta.mime }));
		const a = document.createElement('a');
		a.href = url;
		a.download = `${deriveFilename()}.${meta.ext}`;
		document.body.appendChild(a);
		a.click();
		document.body.removeChild(a);
		URL.revokeObjectURL(url);
	}
</script>

{#snippet exportMenuContent()}
	<DropdownMenu.Content>
		<DropdownMenu.Label>Export As</DropdownMenu.Label>
		{#each FORMATS as fmt (fmt.id)}
			<DropdownMenu.Item onclick={() => handleExport(fmt.id)}>{fmt.label}</DropdownMenu.Item>
		{/each}
	</DropdownMenu.Content>
{/snippet}

<DropdownMenu.Root>
	<DropdownMenu.Trigger class={triggerClass}>
		<Download />
		<ChevronDown class="size-2! text-muted-foreground" />
	</DropdownMenu.Trigger>
	<DropdownMenu.Portal>{@render exportMenuContent()}</DropdownMenu.Portal>
</DropdownMenu.Root>
