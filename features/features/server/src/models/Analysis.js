import mongoose from 'mongoose';

const moveAnalysisSchema = new mongoose.Schema({
  ply: { type: Number, required: true }, color: { type: String, enum: ['w', 'b'], required: true },
  san: { type: String, default: '' }, uci: { type: String, default: '' }, fen: { type: String, required: true },
  evalCp: { type: Number, default: null }, mate: { type: Number, default: null },
  bestMoveUci: { type: String, default: null }, bestMoveSan: { type: String, default: null },
  classification: { type: String, enum: ['best', 'excellent', 'good', 'inaccuracy', 'mistake', 'blunder', 'unknown'], default: 'unknown' },
  accuracy: { type: Number, min: 0, max: 100, default: null }, depth: { type: Number, default: null }, pv: { type: [String], default: [] },
}, { _id: false });

const analysisSchema = new mongoose.Schema({
  gameId: { type: mongoose.Schema.Types.ObjectId, ref: 'Game', required: true, unique: true, index: true },
  status: { type: String, enum: ['pending', 'running', 'complete', 'failed'], default: 'pending', index: true },
  progress: { type: Number, min: 0, max: 100, default: 0 },
  moves: { type: [moveAnalysisSchema], default: [] },
  evaluations: { type: [mongoose.Schema.Types.Mixed], default: [] },
  accuracy: { white: { type: Number, default: null }, black: { type: Number, default: null } },
  error: { type: String, default: null }, engine: { type: String, default: 'Stockfish WASM' }, depth: { type: Number, default: 12 }, completedAt: { type: Date, default: null },
}, { timestamps: true });

export const Analysis = mongoose.models.Analysis || mongoose.model('Analysis', analysisSchema);
export default Analysis;
