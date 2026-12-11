import {
    customerSchema, customerUpdateSchema, customerBulkUpdateSchema,
    customerBulkDeleteSchema, customerQuerySchema,
} from '@repo/validators';
import { asyncHandler } from '../utils/common/asyncHandler.js';
import { getActor } from '../utils/common/actor.js';
import * as service from '../services/customer.service.js';

export const createCustomer = asyncHandler(async (req, res) => {
    const input = customerSchema.parse(req.body);
    const data = await service.createCustomer(getActor(req), input);
    res.status(201).json({ success: true, data, message: 'Customer created successfully' });
});

export const getCustomers = asyncHandler(async (req, res) => {
    const filters = customerQuerySchema.parse(req.query);
    const { data, pagination } = await service.getCustomers(getActor(req), filters);
    res.json({ success: true, data, pagination });
});

export const getCustomerById = asyncHandler(async (req, res) => {
    const data = await service.getCustomerById(getActor(req), req.params.id);
    res.json({ success: true, data });
});

export const updateCustomer = asyncHandler(async (req, res) => {
    const input = customerUpdateSchema.parse(req.body);
    const data = await service.updateCustomer(getActor(req), req.params.id, input);
    res.json({ success: true, data, message: 'Customer updated successfully' });
});

export const deleteCustomer = asyncHandler(async (req, res) => {
    await service.deleteCustomer(getActor(req), req.params.id);
    res.json({ success: true, message: 'Customer deleted successfully' });
});

export const restoreCustomer = asyncHandler(async (req, res) => {
    await service.restoreCustomer(getActor(req), req.params.id);
    res.json({ success: true, message: 'Customer restored successfully' });
});

export const permanentlyDeleteCustomer = asyncHandler(async (req, res) => {
    await service.permanentlyDeleteCustomer(getActor(req), req.params.id);
    res.json({ success: true, message: 'Customer permanently deleted' });
});

export const bulkUpdateCustomers = asyncHandler(async (req, res) => {
    const input = customerBulkUpdateSchema.parse(req.body);
    const { modifiedCount, skipped } = await service.bulkUpdateCustomers(getActor(req), input);
    res.json({ success: true, message: `${modifiedCount} customers updated successfully`, modifiedCount, skipped });
});

export const bulkDeleteCustomers = asyncHandler(async (req, res) => {
    const input = customerBulkDeleteSchema.parse(req.body);
    const { deletedCount } = await service.bulkDeleteCustomers(getActor(req), input);
    res.json({ success: true, message: `${deletedCount} customers deleted successfully`, deletedCount });
});

export const getCustomerStats = asyncHandler(async (req, res) => {
    const data = await service.getCustomerStats(getActor(req));
    res.json({ success: true, data });
});