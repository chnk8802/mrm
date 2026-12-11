import { isValidObjectId } from 'mongoose';
import Payment from '../models/payment.model.js';
import Repair from '../models/repair.model.js';
import SparePartUsage from '../models/sparePartUsage.model.js';
import Customer from '../models/customer.model.js';
import Supplier from '../models/supplier.model.js';
import { AppError } from '../utils/common/AppError.js';
import withTransaction from '../utils/common/withTransaction.js';
import { checkRecordCap } from '../utils/common/checkRecordCap.js';
import {
    getOutstandingRepairFilter,
    getOutstandingSparePartFilter,
    ELIGIBLE_REPAIR_STATUSES,
} from '../utils/payment.filters.js';
import { getRepairRemaining, calculatePaymentStatus } from '../utils/repair.calculations.js';

const populate = (query) => query
    .populate('customer', 'name phone')
    .populate('supplier', 'name phone')
    .populate('recordedBy', 'name email')
    .populate('lineItems.repair', 'repairId deviceModel serviceCharge discount amountPaid paymentStatus')
    .populate('lineItems.sparePartUsage', 'sparePart unitCost quantity amountPaid paymentStatus');

const isReceivable = (type) => type === 'receivable';

// ─── Create ──────────────────────────────────────────────────────────────────

export const createPayment = async (actor, input) => {
    const data = { ...input, recordedBy: actor.userId };
    const receivable = isReceivable(data.type);

    await checkRecordCap();

    // The same record twice in one payment could overpay it
    const ids = data.lineItems.map((i) => String(receivable ? i.repair : i.sparePartUsage));
    if (new Set(ids).size !== ids.length) {
        throw new AppError(400, 'The same item appears more than once in this payment');
    }

    data.totalAmount = data.lineItems.reduce((sum, i) => sum + i.amountPaid, 0);

    const payment = await withTransaction(async (session) => {
        // Everything is read inside the transaction, so validation uses fresh values
        if (receivable) {
            const customer = await Customer.findOne({ _id: data.customer, isDeleted: false }).session(session);
            if (!customer) throw new AppError(404, 'Customer not found');
        } else {
            const supplier = await Supplier.findOne({ _id: data.supplier, isDeleted: false }).session(session);
            if (!supplier) throw new AppError(404, 'Supplier not found');
        }

        // Sequential on purpose: one session must not run parallel operations
        for (const item of data.lineItems) {
            if (receivable) {
                const repair = await Repair.findOne({ _id: item.repair, isDeleted: false }).session(session);
                if (!repair) throw new AppError(404, `Repair ${item.repair} not found`);
                if (!ELIGIBLE_REPAIR_STATUSES.includes(repair.status)) {
                    throw new AppError(400, `Repair ${repair.repairId} is not ready for payment yet`);
                }
                if (repair.paymentStatus === 'paid') {
                    throw new AppError(400, `Repair ${repair.repairId} is already fully paid`);
                }
                if (repair.paymentStatus === 'waived') {
                    throw new AppError(400, `Repair ${repair.repairId} has been waived and is not payable`);
                }

                const remaining = getRepairRemaining(repair);
                if (item.amountPaid > remaining) {
                    throw new AppError(400, `Amount exceeds remaining balance for repair ${repair.repairId}. Remaining: ${remaining}`);
                }

                const totalOwed = repair.serviceCharge - (repair.discount || 0);
                const newAmountPaid = (repair.amountPaid || 0) + item.amountPaid;
                await Repair.findByIdAndUpdate(
                    repair._id,
                    { amountPaid: newAmountPaid, paymentStatus: calculatePaymentStatus(totalOwed, newAmountPaid) },
                    { session }
                );
            } else {
                const part = await SparePartUsage.findOne({ _id: item.sparePartUsage, isDeleted: false }).session(session);
                if (!part) throw new AppError(404, `Spare part usage ${item.sparePartUsage} not found`);
                if (part.paymentStatus === 'paid') {
                    throw new AppError(400, `Spare part ${part.sparePart} is already fully paid`);
                }

                const totalOwed = part.unitCost * part.quantity;
                const remaining = totalOwed - (part.amountPaid || 0);
                if (item.amountPaid > remaining) {
                    throw new AppError(400, `Amount exceeds remaining balance for spare part ${part.sparePart}. Remaining: ${remaining}`);
                }

                const newAmountPaid = (part.amountPaid || 0) + item.amountPaid;
                await SparePartUsage.findByIdAndUpdate(
                    part._id,
                    { amountPaid: newAmountPaid, paymentStatus: calculatePaymentStatus(totalOwed, newAmountPaid) },
                    { session }
                );
            }
        }

        const [created] = await Payment.create([data], { session });

        const Party = receivable ? Customer : Supplier;
        await Party.findByIdAndUpdate(
            receivable ? data.customer : data.supplier,
            { $inc: { outstandingBalance: -data.totalAmount } },
            { session }
        );

        return created;
    });

    return populate(Payment.findById(payment._id));
};

