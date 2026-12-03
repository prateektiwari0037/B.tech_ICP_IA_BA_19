import dotenv from 'dotenv';

dotenv.config();

const parseNumber = (value, fallback) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: parseNumber(process.env.PORT, 5000),
  mongoUri: process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/chess-arena',
  jwtSecret: process.env.JWT_SECRET || '',
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  aiProvider: (process.env.AI_PROVIDER || 'groq').toLowerCase(),
  aiApiKey: process.env.GROQ_API_KEY || process.env.AI_API_KEY || '',
  aiModel: process.env.AI_MODEL || 'llama-3.3-70b-versatile',
  analysisDepth: parseNumber(process.env.ANALYSIS_DEPTH, 10),
  challengeTtlMs: parseNumber(process.env.CHALLENGE_TTL_MS, 24 * 60 * 60 * 1000),
  eloK: parseNumber(process.env.ELO_K, 32),
  abortWindowMs: parseNumber(process.env.ABORT_WINDOW_MS, 20000),
  clockTickMs: parseNumber(process.env.CLOCK_TICK_MS, 250),
  clockStartMode: process.env.CLOCK_START_MODE || 'AFTER_WHITE_FIRST_MOVE',
  disconnectClaimMs: parseNumber(process.env.DISCONNECT_CLAIM_MS, 60000),
};

export function assertRequiredEnv() {
  if (!env.jwtSecret) {
    throw new Error('JWT_SECRET environment variable must be configured.');
  }
}
