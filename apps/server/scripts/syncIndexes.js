import 'dotenv/config';
import mongoose from 'mongoose';
import config from '../config/env.js';
import Repair from '../models/repair.model.js';
import Payment from '../models/payment.model.js';
import Customer from '../models/customer.model.js';
import Supplier from '../models/supplier.model.js';
import SparePartUsage from '../models/sparePartUsage.model.js';

console.log('connecting...');
await mongoose.connect(config.MONGO_URI);
console.log('connected');
for (const M of [Repair, Payment, Customer, Supplier, SparePartUsage]) {
    console.log('syncing', M.modelName);
    console.log('  before:', (await M.collection.indexes()).map((i) => i.name));
    await M.init();
    console.log('  init done');
    console.log('  dropped:', await M.syncIndexes());
    console.log('  after:', (await M.collection.indexes()).map((i) => i.name));
}
await mongoose.disconnect();
console.log('done');