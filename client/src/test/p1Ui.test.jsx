import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import GameChat from '../components/game/GameChat';
import CoachPanel from '../components/review/CoachPanel';
import Challenge from '../pages/Challenge';
import ChallengeFriend from '../pages/ChallengeFriend';
import Learn from '../pages/Learn';
import MobileBottomNav from '../components/layout/MobileBottomNav';
import { CHESS_LESSONS } from '../data/chessLessons';
import { analysisApi } from '../services/analysis.api';
import { gameApi } from '../services/game.api';
import { parseUciInfo } from '../engine/uci';
import { useAuthStore } from '../store/authStore';
import { useGameStore } from '../store/gameStore';
import { Chess } from 'chess.js';

vi.mock('../services/analysis.api', () => ({
  analysisApi: {
    getAnalysis: vi.fn(),
    requestAnalysis: vi.fn(),
    explainMove: vi.fn(),
    askCoachTutor: vi.fn(),
  },
}));

vi.mock('../services/game.api', () => ({
  gameApi: {
    getChallenge: vi.fn(),
    acceptChallenge: vi.fn(),
    cancelChallenge: vi.fn(),
  },
}));

describe('P1 UI Components & Store Fixes', () => {
  it('normalizes string game results in gameStore.setGameOver so winner displays accurately', () => {
    useGameStore.getState().resetGame();
    useGameStore.getState().setGameOver({
      result: '1-0',
      endReason: 'CHECKMATE',
      status: 'FINISHED',
    });

    const state = useGameStore.getState();
    expect(state.status).toBe('finished');
    expect(state.result).toEqual({
      winner: 'white',
      reason: 'CHECKMATE',
      score: '1-0',
      ratingChanges: null,
    });
  });

  it('renders CoachPanel fallback notice, validated PV, and retry control', () => {
    const onRetry = vi.fn();
    render(
      <CoachPanel
        currentPly={3}
        moveSan="Qh5"
        explanation={{
          source: 'engine-fallback',
          whyBad: 'Qh5 loses tempo.',
          bestMove: 'Nf3',
          validatedPv: ['Nf3', 'Nc6'],
          takeaway: 'Develop knights before queen.',
        }}
        onExplain={vi.fn()}
        onRetry={onRetry}
      />
    );

    expect(screen.getByText(/Engine-grounded fallback/i)).toBeInTheDocument();
    expect(screen.getByText('Nf3 Nc6')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Retry/i }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('supports mute and disable-chat controls in GameChat and blocks profanity', () => {
    const onToggleMute = vi.fn();
    const onToggleDisabled = vi.fn();
    const onSend = vi.fn();

    render(
      <GameChat
        messages={[
          { id: '1', senderId: 'u1', username: 'me', text: 'glhf' },
          { id: '2', senderId: 'u2', username: 'opp', text: 'you too' },
        ]}
        currentUser={{ id: 'u1', username: 'me' }}
        isPlayer
        muted={false}
        onToggleMute={onToggleMute}
        onToggleDisabled={onToggleDisabled}
        onSendMessage={onSend}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Mute opponent/i }));
    expect(onToggleMute).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /Disable chat/i }));
    expect(onToggleDisabled).toHaveBeenCalledTimes(1);

    const input = screen.getByLabelText('Chat message');
    fireEvent.change(input, { target: { value: 'shit move' } });
    fireEvent.click(screen.getByRole('button', { name: /Send message/i }));
    expect(onSend).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(/profanity/i);
  });

  it('renders Challenge invitation details and prevents accepting expired invites', async () => {
    useAuthStore.setState({
      user: { id: 'u2', username: 'kabir', role: 'user' },
      isAuthenticated: true,
      isInitialized: true,
    });

    gameApi.getChallenge.mockResolvedValue({
      challenge: {
        code: 'abc123',
        gameId: 'g1',
        status: 'expired',
        timeControl: { baseMs: 180_000, incMs: 2_000, category: 'blitz' },
        rated: true,
        from: { id: 'u1', username: 'riya', rating: 1250 },
      },
    });

    render(
      <MemoryRouter initialEntries={['/challenge/abc123']}>
        <Routes>
          <Route path="/challenge/:code" element={<Challenge />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText(/Friend Challenge/i)).toBeInTheDocument();
    expect(screen.getByText(/This challenge link has expired/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Accept/i })).not.toBeInTheDocument();
  });

  it('ignores non-score UCI currmove info lines in Stockfish client parser', () => {
    expect(parseUciInfo('info depth 10 currmove e2e4 currmovenumber 1')).toBeNull();
    expect(parseUciInfo('info depth 10 seldepth 14 score cp 34 pv e2e4 e7e5')).toEqual({
      depth: 10,
      cp: 34,
      mate: null,
      pv: ['e2e4', 'e7e5'],
    });
  });

  it('validates all Learn lesson positions/goals and lets any user ask the AI Chess Coach', async () => {
    Element.prototype.scrollIntoView = vi.fn();

    for (const lesson of CHESS_LESSONS) {
      const chess = new Chess(lesson.fen);
      const legalSans = chess.moves();
      expect(lesson.goalMoves.length).toBeGreaterThan(0);
      for (const goal of lesson.goalMoves) {
        expect(legalSans).toContain(goal);
      }
    }

    useAuthStore.setState({ user: null, isAuthenticated: false, isInitialized: true });
    analysisApi.askCoachTutor.mockResolvedValue({
      reply: {
        answer: 'Develop your knight to f3 to control central squares and prepare castling.',
        keyTakeaway: 'Central pawns and knights create space.',
        nextStep: 'Castle kingside soon.',
        suggestedMove: { san: 'Nf3', from: 'g1', to: 'f3' },
        source: 'llm',
      },
    });

    render(
      <MemoryRouter initialEntries={['/learn']}>
        <Routes>
          <Route path="/learn" element={<Learn />} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByText(/AI Chess Coach & Academy/i)).toBeInTheDocument();
    const input = screen.getByPlaceholderText(/Ask anything:/i);
    fireEvent.change(input, { target: { value: 'How do I start a chess game?' } });
    fireEvent.click(screen.getByRole('button', { name: /Ask AI Coach/i }));

    expect(
      await screen.findByText(/Develop your knight to f3 to control central squares and prepare castling\./i)
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Show move Nf3 on board/i })).toBeInTheDocument();
  });

  it('renders dedicated ChallengeFriend page with time control, colour, rated toggle, and link generator', () => {
    useAuthStore.setState({
      user: { id: 'u1', username: 'riya', role: 'user' },
      isAuthenticated: true,
      isInitialized: true,
    });

    render(
      <MemoryRouter initialEntries={['/challenge']}>
        <Routes>
          <Route path="/challenge" element={<ChallengeFriend />} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByLabelText(/Time Control/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Your Colour/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Rated game/i)).toBeChecked();
    expect(screen.getByRole('button', { name: /Generate Challenge Link/i })).toBeInTheDocument();
  });

  it('renders mobile app bottom dock on lobby routes and hides it on live game routes', () => {
    useAuthStore.setState({ user: null, isAuthenticated: false, isInitialized: true });

    const { unmount } = render(
      <MemoryRouter initialEntries={['/']}>
        <MobileBottomNav />
      </MemoryRouter>
    );
    expect(screen.getByRole('navigation', { name: /Mobile bottom navigation/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Learn/i })).toHaveAttribute('href', '/learn');
    unmount();

    render(
      <MemoryRouter initialEntries={['/game/g123']}>
        <MobileBottomNav />
      </MemoryRouter>
    );
    expect(screen.queryByRole('navigation', { name: /Mobile bottom navigation/i })).not.toBeInTheDocument();
  });
});
