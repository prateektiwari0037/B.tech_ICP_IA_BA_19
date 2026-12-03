import mongoose from 'mongoose';

/**
 * Shared RatingHistory schema matching PS-02 Section 11 (Member 2 contract).
 */
const ratingHistorySchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    category: {
      type: String,
      enum: ['bullet', 'blitz', 'rapid'],
      required: true,
    },
    rating: {
      type: Number,
      required: true,
    },
    gameId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Game',
      required: true,
    },
    at: {
      type: Date,
      default: Date.now,
    },
  },
  { timestamps: false }
);

export const RatingHistory =
  mongoose.models.RatingHistory || mongoose.model('RatingHistory', ratingHistorySchema);
export default RatingHistory;
