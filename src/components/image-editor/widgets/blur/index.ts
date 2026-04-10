/**
 * @file src/components/image-editor/widgets/Blur/index.ts
 * @description Blur tool for selective rectangular image redaction
 */
import type { Component } from 'svelte';
import Tool from './tool.svelte';

export default {
	key: 'blur',
	title: 'Blur',
	icon: 'mdi:blur',
	description: 'Blur rectangular regions of the image',
	category: 'privacy',
	order: 30,
	tool: Tool as unknown as Component<Record<string, unknown>>
};
