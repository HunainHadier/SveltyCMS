<!--
@file src/routes/(app)/config/collectionbuilder/[action]/[...contentPath]/tabs/CollectionWidgetOptimized.svelte
@component
**This Component handles the optimized collection widget**
-->
<script lang="ts">
	import { SvelteSet } from 'svelte/reactivity';
	import type { FieldInstance } from '@src/content/types';
	import type { Role } from '@src/databases/auth/types';
	import BuzzForm from '@src/routes/(app)/config/collectionbuilder/buzz-form/buzz-form.svelte';
	import { collection, setCollection, setTargetWidget } from '@src/stores/collection-store.svelte';
	import { toast } from '@src/stores/toast.svelte.ts';
	import { widgetFunctions } from '@src/stores/widget-store.svelte.ts';
	import { sveltyRegistry } from '@src/services/json-render/catalog';
	import { Renderer, JSONUIProvider, type Spec } from 'json-render-svelte';
	import { modalState } from '@utils/modal-state.svelte';
	import { asAny, getGuiFields } from '@utils/utils';
	import { untrack } from 'svelte';
	import { flip } from 'svelte/animate';
	import { get } from 'svelte/store';
	import type { DndEvent } from 'svelte-dnd-action';
	import { dndzone } from 'svelte-dnd-action';
	import ModalSelectWidget from './collection-widget/modal-select-widget.svelte';
	import ModalWidgetForm from './collection-widget/modal-widget-form.svelte';

	type WidgetListItem = FieldInstance & { id: number; _dragId: string };

	type WizardMode = 'builder' | 'select' | 'order' | 'settings';

	let { fields = [], roles = [], wizardMode = 'builder' } = $props<{ fields: FieldInstance[]; roles?: Role[]; wizardMode?: WizardMode }>();

	// Stable _dragId by index so we can sync items from props without losing drag identity
	let dragIdsByIndex = $state<Record<number, string>>({});
	let isDragging = $state(false);

	let items = $state<WidgetListItem[]>(
		untrack(() =>
			(fields ?? []).map((f: FieldInstance, i: number) => {
				const id = (dragIdsByIndex[i] ??= Math.random().toString(36).substring(7));
				return { id: i + 1, ...f, _dragId: id } as WidgetListItem;
			})
		)
	);

	// Sync items from props when store updates (e.g. after save) so list and inspector show saved data
	$effect(() => {
		if (isDragging) {
			return;
		}
		const nextFields = fields ?? [];
		const nextDragIds = { ...dragIdsByIndex };
		let added = false;
		for (let i = 0; i < nextFields.length; i++) {
			if (nextDragIds[i] === undefined) {
				nextDragIds[i] = Math.random().toString(36).substring(7);
				added = true;
			}
		}
		if (added) {
			dragIdsByIndex = nextDragIds;
		}
		items = nextFields.map((f: FieldInstance, i: number) => ({
			id: i + 1,
			...f,
			_dragId: nextDragIds[i] ?? Math.random().toString(36).substring(7)
		})) as WidgetListItem[];
	});

	const flipDurationMs = 200;

	function handleDndConsiderLive(e: CustomEvent<DndEvent<WidgetListItem>>) {
		isDragging = true;
		items = e.detail.items;
	}

	function handleDndFinalizeLive(e: CustomEvent<DndEvent<WidgetListItem>>) {
		isDragging = false;
		items = e.detail.items;
		dragIdsByIndex = items.reduce((acc, it, i) => ({ ...acc, [i]: it._dragId }), {});
		updateStore();
	}

	function handleDndConsider(_e: CustomEvent<DndEvent<WidgetListItem>>) {
		// Do not update items during consider — re-render removes the dragged node from DOM
		// and svelte-dnd-action throws "Cannot read properties of undefined (reading 'parentElement')".
		// Only update on finalize.
	}

	function handleDndFinalize(e: CustomEvent<DndEvent<WidgetListItem>>) {
		items = e.detail.items;
		dragIdsByIndex = items.reduce((acc, it, i) => ({ ...acc, [i]: it._dragId }), {});
		updateStore();
	}

	function updateStore() {
		if (collection.value) {
			const nextFields = items.map(({ _dragId, id: _id, ...rest }: { _dragId?: string; id?: number; [key: string]: any }) => rest as FieldInstance);
			setCollection({ ...collection.value, fields: nextFields });
		}
	}

	function resolveWidgetIndex(widget: Record<string, unknown>): number {
		const indexFromField = widget.__fieldIndex;
		if (typeof indexFromField === 'number' && indexFromField >= 0 && indexFromField < items.length) {
			return indexFromField;
		}

		const candidateId = widget.id;
		if (typeof candidateId === 'number') {
			const byId = items.findIndex((item: WidgetListItem) => item.id === candidateId);
			if (byId !== -1) {
				return byId;
			}
		}

		const candidateDbName = widget.db_fieldName;
		if (typeof candidateDbName === 'string' && candidateDbName.trim()) {
			const byDbName = items.findIndex((item: WidgetListItem) => item.db_fieldName === candidateDbName);
			if (byDbName !== -1) {
				return byDbName;
			}
		}

		return -1;
	}

	function addField() {
		modalState.trigger(
			ModalSelectWidget as any,
			{
				modalClasses: 'max-w-5xl',
				size: 'fullscreen'
			},
			(r: { selectedWidget: string } | undefined) => {
				if (!r) {
					return;
				}
				queueMicrotask(() => {
					const widgetInstance = get(widgetFunctions)[r.selectedWidget];
					if (widgetInstance) {
						const newWidget = {
							widget: { key: r.selectedWidget, Name: r.selectedWidget } as any,
							GuiFields: getGuiFields({ key: r.selectedWidget }, asAny(widgetInstance.GuiSchema)),
							permissions: {}
						};
						editField(newWidget);
					}
				});
			}
		);
	}

	function editField(field: any) {
		const idx = items.findIndex((i: WidgetListItem) => i.id === field.id);
		setTargetWidget({ ...field, __fieldIndex: idx >= 0 ? idx : undefined });
		modalState.trigger(
			ModalWidgetForm as any,
			{
				title: field.id ? 'Edit Field' : 'New Field',
				modalClasses: 'max-w-6xl',
				size: 'fullscreen',
				value: field,
				roles
			},
			(r: { id?: number; [key: string]: any } | undefined) => {
				if (!r) {
					return;
				}
				// Ensure new fields have a unique db_fieldName so they persist on save
				const existingNames = new SvelteSet((items ?? []).map((i) => (i as FieldInstance).db_fieldName).filter(Boolean));
				const ensureFieldName = (obj: Record<string, unknown>): string => {
					const name = (obj.db_fieldName as string) || (obj.label as string) || (obj.widget as { Name?: string })?.Name || 'field';
					const base =
						String(name)
							.trim()
							.replace(/\s+/g, '_')
							.replace(/[^a-zA-Z0-9_]/g, '') || 'field';
					let candidate = base;
					let n = 0;
					while (existingNames.has(candidate)) {
						candidate = `${base}_${++n}`;
					}
					existingNames.add(candidate);
					return candidate;
				};
				const normalized = { ...r, db_fieldName: r.db_fieldName || ensureFieldName(r) };
				const idx = resolveWidgetIndex(normalized);
				if (idx !== -1) {
					items = items.map((item, i) => (i === idx ? ({ ...item, ...normalized, __fieldIndex: idx } as WidgetListItem) : item));
				} else {
					const newIndex = items.length;
					const newDragId = Math.random().toString(36).substring(7);
					dragIdsByIndex = { ...dragIdsByIndex, [newIndex]: newDragId };
					items = [...items, { id: newIndex + 1, _dragId: newDragId, ...normalized, __fieldIndex: newIndex } as WidgetListItem];
				}
				updateStore();
				// Refresh inspector so right panel shows saved field (label, db_fieldName, required, icon) without reload
				const updatedIndex = idx !== -1 ? idx : items.length - 1;
				const updated = items[updatedIndex];
				if (updated) {
					setTargetWidget({
						...updated,
						__fieldIndex: updatedIndex,
						permissions: updated.permissions ?? {}
					});
				}
			}
		);
	}

	function deleteField(id: number) {
		items = items
			.filter((i: WidgetListItem) => i.id !== id)
			.map((item: WidgetListItem, idx: number) => ({
				...item,
				id: idx + 1
			}));
		dragIdsByIndex = items.reduce((acc, it, i) => ({ ...acc, [i]: it._dragId }), {});
		updateStore();
		toast.info('Field removed from collection');
	}

	function duplicateField(field: WidgetListItem) {
		const newIndex = items.length;
		const newDragId = Math.random().toString(36).substring(7);
		dragIdsByIndex = { ...dragIdsByIndex, [newIndex]: newDragId };
		const newField = {
			...field,
			id: newIndex + 1,
			_dragId: newDragId,
			label: `${field.label} (Copy)`,
			db_fieldName: field.db_fieldName ? `${field.db_fieldName}_copy` : field.db_fieldName
		} as WidgetListItem;
		items = [...items, newField];
		updateStore();
		setTargetWidget({ ...newField, __fieldIndex: newIndex });
		toast.success('Field duplicated');
	}

	let builderView = $state<'list' | 'buzz' | 'preview'>(wizardMode === 'builder' ? 'buzz' : 'list');
	const showViewTabs = $derived(wizardMode === 'builder');
	const showQuickAdd = $derived(wizardMode === 'builder' || wizardMode === 'select');
	const forceListMode = $derived(wizardMode !== 'builder');

	$effect(() => {
		if (forceListMode) {
			builderView = 'list';
		}
	});

	let mockData = $state<Record<string, any>>({});

	function generatePreviewSpec(fieldsToRender: FieldInstance[]): Spec {
		const elements: Record<string, any> = {
			root: {
				type: 'VerticalLayout',
				elements: fieldsToRender.map((f) => f.db_fieldName || f.label)
			}
		};
		fieldsToRender.forEach((field) => {
			const widgetName = field.widget?.Name || 'Text';
			const id = field.db_fieldName || field.label;
			elements[id] = {
				type: 'Control',
				scope: `#/properties/${id}`,
				label: field.label,
				options: {
					widget: widgetName,
					...((field.GuiFields as any) || {})
				}
			};
		});

		return {
			root: 'root',
			elements
		} as unknown as Spec;
	}

	const quickWidgets = [
		{ key: 'input', icon: 'material-symbols:text-fields', label: 'Short Text' },
		{
			key: 'rich-text',
			icon: 'material-symbols:format-list-bulleted-rounded',
			label: 'Rich Text'
		},
		{ key: 'media-upload', icon: 'material-symbols:image-outline', label: 'Image' },
		{
			key: 'relation',
			icon: 'material-symbols:account-tree-outline',
			label: 'Relation'
		}
	];

	function resolveWidgetKey(key: string) {
		const registry = get(widgetFunctions);
		if (registry[key]) {
			return key;
		}
		const lowerKey = key.toLowerCase();
		if (registry[lowerKey]) {
			return lowerKey;
		}
		const kebabKey = key
			.replace(/([a-z])([A-Z])/g, '$1-$2')
			.replace(/\s+/g, '-')
			.toLowerCase();
		if (registry[kebabKey]) {
			return kebabKey;
		}
		return key;
	}

	function addQuickWidget(key: string) {
		const resolvedKey = resolveWidgetKey(key);
		const widgetInstance = get(widgetFunctions)[resolvedKey];
		if (widgetInstance) {
			const newIndex = items.length;
			const newDragId = Math.random().toString(36).substring(7);
			dragIdsByIndex = { ...dragIdsByIndex, [newIndex]: newDragId };
			const label = (widgetInstance as { Name?: string })?.Name || resolvedKey;
			const newWidget = {
				label: `New ${label}`,
				db_fieldName: `new_${resolvedKey.toLowerCase()}`,
				widget: { key: resolvedKey, Name: label } as any,
				GuiFields: getGuiFields({ key: resolvedKey }, asAny(widgetInstance.GuiSchema)),
				permissions: {}
			};
			items = [...items, { id: newIndex + 1, _dragId: newDragId, ...newWidget } as unknown as WidgetListItem];
			updateStore();
			toast.success(`Added ${label} field`);
		} else {
			toast.error(`Widget not available: ${key}`);
		}
	}
