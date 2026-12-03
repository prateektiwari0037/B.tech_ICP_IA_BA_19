export const CHESS_LESSONS = [
  {
    id: 'center-opening',
    order: 1,
    level: 'beginner',
    topic: 'openings',
    title: 'Control the Center',
    subtitle: 'Golden Opening Rule #1',
    fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    goalMoves: ['e4', 'd4'],
    hintMove: { from: 'e2', to: 'e4', san: 'e4' },
    instruction:
      'Play a central pawn move (e4 or d4) to claim space in the center and open lines for your bishop and queen.',
    coachIntro:
      'Welcome! Chess begins with fighting for the four center squares (e4, d4, e5, d5). Pieces placed near the center control twice as many squares as pieces stuck on the edge. Try playing 1. e4 or 1. d4 on the board, or ask me any beginner question!',
  },
  {
    id: 'castling-safety',
    order: 2,
    level: 'beginner',
    topic: 'special-rules',
    title: 'King Safety & Castling',
    subtitle: 'Special Move: O-O',
    fen: 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4',
    goalMoves: ['O-O'],
    hintMove: { from: 'e1', to: 'g1', san: 'O-O' },
    instruction:
      'Move your King two squares toward the kingside rook (e1 to g1) to castle to safety.',
    coachIntro:
      'Castling is the only move where two pieces move at once! Move your King from e1 to g1 and your rook jumps automatically to f1. Try castling kingside on the board or ask me when castling is legal.',
  },
  {
    id: 'knight-fork',
    order: 3,
    level: 'beginner',
    topic: 'tactics',
    title: 'The Royal Knight Fork',
    subtitle: 'Attack two pieces at once',
    fen: 'r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1',
    goalMoves: ['Nc7+'],
    hintMove: { from: 'd5', to: 'c7', san: 'Nc7+' },
    instruction:
      'Find the Knight jump that puts the Black King in check while attacking the Rook on a8 at the same time.',
    coachIntro:
      'Knights move in an L-shape and can jump over pieces, making them masters of the fork! Look at square c7 — if your knight lands there, it attacks both the King on e8 and the Rook on a8.',
  },
  {
    id: 'pawn-promotion',
    order: 4,
    level: 'beginner',
    topic: 'special-rules',
    title: 'Pawn Promotion',
    subtitle: 'Turn a Pawn into a Queen',
    fen: '8/4P1k1/8/8/8/8/8/4K3 w - - 0 1',
    goalMoves: ['e8=Q', 'e8=R'],
    hintMove: { from: 'e7', to: 'e8', san: 'e8=Q' },
    instruction:
      'Push your pawn from e7 to e8 and choose Queen promotion to gain massive winning material.',
    coachIntro:
      'When a pawn reaches the far side of the board (the 8th rank for White, 1st rank for Black), it must promote into a Queen, Rook, Bishop, or Knight. Push the e7 pawn to e8 now!',
  },
  {
    id: 'pin-tactic',
    order: 5,
    level: 'intermediate',
    topic: 'tactics',
    title: 'Pinning to the King',
    subtitle: 'Absolute Pin on the e-file',
    fen: '4k3/4q3/8/8/8/8/1R6/4K3 w - - 0 1',
    goalMoves: ['Re2'],
    hintMove: { from: 'b2', to: 'e2', san: 'Re2' },
    instruction:
      'Slide your Rook onto the e-file so the Black Queen cannot move without exposing the Black King.',
    coachIntro:
      'An absolute pin happens when an enemy piece shields their King from your Rook, Bishop, or Queen — meaning that piece legally cannot step off the line! Move your Rook to e2 to win the Black Queen.',
  },
  {
    id: 'back-rank-mate',
    order: 6,
    level: 'intermediate',
    topic: 'checkmate',
    title: 'Back-Rank Checkmate',
    subtitle: 'Punish a trapped King',
    fen: '6k1/5ppp/8/8/8/8/8/3R2K1 w - - 0 1',
    goalMoves: ['Rd8#'],
    hintMove: { from: 'd1', to: 'd8', san: 'Rd8#' },
    instruction:
      'Black’s pawns on f7, g7, and h7 block their King’s escape. Deliver checkmate in 1 move!',
    coachIntro:
      'Even strong players fall for back-rank mates when they forget to create an escape square ("luft") for their castled king. Deliver checkmate on the 8th rank with your Rook!',
  },
];

export const QUICK_COACH_QUESTIONS = [
  { label: 'Explain this position', prompt: 'Explain this position and what plan I should follow here.', topic: 'position-advice' },
  { label: 'How do all pieces move?', prompt: 'Explain how each chess piece moves in simple beginner terms.', topic: 'pieces' },
  { label: 'When can I castle?', prompt: 'Explain all rules for castling and when it is allowed.', topic: 'special-rules' },
  { label: 'Top 3 opening rules', prompt: 'What are the 3 most important opening rules for beginners?', topic: 'openings' },
  { label: 'How to win tactics?', prompt: 'Teach me how to spot forks, pins, and checkmates.', topic: 'tactics' },
];
