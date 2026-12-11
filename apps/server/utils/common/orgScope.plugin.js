import mongoose from 'mongoose';
import { getRequestContext } from './requestContext.js';

const QUERY_HOOKS = [
    'find', 'findOne', 'findOneAndUpdate', 'findOneAndDelete', 'findOneAndRemove',
    'findOneAndReplace', 'countDocuments', 'distinct',
    'updateMany', 'updateOne', 'replaceOne', 'deleteMany', 'deleteOne',
];

// Returns an ObjectId to scope by, or null for "unscoped on purpose". Throws otherwise (fail closed).
const getScope = () => {
    const ctx = getRequestContext();
    if (!ctx) throw new Error('Missing request context for scoped query');
    if (ctx.system) return null;
    if (ctx.orgId) return new mongoose.Types.ObjectId(String(ctx.orgId));
    if (ctx.role === 'superadmin') return null;
    throw new Error('Missing organization context for scoped query');
};

export const orgScopePlugin = (schema, options = {}) => {
    const { addField = true, countsTowardCap = false } = options;

    if (addField) {
        schema.add({
            orgId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true },
        });
        schema.index({ orgId: 1 });
    }

    if (countsTowardCap) schema.options.countsTowardCap = true;

    schema.pre(QUERY_HOOKS, function () {
        if (this.getOptions().skipOrgScope) return;
        const orgId = getScope();
        if (orgId) this.where({ orgId });
    });

    // orgId must never be changed by an update
    schema.pre(['findOneAndUpdate', 'updateOne', 'updateMany'], function () {
        const u = this.getUpdate() || {};
        if (u.orgId !== undefined || u.$set?.orgId !== undefined) {
            throw new Error('orgId cannot be modified');
        }
    });

    schema.pre('aggregate', function () {
        const orgId = getScope();
        if (orgId) this.pipeline().unshift({ $match: { orgId } });
    });

    schema.pre('validate', function () {
        if (!this.isNew || this.orgId) return;
        const orgId = getScope();
        if (orgId) this.orgId = orgId;
    });

    schema.pre('insertMany', function (next, docs) {
        const orgId = getScope();
        if (orgId) {
            for (const d of Array.isArray(docs) ? docs : [docs]) d.orgId ??= orgId;
        }
        next();
    });
};