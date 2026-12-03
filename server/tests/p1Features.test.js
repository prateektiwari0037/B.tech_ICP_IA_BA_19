import http from 'node:http';
import { io as ioClient } from 'socket.io-client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { createSocketRateLimiter } from '../src/middleware/socketRateLimiter.js';
import { initSocketServer } from '../src/realtime/index.js';
import {
  getActiveAnalysisJobPromise,
  requestServerAnalysis,
} from '../src/services/analysis.service.js';
import {
  explainMoveWithCoach,
  validatePvWithChessJs,
} from '../src/services/coach.service.js';
import { applyMove } from '../src/services/game.service.js';
import { createInMemoryModels } from './helpers/inMemoryStore.js';

const TEST_SECRET = 'p1_features_test_secret';

function waitForEvent(socket, eventName, timeoutMs = 3000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`Timed out waiting for "${eventName}"`)),
      timeoutMs
    );
    socket.once(eventName, (payload) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}

describe('P1 Features End-to-End Verification', () => {
  const cleanups = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      await cleanups.pop()();
    }
  });

  async function bootFullStack(models, extraApiOpts = {}) {
    let realtime = null;
    const app = createApp({
      clientUrl: 'http://localhost:5173',
      apiOptions: {
        jwtSecret: TEST_SECRET,
        enableRateLimit: false,
        UserModel: models.User,
        GameModel: models.Game,
        ChatModel: models.Chat,
        RatingHistoryModel: models.RatingHistory,
        ChallengeModel: models.Challenge,
        ReportModel: models.Report,
        AnalysisModel: models.Analysis,
        AuditLogModel: models.AuditLog,
        getOnlineCount: () => (realtime ? realtime.getOnlineCount() : 0),
        getViewerCount: (id) => (realtime ? realtime.roomManager.getViewerCount(id) : 0),
        getIo: () => (realtime ? realtime.io : null),
        ...extraApiOpts,
      },
    });

    const server = http.createServer(app);
    realtime = initSocketServer(server, {
      clientUrl: '*',
      authOptions: {
        jwtSecret: TEST_SECRET,
        findUserById: (id) => models.User.findById(id).lean(),
      },
      rateLimiter: createSocketRateLimiter(),
      startTicker: false,
      models,
    });

    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();

    cleanups.push(async () => {
      await realtime.close();
      server.closeAllConnections?.();
      await new Promise((resolve) => server.close(resolve));
    });

    return {
      baseUrl: `http://127.0.0.1:${port}/api/v1`,
      wsUrl: `http://127.0.0.1:${port}`,
      realtime,
    };
  }

  async function registerUser(baseUrl, username, email) {
    const res = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, email, password: 'password123' }),
    });
    const json = await res.json();
    return json.data;
  }

  it('runs genuine Stockfish WASM analysis, caches in MongoDB, deduplicates concurrent jobs, and retries FAILED jobs', async () => {
    const models = createInMemoryModels();
    const { baseUrl } = await bootFullStack(models);
    const { token, user: white } = await registerUser(baseUrl, 'ana_w', 'anaw@t.com');
    const { user: black } = await registerUser(baseUrl, 'ana_b', 'anab@t.com');

    // Create Fool's Mate game (ongoing first, then checkmate)
    const game = await models.Game.create({
      white: white.id,
      black: black.id,
      status: 'ACTIVE',
      timeControl: { baseMs: 180_000, incMs: 2_000, category: 'blitz' },
    });
    const deps = {
      GameModel: models.Game,
      UserModel: models.User,
      RatingHistoryModel: models.RatingHistory,
    };
    await applyMove(game._id, white.id, 'f2f3', 1, undefined, deps);
    await applyMove(game._id, black.id, 'e7e5', 2, undefined, deps);
    await applyMove(game._id, white.id, 'g2g4', 3, undefined, deps);

    // Ongoing game cannot be analyzed (409)
    const activeAnalysisRes = await fetch(`${baseUrl}/games/${game._id}/analysis`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({}),
    });
    expect(activeAnalysisRes.status).toBe(409);

    // Finish by checkmate (Qh4#)
    await applyMove(game._id, black.id, 'd8h4', 4, undefined, deps);

    // Run real Stockfish 19 Lite WASM analysis (depth 6 for fast deterministic test)
    const job1 = await requestServerAnalysis({
      gameId: game._id,
      depth: 6,
      GameModel: models.Game,
      AnalysisModel: models.Analysis,
    });
    expect(job1.status).toBe('processing');

    // Concurrent duplicate trigger must not start a second job
    const job2 = await requestServerAnalysis({
      gameId: game._id,
      depth: 6,
      GameModel: models.Game,
      AnalysisModel: models.Analysis,
    });
    expect(job2.id).toBe(job1.id);

    const activePromise = getActiveAnalysisJobPromise(game._id);
    expect(activePromise).toBeTruthy();
    await activePromise;

    // Fetch cached COMPLETED analysis via REST
    const cachedRes = await fetch(`${baseUrl}/games/${game._id}/analysis`);
    expect(cachedRes.status).toBe(200);
    const cachedJson = await cachedRes.json();
    expect(cachedJson.data.status).toBe('complete');
    expect(cachedJson.data.engineVersion).toContain('Stockfish');
    expect(cachedJson.data.evals).toHaveLength(5);
    expect(cachedJson.data.moves).toHaveLength(4);
    expect(cachedJson.data.moves[3].san).toBe('Qh4#');

    // Simulate a FAILED job and verify retry recovers it
    await models.Analysis.updateOne(
      { gameId: game._id },
      { $set: { status: 'FAILED', error: 'Simulated crash' } }
    );
    const retryRes = await fetch(`${baseUrl}/games/${game._id}/analysis`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ retry: true, depth: 4 }),
    });
    expect(retryRes.status).toBe(202);
    await getActiveAnalysisJobPromise(game._id);
    const afterRetry = await (await fetch(`${baseUrl}/games/${game._id}/analysis`)).json();
    expect(afterRetry.data.status).toBe('complete');
  }, 20000);

  it('validates PV with chess.js, blocks ongoing games, caches LLM responses, and falls back on LLM error', async () => {
    const models = createInMemoryModels();
    const white = await models.User.create({ username: 'cw', email: 'cw@t.com', passwordHash: 'h' });
    const black = await models.User.create({ username: 'cb', email: 'cb@t.com', passwordHash: 'h' });

    // PV validation rejects fabricated moves
    const pvCheck = validatePvWithChessJs(
      'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      ['e2e4', 'e7e5', 'e1e8'] // e1e8 is illegal!
    );
    expect(pvCheck.validPvSan).toEqual(['e4', 'e5']);

    // Ongoing game blocks AI Coach
    const activeGame = await models.Game.create({
      white: white._id,
      black: black._id,
      status: 'ACTIVE',
      timeControl: { baseMs: 180_000, incMs: 2_000, category: 'blitz' },
    });
    await expect(
      explainMoveWithCoach({
        gameId: activeGame._id,
        ply: 1,
        GameModel: models.Game,
        AnalysisModel: models.Analysis,
      })
    ).rejects.toMatchObject({ statusCode: 403, code: 'AI_ASSISTANCE_FORBIDDEN' });

    // Finished game with analysis -> LLM called once, then cached in MongoDB
    const finishedGame = await models.Game.create({
      white: white._id,
      black: black._id,
      status: 'FINISHED',
      result: '0-1',
      endReason: 'CHECKMATE',
      timeControl: { baseMs: 180_000, incMs: 2_000, category: 'blitz' },
    });
    await models.Analysis.create({
      gameId: finishedGame._id,
      status: 'COMPLETED',
      depth: 12,
      moves: [
        {
          ply: 1,
          san: 'f3',
          uci: 'f2f3',
          color: 'w',
          fenBefore: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
          fenAfter: 'rnbqkbnr/pppppppp/8/8/8/5P2/PPPPP1PP/RNBQKBNR b KQkq - 0 1',
          evalBeforeCp: 20,
          evalAfterCp: -120,
          cpLoss: 140,
          classification: 'mistake',
          bestMoveUci: 'e2e4',
          bestMoveSan: 'e4',
          pv: ['e2e4', 'e7e5'],
          depth: 12,
          accuracy: 55,
        },
      ],
    });

    // 1. LLM failure falls back gracefully to grounded Stockfish explanation
    const failingFetch = vi.fn().mockResolvedValue({ ok: false, status: 503 });
    const fallbackOut = await explainMoveWithCoach({
      gameId: finishedGame._id,
      ply: 1,
      apiKey: 'fake_key',
      GameModel: models.Game,
      AnalysisModel: models.Analysis,
      fetchImpl: failingFetch,
    });
    expect(fallbackOut.source).toBe('engine-fallback');
    expect(fallbackOut.bestMove).toContain('e4');
    expect(fallbackOut.validatedPv).toEqual(['e4', 'e5']);

    // 2. Next call automatically upgrades stale engine-fallback via Groq endpoint & retries on 404 model
    const groqRetryFetch = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 404 })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          choices: [
            {
              message: {
                content:
                  '```json\n' +
                  JSON.stringify({
                    whyBad: 'f3 weakens the kingside diagonal.',
                    bestMove: 'e4 controls the center.',
                    missedThreat: 'Allows Qh4 ideas.',
                    takeaway: 'Develop central pawns first.',
                  }) +
                  '\n```',
              },
            },
          ],
        }),
      });

    const llmOut = await explainMoveWithCoach({
      gameId: finishedGame._id,
      ply: 1,
      provider: 'groq',
      apiKey: 'gsk_fake_key',
      model: 'deprecated-groq-model',
      GameModel: models.Game,
      AnalysisModel: models.Analysis,
      fetchImpl: groqRetryFetch,
    });
    expect(llmOut.source).toBe('llm');
    expect(llmOut.cached).toBe(false);
    expect(groqRetryFetch).toHaveBeenCalledTimes(2);
    expect(groqRetryFetch.mock.calls[0][0]).toBe(
      'https://api.groq.com/openai/v1/chat/completions'
    );

    // 3. Subsequent call returns cached LLM explanation without calling Groq again
    const cachedOut = await explainMoveWithCoach({
      gameId: finishedGame._id,
      ply: 1,
      provider: 'groq',
      apiKey: 'gsk_fake_key',
      GameModel: models.Game,
      AnalysisModel: models.Analysis,
      fetchImpl: groqRetryFetch,
    });
    expect(cachedOut.cached).toBe(true);
    expect(groqRetryFetch).toHaveBeenCalledTimes(2);
  });

  it('teaches chess openly via POST /api/v1/coach/teach with legal-move validation and fallback', async () => {
    const models = createInMemoryModels();
    const tutorFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        choices: [
          {
            message: {
              content: JSON.stringify({
                answer: 'Control the center early with e4 to open lines for your pieces.',
                keyTakeaway: 'Place pawns in the center and develop minor pieces.',
                nextStep: 'Play e4 on the board and castle kingside soon.',
                suggestedMoveSan: 'e4',
              }),
            },
          },
        ],
      }),
    });

    const { baseUrl } = await bootFullStack(models, {
      provider: 'groq',
      apiKey: 'gsk_tutor_key',
      fetchImpl: tutorFetch,
    });

    // Any unauthenticated visitor can ask the AI Chess Coach
    const okRes = await fetch(`${baseUrl}/coach/teach`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        question: 'How should I start as White?',
        skillLevel: 'beginner',
        topic: 'openings',
      }),
    });
    expect(okRes.status).toBe(200);
    const okJson = await okRes.json();
    expect(okJson.data.reply.source).toBe('llm');
    expect(okJson.data.reply.suggestedMove).toMatchObject({
      san: 'e4',
      from: 'e2',
      to: 'e4',
    });

    // Reject invalid FEN inputs with 400 VALIDATION_ERROR
    const badFenRes = await fetch(`${baseUrl}/coach/teach`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        question: 'Analyze this',
        fen: 'not-a-valid-fen',
      }),
    });
    expect(badFenRes.status).toBe(400);
  });

  it('enforces Challenge lifecycle: self-challenge block, concurrent acceptance lock, expiry, and cancel', async () => {
    const models = createInMemoryModels();
    const { baseUrl } = await bootFullStack(models);
    const { token: t1 } = await registerUser(baseUrl, 'ch1', 'ch1@t.com');
    const { token: t2 } = await registerUser(baseUrl, 'ch2', 'ch2@t.com');
    const { token: t3 } = await registerUser(baseUrl, 'ch3', 'ch3@t.com');

    const created = await (
      await fetch(`${baseUrl}/challenges`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t1}` },
        body: JSON.stringify({ timeControl: '3+2', color: 'white', rated: true }),
      })
    ).json();
    const code = created.data.challenge.code;
    expect(created.data.challenge.status).toBe('waiting');

    // Self-challenge blocked
    const selfAccept = await fetch(`${baseUrl}/challenges/${code}/accept`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${t1}` },
    });
    expect(selfAccept.status).toBe(400);

    // Concurrent acceptances from t2 and t3 -> exactly one succeeds (200), one fails (409)
    const [r2, r3] = await Promise.all([
      fetch(`${baseUrl}/challenges/${code}/accept`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${t2}` },
      }),
      fetch(`${baseUrl}/challenges/${code}/accept`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${t3}` },
      }),
    ]);
    expect([r2.status, r3.status].sort()).toEqual([200, 409]);

    // Expired challenge rejected with 410
    const expChal = await (
      await fetch(`${baseUrl}/challenges`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t1}` },
        body: JSON.stringify({ timeControl: '5+0', rated: false }),
      })
    ).json();
    await models.Challenge.updateOne(
      { token: expChal.data.challenge.code },
      { $set: { expiresAt: new Date(Date.now() - 10_000) } }
    );
    const expAccept = await fetch(
      `${baseUrl}/challenges/${expChal.data.challenge.code}/accept`,
      { method: 'POST', headers: { Authorization: `Bearer ${t2}` } }
    );
    expect(expAccept.status).toBe(410);

    // Cancel challenge
    const canChal = await (
      await fetch(`${baseUrl}/challenges`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t1}` },
        body: JSON.stringify({ timeControl: '5+0', rated: false }),
      })
    ).json();
    const canRes = await fetch(
      `${baseUrl}/challenges/${canChal.data.challenge.code}/cancel`,
      { method: 'POST', headers: { Authorization: `Bearer ${t1}` } }
    );
    expect(canRes.status).toBe(200);
    const inspected = await (
      await fetch(`${baseUrl}/challenges/${canChal.data.challenge.code}`)
    ).json();
    expect(inspected.data.challenge.status).toBe('cancelled');
  });

  it('supports guest read-only spectating, chat mute/disable, and admin moderation with audit logs', async () => {
    const models = createInMemoryModels();
    const { baseUrl, wsUrl } = await bootFullStack(models);
    const { token: tw, user: w } = await registerUser(baseUrl, 'spec_w', 'sw@t.com');
    const { token: tb, user: b } = await registerUser(baseUrl, 'spec_b', 'sb@t.com');
    const { token: tAdmin, user: adm } = await registerUser(baseUrl, 'admin_u', 'adm@t.com');
    await models.User.updateOne({ _id: adm.id }, { $set: { role: 'ADMIN' } });

    const game = await models.Game.create({
      white: w.id,
      black: b.id,
      status: 'ACTIVE',
      rated: true,
      timeControl: { baseMs: 180_000, incMs: 2_000, category: 'blitz' },
      joinedPlayers: { w: true, b: true },
    });
    const gameId = String(game._id);

    // Connect guest spectator (no JWT, mode: 'spectate') + both players
    const guestSpec = ioClient(wsUrl, {
      auth: { mode: 'spectate' },
      transports: ['websocket'],
      reconnection: false,
    });
    const wSock = ioClient(wsUrl, {
      auth: { token: tw },
      transports: ['websocket'],
      reconnection: false,
    });
    const bSock = ioClient(wsUrl, {
      auth: { token: tb },
      transports: ['websocket'],
      reconnection: false,
    });
    cleanups.push(async () => {
      guestSpec.disconnect();
      wSock.disconnect();
      bSock.disconnect();
    });
    await Promise.all([
      waitForEvent(guestSpec, 'connect'),
      waitForEvent(wSock, 'connect'),
      waitForEvent(bSock, 'connect'),
    ]);

    wSock.emit('game:join', { gameId });
    await waitForEvent(wSock, 'game:state');
    bSock.emit('game:join', { gameId });
    await waitForEvent(bSock, 'game:state');

    const specStateP = waitForEvent(guestSpec, 'game:state');
    guestSpec.emit('game:spectate', { gameId });
    const specState = await specStateP;
    expect(specState.viewerCount).toBe(1);

    // Guest spectator is blocked from moving or chatting
    const specMoveErrP = waitForEvent(guestSpec, 'game:error');
    guestSpec.emit('game:move', { gameId, uci: 'e2e4', moveNo: 1 });
    expect((await specMoveErrP).code).toBe('UNAUTHORIZED');

    // Player disables chat -> opponent sending message is rejected with FORBIDDEN
    const chatStatusP = waitForEvent(bSock, 'chat:status');
    wSock.emit('chat:toggle', { gameId, disabled: true });
    expect((await chatStatusP).disabled).toBe(true);

    const chatErrP = waitForEvent(bSock, 'game:error');
    bSock.emit('chat:message', { gameId, text: 'hello' });
    expect((await chatErrP).code).toBe('FORBIDDEN');

    // Check GET /games/live shows spectatorCount = 1
    const liveList = await (await fetch(`${baseUrl}/games/live`)).json();
    expect(liveList.data.games[0].spectatorCount).toBe(1);

    // White wins by resignation -> Admin flags, resolves report as 'resolved', voids game, checks audit logs
    const overP = waitForEvent(guestSpec, 'game:over');
    bSock.emit('game:resign', { gameId });
    const over = await overP;
    expect(over.winner).toBe('white');

    const liveAfterEnd = await (await fetch(`${baseUrl}/games/live`)).json();
    expect(liveAfterEnd.data.games).toHaveLength(0);

    await fetch(`${baseUrl}/reports`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tb}` },
      body: JSON.stringify({ gameId, reportedUserId: w.id, reason: 'Suspicious timing' }),
    });

    await fetch(`${baseUrl}/admin/users/${w.id}/flag`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tAdmin}` },
      body: JSON.stringify({ flagged: true }),
    });

    const reps = await (
      await fetch(`${baseUrl}/admin/reports?status=pending`, {
        headers: { Authorization: `Bearer ${tAdmin}` },
      })
    ).json();
    const resolveRes = await fetch(`${baseUrl}/admin/reports/${reps.data.reports[0].id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tAdmin}` },
      body: JSON.stringify({ status: 'resolved', resolutionNote: 'Verified' }),
    });
    expect(resolveRes.status).toBe(200);

    const voidRes = await fetch(`${baseUrl}/admin/games/${gameId}/void`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tAdmin}` },
      body: JSON.stringify({ reason: 'Cheating confirmed' }),
    });
    expect(voidRes.status).toBe(200);

    // Duplicate void rejected (409)
    const dupVoid = await fetch(`${baseUrl}/admin/games/${gameId}/void`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tAdmin}` },
      body: JSON.stringify({ reason: 'Dup' }),
    });
    expect(dupVoid.status).toBe(409);

    const logs = await (
      await fetch(`${baseUrl}/admin/audit-logs`, {
        headers: { Authorization: `Bearer ${tAdmin}` },
      })
    ).json();
    const actions = logs.data.logs.map((l) => l.action);
    expect(actions).toEqual(
      expect.arrayContaining(['USER_FLAG', 'REPORT_RESOLVED', 'GAME_VOID'])
    );
  });
});
