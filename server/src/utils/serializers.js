function sumCategoryStats(stats = {}) {
  const categories = ['bullet', 'blitz', 'rapid'];
  let wins = 0;
  let losses = 0;
  let draws = 0;
  for (const cat of categories) {
    wins += Number(stats?.[cat]?.wins || 0);
    losses += Number(stats?.[cat]?.losses || 0);
    draws += Number(stats?.[cat]?.draws || 0);
  }
  return {
    wins,
    losses,
    draws,
    total: wins + losses + draws,
  };
}

/**
 * Serialize a User document into a safe public/authenticated profile.
 * Maps DB role 'ADMIN' -> 'admin' and 'PLAYER' -> 'user' to match client AdminRoute.
 */
export function serializeUser(userDoc, { includeEmail = false } = {}) {
  if (!userDoc) return null;
  const totals = sumCategoryStats(userDoc.stats);
  const aiStats = userDoc.stats?.vsAI || { wins: 0, losses: 0, draws: 0 };

  const serialized = {
    id: String(userDoc._id),
    _id: String(userDoc._id),
    username: userDoc.username,
    role: String(userDoc.role || '').toUpperCase() === 'ADMIN' ? 'admin' : 'user',
    ratings: {
      bullet: userDoc.ratings?.bullet ?? 1200,
      blitz: userDoc.ratings?.blitz ?? 1200,
      rapid: userDoc.ratings?.rapid ?? 1200,
    },
    stats: {
      ...totals,
      bullet: userDoc.stats?.bullet || { wins: 0, losses: 0, draws: 0 },
      blitz: userDoc.stats?.blitz || { wins: 0, losses: 0, draws: 0 },
      rapid: userDoc.stats?.rapid || { wins: 0, losses: 0, draws: 0 },
      vsAI: aiStats,
      ai: aiStats,
    },
    totalGames: totals.total,
    gamesPlayed: totals.total,
    aiStats: {
      wins: Number(aiStats.wins || 0),
      losses: Number(aiStats.losses || 0),
      draws: Number(aiStats.draws || 0),
      total:
        Number(aiStats.wins || 0) +
        Number(aiStats.losses || 0) +
        Number(aiStats.draws || 0),
    },
    banned: Boolean(userDoc.isBanned),
    isBanned: Boolean(userDoc.isBanned),
    flagged: Boolean(userDoc.flagged),
    createdAt: userDoc.createdAt ? new Date(userDoc.createdAt).toISOString() : null,
  };

  if (includeEmail) {
    serialized.email = userDoc.email;
  }

  return serialized;
}

function serializeSeat(seatValue, usersById, category, aiLevel) {
  if (seatValue === 'AI') {
    return {
      id: 'AI',
      username: `Stockfish AI (Lvl ${aiLevel || 1})`,
      rating: null,
      isAI: true,
    };
  }
  if (!seatValue) return null;
  const id = String(seatValue._id || seatValue);
  const u = usersById.get(id);
  return {
    id,
    _id: id,
    username: u?.username || 'Player',
    rating: u?.ratings?.[category] ?? 1200,
    isAI: false,
  };
}

/**
 * Serialize a Game summary for lobby live games and user game history.
 */
export function serializeGameSummary(gameDoc, usersById = new Map(), { forUserId = null } = {}) {
  const category = gameDoc.timeControl?.category || 'blitz';
  const white = serializeSeat(gameDoc.white, usersById, category, gameDoc.aiLevel);
  const black = serializeSeat(gameDoc.black, usersById, category, gameDoc.aiLevel);

  let userView = {};
  if (forUserId) {
    const uid = String(forUserId);
    const isWhite = white?.id === uid;
    const userColor = isWhite ? 'w' : 'b';
    const opponent = isWhite ? black : white;
    const rawStatus = String(gameDoc.status || '').toUpperCase();

    let userOutcome = null;
    if (rawStatus === 'FINISHED') {
      if (gameDoc.result === '½-½') {
        userOutcome = 'draw';
      } else if (
        (gameDoc.result === '1-0' && userColor === 'w') ||
        (gameDoc.result === '0-1' && userColor === 'b')
      ) {
        userOutcome = 'win';
      } else if (gameDoc.result === '1-0' || gameDoc.result === '0-1') {
        userOutcome = 'loss';
      }
    }

    const rawDelta = isWhite ? gameDoc.ratingDelta?.w : gameDoc.ratingDelta?.b;
    const rawBefore = isWhite ? gameDoc.ratingBefore?.w : gameDoc.ratingBefore?.b;
    const ratingChange =
      gameDoc.rated && rawStatus === 'FINISHED' && rawDelta !== null && rawDelta !== undefined
        ? Number(rawDelta)
        : null;
    const ratingAfter =
      ratingChange !== null && rawBefore !== null && rawBefore !== undefined
        ? Number(rawBefore) + ratingChange
        : null;

    userView = {
      userColor: isWhite ? 'white' : 'black',
      opponent,
      opponentName: opponent?.username || 'Opponent',
      isAi: Boolean(opponent?.isAI || gameDoc.mode === 'AI'),
      userOutcome,
      ratingChange,
      ratingAfter,
    };
  }

  return {
    id: String(gameDoc._id),
    _id: String(gameDoc._id),
    gameId: String(gameDoc._id),
    status: String(gameDoc.status || 'ACTIVE').toLowerCase(),
    mode: gameDoc.mode,
    rated: Boolean(gameDoc.rated),
    aiLevel: gameDoc.aiLevel ?? null,
    timeControl: gameDoc.timeControl,
    fen: gameDoc.fen,
    turn: gameDoc.turn,
    moveCount: Array.isArray(gameDoc.moves) ? gameDoc.moves.length : 0,
    white,
    black,
    players: { white, black },
    result: gameDoc.result ?? null,
    endReason: gameDoc.endReason ?? null,
    ratingBefore: gameDoc.ratingBefore ?? null,
    ratingDelta: gameDoc.ratingDelta ?? null,
    ...userView,
    createdAt: gameDoc.createdAt ? new Date(gameDoc.createdAt).toISOString() : null,
    endedAt: gameDoc.endedAt ? new Date(gameDoc.endedAt).toISOString() : null,
  };
}
