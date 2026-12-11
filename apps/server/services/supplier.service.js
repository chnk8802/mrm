import { isValidObjectId } from 'mongoose';
import Supplier from '../models/supplier.model.js';
import SparePartUsage from '../models/sparePartUsage.model.js';
import { AppError } from '../utils/common/AppError.js';
import withTransaction from '../utils/common/withTransaction.js';
import { flattenObject } from '../utils/common/flattenObject.js';
import { checkRecordCap } from '../utils/common/checkRecordCap.js';

const assertId = (id) => {
    if (!isValidObjectId(id)) throw new AppError(400, 'Invalid ID');
};

export const createSupplier = async (actor, input) => {
    await checkRecordCap();
    return Supplier.create(input);
};

export const getSuppliers = async (actor, filters) => {
    const { page, limit, sortBy, sortOrder, search, isActive } = filters;

    const query = { isDeleted: false };
    if (search) {
        query.$or = [
            { name: { $regex: search, $options: 'i' } },
            { phone: { $regex: search, $options: 'i' } },
            { email: { $regex: search, $options: 'i' } },
        ];
    }
    if (isActive !== undefined) query.isActive = isActive;

    const [data, total] = await Promise.all([
        Supplier.find(query)
            .sort({ [sortBy]: sortOrder === 'asc' ? 1 : -1 })
            .skip((page - 1) * limit)
            .limit(limit),
        Supplier.countDocuments(query),
    ]);

    return { data, pagination: { page, limit, total, pages: Math.ceil(total / limit) } };
};

export const getSupplierById = async (actor, id) => {
    assertId(id);
    const supplier = await Supplier.findOne({ _id: id, isDeleted: false });
    if (!supplier) throw new AppError(404, 'Supplier not found');
    return supplier;
};

export const updateSupplier = async (actor, id, input) => {
    assertId(id);
    const supplier = await Supplier.findOneAndUpdate(
        { _id: id, isDeleted: false },
        { $set: flattenObject(input) },
        { new: true, runValidators: true }
    );
    if (!supplier) throw new AppError(404, 'Supplier not found');
    return supplier;
};

export const deleteSupplier = async (actor, id) => {
    assertId(id);

    await withTransaction(async (session) => {
        const hasParts = await SparePartUsage.exists({ supplier: id, isDeleted: false }).session(session);
        if (hasParts) throw new AppError(400, 'Supplier has spare part records and cannot be deleted');

        const supplier = await Supplier.findOneAndUpdate(
            { _id: id, isDeleted: false },
            { isDeleted: true },
            { new: true, session }
        );
        if (!supplier) throw new AppError(404, 'Supplier not found');
    });
};

export const restoreSupplier = async (actor, id) => {
    assertId(id);
    const supplier = await Supplier.findById(id).select('+isDeleted');
    if (!supplier) throw new AppError(404, 'Supplier not found');
    if (!supplier.isDeleted) throw new AppError(400, 'Supplier is not deleted');

    supplier.isDeleted = false;
    await supplier.save();
};

export const permanentlyDeleteSupplier = async (actor, id) => {
    assertId(id);
    const supplier = await Supplier.findOne({ _id: id, isDeleted: true }).select('+isDeleted');
    if (!supplier) throw new AppError(404, 'Supplier not found or not soft deleted');
    await Supplier.findByIdAndDelete(id);
};

export const bulkUpdateSuppliers = async (actor, { ids, data }) => {
    const result = await Supplier.updateMany(
        { _id: { $in: ids }, isDeleted: false },
        { $set: flattenObject(data) }
    );
    return { modifiedCount: result.modifiedCount, skipped: ids.length - result.matchedCount, total: ids.length };
};

export const bulkDeleteSuppliers = async (actor, { ids }) => {
    return withTransaction(async (session) => {
        const hasParts = await SparePartUsage.exists({ supplier: { $in: ids }, isDeleted: false }).session(session);
        if (hasParts) {
            throw new AppError(400, 'One or more suppliers have spare part records and cannot be deleted');
        }

        const result = await Supplier.updateMany(
            { _id: { $in: ids }, isDeleted: false },
            { isDeleted: true },
            { session }
        );
        return { deletedCount: result.modifiedCount };
    });
};

export const getSupplierStats = async (actor) => {
    const stats = await Supplier.aggregate([
        { $match: { isDeleted: false } },
        {
            $group: {
                _id: null,
                total: { $sum: 1 },
                active: { $sum: { $cond: ['$isActive', 1, 0] } },
                inactive: { $sum: { $cond: ['$isActive', 0, 1] } },
            },
        },
        { $project: { _id: 0 } },
    ]);
    return stats[0] || {};
};