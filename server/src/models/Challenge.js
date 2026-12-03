import mongoose from 'mongoose';

/**
 * Shared Challenge schema matching PS-02 Section 11 (Member 2 contract).
 */
const challengeSchema = new mongoose.Schema(
  {
    from: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    to: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    token: { type: String, required: true, unique: true, index: true },
    gameId: { type: mongoose.Schema.Types.ObjectId, ref: 'Game', required: true },
    timeControl: {
      baseMs: { type: Number, required: true },
      incMs: { type: Number, required: true },
      category: { type: String, enum: ['bullet', 'blitz', 'rapid'], required: true },
    },
    rated: { type: Boolean, default: true },
    colour: { type: String, enum: ['white', 'black', 'random'], default: 'random' },
    acceptedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
  },
  { timestamps: true }
);

export const Challenge =
  mongoose.models.Challenge || mongoose.model('Challenge', challengeSchema);
export default Challenge;
