import { isValidObjectId } from 'mongoose';
import Repair from '../models/repair.model.js';
import Customer from '../models/customer.model.js';
import User from '../models/user.model.js';
import { AppError } from '../utils/common/AppError.js';
import withTransaction from '../utils/common/withTransaction.js';
import { checkRecordCap } from '../utils/common/checkRecordCap.js';
import { transitionRepairStatus } from '../blueprints/repair.blueprint.js';
import { scopeRepairQueryForRole, shapeRepairForRole } from '../utils/repair.access.js';
import { calculatePaymentStatus, getRepairRemaining } from '../utils/repair.calculations.js';

const assertId = (id) => {
    if (!isValidObjectId(id)) throw new AppError(400, 'Invalid ID');
};

const populateRepair = (repair) =>
    repair.populate([
        { path: 'customer', select: 'name phone customerType' },
        { path: 'technician', select: 'name email phone' },
    ]);

const getStaffTechnician = async (technicianId) => {
    const technician = await User.findOne({ _id: technicianId, isDeleted: false, isActive: true });
    if (!technician || technician.role !== 'staff') throw new AppError(400, 'Invalid technician');
    return technician;
};

const findRepairOrThrow = async (id) => {
    assertId(id);
    const repair = await Repair.findOne({ _id: id, isDeleted: false });
    if (!repair) throw new AppError(404, 'Repair not found');
    return repair;
};

export const createRepair = async (actor, input) => {
    const data = { ...input };
    await checkRecordCap();

    const customer = await Customer.findOne({ _id: data.customer, isDeleted: false, isActive: true });
    if (!customer) throw new AppError(404, 'Customer not found');

    const discount = data.discount ?? 0;
    if (discount > data.serviceCharge) {
        throw new AppError(400, 'Discount cannot be greater than service charge');
    }

    if (data.technician) {
        await getStaffTechnician(data.technician);
        data.status = 'in-progress';
    }

    const repair = await withTransaction(async (session) => {
        const [created] = await Repair.create([data], { session });
        await Customer.findByIdAndUpdate(
            data.customer,
            { $inc: { outstandingBalance: data.serviceCharge - discount } },
            { session }
        );
        return created;
    });

    await populateRepair(repair);
    return repair;
};

export const getRepairs = async (actor, filters) => {
    const { page, limit, sortBy, sortOrder, search, status, statuses,
        customer, technician, paymentStatus, isPickedUp } = filters;

    const query = { isDeleted: false };
    scopeRepairQueryForRole(actor, query);

    if (search) {
        query.$or = [
            { repairId: { $regex: search, $options: 'i' } },
            { deviceModel: { $regex: search, $options: 'i' } },
            { imei: { $regex: search, $options: 'i' } },
            { problem: { $regex: search, $options: 'i' } },
        ];
    }
    if (status) query.status = status;
    if (statuses) query.status = { $in: statuses };
    if (customer) query.customer = customer;
    if (technician) query.technician = technician;
    if (paymentStatus) query.paymentStatus = paymentStatus;
    if (isPickedUp !== undefined) query.isPickedUp = isPickedUp;

    const repairQuery = Repair.find(query)
        .populate('customer', 'customerType name phone')
        .populate('technician', 'name email phone')
        .populate('sparePartUsage')
        .sort({ [sortBy]: sortOrder === 'asc' ? 1 : -1 })
        .skip((page - 1) * limit)
        .limit(limit);

    if (actor.role === 'superadmin') repairQuery.populate('orgId', 'name');

    const [repairs, total] = await Promise.all([repairQuery, Repair.countDocuments(query)]);

    return {
        data: shapeRepairForRole(actor, repairs),
        pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    };
};

export const getRepairById = async (actor, id) => {
    assertId(id);
    const query = { _id: id, isDeleted: false };
    scopeRepairQueryForRole(actor, query);

    const repair = await Repair.findOne(query)
        .populate('customer', 'customerType name phone')
        .populate('technician', 'name email phone')
        .populate('sparePartUsage');
    if (!repair) throw new AppError(404, 'Repair not found');

    return shapeRepairForRole(actor, repair);
};