// ─── Full and final ──────────────────────────────────────────────────────────

export const createFullAndFinalPayment = async (actor, input) => {
    const { type, customer, supplier, paymentMethod, notes } = input;
    const receivable = isReceivable(type);

    await checkRecordCap();

    const payment = await withTransaction(async (session) => {
        let lineItems;

        if (receivable) {
            const customerDoc = await Customer.findOne({ _id: customer, isDeleted: false }).session(session);
            if (!customerDoc) throw new AppError(404, 'Customer not found');

            const repairs = await Repair.find(getOutstandingRepairFilter(customer)).session(session);
            lineItems = repairs.map((r) => ({ repair: r._id, amountPaid: getRepairRemaining(r) }));
        } else {
            const supplierDoc = await Supplier.findOne({ _id: supplier, isDeleted: false }).session(session);
            if (!supplierDoc) throw new AppError(404, 'Supplier not found');

            const parts = await SparePartUsage.find(getOutstandingSparePartFilter(supplier)).session(session);
            lineItems = parts.map((p) => ({
                sparePartUsage: p._id,
                amountPaid: p.unitCost * p.quantity - (p.amountPaid || 0),
            }));
        }

        if (lineItems.length === 0) throw new AppError(400, 'No outstanding payments found');

        const totalAmount = lineItems.reduce((sum, i) => sum + i.amountPaid, 0);

        const [created] = await Payment.create([{
            type,
            customer: receivable ? customer : undefined,
            supplier: receivable ? undefined : supplier,
            recordedBy: actor.userId,
            paymentMethod,
            notes,
            lineItems,
            totalAmount,
            isFullAndFinal: true,
        }], { session });

        const Item = receivable ? Repair : SparePartUsage;
        const key = receivable ? 'repair' : 'sparePartUsage';
        for (const item of lineItems) {
            await Item.findByIdAndUpdate(
                item[key],
                { $inc: { amountPaid: item.amountPaid }, paymentStatus: 'paid' },
                { session }
            );
        }

        // Decrement by what was paid. Setting 0 would erase balances for repairs not yet payable.
        const Party = receivable ? Customer : Supplier;
        await Party.findByIdAndUpdate(
            receivable ? customer : supplier,
            { $inc: { outstandingBalance: -totalAmount } },
            { session }
        );

        return created;
    });

    return populate(Payment.findById(payment._id));
};

// ─── Outstanding ─────────────────────────────────────────────────────────────

export const getOutstandingItems = async (actor, { type, customer, supplier }) => {
    if (type === 'receivable') {
        if (!customer) throw new AppError(400, 'customer is required');
        const doc = await Customer.findOne({ _id: customer, isDeleted: false });
        if (!doc) throw new AppError(404, 'Customer not found');
        return Repair.find(getOutstandingRepairFilter(customer)).limit(100);
    }
    if (type === 'payable') {
        if (!supplier) throw new AppError(400, 'supplier is required');
        const doc = await Supplier.findOne({ _id: supplier, isDeleted: false });
        if (!doc) throw new AppError(404, 'Supplier not found');
        return SparePartUsage.find(getOutstandingSparePartFilter(supplier)).limit(100);
    }
    throw new AppError(400, 'Invalid type');
};

