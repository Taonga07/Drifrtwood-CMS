<script lang="ts" module>
	import { type TableOfContentData } from '@tiptap/extension-table-of-contents';
	type TocItem = TableOfContentData[number];
	let tocItems = $state<TableOfContentData>([]);
	export const setTocItems = (items: TableOfContentData) => {
		tocItems = items;
	};
</script>

<script lang="ts">
	import * as Tooltip from '$lib/components/ui/tooltip/index.js';
	import { cn } from '$lib/utils.js';
</script>

{#snippet tocTick(item: TocItem)}
	<span class={cn('block! h-0.5! w-4 rounded! bg-muted-foreground/50 dark:bg-muted', item.isActive && 'bg-primary!', item.level === 1 ? 'w-6' : 'w-4')}></span>
{/snippet}

{#snippet tocLink(item: TocItem)}
	<a href={`#${item.id}`} class={cn('nodefault text-sm text-wrap text-foreground transition-all duration-500', item.isScrolledOver && 'text-muted-foreground italic')} style={`padding-left: calc(1rem * ${item.level - 1});`}>
		{item.textContent}
	</a>
{/snippet}

{#snippet tocList()}
	{#if !tocItems || tocItems.length === 0}
		<div>No contents</div>
	{:else}
		{#each tocItems as item (item.id)}{@render tocLink(item)}{/each}
	{/if}
{/snippet}

<Tooltip.Provider>
	<Tooltip.Root delayDuration={100}>
		<Tooltip.Trigger class="fixed top-1/3 right-2 my-auto flex flex-col gap-2 print:hidden">
			{#each tocItems as item (item.id)}{@render tocTick(item)}{/each}
		</Tooltip.Trigger>
		<Tooltip.Content side="left" sideOffset={-24} align="start" class="flex max-h-120 min-h-8 max-w-56 flex-col items-start gap-1.5 overflow-auto border bg-popover duration-300 fade-in-50 data-[side=left]:slide-in-from-right-30" arrowClasses="hidden" strategy="absolute">
			{@render tocList()}
		</Tooltip.Content>
	</Tooltip.Root>
</Tooltip.Provider>
