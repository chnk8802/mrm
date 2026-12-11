import 'dotenv/config';
import app from './app.js';
import connectDB from './config/db.js';
import config from './config/env.js';
import { logger } from './utils/common/logger.js';

await connectDB();

app.listen(config.PORT, () => logger.info({ port: config.PORT }, 'Server running'));

process.on('unhandledRejection', (err) => {
    logger.fatal({ err }, 'Unhandled rejection');
    process.exit(1);
});
process.on('uncaughtException', (err) => {
    logger.fatal({ err }, 'Uncaught exception');
    process.exit(1);
});