import mongoose from 'mongoose';

export const CHALLENGE_STATUSES = Object.freeze({
  WAITING: 'waiting',
  ACCEPTED: 'accepted',
  CANCELLED: 'cancelled',
  EXPIRED: 'expired',
});

/**
 * Shared Challenge schema matching PS-02 Section 11 + P1 Challenge lifecycle states.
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
    status: {
      type: String,
      enum: Object.values(CHALLENGE_STATUSES),
      default: CHALLENGE_STATUSES.WAITING,
      index: true,
    },
    acceptedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    acceptedAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
    expiresAt: { type: Date, required: true, index: true },
  },
  { timestamps: true }
);

export const Challenge =
  mongoose.models.Challenge || mongoose.model('Challenge', challengeSchema);
export default Challenge;
