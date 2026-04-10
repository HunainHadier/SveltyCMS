<!-- 
@files src/routes/(app)/config/collectionbuilder/[action]/[...contentPath]/+page.svelte
@component
**Collection Builder**

### Props
- `data` {Props} - Array of unassigned collection items

### Features
- Collection Builder
-->

<script lang="ts">
	import PageTitle from '@src/components/page-title.svelte';
	import SetupStepper from '@src/routes/setup/setup-stepper.svelte';
	import type { FieldInstance, Schema } from '@src/content/types';
	import type { Role } from '@src/databases/auth/types';
	import type { User } from '@src/databases/auth/types';
	import { button_cancel, button_delete, button_save } from '@src/paraglide/messages';
	import { getLocale } from '@src/paraglide/runtime';
	import ModalSchemaWarning from '@src/routes/(app)/config/collectionbuilder/modal-schema-warning.svelte';
	import { collection, setCollection } from '@src/stores/collection-store.svelte';
	import { validationStore } from '@src/stores/store.svelte.ts';
	import { toast } from '@src/stores/toast.svelte.ts';
	import { setRouteContext } from '@src/stores/ui-store.svelte.ts';
	import { widgetStoreActions } from '@src/stores/widget-store.svelte.ts';
	import { logger } from '@utils/logger';
	import { showConfirm } from '@utils/modal-utils';
	import { obj2formData } from '@utils/utils';
	import { onMount } from 'svelte';
	import { goto, invalidate } from '$app/navigation';
	import { page } from '$app/state';
	import CollectionForm from './tabs/collection-form.svelte';
	import CollectionWidgetOptimized from './tabs/collection-widget-optimized.svelte';

	interface Props {
		data: {
			collection?: Schema;
			contentLanguage: string;
			roles?: Role[];
			user: User;
		};
	}

	const { data }: Props = $props();
	
	// Local state
	let originalName = $state('');
	let isLoading = $state(false);
	let migrationPlan = $state<any>(null);
	let showWarningModal = $state(false);
	let currentStep = $state(0);
	let basicInfoValid = $state(false);
	let pageKey = $state('');

	// Track the current action and collection
	const action = $derived(page.params.action);
	const collectionData = $derived(data?.collection);

	// Initialize on mount
	let initialized = false;

	// Reinitialize whenever action or data changes
	$effect(() => {
		const currentAction = action;
		const currentCollection = collectionData;
		
		// Generate unique key for this combination
		const newPageKey = `${currentAction}:${currentCollection?._id ?? currentCollection?.name ?? 'new'}`;
		
		// Reset if key changed OR if this is the first load
		if (newPageKey !== pageKey || !initialized) {
			pageKey = newPageKey;
			initialized = true;
			currentStep = 0;
			
			if (currentAction === 'edit' && currentCollection) {
				setCollection(currentCollection as any);
				originalName = String(currentCollection.name || '');
			} else if (currentAction === 'new') {
				// ALWAYS reset for new collection - no cached data
				setCollection({
					name: '',
					icon: 'bi:collection',
					status: 'unpublished',
					slug: '',
					fields: []
				} as any);
				originalName = '';
			}
		}
	});

	const stepParam = $derived(page.url.searchParams.get('step'));

	$effect(() => {
		const parsedStep = Number.parseInt(stepParam ?? '0', 10);
		if (Number.isFinite(parsedStep) && parsedStep >= 0 && parsedStep < steps.length && parsedStep !== currentStep) {
			currentStep = parsedStep;
		}
	});

	onMount(() => {
		widgetStoreActions.initializeWidgets();
	});

	const collectionValue = $derived(collection.value);
	const collectionFields = $derived((collectionValue?.fields as FieldInstance[] | undefined) ?? []);
	const roleList = $derived((data.roles as Role[] | undefined) ?? []);
	const localePrefix = $derived.by(() => {
		const locale = getLocale();
		return locale ? `/${locale}` : '';
	});

	const steps = [
		{ label: 'Basic Info', shortDesc: 'Name, icon, slug, status' },
		{ label: 'Select Widgets', shortDesc: 'Choose fields for this collection' },
		{ label: 'Order Widgets', shortDesc: 'Arrange field order with drag and drop' },
		{ label: 'Widget Settings', shortDesc: 'Open widgets and configure tabs' },
		{ label: 'Review & Save', shortDesc: 'Final check before saving' }
	];

	const legendItems = [
		{ key: 'completed', content: '✓', label: 'Completed step' },
		{ key: 'current', content: '●', label: 'Current step' },
		{ key: 'pending', content: '•', label: 'Pending step' }
	];

	function updateCollectionName(nextName: string) {
		// Page title is updated by the form directly via syncToStore
		// This function just ensures the page title is set
		// Store update happens in the form
	}

	const stepCompleted = $derived([
		basicInfoValid,
		collectionFields.length > 0,
		collectionFields.length > 0,
		collectionFields.length > 0,
		false
	]);

	const stepClickable = $derived(
		steps.map((_step, index) => index <= currentStep || stepCompleted[Math.max(0, index - 1)])
	);

	const canProceed = $derived.by(() => {
		if (currentStep === 0) {
			return Boolean(
				basicInfoValid ||
				(collectionValue?.name?.trim() && collectionValue?.slug?.trim())
			);
		}
		if (currentStep >= 1 && currentStep <= 3) {
			return collectionFields.length > 0;
		}
		return true;
	});

	async function handleCollectionSave(confirmDeletions = false) {
		if (validationStore.errors && Object.keys(validationStore.errors).length > 0) {
			toast.error('Please fix validation errors before saving');
			return;
		}

		try {
			isLoading = true;
			const currentCollection = collection.value;
			const payload: any = {
				originalName,
				...currentCollection
			};

			if (confirmDeletions) {
				payload.confirmDeletions = 'true';
			}

			const response = await fetch('?/saveCollection', {
				method: 'POST',
				body: obj2formData(payload)
			});

			if (!response.ok) {
				throw new Error(`HTTP error! status: ${response.status}`);
			}

			const result = await response.json();
			let resultData = result;
			if (result.type === 'success' && result.data) {
				resultData = typeof result.data === 'string' ? JSON.parse(result.data) : result.data;
			}

			if (resultData?.driftDetected) {
				migrationPlan = resultData.plan;
				showWarningModal = true;
				toast.info('Manual confirmation required for schema changes');
				return;
			}

			if (response.status === 200 || (resultData && resultData.status === 200)) {
				toast.success('Collection Saved Successfully');
				showWarningModal = false;
				migrationPlan = null;
				const nextPathFromServer = String(resultData?.collectionPath || '').trim().replace(/^\/+/, '');
				originalName = String(currentCollection?.name);
				const nextIdentifier =
					nextPathFromServer ||
					String(currentCollection?.slug || currentCollection?.name || originalName)
						.trim()
						.toLowerCase()
						.replace(/\s+/g, '-')
						.replace(/[^a-z0-9/_-]/g, '') || 'collection';
				const encodedPath = nextIdentifier
					.split('/')
					.filter(Boolean)
					.map((segment) => encodeURIComponent(segment))
					.join('/');
				const redirectUrl = `${localePrefix}/config/collectionbuilder/edit/${encodedPath}`;
				await invalidate('app:content').catch((invalidateError) => {
					logger.warn('Collection save invalidate skipped', invalidateError);
				});
				if (typeof window !== 'undefined') {
					window.location.href = redirectUrl;
				} else {
					await goto(redirectUrl);
				}
			}
		} catch (error) {
			logger.error('Save failed', error);
			toast.error('Failed to save collection');
		} finally {
			isLoading = false;
		}
	}

	function handleCollectionDelete() {
		showConfirm({
			title: 'Delete Collection?',
			body: `Are you sure you want to delete "${collectionValue?.name}"? This cannot be undone.`,
			onConfirm: async () => {
				const response = await fetch('?/deleteCollections', {
					method: 'POST',
					body: obj2formData({ ids: JSON.stringify([collectionValue?._id]) })
				});

				if (response.ok) {
					toast.success('Collection Deleted');
					goto(`${localePrefix}/config/collectionbuilder`);
				} else {
					toast.error('Failed to delete collection');
				}
			}
		});
	}

	function resetDraftCollection() {
		if (action !== 'new') return;
		setCollection({
			name: 'new',
			icon: 'bi:collection',
			status: 'unpublished',
			slug: '',
			fields: []
		} as any);
		originalName = '';
	}

	function handleCancel() {
		resetDraftCollection();
		goto(`${localePrefix}/config/collectionbuilder`);
	}

	$effect(() => {
		setRouteContext({ isCollectionBuilder: true });
		return () => setRouteContext({ isCollectionBuilder: false });
	});

	function goToStep(stepIndex: number) {
		if (stepIndex < 0 || stepIndex >= steps.length) return;
		currentStep = stepIndex;
		if (typeof window !== 'undefined') {
			const url = new URL(window.location.href);
			url.searchParams.set('step', String(stepIndex));
			window.history.replaceState({}, '', `${url.pathname}${url.search}`);
		}
	}

	function goNext() {
		if (currentStep >= steps.length - 1) return;
		const currentCollection = collection.value;
		if (currentStep === 0 && !currentCollection?.name?.trim()) {
			toast.error('Please enter a collection name');
			return;
		}
		if (currentStep === 0 && !currentCollection?.slug?.trim()) {
			toast.error('Please enter a slug');
			return;
		}
		if (currentStep >= 1 && currentStep <= 3 && collectionFields.length === 0) {
			toast.error('Please add at least one widget');
			return;
		}
		goToStep(currentStep + 1);
	}

	function goPrevious() {
		if (currentStep <= 0) return;
		goToStep(currentStep - 1);
	}

	function handleFormValidityChange(valid: boolean) {
		basicInfoValid = valid;
	}

	function handleFormDataChange(formData: { name: string; slug: string; description: string; status: string; icon: string }) {
		const current = collection.value;
		if (current) {
			setCollection({
				...current,
				name: formData.name,
				slug: formData.slug,
				description: formData.description,
				status: formData.status,
				icon: formData.icon
			});
		}
	}
