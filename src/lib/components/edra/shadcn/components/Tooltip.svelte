<script lang="ts">
	import * as Tooltip from '$lib/components/ui/tooltip/index.js';
	import type { Snippet } from 'svelte';

	interface Props {
		tooltip: string;
		children: Snippet<[]>;
		shortCut?: string;
	}

	const { tooltip, children, shortCut }: Props = $props();
</script>

{#snippet tooltipBody()}
	<span>{tooltip}</span>
	{#if shortCut}
		<span class="rounded bg-background p-0.5 text-primary">{shortCut}</span>
	{/if}
{/snippet}

<Tooltip.Provider delayDuration={100}>
	<Tooltip.Root>
		<Tooltip.Trigger>{@render children()}</Tooltip.Trigger>
		<Tooltip.Content>{@render tooltipBody()}</Tooltip.Content>
	</Tooltip.Root>
</Tooltip.Provider>
