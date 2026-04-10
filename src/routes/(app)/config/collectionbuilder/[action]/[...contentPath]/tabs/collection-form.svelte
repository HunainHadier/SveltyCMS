<!-- 
@files src/routes/(app)/config/collectionbuilder/[...contentTypes]/tabs/CollectionForm.svelte
@component
**This component displays the collection form**
-->

<script lang="ts">
	import { collection, setCollection } from '@src/stores/collection-store.svelte';
	import { page } from '$app/state';
	import { StatusTypes } from '@src/content/types';

	let { 
		data = null, 
		handlePageTitleUpdate, 
		onFormValidityChange,
		onDataChange
	}: { 
		data: any; 
		handlePageTitleUpdate?: (name: string) => void;
		onFormValidityChange?: (valid: boolean) => void;
		onDataChange?: (data: { name: string; slug: string; description: string; status: string; icon: string }) => void;
	} = $props();

	const action = $derived(page.params.action);

	// Form fields
	let name = $state('');
	let slug = $state('');
	let description = $state('');
	let status = $state('unpublished');
	let selectedIcon = $state('bi:collection');
	let autoUpdateSlug = $state(true);

	// Initialize from data
	$effect(() => {
		if (data) {
			name = data.name ?? '';
			slug = data.slug ?? '';
			description = data.description ?? '';
			status = data.status ?? 'unpublished';
			selectedIcon = data.icon ?? 'bi:collection';
			autoUpdateSlug = !data.slug;
		} else if (action === 'new') {
			name = '';
			slug = '';
			description = '';
			status = 'unpublished';
			selectedIcon = 'bi:collection';
			autoUpdateSlug = true;
		}
	});

	// Notify parent of validation changes and data changes
	$effect(() => {
		const valid = Boolean(name.trim() && slug.trim());
		const formData = { name, slug, description, status, icon: selectedIcon };
		onFormValidityChange?.(valid);
		onDataChange?.(formData);
	});

	// Handlers
	function handleNameInput() {
		if (autoUpdateSlug && name) {
			slug = name.toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_]/g, '');
		}
		handlePageTitleUpdate?.(name || 'new');
	}

	function handleSlugInput() {
		autoUpdateSlug = false;
	}

	const statuses = Object.values(StatusTypes);
	const DBName = $derived(name ? name.toLowerCase().replace(/ /g, '_') : '');
</script>

<div class="flex w-full flex-col space-y-6">
	<div class="grid grid-cols-1 md:grid-cols-2 gap-6">
		<!-- Left Side -->
		<div class="space-y-4">
			<!-- Name -->
			<div class="flex flex-col">
				<label for="cb-name" class="mb-1 flex items-center font-bold text-sm">
					Collection Name <span class="mx-1 text-error-500">*</span>
				</label>
				<input
					type="text"
					id="cb-name"
					bind:value={name}
					oninput={handleNameInput}
					placeholder="Enter collection name..."
					class="input w-full"
				/>
				{#if name}
					<p class="mt-1 text-[10px] uppercase tracking-wider text-surface-500">
						Database ID: <span class="font-bold text-primary-500">{DBName}</span>
					</p>
				{/if}
			</div>

			<!-- Slug -->
			<div class="flex flex-col">
				<label for="cb-slug" class="mb-1 flex items-center font-bold text-sm">
					Slug / Path
				</label>
				<div class="input-group grid-cols-[1fr_auto] overflow-hidden">
					<input 
						type="text" 
						id="cb-slug" 
						bind:value={slug} 
						oninput={handleSlugInput}
						placeholder="collection_path..." 
					/>
					<button 
						class="bg-surface-200-800 px-2" 
						onclick={() => (autoUpdateSlug = !autoUpdateSlug)} 
						title="Toggle Auto-update"
					>
						<iconify-icon icon={autoUpdateSlug ? 'mdi:sync' : 'mdi:sync-off'} width="18"></iconify-icon>
					</button>
				</div>
			</div>

			<!-- Status -->
			<div class="flex flex-col">
				<label for="cb-status" class="mb-1 flex items-center font-bold text-sm">Status</label>
				<select id="cb-status" bind:value={status} class="select w-full">
					{#each statuses as statusOption (statusOption)}
						<option value={statusOption}>{statusOption}</option>
					{/each}
				</select>
			</div>
		</div>

		<!-- Right Side -->
		<div class="space-y-4">
			<!-- Icon -->
			<div class="flex flex-col">
				<label for="cb-icon" class="mb-1 flex items-center font-bold text-sm">Icon</label>
				<div class="flex items-center gap-2">
					<div class="flex h-12 w-12 items-center justify-center rounded-lg border border-surface-300 bg-surface-100 dark:border-surface-600 dark:bg-surface-800">
						<iconify-icon icon={selectedIcon || 'bi:collection'} width="24"></iconify-icon>
					</div>
					<input 
						type="text" 
						bind:value={selectedIcon}
						placeholder="bi:collection"
						class="input w-full"
					/>
				</div>
			</div>

			<!-- Description -->
			<div class="flex flex-col flex-1">
				<label for="cb-description" class="mb-1 flex items-center font-bold text-sm">Description</label>
				<textarea
					id="cb-description"
					rows="4"
					bind:value={description}
					placeholder="Describe this collection..."
					class="input w-full flex-1 resize-none"
				></textarea>
			</div>
		</div>
	</div>
</div>
