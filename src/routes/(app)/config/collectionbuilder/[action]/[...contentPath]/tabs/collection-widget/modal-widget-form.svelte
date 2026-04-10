<!-- 
@files src/routes/(app)/config/collectionbuilder/[...contentTypes]/tabs/CollectionWidget/ModalWidgetForm.svelte
@component
**The ModalWidgetForm component is used to display and manage the form for the selected widget in the CollectionWidget component** 
It handles widget configuration, permissions, and specific options.
-->

<script lang="ts">
	// Stores

	import { Tabs } from '@skeletonlabs/skeleton-svelte';
	import { button_cancel, button_delete, button_save, system_permission } from '@src/paraglide/messages';
	import { collectionValue, setCollectionValue, targetWidget } from '@src/stores/collection-store.svelte';
	import { widgets } from '@src/stores/widget-store.svelte.ts';
	import type { Role } from '@src/databases/auth/types';
	import type { SvelteComponent } from 'svelte';
	import Default from './tabs-fields/default.svelte';
	import Permission from './tabs-fields/permission.svelte';
	import Specific from './tabs-fields/specific.svelte';

	let localTabSet = $state('0');

	// Props
	interface Props {
		/** Exposes parent props to this component. */
		parent?: any;
		close?: (value?: any) => void;
		value: any;
		roles?: Role[];
	}

	const { value, close, roles: rolesProp = [] }: Props = $props();

	// Local variables
	// Use props directly instead of modalData
	// Widget key is the folder name (lowercase), not the widget Name
	const availableWidgets = $derived(widgets.widgetFunctions || {});
	const widgetKeyCandidates = $derived.by(() => {
		const rawName = String(value?.widget?.key || value?.widget?.Name || value?.widget?.name || '').trim();
		const normalized = rawName
			.replace(/\s+/g, '')
			.replace(/_/g, '')
			.replace(/-/g, '')
			.trim();
		const kebab = rawName
			.replace(/([a-z0-9])([A-Z])/g, '$1-$2')
			.replace(/\s+/g, '-')
			.replace(/_/g, '-')
			.toLowerCase();
		return Array.from(new Set([rawName, rawName.toLowerCase(), normalized, normalized.toLowerCase(), kebab, kebab.replace(/-/g, '')].filter(Boolean)));
	});
	const widgetKey = $derived.by(() => widgetKeyCandidates.find((candidate) => availableWidgets[candidate]) || widgetKeyCandidates[0] || '');
	const activeWidget = $derived(availableWidgets[widgetKey]);
	const guiSchema = $derived((activeWidget?.GuiSchema || {}) as Record<string, { widget: typeof SvelteComponent }>);
	const widgetDisplayName = $derived(activeWidget?.Name || value?.widget?.Name || value?.widget?.key || 'Widget');
	const widgetDisplayKey = $derived(widgetKey || value?.widget?.key || value?.widget?.Name || 'unknown');

	// Derive options from guiSchema
	const options = $derived(guiSchema ? Object.keys(guiSchema) : []);
	const specificOptions = $derived(
		options.filter(
			(option) => !['label', 'display', 'db_fieldName', 'required', 'translated', 'icon', 'helper', 'width', 'permissions'].includes(option)
		)
	);

	// Save the widget and pass it back through the dialog close callback.
	async function onFormSubmit(): Promise<void> {
		const payload = {
			...targetWidget.value,
			id: value?.id ?? targetWidget.value?.id,
			__fieldIndex: targetWidget.value?.__fieldIndex ?? value?.__fieldIndex,
			permissions: targetWidget.value?.permissions ?? value?.permissions ?? {}
		};
		close?.(payload);
	}

	// Function to delete the widget
	function deleteWidget() {
		const confirmDelete = confirm('Are you sure you want to delete this widget?');
			if (confirmDelete) {
				// Perform deletion logic here
				if (collectionValue && Array.isArray(collectionValue.value.fields)) {
					const newFields = (collectionValue.value.fields as any[]).filter((field: any) => field.id !== value.id);
					setCollectionValue({
						...collectionValue.value,
						fields: newFields
					});
				}
				close?.();
			}
	}

	// Base Classes
	const cForm = 'border border-surface-500 p-4 space-y-4 rounded-xl';
</script>

