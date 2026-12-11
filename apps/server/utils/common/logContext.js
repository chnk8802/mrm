import { AsyncLocalStorage } from 'node:async_hooks';

export const logContext = new AsyncLocalStorage();
export const getLogContext = () => logContext.getStore();