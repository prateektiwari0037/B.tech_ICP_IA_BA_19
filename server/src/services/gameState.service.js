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
    viewerUserId = null,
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
          senderId: String(msg.userId),
          username: msg.username || '',
          text: msg.text,
          at: msg.at ? new Date(msg.at).toISOString() : null,
          timestamp: msg.at ? new Date(msg.at).toISOString() : null,
        }))
      : [];

  const clocksSnapshot = getClockSnapshot(game, now);
  const whiteSummary = formatPlayerSummary(
    game.white,
    whiteUser,
    category,
    game.disconnectedAt?.w,
    game.aiLevel
  );
  const blackSummary = formatPlayerSummary(
    game.black,
    blackUser,
    category,
    game.disconnectedAt?.b,
    game.aiLevel
  );
  const drawOffer =
    !isSpectator && game.drawOffer?.by
      ? {
          by: game.drawOffer.by,
          at: game.drawOffer.at ? new Date(game.drawOffer.at).toISOString() : null,
        }
      : null;
  const drawOfferFrom =
    drawOffer?.by === 'w' ? 'white' : drawOffer?.by === 'b' ? 'black' : null;
  const serverDate = now instanceof Date ? now : new Date(now);
  const clockRunning =
    game.status === 'ACTIVE' && Boolean(game.clocks?.lastMoveAt);

  const chatMuted =
    !isSpectator &&
    viewerUserId &&
    Array.isArray(chatDoc?.mutedByUserIds) &&
    chatDoc.mutedByUserIds.some((id) => String(id) === String(viewerUserId));

  return {
    gameId: String(game._id),
    status: game.status,
    mode: game.mode,
    rated: Boolean(game.rated),
    aiLevel: game.aiLevel ?? null,
    fen: game.fen,
    turn: game.turn,
    moves,
    clocks: clocksSnapshot,
    players: {
      w: whiteSummary,
      b: blackSummary,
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
    drawOffer,
    chat: chatMessages,
    chatDisabled: Boolean(chatDoc?.disabled),
    chatMuted: Boolean(chatMuted),
    moveNo: moves.length,
    nextMoveNo: moves.length + 1,
    viewerCount,
    serverTs: serverDate.toISOString(),
    serverTime: serverDate.getTime(),
    // Client-compatible normalized view (`gameStore.js` reads `payload.game || payload`)
    game: {
      id: String(game._id),
      fen: game.fen,
      turn: game.turn,
      moveNo: moves.length,
      timeControl: {
        baseMs: game.timeControl?.baseMs,
        incMs: game.timeControl?.incMs,
        category,
      },
      rated: Boolean(game.rated),
      status: String(game.status || 'ACTIVE').toLowerCase(),
      players: {
        white: whiteSummary,
        black: blackSummary,
      },
      moves,
      clocks: {
        whiteMs: clocksSnapshot.w,
        blackMs: clocksSnapshot.b,
        w: clocksSnapshot.w,
        b: clocksSnapshot.b,
        running: clockRunning,
      },
      result: game.result ?? null,
      endReason: game.endReason ?? null,
      drawOfferFrom,
      chatMessages,
      chatDisabled: Boolean(chatDoc?.disabled),
      chatMuted: Boolean(chatMuted),
      spectatorCount: viewerCount,
    },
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
    viewerUserId = null,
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
    viewerUserId,
  });
}
