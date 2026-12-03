import mongoose from 'mongoose';

export const ANALYSIS_STATUSES = Object.freeze({
  PENDING: 'PENDING',
  PROCESSING: 'PROCESSING',
  COMPLETED: 'COMPLETED',
  FAILED: 'FAILED',
});

const evalEntrySchema = new mongoose.Schema(
  {
    ply: { type: Number, required: true },
    fen: { type: String, default: '' },
    cp: { type: Number, default: null },
    mate: { type: Number, default: null },
    bestUci: { type: String, default: '' },
    bestSan: { type: String, default: '' },
    pv: { type: [String], default: [] },
    depth: { type: Number, default: 12 },
  },
  { _id: false }
);

const analyzedMoveSchema = new mongoose.Schema(
  {
    ply: { type: Number, required: true },
    san: { type: String, default: '' },
    uci: { type: String, default: '' },
    color: { type: String, enum: ['w', 'b'], default: 'w' },
    fenBefore: { type: String, default: '' },
    fenAfter: { type: String, default: '' },
    evalBeforeCp: { type: Number, default: null },
    evalAfterCp: { type: Number, default: null },
    mateBefore: { type: Number, default: null },
    mateAfter: { type: Number, default: null },
    cpLoss: { type: Number, default: 0 },
    classification: { type: String, default: 'good' },
    bestMoveUci: { type: String, default: '' },
    bestMoveSan: { type: String, default: '' },
    pv: { type: [String], default: [] },
    depth: { type: Number, default: 12 },
    accuracy: { type: Number, default: 100 },
  },
  { _id: false }
);

const coachExplanationSchema = new mongoose.Schema(
  {
    ply: { type: Number, required: true },
    summary: { type: String, default: '' },
    whyBad: { type: String, default: '' },
    bestMove: { type: String, default: '' },
    missedThreat: { type: String, default: '' },
    takeaway: { type: String, default: '' },
    improvement: { type: String, default: '' },
    validatedPv: { type: [String], default: [] },
    source: { type: String, enum: ['llm', 'engine-fallback'], default: 'engine-fallback' },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

/**
 * Shared Analysis schema matching PS-02 Section 11 + P1 caching & AI Coach cache.
 */
const analysisSchema = new mongoose.Schema(
  {
    gameId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Game',
      required: true,
      unique: true,
      index: true,
    },
    engineVersion: { type: String, default: 'Stockfish WASM' },
    depth: { type: Number, default: 12 },
    status: {
      type: String,
      enum: Object.values(ANALYSIS_STATUSES),
      default: ANALYSIS_STATUSES.PENDING,
      index: true,
    },
    progress: { type: Number, min: 0, max: 100, default: 0 },
    error: { type: String, default: null },
    evals: { type: [evalEntrySchema], default: [] },
    moves: { type: [analyzedMoveSchema], default: [] },
    classifications: { type: [mongoose.Schema.Types.Mixed], default: [] },
    accuracy: {
      w: { type: Number, default: 0 },
      b: { type: Number, default: 0 },
    },
    coachExplanations: { type: [coachExplanationSchema], default: [] },
    startedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

export const Analysis = mongoose.models.Analysis || mongoose.model('Analysis', analysisSchema);
export default Analysis;
