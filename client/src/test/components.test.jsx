import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import ChessClock from '../components/clock/ChessClock';
import GameChat from '../components/game/GameChat';
import GameControls from '../components/game/GameControls';
import Navbar from '../components/layout/Navbar';
import MatchmakingPanel from '../components/lobby/MatchmakingPanel';
import CoachPanel from '../components/review/CoachPanel';
import MoveClassification from '../components/review/MoveClassification';
import { useMatchmakingStore } from '../store/matchmakingStore';
import { useUiStore } from '../store/uiStore';

describe('Core UI components', () => {
  beforeEach(() => {
    useMatchmakingStore.getState().cancelSearch();
    useUiStore.getState().setTheme('dark');
  });

  it('renders ChessClock with red danger styling and tenths under 10 seconds', () => {
    render(<ChessClock timeMs={7300} isActive running={false} label="White clock" />);
    const clock = screen.getByLabelText(/White clock: 0:07\.3/);
    expect(clock).toBeInTheDocument();
    expect(clock.className).toContain('#E5484D');
  });

  it('enforces resign confirmation and draw accept/decline in GameControls', () => {
    const onResign = vi.fn();
    const onAcceptDraw = vi.fn();

    render(
      <GameControls
        isActive
        canAbort={false}
        playerColor="white"
        drawOfferFrom="black"
        onResign={onResign}
        onOfferDraw={vi.fn()}
        onAcceptDraw={onAcceptDraw}
        onDeclineDraw={vi.fn()}
        onAbort={vi.fn()}
        onFlipBoard={vi.fn()}
      />
    );

    expect(screen.getByText('Your opponent offered a draw.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Accept' }));
    expect(onAcceptDraw).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Resign' }));
    expect(onResign).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm Resign' }));
    expect(onResign).toHaveBeenCalledTimes(1);
  });

  it('blocks profanity in GameChat and renders messages as safe text', () => {
    const onSend = vi.fn();
    render(
      <GameChat
        messages={[{ id: '1', username: 'bob', text: '<b>hello</b>' }]}
        currentUser={{ id: 'u1', username: 'alice' }}
        onSendMessage={onSend}
      />
    );

    // Safe text rendering: raw <b>hello</b> text appears instead of bold HTML element
    expect(screen.getByText('<b>hello</b>')).toBeInTheDocument();

    const input = screen.getByLabelText('Chat message');
    fireEvent.change(input, { target: { value: 'what the fuck' } });
    fireEvent.submit(input.closest('form'));

    expect(onSend).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(/profanity/i);
  });

  it('displays move classification symbol + text and triggers AI Coach explain', () => {
    const onExplain = vi.fn();
    render(
      <>
        <MoveClassification classification="blunder" san="Qh5" bestMoveSan="Nf3" />
        <CoachPanel currentPly={5} moveSan="Qh5" onExplain={onExplain} />
      </>
    );

    expect(screen.getByText('??')).toBeInTheDocument();
    expect(screen.getByText('Qh5 is Blunder')).toBeInTheDocument();
    expect(screen.getByText('Nf3')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Explain this move/i }));
    expect(onExplain).toHaveBeenCalledTimes(1);
  });

  it('displays 4 quick time controls and searching state in MatchmakingPanel', () => {
    const onJoinQueue = vi.fn();
    const onCancelQueue = vi.fn();

    render(<MatchmakingPanel onJoinQueue={onJoinQueue} onCancelQueue={onCancelQueue} />);

    expect(screen.getByText('1+0')).toBeInTheDocument();
    expect(screen.getByText('3+2')).toBeInTheDocument();
    expect(screen.getByText('5+0')).toBeInTheDocument();
    expect(screen.getByText('10+0')).toBeInTheDocument();

    fireEvent.click(screen.getByText('3+2').closest('button'));
    expect(onJoinQueue).toHaveBeenCalledWith('3+2', true);
  });

  it('toggles the theme from the navbar and updates its accessible icon label', () => {
    render(
      <MemoryRouter>
        <Navbar />
      </MemoryRouter>
    );

    const lightButton = screen.getByRole('button', { name: 'Switch to light theme' });
    expect(lightButton.title).toBe('Switch to light theme');
    expect(lightButton.querySelector('svg')).toHaveClass('lucide-sun');

    fireEvent.click(lightButton);

    const darkButton = screen.getByRole('button', { name: 'Switch to dark theme' });
    expect(useUiStore.getState().theme).toBe('light');
    expect(darkButton.title).toBe('Switch to dark theme');
    expect(darkButton.querySelector('svg')).toHaveClass('lucide-moon');
  });
});
