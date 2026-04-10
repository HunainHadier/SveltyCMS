<!-- 
@files src/routes/(app)/config/collectionbuilder/[...contentTypes]/tabs/CollectionWidget/tabsFields/Default.svelte
@component
**This component displays the default tab fields**

Features:
- Label
- Display
- DB Field Name
- Required
- Translated
- Icon
- Helper
- Width

-->

<script lang="ts">
	// Stores

	import InputSwitch from '@src/components/system/builder/input-switch.svelte';
	import { collections } from '@src/stores/collection-store.svelte';
	import { asAny } from '@utils/utils';
	import type { Component } from 'svelte';

	// GuiSchema is a record of field properties with their widget configs
	type GuiSchema = Record<string, { widget: Component<any> }>;

	interface Props {
		guiSchema: GuiSchema;
	}

	const { guiSchema }: Props = $props();

	const fallbackGuiSchema: GuiSchema = {
		label: { widget: 'Input' as any },
		db_fieldName: { widget: 'Input' as any },
		required: { widget: 'Toggles' as any },
		translated: { widget: 'Toggles' as any },
		icon: { widget: 'IconifyIconsPicker' as any },
		helper: { widget: 'Input' as any },
		width: { widget: 'Input' as any }
	};

	const effectiveGuiSchema = $derived({
		...fallbackGuiSchema,
		...(guiSchema || {})
	});

	// Get all properties from the guiSchema
	const allProperties = $derived(Object.keys(effectiveGuiSchema || {}));

	// Define standard/default properties that should appear first
	const standardProperties = ['label', 'db_fieldName', 'required', 'translated', 'icon', 'helper', 'width'];

	// Get additional properties from the widget's GuiSchema
	const additionalProperties = $derived(allProperties.filter((prop) => !standardProperties.includes(prop) && prop !== 'permissions'));

	// Combine them in order: standard first, then additional
	const displayProperties = $derived([...standardProperties, ...additionalProperties]);
	const visibleProperties = $derived(displayProperties.filter((prop) => Boolean(effectiveGuiSchema[prop])));

	const propertyHints: Record<string, string> = {
		label: 'Field label shown to editors.',
		db_fieldName: 'Database-safe name used for storing this field.',
		required: 'Require a value before the entry can be saved.',
		translated: 'Enable translation-aware content for this field.',
		icon: 'Choose the icon shown in the builder.',
		helper: 'Optional helper text shown below the field.',
		width: 'Control how much horizontal space this field uses.'
	};

	function defaultValue(property: string) {
		if (property === 'required' || property === 'translated') {
			return false;
		}
		return (collections.targetWidget.widget as any)?.Name;
	}

	function handleUpdate(detail: { value?: any; icon?: any }, property: string) {
		// Update the targetWidget store. Icon picker emits icon (not value); use detail.icon for 'icon' property.
		const currentWidget = collections.targetWidget;
		const value = property === 'icon' ? (detail.icon ?? detail.value) : (detail.value ?? detail.icon);
		currentWidget[property] = value;
		collections.setTargetWidget(currentWidget);
	}
</script>

{#if visibleProperties.length > 0}
	<div class="grid gap-3 md:grid-cols-2">
		{#each displayProperties as property (property)}
			{#if guiSchema[property]}
				<div class="rounded-xl border border-surface-200-800 bg-surface-100-900 p-4 shadow-sm transition-colors hover:border-primary-500/40">
					<div class="mb-3 flex items-start justify-between gap-3">
						<div>
							<h4 class="font-semibold capitalize">{property.replace(/_/g, ' ')}</h4>
							<p class="mt-1 text-xs text-surface-500">{propertyHints[property] || 'Adjust this field setting.'}</p>
						</div>
					</div>
					<InputSwitch
						value={collections.targetWidget[property] ?? defaultValue(property)}
						icon={collections.targetWidget[property] as string}
						widget={asAny(effectiveGuiSchema[property]?.widget)}
						key={property}
						onupdate={(e: { value: any }) => handleUpdate(e, property)}
					/>
				</div>
			{/if}
		{/each}
	</div>
{:else}
	<div class="rounded-xl border border-dashed border-surface-200-800 bg-surface-100-900 p-6 text-center">
		<h4 class="font-semibold">No default settings detected</h4>
		<p class="mt-2 text-sm text-surface-500">
			This widget may only expose permissions or specific options. If you expected fields here, the widget schema key may need to be normalized.
		</p>
	</div>
{/if}