export const getOutstandingSummary = async (actor, { type, customer, supplier }) => {
    let agg;

    if (type === 'receivable') {
        if (!customer) throw new AppError(400, 'customer is required');
        const doc = await Customer.findOne({ _id: customer, isDeleted: false });
        if (!doc) throw new AppError(404, 'Customer not found');

        agg = await Repair.aggregate([
            { $match: getOutstandingRepairFilter(customer) },
            {
                $group: {
                    _id: null,
                    count: { $sum: 1 },
                    total: {
                        $sum: {
                            $subtract: [
                                { $subtract: ['$serviceCharge', { $ifNull: ['$discount', 0] }] },
                                { $ifNull: ['$amountPaid', 0] },
                            ],
                        },
                    },
                },
            },
        ]);
    } else if (type === 'payable') {
        if (!supplier) throw new AppError(400, 'supplier is required');
        const doc = await Supplier.findOne({ _id: supplier, isDeleted: false });
        if (!doc) throw new AppError(404, 'Supplier not found');

        agg = await SparePartUsage.aggregate([
            { $match: getOutstandingSparePartFilter(supplier) },
            {
                $group: {
                    _id: null,
                    count: { $sum: 1 },
                    total: {
                        $sum: {
                            $subtract: [
                                { $multiply: ['$unitCost', '$quantity'] },
                                { $ifNull: ['$amountPaid', 0] },
                            ],
                        },
                    },
                },
            },
        ]);
    } else {
        throw new AppError(400, 'Invalid type');
    }

    return agg[0] ? { count: agg[0].count, total: agg[0].total } : { count: 0, total: 0 };
};

// ─── Read ────────────────────────────────────────────────────────────────────

export const getPayments = async (actor, filters) => {
    const { page, limit, sortBy, sortOrder, type, customer, supplier,
        paymentMethod, isFullAndFinal, fromDate, toDate } = filters;

    const query = { isDeleted: false };
    if (type) query.type = type;
    if (customer) query.customer = customer;
    if (supplier) query.supplier = supplier;
    if (paymentMethod) query.paymentMethod = paymentMethod;
    if (isFullAndFinal !== undefined) query.isFullAndFinal = isFullAndFinal;

    if (fromDate || toDate) {
        query.paidAt = {};
        if (fromDate) query.paidAt.$gte = fromDate;
        if (toDate) query.paidAt.$lte = toDate;
    }

    const [payments, total] = await Promise.all([
        populate(Payment.find(query))
            .sort({ [sortBy]: sortOrder === 'asc' ? 1 : -1 })
            .skip((page - 1) * limit)
            .limit(limit),
        Payment.countDocuments(query),
    ]);

    return { data: payments, pagination: { page, limit, total, pages: Math.ceil(total / limit) } };
};

export const getPaymentById = async (actor, id) => {
    if (!isValidObjectId(id)) throw new AppError(400, 'Invalid ID');
    const payment = await populate(Payment.findOne({ _id: id, isDeleted: false }));
    if (!payment) throw new AppError(404, 'Payment not found');
    return payment;
};

export const getPaymentStats = async (actor) => {
    const stats = await Payment.aggregate([
        { $match: { isDeleted: false } },
        {
            $group: {
                _id: null,
                totalReceivable: { $sum: { $cond: [{ $eq: ['$type', 'receivable'] }, '$totalAmount', 0] } },
                totalPayable: { $sum: { $cond: [{ $eq: ['$type', 'payable'] }, '$totalAmount', 0] } },
                totalPayments: { $sum: 1 },
                receivableCount: { $sum: { $cond: [{ $eq: ['$type', 'receivable'] }, 1, 0] } },
                payableCount: { $sum: { $cond: [{ $eq: ['$type', 'payable'] }, 1, 0] } },
            },
        },
        { $addFields: { grossProfit: { $subtract: ['$totalReceivable', '$totalPayable'] } } },
        { $project: { _id: 0 } },
    ]);
    return stats[0] || {};
};