import mongoose from 'mongoose';

const categoryStatsSchema = new mongoose.Schema(
  {
    wins: { type: Number, default: 0 },
    losses: { type: Number, default: 0 },
    draws: { type: Number, default: 0 },
  },
  { _id: false }
);

/**
 * Shared User schema matching PS-02 Section 11 (Member 2 contract).
 */
const userSchema = new mongoose.Schema(
  {
    username: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    passwordHash: {
      type: String,
      required: true,
      select: false,
    },
    role: {
      type: String,
      enum: ['PLAYER', 'ADMIN'],
      default: 'PLAYER',
    },
    ratings: {
      bullet: { type: Number, default: 1200 },
      blitz: { type: Number, default: 1200 },
      rapid: { type: Number, default: 1200 },
    },
    stats: {
      bullet: { type: categoryStatsSchema, default: () => ({}) },
      blitz: { type: categoryStatsSchema, default: () => ({}) },
      rapid: { type: categoryStatsSchema, default: () => ({}) },
      vsAI: { type: categoryStatsSchema, default: () => ({}) },
    },
    isBanned: {
      type: Boolean,
      default: false,
    },
    flagged: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true }
);

export const User = mongoose.models.User || mongoose.model('User', userSchema);
export default User;
