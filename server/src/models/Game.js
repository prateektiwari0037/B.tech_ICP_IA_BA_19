import mongoose from 'mongoose';

export const STARTING_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export const GAME_STATUSES = Object.freeze({
  WAITING: 'WAITING',
  ACTIVE: 'ACTIVE',
  FINISHED: 'FINISHED',
  ABORTED: 'ABORTED',
  VOIDED: 'VOIDED',
});

export const GAME_MODES = Object.freeze({
  MATCHMAKING: 'MATCHMAKING',
  CHALLENGE: 'CHALLENGE',
  AI: 'AI',
});

export const GAME_RESULTS = Object.freeze({
  WHITE_WIN: '1-0',
  BLACK_WIN: '0-1',
  DRAW: '½-½',
});

export const END_REASONS = Object.freeze({
  CHECKMATE: 'CHECKMATE',
  TIMEOUT: 'TIMEOUT',
  RESIGN: 'RESIGN',
  STALEMATE: 'STALEMATE',
  REPETITION: 'REPETITION',
  FIFTY_MOVE: 'FIFTY_MOVE',
  INSUFFICIENT: 'INSUFFICIENT',
  AGREEMENT: 'AGREEMENT',
  ABORT: 'ABORT',
});

const moveSchema = new mongoose.Schema(
  {
    san: { type: String, required: true },
    uci: { type: String, required: true },
    fen: { type: String, required: true },
    by: { type: String, enum: ['w', 'b'], required: true },
    timeLeftMs: { type: Number, required: true },
    at: { type: Date, default: Date.now },
  },
  { _id: false }
);

function isValidSeat(value) {
  return value === null || value === 'AI' || mongoose.isValidObjectId(value);
}

/**
 * Shared Game schema matching PS-02 Section 11 (Member 2 contract).
 */
const gameSchema = new mongoose.Schema(
  {
    white: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
      validate: {
        validator: isValidSeat,
        message: 'white must be a valid user ObjectId, "AI", or null',
      },
    },
    black: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
      validate: {
        validator: isValidSeat,
        message: 'black must be a valid user ObjectId, "AI", or null',
      },
    },
    aiLevel: {
      type: Number,
      min: 1,
      max: 8,
      default: null,
    },
    timeControl: {
      baseMs: { type: Number, required: true },
      incMs: { type: Number, required: true },
      category: {
        type: String,
        enum: ['bullet', 'blitz', 'rapid'],
        required: true,
      },
    },
    rated: {
      type: Boolean,
      default: true,
    },
    mode: {
      type: String,
      enum: Object.values(GAME_MODES),
      default: GAME_MODES.MATCHMAKING,
    },
    status: {
      type: String,
      enum: Object.values(GAME_STATUSES),
      default: GAME_STATUSES.WAITING,
      index: true,
    },
    moves: {
      type: [moveSchema],
      default: [],
    },
    initialFen: {
      type: String,
      default: STARTING_FEN,
    },
    fen: {
      type: String,
      default: STARTING_FEN,
    },
    turn: {
      type: String,
      enum: ['w', 'b'],
      default: 'w',
    },
    clocks: {
      wMs: { type: Number, required: true },
      bMs: { type: Number, required: true },
      lastMoveAt: { type: Date, default: null },
    },
    result: {
      type: String,
      enum: [GAME_RESULTS.WHITE_WIN, GAME_RESULTS.BLACK_WIN, GAME_RESULTS.DRAW, null],
      default: null,
    },
    endReason: {
      type: String,
      enum: [...Object.values(END_REASONS), null],
      default: null,
    },
    ratingBefore: {
      w: { type: Number, default: null },
      b: { type: Number, default: null },
    },
    ratingDelta: {
      w: { type: Number, default: null },
      b: { type: Number, default: null },
    },
    joinedPlayers: {
      w: { type: Boolean, default: false },
      b: { type: Boolean, default: false },
    },
    drawOffer: {
      by: { type: String, enum: ['w', 'b', null], default: null },
      at: { type: Date, default: null },
    },
    disconnectedAt: {
      w: { type: Date, default: null },
      b: { type: Date, default: null },
    },
    abortDeadlineAt: {
      type: Date,
      default: null,
    },
    startedAt: {
      type: Date,
      default: null,
    },
    endedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

gameSchema.index({ status: 1, 'clocks.lastMoveAt': 1 });
gameSchema.index({ status: 1, abortDeadlineAt: 1 });

export const Game = mongoose.models.Game || mongoose.model('Game', gameSchema);
export default Game;
