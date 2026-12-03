import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import LocalGame from '../pages/LocalGame';

describe('LocalGame (2 Players Pass & Play without AI)', () => {
  it('renders setup options, starts a 2-player match without AI, and supports draw/resign', () => {
    render(
      <MemoryRouter initialEntries={['/local']}>
        <LocalGame />
      </MemoryRouter>
    );

    expect(screen.getByText(/2 Players — Pass & Play/i)).toBeInTheDocument();

    const whiteInput = screen.getByLabelText(/White Player Name/i);
    const blackInput = screen.getByLabelText(/Black Player Name/i);
    fireEvent.change(whiteInput, { target: { value: 'Riya' } });
    fireEvent.change(blackInput, { target: { value: 'Kabir' } });

    fireEvent.click(screen.getByRole('button', { name: /3\+2 Blitz/i }));
    fireEvent.click(screen.getByRole('button', { name: /Start 2-Player Match/i }));

    expect(screen.getByText('No AI')).toBeInTheDocument();
    expect(screen.getByText('Riya')).toBeInTheDocument();
    expect(screen.getByText('Kabir')).toBeInTheDocument();
    expect(screen.getByText("Riya's turn")).toBeInTheDocument();

    // Players can agree to a draw directly without any AI or server call
    fireEvent.click(screen.getByRole('button', { name: /Draw/i }));
    expect(screen.getByText('Game Drawn')).toBeInTheDocument();
    expect(screen.getAllByText('Draw agreed by both players').length).toBeGreaterThanOrEqual(1);
  });
});
