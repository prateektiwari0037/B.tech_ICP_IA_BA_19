import mongoose from 'mongoose';

/**
 * Connect Mongoose to MongoDB using the configured URI.
 * Kept separate from HTTP/Socket initialization for clean testability.
 */
export async function connectDatabase(mongoUri) {
  if (!mongoUri) {
    throw new Error('MONGO_URI is required to connect to MongoDB.');
  }
  await mongoose.connect(mongoUri);
  return mongoose.connection;
}

export async function disconnectDatabase() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}
