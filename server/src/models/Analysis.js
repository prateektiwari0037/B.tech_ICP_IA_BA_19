import mongoose from 'mongoose';

const evalEntrySchema = new mongoose.Schema(
  {
    ply: { type: Number, required: true },
    cp: { type: Number, default: null },
    mate: { type: Number, default: null },
    bestUci: { type: String, default: '' },
    pv: { type: [String], default: [] },
  },
  { _id: false }
);

/**
 * Shared Analysis schema matching PS-02 Section 11.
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
    depth: { type: Number, default: 12 },
    evals: { type: [evalEntrySchema], default: [] },
    classifications: { type: [mongoose.Schema.Types.Mixed], default: [] },
    accuracy: {
      w: { type: Number, default: 0 },
      b: { type: Number, default: 0 },
    },
    createdAt: { type: Date, default: Date.now },
  },
  { timestamps: false }
);

export const Analysis = mongoose.models.Analysis || mongoose.model('Analysis', analysisSchema);
export default Analysis;