<div class="flex min-h-[82vh] flex-col gap-5 overflow-hidden">
	<div class="rounded-2xl border border-surface-200-800 bg-surface-100-900 p-5 shadow-sm">
		<div class="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
			<div class="space-y-1">
				<p class="text-xs font-semibold uppercase tracking-[0.22em] text-primary-500">Widget Configuration</p>
				<h3 class="text-2xl font-bold">{widgetDisplayName}</h3>
				<p class="text-sm text-surface-500">
					Key <span class="font-mono text-surface-300">{widgetDisplayKey}</span>
				</p>
			</div>
			<div class="rounded-full border border-surface-200-800 px-3 py-1 text-xs font-medium text-surface-500">
				{specificOptions.length > 0 ? 'Has specific settings' : 'Default only'}
			</div>
		</div>
		<p class="mt-3 text-sm text-surface-500">
			Use the tabs below to edit the field label and behavior, then refine access rules or widget-specific settings.
		</p>
	</div>

	<!-- Tabs Headers -->
	<form class={`${cForm} max-h-[calc(90vh-240px)] overflow-y-auto rounded-2xl border border-surface-200-800 bg-surface-50-950 p-5 shadow-inner`}>
		<Tabs value={localTabSet} onValueChange={(e) => (localTabSet = e.value)}>
			<Tabs.List class="grid grid-cols-1 gap-3 border-b border-surface-200-800 pb-4 sm:flex sm:flex-wrap sm:justify-start">
				<Tabs.Trigger value="0">
					<div class="flex items-center gap-2 rounded-xl border border-transparent bg-surface-100-900 px-4 py-3 transition-colors">
						<iconify-icon icon="mdi:required" width={24}></iconify-icon>
						<div class="text-left">
							<span class="block font-semibold">Default</span>
							<span class="block text-xs text-surface-400">Basic field options</span>
						</div>
					</div>
				</Tabs.Trigger>
				<Tabs.Trigger value="1">
					<div class="flex items-center gap-2 rounded-xl border border-transparent bg-surface-100-900 px-4 py-3 transition-colors">
						<iconify-icon icon="mdi:security-lock" width={24}></iconify-icon>
						<div class="text-left">
							<span class="block font-semibold">{system_permission()}</span>
							<span class="block text-xs text-surface-400">Visibility and access</span>
						</div>
					</div>
				</Tabs.Trigger>

				{#if specificOptions.length > 0}
					<Tabs.Trigger value="2">
						<div class="flex items-center gap-2 rounded-xl border border-transparent bg-surface-100-900 px-4 py-3 transition-colors">
							<iconify-icon icon="ph:star-fill" width={24}></iconify-icon>
							<div class="text-left">
								<span class="block font-semibold">Specific</span>
								<span class="block text-xs text-surface-400">Widget-only settings</span>
							</div>
						</div>
					</Tabs.Trigger>
				{/if}
			</Tabs.List>

			<Tabs.Content value="0" class="pt-4">
				<Default guiSchema={guiSchema as any} />
			</Tabs.Content>
			<Tabs.Content value="1" class="pt-4">
				<Permission roles={rolesProp} />
			</Tabs.Content>
			{#if specificOptions.length > 0}
				<Tabs.Content value="2" class="pt-4">
					<Specific />
				</Tabs.Content>
			{/if}
		</Tabs>
	</form>

	<div class="hidden"></div>

	<footer class="sticky bottom-0 z-10 -mx-1 rounded-2xl border border-surface-200-800 bg-surface-100-900/95 px-4 py-4 shadow-xl backdrop-blur-sm sm:px-5">
		<div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
			<button type="button" onclick={deleteWidget} aria-label="Delete" class="preset-filled-error-500 btn w-full justify-center gap-2 sm:w-auto">
				<iconify-icon icon="icomoon-free:bin" width={22}></iconify-icon>
				<span>{button_delete()}</span>
			</button>

			<div class="flex flex-col gap-3 sm:flex-row sm:justify-end sm:gap-4">
				<button
					type="button"
					aria-label={button_cancel()}
					class="btn preset-outlined-secondary-500 w-full justify-center gap-2 sm:w-auto"
					onclick={() => close?.()}
				>
					<iconify-icon icon="mdi:close" width={20}></iconify-icon>
					{button_cancel()}
				</button>
				<button
					type="button"
					aria-label={button_save()}
					class="btn preset-filled-primary-500 w-full justify-center gap-2 sm:w-auto"
					onclick={onFormSubmit}
				>
					<iconify-icon icon="mdi:content-save" width={20}></iconify-icon>
					{button_save()}
				</button>
			</div>
		</div>
	</footer>
</div>
