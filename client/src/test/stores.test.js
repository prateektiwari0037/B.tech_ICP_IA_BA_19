import { beforeEach, describe, expect, it } from 'vitest';
import { useGameStore } from '../store/gameStore';
import { useUiStore } from '../store/uiStore';
import { INITIAL_FEN } from '../utils/chessHelpers';

describe('uiStore theme', () => {
  beforeEach(() => {
    localStorage.removeItem('chess_arena_theme');
    useUiStore.getState().setTheme('dark');
  });

  it('toggles and persists the theme on the document', () => {
    useUiStore.getState().toggleTheme();

    expect(useUiStore.getState().theme).toBe('light');
    expect(localStorage.getItem('chess_arena_theme')).toBe('light');
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    expect(document.documentElement.classList.contains('light')).toBe(true);

    useUiStore.getState().toggleTheme();

    expect(useUiStore.getState().theme).toBe('dark');
    expect(localStorage.getItem('chess_arena_theme')).toBe('dark');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });
});

describe('gameStore', () => {
  beforeEach(() => {
    useGameStore.getState().resetGame();
  });

  it('applies authoritative server state, optimistic move, and rollback on error', () => {
    const store = useGameStore.getState();
    store.applyServerState({
      game: {
        id: 'g1',
        fen: INITIAL_FEN,
        turn: 'w',
        moves: [],
        clocks: { whiteMs: 180000, blackMs: 180000, running: true },
        status: 'active',
        players: {
          white: { id: 'u1', username: 'alice', rating: 1500 },
          black: { id: 'u2', username: 'bob', rating: 1480 },
        },
      },
    });

    store.applyOptimisticMove({
      fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
      turn: 'b',
      move: { ply: 1, san: 'e4', uci: 'e2e4', from: 'e2', to: 'e4' },
    });

    expect(useGameStore.getState().optimisticPending).toBe(true);
    expect(useGameStore.getState().moves).toHaveLength(1);

    // Server rejects move -> rollback restores confirmed snapshot
    useGameStore.getState().rollbackOptimisticMove();
    expect(useGameStore.getState().optimisticPending).toBe(false);
    expect(useGameStore.getState().fen).toBe(INITIAL_FEN);
    expect(useGameStore.getState().moves).toHaveLength(0);
  });

  it('updates board, clocks, and deduplicates chat messages', () => {
    const store = useGameStore.getState();
    store.applyServerMove({
      fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
      turn: 'b',
      move: { ply: 1, san: 'e4', uci: 'e2e4' },
      clocks: { whiteMs: 179000, blackMs: 180000 },
    });

    expect(useGameStore.getState().clocks.whiteMs).toBe(179000);
    expect(useGameStore.getState().moves[0].san).toBe('e4');

    const msg = { id: 'm1', username: 'alice', text: 'glhf', timestamp: '2026-01-01T10:00:00Z' };
    store.addChatMessage(msg);
    store.addChatMessage(msg);
    expect(useGameStore.getState().chatMessages).toHaveLength(1);
  });
});
