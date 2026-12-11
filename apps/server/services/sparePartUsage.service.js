import { isValidObjectId } from 'mongoose';
import SparePartUsage from '../models/sparePartUsage.model.js';
import Repair from '../models/repair.model.js';
import Supplier from '../models/supplier.model.js';
import { AppError } from '../utils/common/AppError.js';
import withTransaction from '../utils/common/withTransaction.js';
import { checkRecordCap } from '../utils/common/checkRecordCap.js';

const populate = (query) => query
    .populate('repair', 'repairId deviceModel status')
    .populate('supplier', 'name phone')
    .populate('installedBy', 'name email');

const assertId = (id) => {
    if (!isValidObjectId(id)) throw new AppError(400, 'Invalid ID');
};

const partOwed = (p) => (p.unitCost ?? 0) * (p.quantity ?? 1);

const verifySupplier = async (supplierId, session) => {
    const supplier = await Supplier
        .findOne({ _id: supplierId, isDeleted: false, isActive: true })
        .session(session ?? null);
    if (!supplier) throw new AppError(404, 'Supplier not found');
};

// Repair must exist, be in progress, and have a technician (used when adding parts)
const getRepairForNewParts = async (repairId, session) => {
    const repair = await Repair.findOne({ _id: repairId, isDeleted: false }).session(session);
    if (!repair) throw new AppError(404, 'Repair not found');
    if (repair.status !== 'in-progress') {
        throw new AppError(400, 'Spare parts can only be added when repair is in progress');
    }
    if (!repair.technician) {
        throw new AppError(400, 'Cannot add spare parts — no technician assigned to this repair');
    }
    return repair;
};

const assertRepairInProgress = async (repairId, session) => {
    const repair = await Repair.findOne({ _id: repairId, isDeleted: false }).session(session);
    if (!repair) throw new AppError(404, 'Repair not found');
    if (repair.status !== 'in-progress') {
        throw new AppError(400, 'Spare parts can only be changed while the repair is in progress');
    }
};

// Shared by single and bulk update. Must run inside a transaction.
const updatePartInTx = async (id, data, session) => {
    const existing = await SparePartUsage.findOne({ _id: id, isDeleted: false }).session(session);
    if (!existing) throw new AppError(404, 'Spare part usage not found');

    await assertRepairInProgress(existing.repair, session);

    const oldOwed = partOwed(existing);
    const newOwed = (data.unitCost ?? existing.unitCost ?? 0) * (data.quantity ?? existing.quantity ?? 1);

    const oldSupplier = existing.supplier?.toString() ?? null;
    const newSupplier = data.supplier !== undefined ? (data.supplier?.toString() ?? null) : oldSupplier;

    const costChanged = newOwed !== oldOwed || oldSupplier !== newSupplier;

    if (!newSupplier && costChanged) throw new AppError(400, 'Supplier is required');

    if (costChanged && (existing.amountPaid ?? 0) > 0) {
        throw new AppError(400, 'Cannot change cost, quantity or supplier after payment has been made');
    }

    if (data.supplier) await verifySupplier(data.supplier, session);

    const updated = await SparePartUsage.findOneAndUpdate(
        { _id: id, isDeleted: false },
        data,
        { new: true, runValidators: true, session },
    );

    if (costChanged) {
        if (oldSupplier) {
            await Supplier.findByIdAndUpdate(oldSupplier, { $inc: { outstandingBalance: -oldOwed } }, { session });
        }
        if (newSupplier) {
            await Supplier.findByIdAndUpdate(newSupplier, { $inc: { outstandingBalance: newOwed } }, { session });
        }
    }
    return updated;
};

// ─── Create ──────────────────────────────────────────────────────────────────

export const createSparePartUsage = async (actor, input) => {
    await checkRecordCap();
    if (!input.supplier) throw new AppError(400, 'Supplier is required');

    const created = await withTransaction(async (session) => {
        const repair = await getRepairForNewParts(input.repair, session);
        await verifySupplier(input.supplier, session);

        const data = { ...input, installedBy: repair.technician };
        const [part] = await SparePartUsage.create([data], { session });

        await Repair.findByIdAndUpdate(input.repair, { $push: { sparePartUsage: part._id } }, { session });

        await Supplier.findByIdAndUpdate(
            input.supplier,
            { $inc: { outstandingBalance: (input.unitCost || 0) * (input.quantity || 0) } },
            { session }
        );
        return part;
    });

    return populate(SparePartUsage.findById(created._id));
};

