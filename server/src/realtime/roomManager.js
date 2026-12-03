/**
 * Helper utilities for Socket.io room naming, multi-tab player socket tracking,
 * and live spectator viewer counts.
 */
export function gameRoom(gameId) {
  return `game:${String(gameId)}`;
}

export function userRoom(userId) {
  return `user:${String(userId)}`;
}

export function createRoomManager() {
  // gameId -> Map<userId, Set<socketId>>
  const playerSocketsByGame = new Map();
  // gameId -> Set<socketId>
  const spectatorSocketsByGame = new Map();
  // socketId -> Map<gameId, { role: 'player'|'spectator', userId?: string }>
  const membershipsBySocket = new Map();

  function trackSocketMembership(socketId, gameId, info) {
    if (!membershipsBySocket.has(socketId)) {
      membershipsBySocket.set(socketId, new Map());
    }
    membershipsBySocket.get(socketId).set(String(gameId), info);
  }

  function registerPlayerSocket(gameId, userId, socketId) {
    const gId = String(gameId);
    const uId = String(userId);

    if (!playerSocketsByGame.has(gId)) {
      playerSocketsByGame.set(gId, new Map());
    }
    const usersMap = playerSocketsByGame.get(gId);
    if (!usersMap.has(uId)) {
      usersMap.set(uId, new Set());
    }
    const socketsSet = usersMap.get(uId);
    const wasEmpty = socketsSet.size === 0;
    socketsSet.add(socketId);

    trackSocketMembership(socketId, gId, { role: 'player', userId: uId });

    return {
      isFirstSocketForUserInGame: wasEmpty,
      activeSocketsForUserInGame: socketsSet.size,
    };
  }

  function unregisterPlayerSocket(gameId, userId, socketId) {
    const gId = String(gameId);
    const uId = String(userId);
    const usersMap = playerSocketsByGame.get(gId);
    if (!usersMap) return { remainingSocketsForUserInGame: 0 };

    const socketsSet = usersMap.get(uId);
    if (!socketsSet) return { remainingSocketsForUserInGame: 0 };

    socketsSet.delete(socketId);
    const remaining = socketsSet.size;
    if (remaining === 0) {
      usersMap.delete(uId);
      if (usersMap.size === 0) {
        playerSocketsByGame.delete(gId);
      }
    }

    membershipsBySocket.get(socketId)?.delete(gId);
    return { remainingSocketsForUserInGame: remaining };
  }

  function registerSpectatorSocket(gameId, socketId) {
    const gId = String(gameId);
    if (!spectatorSocketsByGame.has(gId)) {
      spectatorSocketsByGame.set(gId, new Set());
    }
    const set = spectatorSocketsByGame.get(gId);
    set.add(socketId);
    trackSocketMembership(socketId, gId, { role: 'spectator' });
    return { viewerCount: set.size };
  }

  function unregisterSpectatorSocket(gameId, socketId) {
    const gId = String(gameId);
    const set = spectatorSocketsByGame.get(gId);
    if (!set) return { viewerCount: 0 };

    set.delete(socketId);
    const viewerCount = set.size;
    if (viewerCount === 0) {
      spectatorSocketsByGame.delete(gId);
    }

    membershipsBySocket.get(socketId)?.delete(gId);
    return { viewerCount };
  }

  function getViewerCount(gameId) {
    return spectatorSocketsByGame.get(String(gameId))?.size || 0;
  }

  function cleanupDisconnectedSocket(socketId) {
    const memberships = membershipsBySocket.get(socketId);
    if (!memberships) return { playerLeaves: [], spectatorLeaves: [] };

    const playerLeaves = [];
    const spectatorLeaves = [];

    for (const [gId, info] of Array.from(memberships.entries())) {
      if (info.role === 'player') {
        const res = unregisterPlayerSocket(gId, info.userId, socketId);
        playerLeaves.push({
          gameId: gId,
          userId: info.userId,
          remainingSockets: res.remainingSocketsForUserInGame,
        });
      } else {
        const res = unregisterSpectatorSocket(gId, socketId);
        spectatorLeaves.push({
          gameId: gId,
          viewerCount: res.viewerCount,
        });
      }
    }

    membershipsBySocket.delete(socketId);
    return { playerLeaves, spectatorLeaves };
  }

  function isPlayerSocketInGame(gameId, socketId) {
    const membership = membershipsBySocket.get(socketId)?.get(String(gameId));
    return membership?.role === 'player';
  }

  return {
    registerPlayerSocket,
    unregisterPlayerSocket,
    registerSpectatorSocket,
    unregisterSpectatorSocket,
    getViewerCount,
    cleanupDisconnectedSocket,
    isPlayerSocketInGame,
  };
}
