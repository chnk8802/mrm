import { ZodError } from 'zod';
import { logger } from './logger.js';

export const handleError = (err, req, res, next) => {
    const route = { method: req.method, url: req.originalUrl };

    if (err instanceof ZodError) {
        logger.warn({ ...route, issues: err.errors }, 'Validation error');
        return res.status(400).json({ success: false, message: 'Validation error', errors: err.errors });
    }

    // Errors created with createError(): safe to show, we wrote the message
    if (err.status) {
        const level = err.status >= 500 ? 'error' : 'warn';
        logger[level]({ ...route, status: err.status }, err.message);
        return res.status(err.status).json({ success: false, message: err.message });
    }

    // Mongoose schema validation (e.g. a required field missing)
    if (err.name === 'ValidationError') {
        const message = Object.values(err.errors || {})[0]?.message || 'Validation error';
        logger.warn({ ...route }, message);
        return res.status(400).json({ success: false, message });
    }

    // Bad ObjectId or wrong type in a query
    if (err.name === 'CastError') {
        logger.warn({ ...route }, 'Invalid ID or value');
        return res.status(400).json({ success: false, message: 'Invalid ID or value' });
    }

    // Unique index violation (e.g. duplicate repairId or email)
    if (err.code === 11000) {
        logger.warn({ ...route, keyValue: err.keyValue }, 'Duplicate key');
        return res.status(409).json({ success: false, message: 'A record with this value already exists' });
    }

    // Anything else is unexpected: full error + stack in the log, nothing to the client
    logger.error({ ...route, err }, 'Unhandled error');
    return res.status(500).json({ success: false, message: 'Internal server error' });
};

export const createError = (status, message) => {
    const error = new Error(message);
    error.status = status;
    return error;
};