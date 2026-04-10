/**
 * @file src/routes/api/systemVirtualFolder/[id]/+server.ts
 * @description API endpoint for individual system virtual folder operations
 */

import type { ISODateString } from '@src/content/types';
import { dbAdapter } from '@src/databases/db';
import type { SystemVirtualFolder } from '@src/databases/db-interface';
import { getPrivateSettingSync } from '@src/services/settings-service';
import { error, json } from '@sveltejs/kit';
import { logger } from '@utils/logger.server';
import { constructMediaUrl } from '@utils/media/media-utils';
import type { RequestHandler } from './$types';

interface MediaDoc {
	_id?: string;
	filename?: string;
	thumbnailHeight?: number;
	thumbnailWidth?: number;
	folderId?: string | null;
	[key: string]: unknown;
}

// GET /api/systemVirtualFolder/[id] - Fetches contents of a specific virtual folder
export const GET: RequestHandler = async ({ params, locals }) => {
	const { user, tenantId } = locals;
	const { id } = params;
	const resolvedTenantId = tenantId ?? (user as { tenantId?: string | null }).tenantId ?? 'default';

	try {
		if (!user) {
			throw error(401, 'Authentication required');
		}

		if (getPrivateSettingSync('MULTI_TENANT') && !resolvedTenantId) {
			throw error(400, 'Tenant could not be identified for this operation.');
		}

		if (!dbAdapter) {
			throw error(500, 'Database adapter not available');
		}

		let currentFolder: SystemVirtualFolder | null = null;
		let folders: SystemVirtualFolder[] = [];
		let files: MediaDoc[] = [];

		if (id === 'root') {
			// Root folder - get top-level folders and files
			const folderResult = await dbAdapter.system.virtualFolder.getByParentId(null);
			folders = folderResult.success ? folderResult.data || [] : [];

			const mediaResult = await dbAdapter.media.files.getByFolder(undefined, {
				pageSize: 100,
				page: 1,
				sortField: 'updatedAt',
				sortDirection: 'desc',
				user
			}, false, resolvedTenantId);
			files = mediaResult.success ? ((mediaResult.data?.items || []) as unknown as MediaDoc[]) : [];
		} else {
			// Specific folder
			const folderResult = await dbAdapter.system.virtualFolder.getById(id as any);
			currentFolder = folderResult.success ? folderResult.data : null;

			if (!currentFolder) {
				throw error(404, 'Folder not found');
			}

			const subfolderResult = await dbAdapter.system.virtualFolder.getByParentId(id as any);
			folders = subfolderResult.success ? subfolderResult.data || [] : [];

			const mediaResult = await dbAdapter.media.files.getByFolder(id as any, {
				pageSize: 100,
				page: 1,
				sortField: 'updatedAt',
				sortDirection: 'desc',
				user
			}, false, resolvedTenantId);
			files = mediaResult.success ? ((mediaResult.data?.items || []) as unknown as MediaDoc[]) : [];
		}

		// Process files with URL construction
		const processedFiles = files.map((file) => {
			try {
				const originalUrl = constructMediaUrl(file as any, 'original');
				const thumbnailUrl = constructMediaUrl(file as any, 'thumbnail');
				return {
					...file,
					url: originalUrl,
					thumbnail: {
						url: thumbnailUrl,
						width: file.thumbnailWidth || 200,
						height: file.thumbnailHeight || 200
					}
				};
			} catch (err) {
				logger.warn(`Failed to construct URL for file ${file.filename}: ${err}`);
				return {
					...file,
					url: '/Default_User.svg',
					thumbnail: {
						url: '/Default_User.svg',
						width: 200,
						height: 200
					}
				};
			}
		});

		logger.debug(`Fetched folder ${id}: ${processedFiles.length} files, ${folders.length} subfolders`, { tenantId: resolvedTenantId });

		return json({
			success: true,
			data: {
				currentFolder,
				contents: {
					files: processedFiles,
					folders
				}
			}
		});
	} catch (err) {
		const message = err instanceof Error ? err.message : 'Unknown error occurred';
		logger.error(`Error fetching folder contents for ${id}: ${message}`, {
			tenantId: resolvedTenantId
		});
		throw error(500, message);
	}
};

