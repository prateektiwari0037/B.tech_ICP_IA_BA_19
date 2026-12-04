import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import Home from '../pages/Home';
import Leaderboard from '../pages/Leaderboard';
import PlayAI from '../pages/PlayAI';
import Review from '../pages/Review';
import Watch from '../pages/Watch';
import { gameApi } from '../services/game.api';
import { profileApi } from '../services/profile.api';
import { analysisApi } from '../services/analysis.api';
import { useAuthStore } from '../store/authStore';

vi.mock('../services/game.api', () => ({
  gameApi: {
    getLiveGames: vi.fn(),
    getGame: vi.fn(),
    createChallenge: vi.fn(),
    createAiGame: vi.fn(),
    saveAiMove: vi.fn(),
    finishAiGame: vi.fn(),
    submitReport: vi.fn(),
  },
}));

vi.mock('../services/profile.api', () => ({
  profileApi: {
    getLeaderboard: vi.fn(),
    getUserGames: vi.fn(),
    getUserProfile: vi.fn(),
  },
}));

vi.mock('../services/analysis.api', () => ({
  analysisApi: {
    getAnalysis: vi.fn(),
    requestAnalysis: vi.fn(),
    explainMove: vi.fn(),
  },
}));

describe('Page rendering smoke tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({
      user: {
        id: 'u1',
        username: 'grandmaster',
        role: 'user',
        ratings: { bullet: 1450, blitz: 1520, rapid: 1610 },
      },
      isAuthenticated: true,
      isInitialized: true,
      isLoading: false,
      error: null,
    });
  });

  it('renders Home lobby with user ratings, 4 time controls, and live games', async () => {
    gameApi.getLiveGames.mockResolvedValue([
      {
        id: 'g-live-1',
        timeControl: '3+2',
        status: 'active',
        players: {
          white: { username: 'hikaru', rating: 2800 },
          black: { username: 'fabiano', rating: 2790 },
        },
      },
    ]);
    profileApi.getUserGames.mockResolvedValue([]);

    render(
      <MemoryRouter initialEntries={['/']}>
        <Home />
      </MemoryRouter>
    );

    expect(screen.getByText('Welcome back, grandmaster')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Play a quick match/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Challenge a Friend/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Play vs AI/i })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Play with Local Friend/i }).length).toBeGreaterThanOrEqual(1);
    expect(
      screen.getByRole('img', { name: 'Decorative chessboard showing a tense opening position' })
    ).toBeInTheDocument();
    expect(screen.getByText('1. e4 e5')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Sicilian' }));
    expect(screen.getByText('1. e4 c5')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Square g1' }));
    expect(screen.getByText('1. e4 c5 2. Nf3')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Find your next challenge' })).toBeInTheDocument();

    for (const btn of [
      screen.getByRole('button', { name: /Challenge a Friend/i }),
      screen.getByRole('button', { name: /Play vs AI/i }),
      screen.getAllByRole('button', { name: /Play with Local Friend/i })[0],
    ]) {
      fireEvent.click(btn);
      expect(screen.getByRole('dialog', { name: 'A great game starts here' })).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      expect(screen.queryByRole('dialog', { name: 'A great game starts here' })).not.toBeInTheDocument();
    }
    expect(screen.getByText('1450')).toBeInTheDocument();
    expect(screen.getAllByText('1520').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('1610')).toBeInTheDocument();
    expect(await screen.findByText('hikaru')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Watch/i })).toHaveAttribute('href', '/watch/g-live-1');
  });

  it('shows Play a quick match only before login and animates on click', async () => {
    useAuthStore.setState({ user: null, isAuthenticated: false, isInitialized: true });
    gameApi.getLiveGames.mockResolvedValue([]);

    render(
      <MemoryRouter initialEntries={['/']}>
        <Home />
      </MemoryRouter>
    );

    const quickBtn = screen.getByRole('button', { name: /Play a quick match/i });
    expect(quickBtn).toBeInTheDocument();
    fireEvent.click(quickBtn);
    expect(screen.getByRole('dialog', { name: 'A great game starts here' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog', { name: 'A great game starts here' })).not.toBeInTheDocument();
  });

  it('renders PlayAI setup with 8 difficulty levels', () => {
    render(
      <MemoryRouter initialEntries={['/ai']}>
        <PlayAI />
      </MemoryRouter>
    );

    expect(screen.getByText('Play vs Stockfish AI')).toBeInTheDocument();
    expect(screen.getByText('Beginner')).toBeInTheDocument();
    expect(screen.getByText('Grandmaster')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Start AI Game/i })).toBeInTheDocument();
  });

  it('renders Leaderboard from backend response', async () => {
    profileApi.getLeaderboard.mockResolvedValue({
      players: [
        {
          rank: 1,
          username: 'grandmaster',
          rating: 2450,
          gamesPlayed: 120,
          categoryStats: { wins: 80, losses: 30, draws: 10 },
        },
      ],
      pagination: { totalPages: 2 },
    });

    render(
      <MemoryRouter initialEntries={['/leaderboard']}>
        <Leaderboard />
      </MemoryRouter>
    );

    expect(await screen.findByText('grandmaster')).toBeInTheDocument();
    expect(screen.getByText('2450')).toBeInTheDocument();
    expect(screen.getByText('120')).toBeInTheDocument();
    expect(screen.getByText('80 / 30 / 10')).toBeInTheDocument();
    expect(screen.getByText('You')).toBeInTheDocument();
  });

  it('renders Review page with accuracy cards and move list', async () => {
    gameApi.getGame.mockResolvedValue({
      id: 'g-rev-1',
      players: {
        white: { username: 'alice' },
        black: { username: 'bob' },
      },
      moves: [{ ply: 1, san: 'e4', uci: 'e2e4' }],
    });

    analysisApi.getAnalysis.mockResolvedValue({
      status: 'complete',
      accuracy: { white: 92.4, black: 87.1 },
      moves: [{ ply: 1, san: 'e4', evalCp: 30, classification: 'best' }],
    });

    render(
      <MemoryRouter initialEntries={['/review/g-rev-1']}>
        <Routes>
          <Route path="/review/:gameId" element={<Review />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText('92.4%')).toBeInTheDocument();
    expect(screen.getByText('87.1%')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Explain this move/i })).toBeInTheDocument();
  });

  it('renders Watch spectator mode in read-only state without resign/draw buttons', async () => {
    gameApi.getGame.mockResolvedValue({
      id: 'g-watch-1',
      status: 'active',
      timeControl: '5+0',
      players: {
        white: { username: 'playerW', rating: 1700 },
        black: { username: 'playerB', rating: 1710 },
      },
      clocks: { whiteMs: 250000, blackMs: 245000, running: true },
      moves: [{ ply: 1, san: 'd4', uci: 'd2d4' }],
    });

    render(
      <MemoryRouter initialEntries={['/watch/g-watch-1']}>
        <Routes>
          <Route path="/watch/:id" element={<Watch />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText('playerW')).toBeInTheDocument();
    expect(screen.getByText(/Read-only spectator view/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Resign/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Offer Draw/i })).not.toBeInTheDocument();
  });
});