</script>

<div class="space-y-4 sm:space-y-6">
	{#if showViewTabs}
		<!-- View Toggle + fields count -->
		<div class="flex flex-wrap items-center justify-between gap-3">
			<div class="flex items-center gap-1 rounded-lg bg-surface-100-900 p-1 shadow-inner border border-surface-200-800">
					<button
						type="button"
						onclick={() => (builderView = 'buzz')}
						class="btn btn-sm flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 transition-all min-h-10 touch-manipulation
						{builderView === 'buzz' ? 'preset-filled-primary-500 shadow-sm' : 'text-surface-500 hover:text-surface-700'}"
					>
					<iconify-icon icon="fluent:design-ideas-24-filled" width="18"></iconify-icon>
					<span class="text-sm sm:text-base">BuzzForm</span>
				</button>
					<button
						type="button"
						onclick={() => (builderView = 'list')}
					class="btn btn-sm flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 transition-all min-h-10 touch-manipulation
						{builderView === 'list' ? 'preset-filled-primary-500 shadow-sm' : 'text-surface-500 hover:text-surface-700'}"
				>
					<iconify-icon icon="mdi:format-list-bulleted" width="18"></iconify-icon>
					<span class="text-sm sm:text-base">Standard List</span>
				</button>
					<button
						type="button"
						onclick={() => (builderView = 'preview')}
					class="btn btn-sm flex items-center gap-2 px-4 py-1.5 transition-all
						{builderView === 'preview' ? 'preset-filled-primary-500 shadow-sm' : 'text-surface-500 hover:text-surface-700'}"
				>
					<iconify-icon icon="mdi:eye" width="18"></iconify-icon>
					<span>Live Preview</span>
				</button>
			</div>
		</div>
	{/if}

	{#if builderView === 'buzz'}
		<div class="h-[calc(100%-3rem)] min-h-0 overflow-y-auto">
			<BuzzForm />
		</div>
	{:else if builderView === 'preview'}
		<div class="rounded-lg border border-surface-200-800 bg-surface-50-950 p-6 shadow-sm">
			<h3 class="mb-4 text-lg font-bold text-primary-500 flex items-center gap-2">
				<iconify-icon icon="mdi:magic-staff"></iconify-icon>
				Live AI-Native Preview
			</h3>
			<p class="text-sm text-surface-500 mb-6">
				This live preview uses the exact same `json-render-svelte` engine that the frontend and the AI MCP agent use, ensuring perfect parity.
			</p>

			<div class="max-w-3xl border border-surface-200-800 rounded-lg p-4 bg-surface-100-900">
				{#key items}
					<JSONUIProvider initialState={mockData}>
						<Renderer registry={sveltyRegistry} spec={generatePreviewSpec(items as FieldInstance[])} />
					</JSONUIProvider>
				{/key}
			</div>

			<div class="mt-8 border-t border-surface-200-800 pt-4">
				<h4 class="text-xs font-bold uppercase text-surface-400 mb-2">Live State Data</h4>
				<pre class="rounded bg-surface-900 p-4 text-xs text-primary-300 overflow-auto max-h-40">{JSON.stringify(mockData, null, 2)}</pre>
			</div>
		</div>
	{:else}
		{#if wizardMode === 'select'}
			<div class="rounded-2xl border border-surface-200-800 bg-surface-50-950 p-4 sm:p-5">
				<h3 class="text-lg font-semibold">Choose your widgets</h3>
				<p class="mt-1 text-sm text-surface-500">
					Start with quick picks or open the full widget selector modal. This keeps room for future marketplace and custom widgets.
				</p>
			</div>
		{:else if wizardMode === 'order'}
			<div class="rounded-2xl border border-surface-200-800 bg-surface-50-950 p-4 sm:p-5">
				<h3 class="text-lg font-semibold">Arrange widget order</h3>
				<p class="mt-1 text-sm text-surface-500">Drag fields into the order editors should see in entry forms.</p>
			</div>
		{:else if wizardMode === 'settings'}
			<div class="rounded-2xl border border-surface-200-800 bg-surface-50-950 p-4 sm:p-5">
				<h3 class="text-lg font-semibold">Configure widget settings</h3>
				<p class="mt-1 text-sm text-surface-500">
					Open any widget to edit its label, icon, slug, and settings tabs for default, special, and permission options.
				</p>
			</div>
		{/if}

		<!-- Quick Add Bar -->
		{#if showQuickAdd}
			<div class="flex flex-wrap gap-2">
				{#each quickWidgets as qw (qw.key)}
					<button
						type="button"
						onclick={() => addQuickWidget(qw.key)}
						class="preset-outlined-surface-500 btn flex items-center gap-1 text-xs hover:preset-filled-primary-500 min-h-9 touch-manipulation"
					>
						<iconify-icon icon={qw.icon} width="16"></iconify-icon>
						{qw.label}
					</button>
				{/each}
				<button
					type="button"
					onclick={addField}
					class="preset-filled-secondary-500 btn flex items-center gap-1 text-xs min-h-9 touch-manipulation w-full sm:w-auto sm:ml-auto"
				>
					<iconify-icon icon="mdi:plus" width="16"></iconify-icon>
					More Widgets
				</button>
			</div>
		{/if}

		<!-- Fields List -->
		<div
			use:dndzone={{ items, flipDurationMs, zoneTabIndex: -1 }}
			onconsider={handleDndConsiderLive}
			onfinalize={handleDndFinalizeLive}
			class="min-h-[200px] space-y-3"
		>
			{#each items as item (item.id)}
				<div animate:flip={{ duration: flipDurationMs }} class="group relative">
					<div
						class="flex items-center gap-4 rounded-lg border border-surface-200-800 bg-surface-100-900 p-3 shadow-sm transition-all hover:border-primary-500/50 hover:bg-surface-200-800"
					>
						<!-- Drag Handle -->
						<div class="cursor-grab text-surface-400 active:cursor-grabbing group-hover:text-primary-500">
							<iconify-icon icon="mdi:drag-vertical" width="24"></iconify-icon>
						</div>

						<!-- Field Icon & Number -->
						<div class="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-surface-200-800 text-sm font-bold">{item.id}</div>

						<!-- Field Info -->
						<div class="flex-1 overflow-hidden">
							<div class="flex items-center gap-2">
								<iconify-icon icon={item.icon || 'mdi:widgets'} width="18" class="text-primary-500"></iconify-icon>
								<span class="truncate font-bold">{item.label}</span>
							</div>
							<div class="flex items-center gap-3 text-xs text-surface-500">
								<span class="font-mono">{item.db_fieldName || '-'}</span>
								<span class="rounded bg-surface-300-700 px-1 py-0.5 text-[10px] uppercase">
									{(item.widget as { key?: string })?.key || 'Generic'}
								</span>
							</div>
						</div>

						<!-- Actions -->
						<div class="flex gap-1 opacity-100 transition-opacity">
							<button
								type="button"
								onclick={() => duplicateField(item)}
								class="preset-ghost-surface-500 btn-icon"
								title="Duplicate"
							>
								<iconify-icon icon="mdi:content-copy" width="18"></iconify-icon>
							</button>
							<button type="button" onclick={() => editField(item)} class="preset-ghost-primary-500 btn-icon" title="Edit">
								<iconify-icon icon="mdi:pencil" width="18"></iconify-icon>
							</button>
							<button
								type="button"
								onclick={() => deleteField(item.id)}
								class="preset-ghost-error-500 btn-icon"
								title="Delete"
							>
								<iconify-icon icon="mdi:trash-can" width="18"></iconify-icon>
							</button>
						</div>
					</div>
				</div>
			{/each}

			{#if items.length === 0}
				<div class="flex h-32 flex-col items-center justify-center rounded-xl border-2 border-dashed border-surface-200-800 text-surface-500">
					<iconify-icon icon="mdi:widgets-outline" width="48" class="mb-2 opacity-20"></iconify-icon>
					<p>
						{wizardMode === 'order'
							? 'Add at least one widget before ordering.'
							: wizardMode === 'settings'
								? 'Add widgets first, then return here to configure them.'
								: 'No fields defined yet. Use the buttons above to start building.'}
					</p>
				</div>
			{/if}
		</div>
	{/if}
</div>