// PATCH /api/systemVirtualFolder/[id] - Update a folder
export const PATCH: RequestHandler = async ({ params, request, locals }) => {
	const { user, tenantId } = locals;
	const { id } = params;

	try {
		if (!user) {
			throw error(401, 'Authentication required');
		}

		if (getPrivateSettingSync('MULTI_TENANT') && !tenantId) {
			throw error(400, 'Tenant could not be identified for this operation.');
		}

		if (!dbAdapter) {
			throw error(500, 'Database adapter not available');
		}

		const body = await request.json();
		const { name } = body;

		if (!name || typeof name !== 'string') {
			throw error(400, 'Name is required and must be a string');
		}

		// Get the current folder to update its path
		const currentResult = await dbAdapter.system.virtualFolder.getById(id as any);
		if (!(currentResult.success && currentResult.data)) {
			throw error(404, 'Folder not found');
		}

		const currentFolder = currentResult.data;

		// Build new path
		let newPath = '';
		if (currentFolder.parentId) {
			const parentResult = await dbAdapter.system.virtualFolder.getById(currentFolder.parentId as any);
			if (parentResult.success && parentResult.data) {
				newPath = `${parentResult.data.path}/${name.trim()}`;
			} else {
				throw error(400, 'Parent folder not found');
			}
		} else {
			newPath = `/${name.trim()}`;
		}

		const updateData = {
			name: name.trim(),
			path: newPath,
			updatedAt: new Date().toISOString() as ISODateString
		};

		const result = await dbAdapter.system.virtualFolder.update(id as any, updateData);

		if (!result.success) {
			logger.error('Failed to update folder', { error: result.error });
			throw error(500, result.error?.message || 'Failed to update folder');
		}

		logger.info(`Updated system virtual folder: ${name}`, {
			tenantId,
			folderId: id
		});

		return json({
			success: true,
			folder: result.data
		});
	} catch (err) {
		const message = err instanceof Error ? err.message : 'Unknown error occurred';
		logger.error(`Error updating system virtual folder: ${message}`, {
			tenantId,
			folderId: id
		});
		throw error(500, message);
	}
};

// DELETE /api/systemVirtualFolder/[id] - Delete a folder
export const DELETE: RequestHandler = async ({ params, locals }) => {
	const { user, tenantId } = locals;
	const { id } = params;

	try {
		if (!user) {
			throw error(401, 'Authentication required');
		}

		if (getPrivateSettingSync('MULTI_TENANT') && !tenantId) {
			throw error(400, 'Tenant could not be identified for this operation.');
		}

		if (!dbAdapter) {
			throw error(500, 'Database adapter not available');
		}

		// Check if folder has children
		const allFoldersResult = await dbAdapter.system.virtualFolder.getAll();
		if (allFoldersResult.success && allFoldersResult.data) {
			const hasChildren = allFoldersResult.data.some((f: SystemVirtualFolder) => f.parentId === id);
			if (hasChildren) {
				throw error(400, 'Cannot delete folder with subfolders. Delete subfolders first.');
			}
		}

		// Check if folder has media files
		// TODO: Add media file check when media is properly linked to folders

		const result = await dbAdapter.system.virtualFolder.delete(id as any);

		if (!result.success) {
			logger.error('Failed to delete folder', { error: result.error });
			throw error(500, result.error?.message || 'Failed to delete folder');
		}

		logger.info('Deleted system virtual folder', { tenantId, folderId: id });

		return json({
			success: true
		});
	} catch (err) {
		const message = err instanceof Error ? err.message : 'Unknown error occurred';
		logger.error(`Error deleting system virtual folder: ${message}`, {
			tenantId,
			folderId: id
		});
		throw error(500, message);
	}
};
