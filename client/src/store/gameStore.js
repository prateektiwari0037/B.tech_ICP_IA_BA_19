import { create } from 'zustand';
import { INITIAL_FEN } from '../utils/chessHelpers';

function normalizeClockSnapshot(clocks = {}, serverTime = Date.now()) {
  const whiteMs = clocks.whiteMs ?? clocks.white ?? clocks.w ?? 0;
  const blackMs = clocks.blackMs ?? clocks.black ?? clocks.b ?? 0;
  return {
    whiteMs: Math.max(0, Number(whiteMs)),
    blackMs: Math.max(0, Number(blackMs)),
    lastSyncAt: serverTime || Date.now(),
    running: clocks.running !== undefined ? Boolean(clocks.running) : true,
  };
}

function normalizeTurn(turn) {
  if (!turn) return 'w';
  const t = String(turn).toLowerCase();
  return t === 'b' || t === 'black' ? 'b' : 'w';
}

function normalizeMoves(moves) {
  if (!Array.isArray(moves)) return [];
  return moves.map((m, idx) => ({
    ply: m.ply ?? m.moveNo ?? idx + 1,
    san: m.san || m.notation || '',
    uci: m.uci || (m.from && m.to ? `${m.from}${m.to}${m.promotion || ''}` : ''),
    from: m.from || (m.uci ? m.uci.slice(0, 2) : undefined),
    to: m.to || (m.uci ? m.uci.slice(2, 4) : undefined),
    fen: m.fen,
    color: m.color || (idx % 2 === 0 ? 'w' : 'b'),
  }));
}

function normalizeResultObj(rawResult, extra = {}) {
  if (!rawResult && !extra.endReason && !extra.reason) return null;
  if (rawResult && typeof rawResult === 'object') {
    return rawResult;
  }
  const str = String(rawResult || '');
  let winner = extra.winner || null;
  if (!winner) {
    if (str === '1-0') winner = 'white';
    else if (str === '0-1') winner = 'black';
    else if (str === '½-½' || str === '1/2-1/2') winner = 'draw';
  }
  const ratingChanges =
    extra.ratingChanges ||
    (extra.ratingDelta && extra.ratingDelta.w !== null && extra.ratingDelta.w !== undefined
      ? { white: extra.ratingDelta.w, black: extra.ratingDelta.b }
      : null);

  return {
    winner,
    reason: extra.reason || extra.endReason || 'Game completed',
    score: extra.score || str || (winner === 'draw' ? '½-½' : null),
    ratingChanges,
  };
}

const initialState = {
  gameId: null,
  fen: INITIAL_FEN,
  turn: 'w',
  moveNo: 0,
  timeControl: null,
  rated: true,
  players: {
    white: null,
    black: null,
  },
  moves: [],
  clocks: {
    whiteMs: 0,
    blackMs: 0,
    lastSyncAt: Date.now(),
    running: false,
  },
  status: 'loading', // 'loading' | 'waiting' | 'active' | 'finished' | 'aborted' | 'error'
  result: null,
  drawOfferFrom: null, // 'white' | 'black' | null
  rematchOfferFrom: null,
  opponentStatus: 'online', // 'online' | 'disconnected' | 'reconnecting'
  chatMessages: [],
  chatDisabled: false,
  spectatorCount: 0,
  optimisticPending: false,
  lastConfirmedSnapshot: null,
  error: null,
};

