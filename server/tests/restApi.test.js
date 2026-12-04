import http from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp, resolveCorsOrigin } from '../src/app.js';
import { resignGame } from '../src/services/game.service.js';
import { createInMemoryModels } from './helpers/inMemoryStore.js';

const TEST_SECRET = 'rest_api_test_secret';

describe('Member 2 REST API Routes (/api/v1)', () => {
  const servers = [];

  afterEach(async () => {
    while (servers.length > 0) {
      const s = servers.pop();
      s.closeAllConnections?.();
      await new Promise((resolve) => s.close(resolve));
    }
  });

  async function bootHttp(models) {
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
        getOnlineCount: () => 5,
      },
    });
    const server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    servers.push(server);
    const { port } = server.address();
    return `http://127.0.0.1:${port}/api/v1`;
  }

  it('handles register, login (token + httpOnly cookie), /auth/me, duplicate 409, and logout', async () => {
    const models = createInMemoryModels();
    const baseUrl = await bootHttp(models);

    // Register
    const regRes = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'riya_chess',
        email: 'riya@chess.test',
        password: 'password123',
      }),
    });
    expect(regRes.status).toBe(201);
    const regJson = await regRes.json();
    expect(regJson.success).toBe(true);
    expect(regJson.data.token).toBeTruthy();
    expect(regJson.data.user.username).toBe('riya_chess');
    const cookieHeader = regRes.headers.get('set-cookie');
    expect(cookieHeader).toContain('accessToken=');

    // Duplicate email -> 409
    const dupRes = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'other',
        email: 'riya@chess.test',
        password: 'password123',
      }),
    });
    expect(dupRes.status).toBe(409);

    // Login
    const loginRes = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'riya@chess.test',
        password: 'password123',
      }),
    });
    expect(loginRes.status).toBe(200);
    const loginJson = await loginRes.json();
    const token = loginJson.data.token;

    // /auth/me via Bearer
    const meBearer = await fetch(`${baseUrl}/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(meBearer.status).toBe(200);
    expect((await meBearer.json()).data.user.email).toBe('riya@chess.test');

    // /auth/me via Cookie
    const meCookie = await fetch(`${baseUrl}/auth/me`, {
      headers: { Cookie: cookieHeader.split(';')[0] },
    });
    expect(meCookie.status).toBe(200);

    // Logout
    const logoutRes = await fetch(`${baseUrl}/auth/logout`, { method: 'POST' });
    expect(logoutRes.status).toBe(200);
  });

  it('supports AI games, challenges, live games, PGN export, profiles, and leaderboard', async () => {
    const models = createInMemoryModels();
    const baseUrl = await bootHttp(models);

    const reg1 = await (
      await fetch(`${baseUrl}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'alice',
          email: 'alice@test.com',
          password: 'password123',
        }),
      })
    ).json();
    const token1 = reg1.data.token;

    const reg2 = await (
      await fetch(`${baseUrl}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'bob',
          email: 'bob@test.com',
          password: 'password123',
        }),
      })
    ).json();
    const token2 = reg2.data.token;

    // Create AI game as white with 'untimed' + rated: false (exact PlayAI.jsx payload), play human move ('by: player') + AI move ('by: ai'), then finish
    const aiCreate = await (
      await fetch(`${baseUrl}/games/ai`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token1}`,
        },
        body: JSON.stringify({
          difficulty: 4,
          color: 'white',
          timeControl: 'untimed',
          rated: false,
        }),
      })
    ).json();
    expect(aiCreate.success).toBe(true);
    expect(aiCreate.data.playerColor).toBe('white');
    const aiGameId = aiCreate.data.gameId;

    const humanMove = await (
      await fetch(`${baseUrl}/games/ai/${aiGameId}/moves`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token1}`,
        },
        body: JSON.stringify({ uci: 'e2e4', san: 'e4', moveNo: 1, by: 'player' }),
      })
    ).json();
    expect(humanMove.data.move.san).toBe('e4');

    const aiMove = await (
      await fetch(`${baseUrl}/games/ai/${aiGameId}/moves`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token1}`,
        },
        body: JSON.stringify({ uci: 'e7e5', san: 'e5', moveNo: 2, by: 'ai' }),
      })
    ).json();
    expect(aiMove.data.move.san).toBe('e5');

    const aiFinish = await (
      await fetch(`${baseUrl}/games/ai/${aiGameId}/finish`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token1}`,
        },
        body: JSON.stringify({ winner: 'black', reason: 'Resignation' }),
      })
    ).json();
    expect(aiFinish.data.result).toBe('0-1');
    expect(aiFinish.data.endReason).toBe('RESIGN');

    // PGN export
    const pgnRes = await fetch(`${baseUrl}/games/${aiGameId}/pgn`);
    expect(pgnRes.status).toBe(200);
    const pgnText = await pgnRes.text();
    expect(pgnText).toContain('1. e4 e5');

    // Friend challenge + accept
    const chalRes = await (
      await fetch(`${baseUrl}/challenges`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token1}`,
        },
        body: JSON.stringify({ timeControl: '3+2', color: 'white', rated: true }),
      })
    ).json();
    expect(chalRes.data.challenge.code).toBeTruthy();

    const acceptRes = await fetch(
      `${baseUrl}/challenges/${chalRes.data.challenge.code}/accept`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${token2}` },
      }
    );
    expect(acceptRes.status).toBe(200);

    // Profile & Leaderboard
    const profRes = await (await fetch(`${baseUrl}/users/alice`)).json();
    expect(profRes.data.user.aiStats.losses).toBe(1);

    const profGamesRes = await (await fetch(`${baseUrl}/users/alice/games`)).json();
    expect(profGamesRes.data.games[0].userOutcome).toBe('loss');
    expect(profGamesRes.data.games[0].isAi).toBe(true);

    const lbRes = await (await fetch(`${baseUrl}/leaderboard?category=blitz`)).json();
    expect(lbRes.data.players).toHaveLength(2);
    expect(lbRes.data.players[0].gamesPlayed).toBe(0);
    expect(lbRes.data.players[0].categoryStats).toEqual({
      wins: 0,
      losses: 0,
      draws: 0,
      total: 0,
      winRate: 0,
    });
  });

  it('enforces admin role, supports reports, ban, and voiding a game with rating reversion', async () => {
    const models = createInMemoryModels();
    const baseUrl = await bootHttp(models);

    const p1 = await (
      await fetch(`${baseUrl}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'whitep',
          email: 'wp@test.com',
          password: 'password123',
        }),
      })
    ).json();
    const p2 = await (
      await fetch(`${baseUrl}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'blackp',
          email: 'bp@test.com',
          password: 'password123',
        }),
      })
    ).json();
    const adm = await (
      await fetch(`${baseUrl}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'adminuser',
          email: 'admin@test.com',
          password: 'password123',
        }),
      })
    ).json();
    await models.User.updateOne({ _id: adm.data.user.id }, { $set: { role: 'ADMIN' } });

    // Non-admin blocked from /admin/stats -> 403
    const forbiddenAdmin = await fetch(`${baseUrl}/admin/stats`, {
      headers: { Authorization: `Bearer ${p1.data.token}` },
    });
    expect(forbiddenAdmin.status).toBe(403);

    // Create & finish a rated game (whitep wins +16, blackp -16)
    const game = await models.Game.create({
      white: p1.data.user.id,
      black: p2.data.user.id,
      status: 'ACTIVE',
      rated: true,
      timeControl: { baseMs: 180_000, incMs: 2_000, category: 'blitz' },
    });
    await resignGame(game._id, p2.data.user.id, {
      GameModel: models.Game,
      UserModel: models.User,
      RatingHistoryModel: models.RatingHistory,
    });

    const beforeVoidW = await models.User.findById(p1.data.user.id).lean();
    expect(beforeVoidW.ratings.blitz).toBe(1216);

    // Submit report
    const repRes = await fetch(`${baseUrl}/reports`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${p2.data.token}`,
      },
      body: JSON.stringify({
        gameId: String(game._id),
        reportedUserId: p1.data.user.id,
        reason: 'Suspicious play',
      }),
    });
    expect(repRes.status).toBe(201);

    // Admin checks stats, voids game (reverts ratings back to 1200!), and bans whitep
    const statsRes = await (
      await fetch(`${baseUrl}/admin/stats`, {
        headers: { Authorization: `Bearer ${adm.data.token}` },
      })
    ).json();
    expect(statsRes.data.stats.onlineUsers).toBe(5);
    expect(statsRes.data.stats.pendingReports).toBe(1);

    const voidRes = await (
      await fetch(`${baseUrl}/admin/games/${game._id}/void`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adm.data.token}`,
        },
        body: JSON.stringify({ reason: 'Confirmed engine use' }),
      })
    ).json();
    expect(voidRes.data.status).toBe('VOIDED');

    const afterVoidW = await models.User.findById(p1.data.user.id).lean();
    const afterVoidB = await models.User.findById(p2.data.user.id).lean();
    expect(afterVoidW.ratings.blitz).toBe(1200);
    expect(afterVoidB.ratings.blitz).toBe(1200);

    const banRes = await fetch(`${baseUrl}/admin/users/${p1.data.user.id}/ban`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adm.data.token}`,
      },
      body: JSON.stringify({ banned: true }),
    });
    expect(banRes.status).toBe(200);

    // Banned user cannot log in -> 403
    const bannedLogin = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'wp@test.com', password: 'password123' }),
    });
    expect(bannedLogin.status).toBe(403);
  });

  it('normalizes multi-origin CORS strings and enables trust proxy for reverse-proxy rate limiting', async () => {
    expect(resolveCorsOrigin('https://chess.vercel.app/')).toBe('https://chess.vercel.app');
    expect(resolveCorsOrigin('https://a.vercel.app/, https://b.netlify.app///')).toEqual([
      'https://a.vercel.app',
      'https://b.netlify.app',
    ]);
    expect(resolveCorsOrigin('*')).toBe('*');

    const models = createInMemoryModels();
    const app = createApp({
      clientUrl: 'https://a.vercel.app/, https://b.netlify.app/',
      apiOptions: {
        jwtSecret: TEST_SECRET,
        enableRateLimit: true,
        UserModel: models.User,
        GameModel: models.Game,
        ChatModel: models.Chat,
        RatingHistoryModel: models.RatingHistory,
        ChallengeModel: models.Challenge,
        ReportModel: models.Report,
      },
    });

    expect(app.get('trust proxy')).toBe(1);

    const server = http.createServer(app);
    servers.push(server);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = server.address().port;

    const res = await fetch(`http://127.0.0.1:${port}/api/v1/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://b.netlify.app',
        'X-Forwarded-For': '203.0.113.10',
      },
      body: JSON.stringify({ email: 'missing@test.com', password: 'password123' }),
    });

    expect(res.status).toBe(401);
    expect(res.headers.get('access-control-allow-origin')).toBe('https://b.netlify.app');
    expect(res.headers.get('access-control-allow-credentials')).toBe('true');
  });
});
