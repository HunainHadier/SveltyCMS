<!-- 
@files src/routes/(app)/config/collectionbuilder/[...contentTypes]/tabs/CollectionWidget/ModalSelectWidget.svelte
@component
**This component displays a modal for selecting a widget**
-->

<script lang="ts">
	// Using iconify-icon web component
	// Modern widget system
	import { widgets } from '@src/stores/widget-store.svelte.ts';
	import { logger } from '@utils/logger';
	import { onMount } from 'svelte';

	// Props
	interface Props {
		close?: (value?: { selectedWidget: string }) => void;
		title?: string;
	}
	const { close, title = 'Add Field' }: Props = $props();

	// Define the search term variable
	let searchTerm: string = $state('');

	// Get available widgets from the modern store
	const availableWidgets = $derived(widgets.widgetFunctions || {});

	// Initialize widgets on mount
	onMount(async () => {
		await widgets.initialize();
	});

	// We've created a custom submit function to pass the response and close the modal.
	function onFormSubmit(selected: any): void {
		if (selected !== null) {
			// close the modal and pass response back to the collection widget flow
			close?.({ selectedWidget: selected });
		} else {
			logger.error('No widget selected');
		}
	}

	// Tooltip not needed with new card design showing description
</script>

<div class="flex h-full min-h-[60vh] flex-col rounded-xl bg-transparent text-surface-50">
	<div class="mb-4 flex items-center justify-between border-b border-surface-200/20 pb-4">
		<h2 class="text-2xl font-bold">{title}</h2>
		<button type="button" class="btn-icon preset-outlined-surface-500" onclick={() => close?.()} aria-label="Close modal">
			<iconify-icon icon="mdi:close" width="24"></iconify-icon>
		</button>
	</div>

	<div class="relative mb-4">
		<iconify-icon icon="mdi:magnify" width="24" class="absolute left-4 top-1/2 -translate-y-1/2 text-surface-400"></iconify-icon>
		<input type="text" placeholder="Search widgets..." class="input h-12 w-full pl-12 text-lg" bind:value={searchTerm} />
	</div>

	<div class="flex-1 overflow-y-auto pr-1">
		{#each ['Core', 'Custom', 'Marketplace'] as category (category)}
			{@const categoryKeys =
				category === 'Core'
					? widgets.coreWidgets
					: category === 'Custom'
						? widgets.customWidgets
						: category === 'Marketplace'
							? widgets.marketplaceWidgets
							: []}

			{@const filteredKeys = categoryKeys.filter((key) => !searchTerm || key.toLowerCase().includes(searchTerm.toLowerCase()))}

			{#if filteredKeys.length > 0}
				<div class="mb-8 last:mb-0">
					<h3 class="mb-4 text-sm font-bold uppercase tracking-wider text-surface-400">{category} Widgets</h3>
					<div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
						{#each filteredKeys as item (item)}
							{#if item && (availableWidgets[item] as any)?.GuiSchema}
								<button
									type="button"
									onclick={() => onFormSubmit(item)}
									class="group relative flex flex-col gap-3 rounded-xl border border-surface-200/20 bg-surface-100/10 p-5 text-left transition-all hover:-translate-y-1 hover:border-primary-500 hover:bg-surface-100/20 hover:shadow-lg"
									aria-label={item}
								>
									<div class="flex w-full items-start justify-between">
										<div class="flex h-12 w-12 items-center justify-center rounded-lg bg-surface-200/10 text-surface-200 transition-colors group-hover:bg-primary-500 group-hover:text-white">
											<iconify-icon icon={availableWidgets[item]?.Icon || 'mdi:puzzle'} width="28"></iconify-icon>
										</div>
									</div>

									<div>
										<h3 class="text-lg font-bold text-white group-hover:text-primary-400">
											{item}
										</h3>
										<p class="mt-1 line-clamp-2 text-xs text-surface-400">
											{availableWidgets[item]?.Description || 'No description available'}
										</p>
									</div>
								</button>
							{/if}
						{/each}
					</div>
				</div>
			{/if}
		{/each}

		{#if [...widgets.coreWidgets, ...widgets.customWidgets, ...widgets.marketplaceWidgets].filter((key) => key.toLowerCase().includes(searchTerm.toLowerCase())).length === 0}
			<div class="flex flex-col items-center justify-center py-20 opacity-50">
				<iconify-icon icon="mdi:help-circle" width="24"></iconify-icon>
				<p class="text-xl">No widgets found for "{searchTerm}"</p>
			</div>
		{/if}
	</div>
</div>
