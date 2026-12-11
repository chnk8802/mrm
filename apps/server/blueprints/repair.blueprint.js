import { ALLOWED_TRANSITIONS } from "@repo/validators";
import { AppError } from "../utils/common/AppError.js";
import withTransaction from "../utils/common/withTransaction.js";
import { getRepairRemaining } from '../utils/repair.calculations.js';
import Customer from '../models/customer.model.js'

const waiveCustomerBalance = async (repair, session) => {
    const remaining = getRepairRemaining(repair);
    if (remaining > 0) {
        await Customer.findByIdAndUpdate(
            repair.customer,
            { $inc: { outstandingBalance: -remaining } },
            { session }
        );
    }
};

const waive = async (repair, session) => {
    await waiveCustomerBalance(repair, session);
    repair.paymentStatus = 'waived';
};

const transitionHandlers = {
    'received->in-progress': {
        before: async (repair) => {
            if (!repair.technician) {
                throw new AppError(400, 'Technician must be assigned before starting repair');
            }
        },
        after: async (repair) => { /* notify technician */ },
    },
    'received->cancelled':         { during: waive, after: async (repair) => { /* notify customer */ } },
    'in-progress->ready':          { after: async (repair) => { /* notify customer device is ready */ } },
    'in-progress->not-repairable': { during: waive, after: async (repair) => { /* notify customer */ } },
    'in-progress->cancelled':      { during: waive, after: async (repair) => { /* notify customer */ } },
};

export const transitionRepairStatus = async (repair, newStatus, existingSession) => {
    if (!ALLOWED_TRANSITIONS[repair.status].includes(newStatus)) {
        throw new AppError(400, `Cannot transition from '${repair.status}' to '${newStatus}'`);
    }

    const handler = transitionHandlers[`${repair.status}->${newStatus}`];

    await withTransaction(async (session) => {
        if (handler?.before) await handler.before(repair, session);
        repair.status = newStatus;
        if (handler?.during) await handler.during(repair, session);
        await repair.save({ session });
    }, existingSession);

    // Outside the transaction on purpose: notifications must not run if the commit fails
    if (handler?.after) await handler.after(repair);

    return repair;
};