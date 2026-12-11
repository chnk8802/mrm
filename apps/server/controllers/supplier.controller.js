import {
    supplierSchema, supplierUpdateSchema, supplierBulkUpdateSchema,
    supplierBulkDeleteSchema, supplierQuerySchema,
} from '@repo/validators';
import { asyncHandler } from '../utils/common/asyncHandler.js';
import { getActor } from '../utils/common/actor.js';
import * as service from '../services/supplier.service.js';

export const createSupplier = asyncHandler(async (req, res) => {
    const input = supplierSchema.parse(req.body);
    const data = await service.createSupplier(getActor(req), input);
    res.status(201).json({ success: true, data, message: 'Supplier created successfully' });
});

export const getSuppliers = asyncHandler(async (req, res) => {
    const filters = supplierQuerySchema.parse(req.query);
    const { data, pagination } = await service.getSuppliers(getActor(req), filters);
    res.json({ success: true, data, pagination });
});

export const getSupplierById = asyncHandler(async (req, res) => {
    const data = await service.getSupplierById(getActor(req), req.params.id);
    res.json({ success: true, data });
});

export const updateSupplier = asyncHandler(async (req, res) => {
    const input = supplierUpdateSchema.parse(req.body);
    const data = await service.updateSupplier(getActor(req), req.params.id, input);
    res.json({ success: true, data, message: 'Supplier updated successfully' });
});

export const deleteSupplier = asyncHandler(async (req, res) => {
    await service.deleteSupplier(getActor(req), req.params.id);
    res.json({ success: true, message: 'Supplier deleted successfully' });
});

export const restoreSupplier = asyncHandler(async (req, res) => {
    await service.restoreSupplier(getActor(req), req.params.id);
    res.json({ success: true, message: 'Supplier restored successfully' });
});

export const permanentlyDeleteSupplier = asyncHandler(async (req, res) => {
    await service.permanentlyDeleteSupplier(getActor(req), req.params.id);
    res.json({ success: true, message: 'Supplier permanently deleted' });
});

export const bulkUpdateSuppliers = asyncHandler(async (req, res) => {
    const input = supplierBulkUpdateSchema.parse(req.body);
    const { modifiedCount, skipped, total } = await service.bulkUpdateSuppliers(getActor(req), input);
    res.json({ success: true, message: `${modifiedCount} of ${total} suppliers updated successfully`, modifiedCount, skipped });
});

export const bulkDeleteSuppliers = asyncHandler(async (req, res) => {
    const input = supplierBulkDeleteSchema.parse(req.body);
    const { deletedCount } = await service.bulkDeleteSuppliers(getActor(req), input);
    res.json({ success: true, message: `${deletedCount} suppliers deleted successfully`, deletedCount });
});

export const getSupplierStats = asyncHandler(async (req, res) => {
    const data = await service.getSupplierStats(getActor(req));
    res.json({ success: true, data });
});