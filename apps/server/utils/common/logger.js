import pino from 'pino';
import { getRequestContext } from './requestContext.js';
import { getLogContext } from './logContext.js';

const isProd = process.env.NODE_ENV === 'production';

export const logger = pino({
    level: process.env.LOG_LEVEL || (isProd ? 'info' : 'debug'),
    redact: {
        paths: [
            'req.headers.authorization',
            'req.headers.cookie',
            'res.headers["set-cookie"]',
            '*.password',
            '*.newPassword',
            '*.token',
        ],
        censor: '[REDACTED]',
    },
    // Runs on every log line: adds org/user/role when inside an authenticated request
    mixin() {
        const log = getLogContext();
        const ctx = getRequestContext();
        return {
            requestId: log?.requestId,
            orgId: ctx?.orgId && String(ctx.orgId),
            userId: ctx?.userId && String(ctx.userId),
            role: ctx?.role,
        };
    },
    serializers: {
        req: (req) => ({ id: req.id, method: req.method, url: req.url }),
        res: (res) => ({ statusCode: res.statusCode }),
    },

    transport: isProd ? undefined : { target: 'pino-pretty' },
});