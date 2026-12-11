const STAFF_HIDDEN_FIELDS = ['serviceCharge', 'discount', 'amountPaid', 'paymentStatus'];

export const scopeRepairQueryForRole = (actor, query) => {
    if (actor.role === 'staff') {
        query.technician = actor.userId;
    }
    return query;
};

export const shapeRepairForRole = (actor, repairOrRepairs) => {
    if (actor.role !== 'staff') return repairOrRepairs;

    const strip = (doc) => {
        const plain = typeof doc.toObject === 'function' ? doc.toObject() : doc;
        STAFF_HIDDEN_FIELDS.forEach((field) => delete plain[field]);
        return plain;
    };

    if (Array.isArray(repairOrRepairs)) {
        return repairOrRepairs.map(strip);
    }
    return strip(repairOrRepairs);
};