import { isValidObjectId } from 'mongoose';
import Customer from '../models/customer.model.js';
import Repair from '../models/repair.model.js';
import { AppError } from '../utils/common/AppError.js';
import withTransaction from '../utils/common/withTransaction.js';
import { flattenObject } from '../utils/common/flattenObject.js';
import { checkRecordCap } from '../utils/common/checkRecordCap.js';

const assertId = (id) => {
    if (!isValidObjectId(id)) throw new AppError(400, 'Invalid ID');
};

export const createCustomer = async (actor, input) => {
    await checkRecordCap();
    return Customer.create(input);
};

export const getCustomers = async (actor, filters) => {
    const { page, limit, sortBy, sortOrder, search, customerType, isActive } = filters;

    const query = { isDeleted: false };
    if (search) {
        query.$or = [
            { name: { $regex: search, $options: 'i' } },
            { email: { $regex: search, $options: 'i' } },
            { phone: { $regex: search, $options: 'i' } },
        ];
    }
    if (customerType) query.customerType = customerType;
    if (isActive !== undefined) query.isActive = isActive;

    const [data, total] = await Promise.all([
        Customer.find(query)
            .sort({ [sortBy]: sortOrder === 'asc' ? 1 : -1 })
            .skip((page - 1) * limit)
            .limit(limit),
        Customer.countDocuments(query),
    ]);

    return { data, pagination: { page, limit, total, pages: Math.ceil(total / limit) } };
};

export const getCustomerById = async (actor, id) => {
    assertId(id);
    const customer = await Customer.findOne({ _id: id, isDeleted: false });
    if (!customer) throw new AppError(404, 'Customer not found');
    return customer;
};

export const updateCustomer = async (actor, id, input) => {
    assertId(id);
    const customer = await Customer.findOneAndUpdate(
        { _id: id, isDeleted: false },
        { $set: flattenObject(input) },
        { new: true, runValidators: true }
    );
    if (!customer) throw new AppError(404, 'Customer not found');
    return customer;
};

export const deleteCustomer = async (actor, id) => {
    assertId(id);

    await withTransaction(async (session) => {
        const hasRepairs = await Repair.exists({ customer: id, isDeleted: false }).session(session);
        if (hasRepairs) throw new AppError(400, 'Customer has repair orders and cannot be deleted');

        const customer = await Customer.findOneAndUpdate(
            { _id: id, isDeleted: false },
            { isDeleted: true },
            { new: true, session }
        );
        if (!customer) throw new AppError(404, 'Customer not found');
    });
};

export const restoreCustomer = async (actor, id) => {
    assertId(id);
    const customer = await Customer.findById(id).select('+isDeleted');
    if (!customer) throw new AppError(404, 'Customer not found');
    if (!customer.isDeleted) throw new AppError(400, 'Customer is not deleted');

    customer.isDeleted = false;
    await customer.save();
};

export const permanentlyDeleteCustomer = async (actor, id) => {
    assertId(id);
    const customer = await Customer.findOne({ _id: id, isDeleted: true }).select('+isDeleted');
    if (!customer) throw new AppError(404, 'Customer not found or not soft deleted');
    await Customer.findByIdAndDelete(id);
};

export const bulkUpdateCustomers = async (actor, { ids, data }) => {
    const result = await Customer.updateMany(
        { _id: { $in: ids }, isDeleted: false },
        { $set: flattenObject(data) }
    );
    if (result.matchedCount === 0) {
        throw new AppError(400, 'No customers were updated. They may not exist or are deleted.');
    }
    return { modifiedCount: result.modifiedCount, skipped: ids.length - result.matchedCount };
};

export const bulkDeleteCustomers = async (actor, { ids }) => {
    return withTransaction(async (session) => {
        const hasRepairs = await Repair.exists({ customer: { $in: ids }, isDeleted: false }).session(session);
        if (hasRepairs) {
            throw new AppError(400, 'One or more customers have active repair orders and cannot be deleted');
        }

        const result = await Customer.updateMany(
            { _id: { $in: ids }, isDeleted: false },
            { isDeleted: true },
            { session }
        );
        return { deletedCount: result.modifiedCount };
    });
};

export const getCustomerStats = async (actor) => {
    const stats = await Customer.aggregate([
        { $match: { isDeleted: false } },
        {
            $group: {
                _id: null,
                total: { $sum: 1 },
                active: { $sum: { $cond: ['$isActive', 1, 0] } },
                inactive: { $sum: { $cond: ['$isActive', 0, 1] } },
                business: { $sum: { $cond: [{ $eq: ['$customerType', 'business'] }, 1, 0] } },
                individual: { $sum: { $cond: [{ $eq: ['$customerType', 'individual'] }, 1, 0] } },
            },
        },
        { $project: { _id: 0 } },
    ]);
    return stats[0] || {};
};