import {
    sparePartUsageSchema,
    sparePartUsageBulkCreateSchema,
    sparePartUsageUpdateSchema,
    sparePartUsageBulkUpdateSchema,
    sparePartUsageQuerySchema,
} from '@repo/validators';
import { asyncHandler } from '../utils/common/asyncHandler.js';
import { getActor } from '../utils/common/actor.js';
import * as service from '../services/sparePartUsage.service.js';

/** @route POST /api/spare-part-usage  @access Private (Admin/Staff) */
export const createSparePartUsage = asyncHandler(async (req, res) => {
    const input = sparePartUsageSchema.parse(req.body);
    const data = await service.createSparePartUsage(getActor(req), input);
    res.status(201).json({ success: true, data, message: 'Spare part added successfully' });
});

/** @route POST /api/spare-part-usage/bulk  @access Private (Admin/Staff) */
export const bulkCreateSparePartUsage = asyncHandler(async (req, res) => {
    const input = sparePartUsageBulkCreateSchema.parse(req.body);
    const data = await service.bulkCreateSparePartUsage(getActor(req), input);
    res.status(201).json({ success: true, data, message: `${data.length} spare parts added successfully` });
});

/** @route GET /api/spare-part-usage  @access Private (Admin/Staff) */
export const getSparePartUsages = asyncHandler(async (req, res) => {
    const filters = sparePartUsageQuerySchema.parse(req.query);
    const { data, pagination } = await service.getSparePartUsages(getActor(req), filters);
    res.json({ success: true, data, pagination });
});

/** @route GET /api/spare-part-usage/:id  @access Private (Admin/Staff) */
export const getSparePartUsageById = asyncHandler(async (req, res) => {
    const data = await service.getSparePartUsageById(getActor(req), req.params.id);
    res.json({ success: true, data });
});

/** @route PATCH /api/spare-part-usage/:id  @access Private (Admin/Staff) */
export const updateSparePartUsage = asyncHandler(async (req, res) => {
    const input = sparePartUsageUpdateSchema.parse(req.body);
    const data = await service.updateSparePartUsage(getActor(req), req.params.id, input);
    res.json({ success: true, data, message: 'Spare part updated successfully' });
});

/** @route PATCH /api/spare-part-usage/bulk  @access Private (Admin/Staff) */
export const bulkUpdateSparePartUsage = asyncHandler(async (req, res) => {
    const { updates } = sparePartUsageBulkUpdateSchema.parse(req.body);
    const data = await service.bulkUpdateSparePartUsage(getActor(req), updates);
    res.json({ success: true, data, message: `${data.length} spare parts updated successfully` });
});

/** @route DELETE /api/spare-part-usage/:id  @access Private (Admin/Staff) */
export const deleteSparePartUsage = asyncHandler(async (req, res) => {
    await service.deleteSparePartUsage(getActor(req), req.params.id);
    res.json({ success: true, message: 'Spare part deleted successfully' });
});