</script>

<PageTitle
	name={action === 'edit' ? `Edit ${collectionValue?.name}` : 'Create Collection'}
	icon={collectionValue?.icon || 'ic:baseline-build'}
	showBackButton={true}
	backUrl={`${localePrefix}/config/collectionbuilder`}
>
	<div class="flex gap-2">
		{#if action === 'edit'}
			<button onclick={handleCollectionDelete} class="preset-filled-error-500 btn flex items-center gap-1" disabled={isLoading}>
				<iconify-icon icon="mdi:delete" width="20"></iconify-icon>
				<span class="hidden sm:inline">{button_delete()}</span>
			</button>
		{/if}
		<button onclick={handleCancel} class="preset-outlined-surface-500 btn flex items-center gap-1" disabled={isLoading}>
			<iconify-icon icon="mdi:close" width="20"></iconify-icon>
			<span class="hidden sm:inline">{button_cancel()}</span>
		</button>
		<button onclick={() => handleCollectionSave()} class="preset-filled-primary-500 btn flex items-center gap-1 min-w-[100px]" disabled={isLoading}>
			{#if isLoading}
				<iconify-icon icon="mdi:loading" width="20" class="animate-spin"></iconify-icon>
			{:else}
				<iconify-icon icon="mdi:content-save" width="20"></iconify-icon>
			{/if}
			<span>{button_save()}</span>
		</button>
	</div>
</PageTitle>

<div class="flex h-[calc(100vh-120px)] min-h-0 flex-col gap-5 lg:grid lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] lg:gap-8">
	<div class="min-h-0">
		<SetupStepper
			{steps}
			{currentStep}
			{stepCompleted}
			{stepClickable}
			{legendItems}
			onselectStep={goToStep}
		/>
	</div>

	<div class="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-surface-200-800 bg-surface-50-950 shadow-sm">
		<div class="border-b border-surface-200-800 px-4 py-4 sm:px-6">
			<div class="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
				<div>
					<p class="text-xs font-semibold uppercase tracking-[0.24em] text-primary-500">Step {currentStep + 1} of {steps.length}</p>
					<h2 class="text-2xl font-bold">{steps[currentStep].label}</h2>
					<p class="mt-1 text-sm text-surface-500">{steps[currentStep].shortDesc}</p>
				</div>
				<div class="rounded-full border border-surface-200-800 px-3 py-1.5 text-xs font-medium text-surface-500">
					{collectionFields.length} widget{collectionFields.length === 1 ? '' : 's'}
				</div>
			</div>
		</div>

		<div class="flex-1 overflow-y-auto p-4 sm:p-6">
			{#if currentStep === 0}
				<section class="rounded-xl border border-surface-200-800 bg-surface-50-950 p-6 shadow-sm">
					<div class="mb-4 flex items-center gap-2 border-b border-surface-200-800 pb-2">
						<iconify-icon icon="mdi:cog" width="24" class="text-primary-500"></iconify-icon>
						<h2 class="text-xl font-bold">Collection identity</h2>
					</div>
				<CollectionForm 
						data={collectionValue} 
						handlePageTitleUpdate={updateCollectionName}
						onFormValidityChange={handleFormValidityChange}
						onDataChange={handleFormDataChange}
					/>
				</section>
			{:else if currentStep === 1}
				<section class="space-y-4">
					<CollectionWidgetOptimized fields={collectionFields} roles={roleList} wizardMode="select" />
				</section>
			{:else if currentStep === 2}
				<section class="space-y-4">
					<CollectionWidgetOptimized fields={collectionFields} roles={roleList} wizardMode="order" />
				</section>
			{:else if currentStep === 3}
				<section class="space-y-4">
					<CollectionWidgetOptimized fields={collectionFields} roles={roleList} wizardMode="settings" />
				</section>
			{:else}
				<section class="grid gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
					<div class="rounded-xl border border-surface-200-800 bg-surface-50-950 p-6 shadow-sm">
						<div class="mb-4 flex items-center gap-2 border-b border-surface-200-800 pb-2">
							<iconify-icon icon="mdi:file-document-outline" width="24" class="text-primary-500"></iconify-icon>
							<h3 class="text-lg font-bold">Collection summary</h3>
						</div>
						<dl class="grid gap-4 sm:grid-cols-2">
							<div>
								<dt class="text-xs font-semibold uppercase tracking-wider text-surface-500">Name</dt>
								<dd class="mt-1 font-medium">{collectionValue?.name || '-'}</dd>
							</div>
							<div>
								<dt class="text-xs font-semibold uppercase tracking-wider text-surface-500">Slug</dt>
								<dd class="mt-1 font-medium">{collectionValue?.slug || '-'}</dd>
							</div>
							<div>
								<dt class="text-xs font-semibold uppercase tracking-wider text-surface-500">Icon</dt>
								<dd class="mt-1 flex items-center gap-2 font-medium">
									<iconify-icon icon={collectionValue?.icon || 'bi:collection'} width="18"></iconify-icon>
									<span>{collectionValue?.icon || 'bi:collection'}</span>
								</dd>
							</div>
							<div>
								<dt class="text-xs font-semibold uppercase tracking-wider text-surface-500">Status</dt>
								<dd class="mt-1 font-medium">{collectionValue?.status || 'unpublished'}</dd>
							</div>
							<div class="sm:col-span-2">
								<dt class="text-xs font-semibold uppercase tracking-wider text-surface-500">Description</dt>
								<dd class="mt-1 text-sm text-surface-300">{collectionValue?.description || 'No description added yet.'}</dd>
							</div>
						</dl>
					</div>

					<div class="rounded-xl border border-surface-200-800 bg-surface-50-950 p-6 shadow-sm">
						<div class="mb-4 flex items-center justify-between border-b border-surface-200-800 pb-2">
							<div class="flex items-center gap-2">
								<iconify-icon icon="mdi:widgets-outline" width="24" class="text-primary-500"></iconify-icon>
								<h3 class="text-lg font-bold">Widget checklist</h3>
							</div>
							<span class="text-xs text-surface-500">{collectionFields.length} total</span>
						</div>
						{#if collectionFields.length > 0}
							<div class="space-y-3">
								{#each collectionFields as field, index (field.db_fieldName || field.label || index)}
									<div class="rounded-xl border border-surface-200-800 bg-surface-100-900 p-4">
										<div class="flex items-start justify-between gap-3">
											<div>
												<p class="font-semibold">{field.label || `Widget ${index + 1}`}</p>
												<p class="mt-1 text-xs text-surface-500">{field.db_fieldName || 'No slug set'}</p>
											</div>
											<div class="rounded-full bg-surface-200-800 px-2 py-1 text-[10px] font-semibold uppercase text-surface-500">
												{field.widget?.key || field.widget?.Name || 'Widget'}
											</div>
										</div>
									</div>
								{/each}
							</div>
						{:else}
							<div class="rounded-xl border-2 border-dashed border-surface-200-800 p-8 text-center text-sm text-surface-500">
								No widgets added yet. Go back and add at least one field before saving.
							</div>
						{/if}
					</div>
				</section>
			{/if}
		</div>

		<div class="flex items-center justify-between gap-3 border-t border-surface-200-800 px-4 py-4 sm:px-6">
			<div class="flex-1">
				{#if currentStep > 0}
					<button type="button" class="preset-outlined-surface-500 btn flex items-center gap-2" onclick={goPrevious}>
						<iconify-icon icon="mdi:arrow-left" width="18"></iconify-icon>
						Back
					</button>
				{/if}
			</div>

			<div class="text-xs font-medium uppercase tracking-wider text-surface-500">
				{currentStep + 1} / {steps.length}
			</div>

			<div class="flex flex-1 justify-end">
				{#if currentStep < steps.length - 1}
					<button
						type="button"
						class="preset-filled-primary-500 btn flex items-center gap-2"
						onclick={goNext}
						disabled={isLoading}
					>
						Next
						<iconify-icon icon="mdi:arrow-right" width="18"></iconify-icon>
					</button>
				{:else}
					<button
						type="button"
						class="preset-filled-primary-500 btn flex items-center gap-2"
						onclick={() => handleCollectionSave()}
						disabled={isLoading || collectionFields.length === 0}
					>
						{#if isLoading}
							<iconify-icon icon="mdi:loading" width="18" class="animate-spin"></iconify-icon>
						{:else}
							<iconify-icon icon="mdi:content-save" width="18"></iconify-icon>
						{/if}
						Save Collection
					</button>
				{/if}
			</div>
		</div>
	</div>
</div>

{#if showWarningModal && migrationPlan}
	<ModalSchemaWarning
		breakingChanges={migrationPlan.changes.map((c: any) => ({
			type: c.type,
			fieldName: c.fieldName,
			message: c.message,
			suggestion: c.suggestion,
			dataLoss: c.severity === 'critical'
		}))}
		collectionName={collectionValue?.name || ''}
		onConfirm={() => handleCollectionSave(true)}
		onCancel={() => {
			showWarningModal = false;
			migrationPlan = null;
		}}
	/>
{/if}

