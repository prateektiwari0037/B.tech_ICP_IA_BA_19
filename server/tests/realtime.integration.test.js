import http from 'node:http';
import jwt from 'jsonwebtoken';
import { io as ioClient } from 'socket.io-client';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createSocketRateLimiter } from '../src/middleware/socketRateLimiter.js';
import { initSocketServer } from '../src/realtime/index.js';
import {
  createMatchmakingService,
  getAllowedRatingBand,
} from '../src/services/matchmaking.service.js';
import { createInMemoryModels } from './helpers/inMemoryStore.js';

const SECRET = 'integration_test_secret';

function waitForEvent(socket, eventName, timeoutMs = 3000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Timed out waiting for event "${eventName}"`));
    }, timeoutMs);

    socket.once(eventName, (payload) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}

function collectEvents(socket, eventName) {
  const list = [];
  socket.on(eventName, (payload) => list.push(payload));
  return list;
}

describe('Real-Time Socket.io Integration Tests', () => {
  const cleanupFns = [];

  afterEach(async () => {
    while (cleanupFns.length > 0) {
      const fn = cleanupFns.pop();
      await fn();
    }
  });

  async function bootServer(models, { startTicker = false, tickMs = 100 } = {}) {
    const app = createApp({ clientUrl: '*' });
    const httpServer = http.createServer(app);
    const matchmakingService = createMatchmakingService({
      GameModel: models.Game,
      UserModel: models.User,
    });
    const rateLimiter = createSocketRateLimiter();

    const realtime = initSocketServer(httpServer, {
      clientUrl: '*',
      authOptions: {
        jwtSecret: SECRET,
        findUserById: (id) => models.User.findById(id).lean(),
      },
      rateLimiter,
      matchmakingService,
      startTicker,
      tickMs,
      models,
    });

    await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
    const { port } = httpServer.address();
    const url = `http://127.0.0.1:${port}`;

    cleanupFns.push(async () => {
      await realtime.close();
      await new Promise((resolve) => httpServer.close(resolve));
    });

    const connectUser = async (user) => {
      const token = jwt.sign({ userId: user._id, role: user.role }, SECRET, {
        expiresIn: '1h',
      });
      const client = ioClient(url, {
        auth: { token },
        transports: ['websocket'],
        reconnection: false,
      });
      await waitForEvent(client, 'connect');
      cleanupFns.push(async () => {
        if (client.connected) client.disconnect();
      });
      return client;
    };

    return { url, realtime, matchmakingService, connectUser };
  }

  it('supports matchmaking queue, game room join, live moves, chat sanitization, and game over', async () => {
    const models = createInMemoryModels();
    const riya = await models.User.create({
      username: 'riya',
      email: 'riya@arena.test',
      passwordHash: 'h',
      ratings: { bullet: 1200, blitz: 1200, rapid: 1200 },
    });
    const kabir = await models.User.create({
      username: 'kabir',
      email: 'kabir@arena.test',
      passwordHash: 'h',
      ratings: { bullet: 1260, blitz: 1260, rapid: 1260 },
    });

    const { connectUser } = await bootServer(models);
    const riyaSocket = await connectUser(riya);
    const kabirSocket = await connectUser(kabir);

    const riyaMatchP = waitForEvent(riyaSocket, 'match:found');
    const kabirMatchP = waitForEvent(kabirSocket, 'match:found');

    riyaSocket.emit('queue:join', { timeControl: '3+2', rated: true });
    await waitForEvent(riyaSocket, 'queue:joined');
    kabirSocket.emit('queue:join', { timeControl: '3+2', rated: true });

    const [riyaMatch, kabirMatch] = await Promise.all([riyaMatchP, kabirMatchP]);
    expect(riyaMatch.gameId).toBe(kabirMatch.gameId);
    expect([riyaMatch.colour, kabirMatch.colour].sort()).toEqual(['b', 'w']);

    const gameId = riyaMatch.gameId;
    const whiteSocket = riyaMatch.colour === 'w' ? riyaSocket : kabirSocket;
    const blackSocket = riyaMatch.colour === 'b' ? riyaSocket : kabirSocket;

    // Join room -> WAITING -> ACTIVE
    const wWaitState = waitForEvent(whiteSocket, 'game:state');
    whiteSocket.emit('game:join', { gameId });
    const s1 = await wWaitState;
    expect(s1.status).toBe('WAITING');

    const wActiveP = waitForEvent(whiteSocket, 'game:state');
    const bActiveP = waitForEvent(blackSocket, 'game:state');
    blackSocket.emit('game:join', { gameId });
    const [sW, sB] = await Promise.all([wActiveP, bActiveP]);
    expect(sW.status).toBe('ACTIVE');
    expect(sB.status).toBe('ACTIVE');

    // White plays ply 1
    const wMovedP = waitForEvent(whiteSocket, 'game:moved');
    const bMovedP = waitForEvent(blackSocket, 'game:moved');
    whiteSocket.emit('game:move', { gameId, uci: 'e2e4', moveNo: 1 });
    const [mW, mB] = await Promise.all([wMovedP, bMovedP]);
    expect(mW.san).toBe('e4');
    expect(mB.san).toBe('e4');
    expect(mW.turn).toBe('b');

    // In-game chat with XSS + profanity filtering
    const chatP = waitForEvent(blackSocket, 'chat:message');
    whiteSocket.emit('chat:message', {
      gameId,
      text: '<script>alert(1)</script> nice shit move',
    });
    const chatMsg = await chatP;
    expect(chatMsg.text).toBe('&lt;script&gt;alert(1)&lt;/script&gt; nice *** move');

    // Black resigns
    const overP = waitForEvent(whiteSocket, 'game:over');
    blackSocket.emit('game:resign', { gameId });
    const gameOver = await overP;
    expect(gameOver.result).toBe('1-0');
    expect(gameOver.endReason).toBe('RESIGN');
  });

  it('restores full state on refresh/reconnection while keeping server clocks running, and handles multiple tabs', async () => {
    const models = createInMemoryModels();
    const white = await models.User.create({ username: 'w', email: 'w@r.t', passwordHash: 'h' });
    const black = await models.User.create({ username: 'b', email: 'b@r.t', passwordHash: 'h' });

    const game = await models.Game.create({
      white: white._id,
      black: black._id,
      status: 'ACTIVE',
      timeControl: { baseMs: 180_000, incMs: 2_000, category: 'blitz' },
      joinedPlayers: { w: true, b: true },
    });
    const gameId = String(game._id);

    const { connectUser } = await bootServer(models);
    const whiteTab1 = await connectUser(white);
    const whiteTab2 = await connectUser(white);
    const blackSock = await connectUser(black);

    whiteTab1.emit('game:join', { gameId });
    await waitForEvent(whiteTab1, 'game:state');
    whiteTab2.emit('game:join', { gameId });
    await waitForEvent(whiteTab2, 'game:state');
    blackSock.emit('game:join', { gameId });
    await waitForEvent(blackSock, 'game:state');

    // White moves on Tab 1 -> Tab 2 and Black both receive game:moved
    const tab2MoveP = waitForEvent(whiteTab2, 'game:moved');
    const blackMoveP = waitForEvent(blackSock, 'game:moved');
    whiteTab1.emit('game:move', { gameId, uci: 'e2e4', moveNo: 1 });
    await Promise.all([tab2MoveP, blackMoveP]);

    // Closing Tab 1 must NOT trigger opponent:status { connected: false } since Tab 2 is still open
    const blackStatusEvents = collectEvents(blackSock, 'opponent:status');
    whiteTab1.disconnect();
    await new Promise((r) => setTimeout(r, 80));
    expect(blackStatusEvents.some((e) => e.connected === false)).toBe(false);

    // Black disconnects completely -> White Tab 2 receives opponent:status { connected: false }
    const disconnectStatusP = waitForEvent(whiteTab2, 'opponent:status');
    blackSock.disconnect();
    const discEvent = await disconnectStatusP;
    expect(discEvent.connected).toBe(false);
    expect(discEvent.since).toBeTruthy();

    // Wait 120ms while Black's clock runs, then Black reconnects
    await new Promise((r) => setTimeout(r, 120));
    const blackReconnected = await connectUser(black);
    const reconnectStateP = waitForEvent(blackReconnected, 'game:state');
    const whiteReconnectStatusP = waitForEvent(whiteTab2, 'opponent:status');
    blackReconnected.emit('game:join', { gameId });

    const [restoredState, reconStatus] = await Promise.all([
      reconnectStateP,
      whiteReconnectStatusP,
    ]);
    expect(reconStatus.connected).toBe(true);
    expect(restoredState.moves).toHaveLength(1);
    expect(restoredState.moves[0].san).toBe('e4');
    expect(restoredState.turn).toBe('b');
    expect(restoredState.clocks.b).toBeLessThan(180_000);
  });

  it('enforces spectator read-only mode, rejects non-players/forged userId, and rate limits spam', async () => {
    const models = createInMemoryModels();
    const white = await models.User.create({ username: 'w', email: 'w@s.t', passwordHash: 'h' });
    const black = await models.User.create({ username: 'b', email: 'b@s.t', passwordHash: 'h' });
    const spectator = await models.User.create({
      username: 'spec',
      email: 'spec@s.t',
      passwordHash: 'h',
    });

    const game = await models.Game.create({
      white: white._id,
      black: black._id,
      status: 'ACTIVE',
      timeControl: { baseMs: 180_000, incMs: 2_000, category: 'blitz' },
      joinedPlayers: { w: true, b: true },
    });
    const gameId = String(game._id);

    const { connectUser } = await bootServer(models);
    const whiteSock = await connectUser(white);
    const specSock = await connectUser(spectator);

    whiteSock.emit('game:join', { gameId });
    await waitForEvent(whiteSock, 'game:state');

    // Non-player attempting game:join is rejected
    const errJoinP = waitForEvent(specSock, 'game:error');
    specSock.emit('game:join', { gameId });
    const errJoin = await errJoinP;
    expect(errJoin.code).toBe('NOT_A_PLAYER');

    // Spectator joins read-only via spectate:join
    const specStateP = waitForEvent(specSock, 'game:state');
    const countP = waitForEvent(whiteSock, 'spectator:count');
    specSock.emit('spectate:join', { gameId });
    const [specState, countEvent] = await Promise.all([specStateP, countP]);
    expect(specState.gameId).toBe(gameId);
    expect(specState.viewerCount).toBe(1);
    expect(countEvent.viewerCount).toBe(1);

    // Spectator tries to move (even with forged userId = white._id!) -> rejected with NOT_A_PLAYER
    const errSpecMoveP = waitForEvent(specSock, 'game:error');
    specSock.emit('game:move', {
      gameId,
      userId: String(white._id),
      uci: 'e2e4',
      moveNo: 1,
    });
    const errSpecMove = await errSpecMoveP;
    expect(errSpecMove.code).toBe('NOT_A_PLAYER');

    // Spectator tries to resign or chat -> rejected
    const errSpecResignP = waitForEvent(specSock, 'game:error');
    specSock.emit('game:resign', { gameId });
    expect((await errSpecResignP).code).toBe('NOT_A_PLAYER');

    const errSpecChatP = waitForEvent(specSock, 'chat:message');
    const errSpecChatErrP = waitForEvent(specSock, 'game:error');
    void errSpecChatP;
    specSock.emit('chat:message', { gameId, text: 'hello' });
    expect((await errSpecChatErrP).code).toBe('FORBIDDEN');

    // White receives spectator move broadcast when White plays
    const specMovedP = waitForEvent(specSock, 'game:moved');
    whiteSock.emit('game:move', { gameId, uci: 'e2e4', moveNo: 1 });
    expect((await specMovedP).san).toBe('e4');

    // Rate limiting: > 10 move events in 1s triggers RATE_LIMITED
    const whiteErrors = collectEvents(whiteSock, 'game:error');
    for (let i = 0; i < 12; i++) {
      whiteSock.emit('game:move', { gameId, uci: 'd2d4', moveNo: 2 });
    }
    await new Promise((r) => setTimeout(r, 120));
    expect(whiteErrors.some((e) => e.code === 'RATE_LIMITED')).toBe(true);

    // Rate limiting: > 2 chat messages in 1s triggers RATE_LIMITED
    const chatErrors = collectEvents(whiteSock, 'game:error');
    whiteSock.emit('chat:message', { gameId, text: 'msg1' });
    whiteSock.emit('chat:message', { gameId, text: 'msg2' });
    whiteSock.emit('chat:message', { gameId, text: 'msg3' });
    await new Promise((r) => setTimeout(r, 120));
    expect(chatErrors.some((e) => e.code === 'RATE_LIMITED')).toBe(true);
  });

  it('widens matchmaking rating band over time and disconnects banned users on queue:join', async () => {
    const t0 = 1_000_000;
    expect(getAllowedRatingBand(t0, t0)).toBe(100);
    expect(getAllowedRatingBand(t0, t0 + 10_000)).toBe(150);
    expect(getAllowedRatingBand(t0, t0 + 60_000)).toBe(400);
    expect(getAllowedRatingBand(t0, t0 + 120_000)).toBe(400);

    const models = createInMemoryModels();
    const p1 = await models.User.create({
      username: 'p1',
      email: 'p1@m.t',
      passwordHash: 'h',
      ratings: { bullet: 1200, blitz: 1200, rapid: 1200 },
    });
    const p2 = await models.User.create({
      username: 'p2',
      email: 'p2@m.t',
      passwordHash: 'h',
      ratings: { bullet: 1200, blitz: 1550, rapid: 1200 },
    });
    const mm = createMatchmakingService({
      GameModel: models.Game,
      UserModel: models.User,
    });

    // At t0, gap is 350 > ±100 so no match yet
    const r1 = await mm.joinQueue({ userId: p1._id, timeControl: '3+2', nowMs: t0 });
    const r2 = await mm.joinQueue({ userId: p2._id, timeControl: '3+2', nowMs: t0 });
    expect(r1.matched).toBe(false);
    expect(r2.matched).toBe(false);

    // After 60 seconds, band widens to ±400 -> matched!
    const matches = await mm.sweepMatches(t0 + 60_000);
    expect(matches).toHaveLength(1);
    expect(matches[0].game.timeControl.category).toBe('blitz');

    // Banned user trying queue:join gets FORBIDDEN and socket disconnected
    const target = await models.User.create({
      username: 'bad',
      email: 'bad@m.t',
      passwordHash: 'h',
      isBanned: false,
    });
    const { connectUser } = await bootServer(models);
    const sock = await connectUser(target);

    // Ban user after connection
    await models.User.updateOne({ _id: target._id }, { $set: { isBanned: true } });

    const errP = waitForEvent(sock, 'game:error');
    const discP = waitForEvent(sock, 'disconnect');
    sock.emit('queue:join', { timeControl: '3+2', rated: true });

    const [err] = await Promise.all([errP, discP]);
    expect(err.code).toBe('FORBIDDEN');
  });

  it('automatically detects timeout via server ticker and broadcasts game:over even after loser disconnects', async () => {
    const models = createInMemoryModels();
    const white = await models.User.create({
      username: 'tw',
      email: 'tw@t.t',
      passwordHash: 'h',
      ratings: { bullet: 1200, blitz: 1200, rapid: 1200 },
    });
    const black = await models.User.create({
      username: 'tb',
      email: 'tb@t.t',
      passwordHash: 'h',
      ratings: { bullet: 1200, blitz: 1200, rapid: 1200 },
    });

    const game = await models.Game.create({
      white: white._id,
      black: black._id,
      status: 'ACTIVE',
      rated: true,
      timeControl: { baseMs: 60_000, incMs: 0, category: 'bullet' },
      clocks: { wMs: 60_000, bMs: 250, lastMoveAt: new Date() },
      turn: 'b',
      moves: [
        {
          san: 'e4',
          uci: 'e2e4',
          fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
          by: 'w',
          timeLeftMs: 60_000,
          at: new Date(),
        },
      ],
      joinedPlayers: { w: true, b: true },
    });
    const gameId = String(game._id);

    const { connectUser } = await bootServer(models, {
      startTicker: true,
      tickMs: 60,
    });
    const whiteSock = await connectUser(white);
    const blackSock = await connectUser(black);

    whiteSock.emit('game:join', { gameId });
    await waitForEvent(whiteSock, 'game:state');
    blackSock.emit('game:join', { gameId });
    await waitForEvent(blackSock, 'game:state');

    // Loser (Black) closes browser completely before clock runs out
    const gameOverP = waitForEvent(whiteSock, 'game:over', 3000);
    blackSock.disconnect();

    const gameOver = await gameOverP;
    expect(gameOver.result).toBe('1-0');
    expect(gameOver.endReason).toBe('TIMEOUT');
    expect(gameOver.status).toBe('FINISHED');
  });
});