export const useGameStore = create((set, get) => ({
  ...initialState,

  setLoading: (gameId) => {
    set({
      ...initialState,
      gameId,
      status: 'loading',
    });
  },

  setError: (message) => {
    set({ error: message, status: 'error' });
  },

  applyServerState: (payload) => {
    if (!payload) return;
    const game = payload.game || payload;
    const fen = game.fen || INITIAL_FEN;
    const moves = normalizeMoves(game.moves || payload.moves);
    const turn = normalizeTurn(game.turn || fen.split(' ')[1]);
    const serverTime = payload.serverTime || game.serverTime || Date.now();
    const clocks = normalizeClockSnapshot(game.clocks || payload.clocks, serverTime);

    const statusRaw = game.status || (game.result ? 'finished' : 'active');
    const status =
      statusRaw === 'completed' || statusRaw === 'ended' ? 'finished' : statusRaw;

    const snapshot = {
      gameId: game.id || game._id || game.gameId || get().gameId,
      fen,
      turn,
      moveNo: game.moveNo ?? moves.length,
      timeControl: game.timeControl || payload.timeControl || get().timeControl,
      rated: game.rated !== undefined ? Boolean(game.rated) : get().rated,
      players: {
        white: game.players?.white || game.white || payload.white || null,
        black: game.players?.black || game.black || payload.black || null,
      },
      moves,
      clocks: {
        ...clocks,
        running: status === 'active' && moves.length > 0 ? clocks.running : false,
      },
      status,
      result: normalizeResultObj(game.result || payload.result, {
        winner: game.winner || payload.winner,
        reason: game.endReason || payload.endReason || game.reason || payload.reason,
        ratingChanges:
          game.ratingChanges ||
          payload.ratingChanges ||
          (game.ratingDelta ? { white: game.ratingDelta.w, black: game.ratingDelta.b } : null),
      }),
      drawOfferFrom: game.drawOfferFrom || null,
      chatMessages: Array.isArray(game.chatMessages || payload.chatMessages)
        ? game.chatMessages || payload.chatMessages
        : get().chatMessages,
      chatDisabled: Boolean(game.chatDisabled ?? payload.chatDisabled ?? get().chatDisabled),
      spectatorCount: game.spectatorCount ?? payload.spectatorCount ?? get().spectatorCount,
    };

    set({
      ...snapshot,
      optimisticPending: false,
      lastConfirmedSnapshot: snapshot,
      error: null,
    });
  },

  applyOptimisticMove: ({ fen, turn, move }) => {
    const current = get();
    const snapshot = current.lastConfirmedSnapshot || {
      fen: current.fen,
      turn: current.turn,
      moveNo: current.moveNo,
      moves: current.moves,
      clocks: current.clocks,
    };

    set({
      lastConfirmedSnapshot: snapshot,
      fen,
      turn: normalizeTurn(turn),
      moveNo: current.moveNo + 1,
      moves: [...current.moves, move],
      optimisticPending: true,
    });
  },

  rollbackOptimisticMove: () => {
    const snapshot = get().lastConfirmedSnapshot;
    if (!snapshot) {
      set({ optimisticPending: false });
      return;
    }
    set({
      fen: snapshot.fen,
      turn: snapshot.turn,
      moveNo: snapshot.moveNo,
      moves: snapshot.moves,
      clocks: snapshot.clocks,
      optimisticPending: false,
    });
  },

  applyServerMove: (payload) => {
    if (!payload) return;
    const current = get();
    const serverTime = payload.serverTime || Date.now();
    const fen = payload.fen || current.fen;
    const turn = normalizeTurn(payload.turn || fen.split(' ')[1]);

    let nextMoves;
    if (Array.isArray(payload.moves)) {
      nextMoves = normalizeMoves(payload.moves);
    } else if (payload.move || payload.san || payload.uci) {
      const m = payload.move || payload;
      const normalizedMove = {
        ply: m.ply ?? m.moveNo ?? (current.lastConfirmedSnapshot?.moves.length ?? current.moves.length) + 1,
        san: m.san || '',
        uci: m.uci || (m.from && m.to ? `${m.from}${m.to}${m.promotion || ''}` : ''),
        from: m.from || (m.uci ? m.uci.slice(0, 2) : undefined),
        to: m.to || (m.uci ? m.uci.slice(2, 4) : undefined),
        fen,
      };
      const baseMoves = current.optimisticPending
        ? current.lastConfirmedSnapshot?.moves || []
        : current.moves;
      nextMoves = [...baseMoves, normalizedMove];
    } else {
      nextMoves = current.moves;
    }

    const clocks = payload.clocks
      ? normalizeClockSnapshot(payload.clocks, serverTime)
      : current.clocks;

    const updated = {
      fen,
      turn,
      moveNo: payload.moveNo ?? nextMoves.length,
      moves: nextMoves,
      clocks: {
        ...clocks,
        running: true,
      },
      drawOfferFrom: null,
    };

    set({
      ...updated,
      optimisticPending: false,
      lastConfirmedSnapshot: {
        ...(current.lastConfirmedSnapshot || current),
        ...updated,
      },
    });
  },

  setGameOver: (payload) => {
    if (!payload) return;
    const current = get();
    const reasonRaw = String(payload.endReason || payload.reason || '').toLowerCase();
    const isAborted = reasonRaw === 'abort' || reasonRaw === 'aborted' || payload.status === 'ABORTED';
    set({
      status: isAborted ? 'aborted' : 'finished',
      result: normalizeResultObj(payload.result, payload),
      clocks: payload.clocks
        ? { ...normalizeClockSnapshot(payload.clocks), running: false }
        : { ...current.clocks, running: false },
      drawOfferFrom: null,
      optimisticPending: false,
    });
  },

  setChatDisabled: (disabled) => set({ chatDisabled: Boolean(disabled) }),
  setDrawOfferFrom: (color) => set({ drawOfferFrom: color }),
  setRematchOfferFrom: (userId) => set({ rematchOfferFrom: userId }),
  setOpponentStatus: (status) => set({ opponentStatus: status }),
  setSpectatorCount: (count) => set({ spectatorCount: Number(count) || 0 }),

  addChatMessage: (message) => {
    if (!message) return;
    set((state) => {
      const id = message.id || `${message.senderId || message.username}-${message.timestamp}-${message.text}`;
      const exists = state.chatMessages.some(
        (m) => (m.id || `${m.senderId || m.username}-${m.timestamp}-${m.text}`) === id
      );
      if (exists) return state;
      return {
        chatMessages: [...state.chatMessages, { ...message, id }],
      };
    });
  },

  resetGame: () => set({ ...initialState }),
}));
