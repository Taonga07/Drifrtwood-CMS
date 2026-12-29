<script lang="ts">
	import type { EdraCommand } from '../../commands/index.js';

	interface FilteredGroup {
		name: string;
		title: string;
		commands: EdraCommand[];
	}

	let { items = [], command }: { items: FilteredGroup[]; command: (item: EdraCommand) => void } = $props();

	let scrollContainer = $state<HTMLElement | null>(null);
	let selectedGroupIndex = $state(0);
	let selectedCommandIndex = $state(0);

	const flatCommands = $derived.by(() => {
		if (!items) return [];
		return items.flatMap((grp, gi) => grp.commands.map((_, ci) => ({ groupIndex: gi, commandIndex: ci })));
	});

	const currentFlatIndex = $derived(
		flatCommands.findIndex((fc) => fc.groupIndex === selectedGroupIndex && fc.commandIndex === selectedCommandIndex)
	);

	$effect(() => {
		if (!items) return;
		selectedGroupIndex = 0;
		selectedCommandIndex = 0;
	});

	$effect(() => {
		const el = document.getElementById(`slash-${selectedGroupIndex}-${selectedCommandIndex}`);
		if (el && scrollContainer) el.scrollIntoView({ block: 'nearest' });
	});

	const selectItem = (gi: number, ci: number) => command(items[gi].commands[ci]);

	function moveSelection(delta: number) {
		if (!flatCommands.length) return;
		const next = flatCommands[(currentFlatIndex + delta + flatCommands.length) % flatCommands.length];
		selectedGroupIndex = next.groupIndex;
		selectedCommandIndex = next.commandIndex;
	}

	export function handleKeyDown(e: KeyboardEvent): boolean {
		const isDown = e.key === 'ArrowDown' || ((e.ctrlKey || e.metaKey) && e.key === 'j') || (e.key === 'Tab' && !e.shiftKey);
		const isUp = e.key === 'ArrowUp' || ((e.ctrlKey || e.metaKey) && e.key === 'k') || (e.shiftKey && e.key === 'Tab');
		if (isDown) { e.preventDefault(); moveSelection(1); return true; }
		if (isUp) { e.preventDefault(); moveSelection(-1); return true; }
		if (e.key !== 'Enter') return false;
		e.preventDefault();
		if (!flatCommands.length) return false;
		selectItem(selectedGroupIndex, selectedCommandIndex);
		return true;
	}
</script>

{#snippet slashButton(cmd: EdraCommand, gi: number, ci: number)}
	{@const Icon = cmd.icon}
	{@const active = selectedGroupIndex === gi && selectedCommandIndex === ci}
	{@const stateClass = active ? 'bg-accent text-accent-foreground' : 'text-popover-foreground hover:bg-accent hover:text-accent-foreground'}
	<button id={`slash-${gi}-${ci}`} class={`relative flex w-full cursor-default items-center gap-2 rounded-md px-2 py-1.5 text-sm outline-hidden transition-colors select-none ${stateClass} [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4`} onpointerenter={() => { selectedGroupIndex = gi; selectedCommandIndex = ci; }} onclick={() => selectItem(gi, ci)}>
		<Icon class="text-muted-foreground" />
		<span>{cmd.tooltip}</span>
	</button>
{/snippet}

{#snippet slashGroup(grp: FilteredGroup, gi: number)}
	<div class="px-2 py-1.5 text-xs font-medium text-muted-foreground select-none">{grp.title}</div>
	{#each grp.commands as cmd, ci (ci)}{@render slashButton(cmd, gi, ci)}{/each}
{/snippet}

<div bind:this={scrollContainer} class="max-h-72 w-56 overflow-y-auto rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-md" class:hidden={!items.length}>
	{#each items as grp, gi (gi)}{@render slashGroup(grp, gi)}{/each}
</div>
