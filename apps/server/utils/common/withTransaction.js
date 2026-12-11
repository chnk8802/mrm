import mongoose from 'mongoose';

const withTransaction = async (fn, existingSession) => {
    if (existingSession) return fn(existingSession);

    const session = await mongoose.startSession();
    try {
        session.startTransaction();
        const result = await fn(session);
        await session.commitTransaction();
        return result;
    } catch (error) {
        if (session.inTransaction()) await session.abortTransaction();
        throw error;
    } finally {
        session.endSession();
    }
};

export default withTransaction;