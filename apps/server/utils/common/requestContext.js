import { AsyncLocalStorage } from 'node:async_hooks';

export const requestContext = new AsyncLocalStorage();
export const getRequestContext = () => requestContext.getStore();

// Cross-org work: scripts, platform jobs. Greppable on purpose.
export const runAsSystem = (fn) => requestContext.run({ system: true }, fn);

// Cron / queue workers / SSE: scoped to one org
export const runWithOrg = (orgId, fn) =>
    requestContext.run({ orgId, role: 'worker' }, fn);