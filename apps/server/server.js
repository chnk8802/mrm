import 'dotenv/config';
import app from './app.js';
import connectDB from './config/db.js';
import config from './config/env.js';
import { logger } from './utils/common/logger.js';

connectDB();

app.listen(config.PORT, () => logger.info({ port: config.PORT }, 'Server running'));

process.on('unhandledRejection', (err) => logger.error({ err }, 'Unhandled rejection'));
process.on('uncaughtException', (err) => {
    logger.fatal({ err }, 'Uncaught exception');
    process.exit(1);
});