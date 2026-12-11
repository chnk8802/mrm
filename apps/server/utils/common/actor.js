import { getRequestContext } from './requestContext.js';

export const getActor = (req) => {
    const ctx = getRequestContext();
    return {
        userId: String(req.user._id),
        role: req.user.role,
        orgId: ctx?.orgId ? String(ctx.orgId) : undefined,
    };
};