import { Chat } from '../models/Chat.js';
import { Game } from '../models/Game.js';
import { User } from '../models/User.js';
import { getClockSnapshot } from './clock.service.js';

function formatPlayerSummary(seatValue, userDoc, category, disconnectedAt, aiLevel) {
  if (seatValue === 'AI') {
    return {
      id: 'AI',
      username: `Stockfish AI (Lvl ${aiLevel || 1})`,
      rating: null,
      isAI: true,
      connected: true,
      disconnectedAt: null,
    };
  }

  const id = String(seatValue?._id || seatValue);
  return {
    id,
    username: userDoc?.username || 'Unknown',
    rating: userDoc?.ratings?.[category] ?? 1200,
    isAI: false,
    connected: !disconnectedAt,
    disconnectedAt: disconnectedAt ? new Date(disconnectedAt).toISOString() : null,
  };
}

/**
 * Build a sanitized, server-authoritative game snapshot for `game:state`.
 * Never exposes internal user flags (email, passwordHash, isBanned, flagged).
 */
export function buildGameStateSnapshot(
  game,
  {
    usersById = new Map(),
    chatDoc = null,
    now = new Date(),
    viewerCount = 0,
    isSpectator = false,
  } = {}
) {
  const category = game.timeControl?.category || 'blitz';
  const whiteId = game.white === 'AI' ? 'AI' : String(game.white?._id || game.white);
  const blackId = game.black === 'AI' ? 'AI' : String(game.black?._id || game.black);

  const whiteUser = whiteId === 'AI' ? null : usersById.get(whiteId);
  const blackUser = blackId === 'AI' ? null : usersById.get(blackId);

  const moves = (game.moves || []).map((m, idx) => ({
    san: m.san,
    uci: m.uci,
    fen: m.fen,
    by: m.by,
    timeLeftMs: m.timeLeftMs,
    at: m.at ? new Date(m.at).toISOString() : null,
    moveNo: idx + 1,
  }));

  const chatMessages =
    !isSpectator && Array.isArray(chatDoc?.messages)
      ? chatDoc.messages.map((msg) => ({
          id: msg._id ? String(msg._id) : undefined,
          userId: String(msg.userId),
          username: msg.username || '',
          text: msg.text,
          at: msg.at ? new Date(msg.at).toISOString() : null,
        }))
      : [];

  return {
    gameId: String(game._id),
    status: game.status,
    mode: game.mode,
    rated: Boolean(game.rated),
    aiLevel: game.aiLevel ?? null,
    fen: game.fen,
    turn: game.turn,
    moves,
    clocks: getClockSnapshot(game, now),
    players: {
      w: formatPlayerSummary(
        game.white,
        whiteUser,
        category,
        game.disconnectedAt?.w,
        game.aiLevel
      ),
      b: formatPlayerSummary(
        game.black,
        blackUser,
        category,
        game.disconnectedAt?.b,
        game.aiLevel
      ),
    },
    timeControl: {
      baseMs: game.timeControl?.baseMs,
      incMs: game.timeControl?.incMs,
      category,
    },
    result: game.result ?? null,
    endReason: game.endReason ?? null,
    ratingBefore: game.ratingBefore ?? null,
    ratingDelta: game.ratingDelta ?? null,
    drawOffer:
      !isSpectator && game.drawOffer?.by
        ? {
            by: game.drawOffer.by,
            at: game.drawOffer.at ? new Date(game.drawOffer.at).toISOString() : null,
          }
        : null,
    chat: chatMessages,
    chatDisabled: Boolean(chatDoc?.disabled),
    moveNo: moves.length,
    nextMoveNo: moves.length + 1,
    viewerCount,
    serverTs: (now instanceof Date ? now : new Date(now)).toISOString(),
  };
}

/**
 * Load game, player profiles, and chat history from MongoDB and return
 * the complete authoritative `game:state` payload.
 */
export async function fetchFullGameSnapshot(
  gameId,
  {
    viewerCount = 0,
    isSpectator = false,
    now = new Date(),
    GameModel = Game,
    UserModel = User,
    ChatModel = Chat,
  } = {}
) {
  const game = await GameModel.findById(gameId).lean();
  if (!game) return null;

  const userIds = [];
  if (game.white && game.white !== 'AI') userIds.push(game.white);
  if (game.black && game.black !== 'AI') userIds.push(game.black);

  const [users, chatDoc] = await Promise.all([
    userIds.length > 0
      ? UserModel.find({ _id: { $in: userIds } })
          .select('_id username ratings')
          .lean()
      : [],
    isSpectator ? null : ChatModel.findOne({ gameId: game._id }).lean(),
  ]);

  const usersById = new Map(users.map((u) => [String(u._id), u]));
  return buildGameStateSnapshot(game, {
    usersById,
    chatDoc,
    now,
    viewerCount,
    isSpectator,
  });
}
