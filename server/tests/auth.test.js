import jwt from 'jsonwebtoken';
import { describe, expect, it } from 'vitest';
import { createSocketAuthMiddleware } from '../src/realtime/socketAuth.js';
import { createInMemoryModels } from './helpers/inMemoryStore.js';

const TEST_SECRET = 'test_jwt_secret_123';

function makeMockSocket({ auth = {}, headers = {} } = {}) {
  return {
    handshake: { auth, headers },
    data: {},
  };
}

describe('Socket.io JWT Authentication Middleware', () => {
  it('accepts a valid JWT in handshake.auth.token and attaches user identity', async () => {
    const { User } = createInMemoryModels();
    const user = await User.create({
      username: 'riya',
      email: 'riya@example.com',
      passwordHash: 'hashed',
      role: 'PLAYER',
      ratings: { bullet: 1250, blitz: 1300, rapid: 1200 },
    });

    const token = jwt.sign({ userId: user._id, role: 'PLAYER' }, TEST_SECRET, {
      expiresIn: '1h',
    });

    const middleware = createSocketAuthMiddleware({
      jwtSecret: TEST_SECRET,
      findUserById: (id) => User.findById(id).lean(),
    });

    const socket = makeMockSocket({ auth: { token } });
    let nextErr = null;
    await middleware(socket, (err) => {
      nextErr = err || null;
    });

    expect(nextErr).toBeNull();
    expect(socket.data.userId).toBe(String(user._id));
    expect(socket.data.username).toBe('riya');
    expect(socket.data.role).toBe('PLAYER');
    expect(socket.data.ratings.blitz).toBe(1300);
  });

  it('accepts a valid JWT via Authorization Bearer header or cookie', async () => {
    const { User } = createInMemoryModels();
    const user = await User.create({
      username: 'kabir',
      email: 'kabir@example.com',
      passwordHash: 'hashed',
    });
    const token = jwt.sign({ id: user._id }, TEST_SECRET, { expiresIn: '1h' });

    const middleware = createSocketAuthMiddleware({
      jwtSecret: TEST_SECRET,
      findUserById: (id) => User.findById(id).lean(),
    });

    const bearerSocket = makeMockSocket({
      headers: { authorization: `Bearer ${token}` },
    });
    let err1 = null;
    await middleware(bearerSocket, (err) => {
      err1 = err || null;
    });
    expect(err1).toBeNull();
    expect(bearerSocket.data.userId).toBe(String(user._id));

    const cookieSocket = makeMockSocket({
      headers: { cookie: `foo=bar; accessToken=${token}` },
    });
    let err2 = null;
    await middleware(cookieSocket, (err) => {
      err2 = err || null;
    });
    expect(err2).toBeNull();
    expect(cookieSocket.data.userId).toBe(String(user._id));
  });

  it('rejects missing or invalid JWT with UNAUTHORIZED', async () => {
    const { User } = createInMemoryModels();
    const middleware = createSocketAuthMiddleware({
      jwtSecret: TEST_SECRET,
      findUserById: (id) => User.findById(id).lean(),
    });

    const noTokenSocket = makeMockSocket();
    let err1;
    await middleware(noTokenSocket, (err) => {
      err1 = err;
    });
    expect(err1).toBeInstanceOf(Error);
    expect(err1.message).toBe('UNAUTHORIZED');

    const badTokenSocket = makeMockSocket({ auth: { token: 'invalid.jwt.token' } });
    let err2;
    await middleware(badTokenSocket, (err) => {
      err2 = err;
    });
    expect(err2).toBeInstanceOf(Error);
    expect(err2.message).toBe('UNAUTHORIZED');
  });

  it('rejects expired JWT with UNAUTHORIZED', async () => {
    const { User } = createInMemoryModels();
    const user = await User.create({
      username: 'expiredUser',
      email: 'exp@example.com',
      passwordHash: 'hashed',
    });

    const expiredToken = jwt.sign({ userId: user._id }, TEST_SECRET, {
      expiresIn: -10,
    });

    const middleware = createSocketAuthMiddleware({
      jwtSecret: TEST_SECRET,
      findUserById: (id) => User.findById(id).lean(),
    });

    const socket = makeMockSocket({ auth: { token: expiredToken } });
    let err;
    await middleware(socket, (e) => {
      err = e;
    });

    expect(err).toBeInstanceOf(Error);
    expect(err.message).toBe('UNAUTHORIZED');
  });

  it('rejects banned accounts with FORBIDDEN', async () => {
    const { User } = createInMemoryModels();
    const bannedUser = await User.create({
      username: 'cheater',
      email: 'cheater@example.com',
      passwordHash: 'hashed',
      isBanned: true,
    });

    const token = jwt.sign({ userId: bannedUser._id }, TEST_SECRET, {
      expiresIn: '1h',
    });

    const middleware = createSocketAuthMiddleware({
      jwtSecret: TEST_SECRET,
      findUserById: (id) => User.findById(id).lean(),
    });

    const socket = makeMockSocket({ auth: { token } });
    let err;
    await middleware(socket, (e) => {
      err = e;
    });

    expect(err).toBeInstanceOf(Error);
    expect(err.message).toBe('FORBIDDEN');
    expect(err.data?.code).toBe('FORBIDDEN');
  });
});