export const updateRepair = async (actor, id, input) => {
    const existing = await findRepairOrThrow(id);

    if (['completed', 'cancelled', 'not-repairable'].includes(existing.status)) {
        throw new AppError(400, 'Cannot edit a repair that is completed, cancelled, or not repairable');
    }

    const paid = existing.amountPaid ?? 0;

    if (paid > 0 && input.serviceCharge !== undefined && input.serviceCharge !== existing.serviceCharge) {
        throw new AppError(400, 'Cannot change service charge after payment has been made');
    }

    const serviceCharge = input.serviceCharge ?? existing.serviceCharge;
    const discount = input.discount ?? existing.discount ?? 0;

    const maxDiscount = serviceCharge - paid;
    if (discount > maxDiscount) {
        throw new AppError(400, `Discount cannot exceed the remaining balance (${maxDiscount})`);
    }

    const oldOwed = existing.serviceCharge - (existing.discount ?? 0);
    const newOwed = serviceCharge - discount;
    const balanceDelta = newOwed - oldOwed;

    const update = { ...input };
    if (balanceDelta !== 0) update.paymentStatus = calculatePaymentStatus(newOwed, paid);

    const repair = await withTransaction(async (session) => {
        const updated = await Repair.findOneAndUpdate(
            { _id: id, isDeleted: false },
            update,
            { new: true, runValidators: true, session }
        );
        if (!updated) throw new AppError(404, 'Repair not found');

        if (balanceDelta !== 0) {
            await Customer.findByIdAndUpdate(
                existing.customer,
                { $inc: { outstandingBalance: balanceDelta } },
                { session }
            );
        }
        return updated;
    });

    await populateRepair(repair);
    return repair;
};

export const assignTechnician = async (actor, id, technicianId) => {
    const repair = await findRepairOrThrow(id);

    if (repair.status !== 'received') {
        throw new AppError(400, 'Technician can only be assigned when repair is in received state');
    }

    await getStaffTechnician(technicianId);

    repair.technician = technicianId;
    await transitionRepairStatus(repair, 'in-progress');

    await populateRepair(repair);
    return repair;
};

export const updateRepairStatus = async (actor, id, newStatus) => {
    const repair = await findRepairOrThrow(id);
    await transitionRepairStatus(repair, newStatus);
    return repair;
};

export const pickupRepair = async (actor, id, pickedUpAt) => {
    const repair = await findRepairOrThrow(id);

    if (!['ready', 'not-repairable'].includes(repair.status)) {
        throw new AppError(400, 'Device can only be picked up when status is ready or not-repairable');
    }
    if (repair.isPickedUp) throw new AppError(400, 'Device already picked up');

    repair.isPickedUp = true;
    repair.pickedUpAt = pickedUpAt || new Date();

    // ready -> completed on pickup, not-repairable stays as is
    if (repair.status === 'ready') {
        repair.status = 'completed';
        repair.completedAt = new Date();
    }

    await repair.save();
    await populateRepair(repair);
    return repair;
};

export const getRepairStats = async (actor) => {
    const stats = await Repair.aggregate([
        { $match: { isDeleted: false } },
        {
            $group: {
                _id: null,
                total: { $sum: 1 },
                received: { $sum: { $cond: [{ $eq: ['$status', 'received'] }, 1, 0] } },
                inProgress: { $sum: { $cond: [{ $eq: ['$status', 'in-progress'] }, 1, 0] } },
                ready: { $sum: { $cond: [{ $eq: ['$status', 'ready'] }, 1, 0] } },
                notRepairable: { $sum: { $cond: [{ $eq: ['$status', 'not-repairable'] }, 1, 0] } },
                completed: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } },
                cancelled: { $sum: { $cond: [{ $eq: ['$status', 'cancelled'] }, 1, 0] } },
                totalRevenue: {
                    $sum: {
                        $cond: [
                            { $eq: ['$status', 'completed'] },
                            { $subtract: ['$serviceCharge', '$discount'] },
                            0,
                        ],
                    },
                },
            },
        },
        { $project: { _id: 0 } },
    ]);
    return stats[0] || {};
};

export const deleteRepair = async (actor, id) => {
    const repair = await findRepairOrThrow(id);

    if (repair.status === 'completed' || repair.isPickedUp) {
        throw new AppError(400, 'Cannot delete a completed or picked-up repair');
    }
    if ((repair.amountPaid ?? 0) > 0 || repair.paymentStatus === 'paid') {
        throw new AppError(400, 'Cannot delete a repair that has been paid or fully discounted');
    }
    if ((repair.sparePartUsage ?? []).length > 0) {
        throw new AppError(400, 'Remove the spare parts from this repair before deleting it');
    }

    await withTransaction(async (session) => {
        await Repair.findByIdAndUpdate(repair._id, { isDeleted: true }, { session });

        // 0 for waived repairs, so a waived balance is never reversed twice
        const unpaid = getRepairRemaining(repair);
        if (unpaid > 0) {
            await Customer.findByIdAndUpdate(
                repair.customer,
                { $inc: { outstandingBalance: -unpaid } },
                { session }
            );
        }
    });
};