export const bulkCreateSparePartUsage = async (actor, { repair: repairId, parts }) => {
    await checkRecordCap();
    if (parts.some((p) => !p.supplier)) throw new AppError(400, 'Supplier is required for every part');

    return withTransaction(async (session) => {
        const repair = await getRepairForNewParts(repairId, session);

        const supplierIds = [...new Set(parts.map((p) => String(p.supplier)))];
        for (const supplierId of supplierIds) await verifySupplier(supplierId, session);

        const docs = parts.map((part) => ({ ...part, repair: repairId, installedBy: repair.technician }));

        const supplierTotals = {};
        for (const part of parts) {
            const key = String(part.supplier);
            supplierTotals[key] = (supplierTotals[key] || 0) + (part.unitCost || 0) * (part.quantity || 0);
        }

        const result = await SparePartUsage.create(docs, { session });

        await Repair.findByIdAndUpdate(
            repairId,
            { $push: { sparePartUsage: { $each: result.map((p) => p._id) } } },
            { session }
        );

        // Sequential on purpose: one session must not run parallel operations
        for (const [supplierId, total] of Object.entries(supplierTotals)) {
            await Supplier.findByIdAndUpdate(supplierId, { $inc: { outstandingBalance: total } }, { session });
        }
        return result;
    });
};

// ─── Read ────────────────────────────────────────────────────────────────────

export const getSparePartUsages = async (actor, filters) => {
    const { page, limit, sortBy, sortOrder, repair, supplier, paymentStatus } = filters;

    const query = { isDeleted: false };
    if (repair) query.repair = repair;
    if (supplier) query.supplier = supplier;
    if (paymentStatus) query.paymentStatus = paymentStatus;

    const [data, total] = await Promise.all([
        populate(SparePartUsage.find(query))
            .sort({ [sortBy]: sortOrder === 'asc' ? 1 : -1 })
            .skip((page - 1) * limit)
            .limit(limit),
        SparePartUsage.countDocuments(query),
    ]);

    return { data, pagination: { page, limit, total, pages: Math.ceil(total / limit) } };
};

export const getSparePartUsageById = async (actor, id) => {
    assertId(id);
    const part = await populate(SparePartUsage.findOne({ _id: id, isDeleted: false }));
    if (!part) throw new AppError(404, 'Spare part usage not found');
    return part;
};

// ─── Update / delete ─────────────────────────────────────────────────────────

export const updateSparePartUsage = async (actor, id, input) => {
    assertId(id);
    const updated = await withTransaction((session) => updatePartInTx(id, input, session));
    return populate(SparePartUsage.findById(updated._id));
};

export const bulkUpdateSparePartUsage = async (actor, updates) => {
    updates.forEach(({ id }) => assertId(id));

    return withTransaction(async (session) => {
        const out = [];
        for (const { id, data } of updates) {
            out.push(await updatePartInTx(id, data, session)); // sequential on purpose: one session
        }
        return out;
    });
};

export const deleteSparePartUsage = async (actor, id) => {
    assertId(id);

    await withTransaction(async (session) => {
        const part = await SparePartUsage.findOne({ _id: id, isDeleted: false }).session(session);
        if (!part) throw new AppError(404, 'Spare part usage not found');

        if ((part.amountPaid ?? 0) > 0) {
            throw new AppError(400, 'Cannot remove a spare part after payment has been made');
        }

        await assertRepairInProgress(part.repair, session);

        await SparePartUsage.findByIdAndUpdate(part._id, { isDeleted: true }, { session });
        await Repair.findByIdAndUpdate(part.repair, { $pull: { sparePartUsage: part._id } }, { session });

        if (part.supplier) {
            await Supplier.findByIdAndUpdate(
                part.supplier,
                { $inc: { outstandingBalance: -partOwed(part) } },
                { session }
            );
        }
    });
};