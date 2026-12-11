import pinoHttp from 'pino-http';
import { randomUUID } from 'node:crypto';
import { logger } from './logger.js';

export const httpLogger = pinoHttp({
    logger,
    serializers: {
        req: (req) => ({ id: req.id, method: req.method, url: req.url }),
        res: (res) => ({ statusCode: res.statusCode }),
    },
    genReqId: (req, res) => {
        const id = req.headers['x-request-id'] || randomUUID();
        res.setHeader('x-request-id', id);
        return id;
    },
    autoLogging: { ignore: (req) => req.url === '/health' || req.url === '/ready' },
    customProps: (req) => ({
    userId: req.user?._id && String(req.user._id),
    orgId: req.user?.orgId && String(req.user.orgId),
    role: req.user?.role,
}),
    customLogLevel: (req, res, err) => {
        if (err || res.statusCode >= 500) return 'error';
        if (res.statusCode >= 400) return 'warn';
        return 'info';
    },
});