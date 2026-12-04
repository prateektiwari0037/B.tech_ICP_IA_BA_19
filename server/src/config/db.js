import dns from 'node:dns';
import mongoose from 'mongoose';

function ensureDnsForSrv(mongoUri) {
  if (!String(mongoUri || '').startsWith('mongodb+srv://')) return;
  const servers = dns.getServers();
  const onlyLoopback =
    servers.length > 0 && servers.every((s) => s === '127.0.0.1' || s === '::1');
  if (onlyLoopback) {
    dns.setServers(['1.1.1.1', '8.8.8.8']);
  }
}

/**
 * Connect Mongoose to MongoDB using the configured URI.
 * Kept separate from HTTP/Socket initialization for clean testability.
 */
export async function connectDatabase(mongoUri) {
  if (!mongoUri) {
    throw new Error('MONGO_URI is required to connect to MongoDB.');
  }
  ensureDnsForSrv(mongoUri);
  try {
    await mongoose.connect(mongoUri);
  } catch (err) {
    if (
      String(mongoUri).startsWith('mongodb+srv://') &&
      /querySrv\s+(ECONNREFUSED|ETIMEOUT)/i.test(String(err?.message || ''))
    ) {
      dns.setServers(['1.1.1.1', '8.8.8.8']);
      await mongoose.connect(mongoUri);
    } else {
      throw err;
    }
  }
  return mongoose.connection;
}

export async function disconnectDatabase() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}
