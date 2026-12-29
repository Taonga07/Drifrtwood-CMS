<script lang="ts">
	import { Button } from '$lib/components/ui/button/index.js';
	import { NodeViewWrapper } from '../../tiptap/index.js';
	import { AudioLines, Video, Image, CodeXml } from '@lucide/svelte';
	import { type NodeViewProps } from '@tiptap/core';
	import * as Popover from '$lib/components/ui/popover/index.js';
	import * as Tabs from '$lib/components/ui/tabs/index.js';
	import { Input } from '$lib/components/ui/input/index.js';

	const { editor, node }: NodeViewProps = $props();
	let open = $state(false);
	const mediaType = $derived(node.attrs.mediaType);
	let url = $state('');
	let files = $state<FileList | undefined>();
	const portal = { to: undefined };

	const MEDIA_META = {
		audio: { icon: AudioLines, text: 'Insert An Audio File' },
		video: { icon: Video, text: 'Insert An Video File' },
		image: { icon: Image, text: 'Insert An Image File' },
		iframe: { icon: CodeXml, text: 'Insert An IFrame' }
	} as const;

	const mediaTypeData = $derived(MEDIA_META[mediaType as keyof typeof MEDIA_META]);

	function handleFileSubmit(e: SubmitEvent) {
		e.preventDefault();
		const file = files?.[0];
		if (!file) return;
		editor.commands.uploadMedia(file);
		open = false;
	}

	function setMediaFn(src: string) {
		const chain = editor.chain().focus();
		if (mediaType === 'audio') chain.setAudio({ src }).run();
		else if (mediaType === 'video') chain.setVideo({ src }).run();
		else if (mediaType === 'image') chain.setImage({ src }).run();
		else if (mediaType === 'iframe') chain.setIframe({ src }).run();
	}
</script>

{#snippet linkTab()}
	<Tabs.Content value="link">
		<form class="flex flex-col gap-2">
			<Input type="url" bind:value={url} />
			<Button type="submit" class="capitalize" onclick={() => setMediaFn(url)}>Insert {mediaType}</Button>
		</form>
	</Tabs.Content>
{/snippet}

{#snippet fileForm()}
	<form class="flex flex-col gap-2" onsubmit={handleFileSubmit}>
		<Input type="file" bind:files />
		<Button type="submit" class="capitalize">Insert {mediaType}</Button>
	</form>
{/snippet}

{#snippet fileTab()}
	{#if mediaType !== 'iframe'}
		<Tabs.Content value="file">{@render fileForm()}</Tabs.Content>
	{/if}
{/snippet}

{#snippet tabList()}
	<Tabs.List>
		<Tabs.Trigger value="link">Link</Tabs.Trigger>
		{#if mediaType !== 'iframe'}<Tabs.Trigger value="file">File</Tabs.Trigger>{/if}
	</Tabs.List>
{/snippet}

{#snippet mediaTabs()}
	<Tabs.Root value="link" class="w-full">
		{@render tabList()}
		{@render linkTab()}
		{@render fileTab()}
	</Tabs.Root>
{/snippet}

{#snippet mediaPopover()}
	<Popover.Root bind:open>
		<Popover.Trigger class="sr-only left-1/2"></Popover.Trigger>
		<Popover.Content portalProps={portal}>{@render mediaTabs()}</Popover.Content>
	</Popover.Root>
{/snippet}

{#snippet triggerContent()}
	{@const Icon = mediaTypeData?.icon}
	<Icon class="size-4 text-muted-foreground" />
	<span class="text-sm text-muted-foreground" contenteditable={false}>{mediaTypeData?.text}</span>
{/snippet}

<NodeViewWrapper class="my-2 w-full!">
	<!-- svelte-ignore a11y_click_events_have_key_events -->
	<div role="button" tabindex={1} class="flex min-h-14 w-full items-center gap-2 rounded-lg border border-dashed bg-muted/30 p-4 transition-colors hover:bg-muted/50" onclick={() => (open = true)}>
		{@render triggerContent()}
		{@render mediaPopover()}
	</div>
</NodeViewWrapper>
