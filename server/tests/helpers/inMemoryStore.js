import mongoose from 'mongoose';
import { STARTING_FEN } from '../../src/models/Game.js';

function getByPath(obj, path) {
  const parts = String(path).split('.');
  let cur = obj;
  for (const part of parts) {
    if (cur === null || cur === undefined) return undefined;
    cur = cur[part];
  }
  return cur;
}

function setByPath(obj, path, value) {
  const parts = String(path).split('.');
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    const part = parts[i];
    if (cur[part] === null || cur[part] === undefined || typeof cur[part] !== 'object') {
      cur[part] = {};
    }
    cur = cur[part];
  }
  cur[parts[parts.length - 1]] = value;
}

function clone(val) {
  return structuredClone(val);
}

function matchesFilter(doc, filter = {}) {
  for (const [key, cond] of Object.entries(filter)) {
    const val = getByPath(doc, key);
    if (cond !== null && typeof cond === 'object' && !(cond instanceof Date) && !Array.isArray(cond) && !mongoose.isValidObjectId(cond)) {
      if ('$exists' in cond) {
        const exists = val !== undefined;
        if (Boolean(cond.$exists) !== exists) return false;
      }
      if ('$in' in cond) {
        const strVal = val !== undefined && val !== null ? String(val) : val;
        const matched = cond.$in.some((item) =>
          item === val || (item !== null && item !== undefined && String(item) === strVal)
        );
        if (!matched) return false;
      }
      if ('$ne' in cond) {
        if (cond.$ne === null) {
          if (val === null || val === undefined) return false;
        } else if (val === cond.$ne || String(val) === String(cond.$ne)) {
          return false;
        }
      }
      if ('$lte' in cond) {
        if (val === null || val === undefined) return false;
        const lhs = val instanceof Date ? val.getTime() : Number(val);
        const rhs = cond.$lte instanceof Date ? cond.$lte.getTime() : Number(cond.$lte);
        if (!(lhs <= rhs)) return false;
      }
    } else {
      if (cond === null) {
        if (val !== null && val !== undefined) return false;
      } else if (String(val) !== String(cond)) {
        return false;
      }
    }
  }
  return true;
}

function applyUpdate(doc, update) {
  if (update.$set) {
    for (const [path, value] of Object.entries(update.$set)) {
      setByPath(doc, path, clone(value));
    }
  }
  if (update.$push) {
    for (const [path, value] of Object.entries(update.$push)) {
      const arr = getByPath(doc, path);
      if (Array.isArray(arr)) {
        arr.push(clone(value));
      } else {
        setByPath(doc, path, [clone(value)]);
      }
    }
  }
  if (update.$inc) {
    for (const [path, delta] of Object.entries(update.$inc)) {
      const current = Number(getByPath(doc, path) || 0);
      setByPath(doc, path, current + Number(delta));
    }
  }
}

function wrapQuery(resultOrPromise) {
  const exec = async () => resultOrPromise;
  const query = {
    select() {
      return query;
    },
    lean() {
      return exec();
    },
    then(onFulfilled, onRejected) {
      return exec().then(onFulfilled, onRejected);
    },
    catch(onRejected) {
      return exec().catch(onRejected);
    },
  };
  return query;
}

class InMemoryCollection {
  constructor(defaultsFn = (doc) => doc) {
    this.docs = new Map();
    this.defaultsFn = defaultsFn;
  }

  create(input) {
    if (Array.isArray(input)) {
      return Promise.all(input.map((item) => this.create(item)));
    }
    const id = input._id ? String(input._id) : new mongoose.Types.ObjectId().toString();
    const doc = this.defaultsFn({ ...clone(input), _id: id });
    this.docs.set(id, doc);
    return Promise.resolve(clone(doc));
  }

  findById(id) {
    const doc = this.docs.get(String(id));
    return wrapQuery(doc ? clone(doc) : null);
  }

  findOne(filter = {}) {
    for (const doc of this.docs.values()) {
      if (matchesFilter(doc, filter)) {
        return wrapQuery(clone(doc));
      }
    }
    return wrapQuery(null);
  }

  find(filter = {}) {
    const matched = [];
    for (const doc of this.docs.values()) {
      if (matchesFilter(doc, filter)) {
        matched.push(clone(doc));
      }
    }
    return wrapQuery(matched);
  }

  findByIdAndUpdate(id, update, options = {}) {
    return this.findOneAndUpdate({ _id: String(id) }, update, options);
  }

  findOneAndUpdate(filter, update, options = {}) {
    let target = null;
    for (const doc of this.docs.values()) {
      if (matchesFilter(doc, filter)) {
        target = doc;
        break;
      }
    }

    if (!target) {
      if (options.upsert) {
        const seed = {};
        for (const [k, v] of Object.entries(filter)) {
          if (typeof v !== 'object' || v === null || mongoose.isValidObjectId(v)) {
            setByPath(seed, k, v);
          }
        }
        const id = seed._id ? String(seed._id) : new mongoose.Types.ObjectId().toString();
        target = this.defaultsFn({ ...seed, _id: id });
        this.docs.set(id, target);
      } else {
        return Promise.resolve(null);
      }
    }

    const before = clone(target);
    applyUpdate(target, update);
    return Promise.resolve(clone(options.new ? target : before));
  }

  updateOne(filter, update) {
    for (const doc of this.docs.values()) {
      if (matchesFilter(doc, filter)) {
        applyUpdate(doc, update);
        return Promise.resolve({ matchedCount: 1, modifiedCount: 1 });
      }
    }
    return Promise.resolve({ matchedCount: 0, modifiedCount: 0 });
  }
}

export function createInMemoryModels() {
  const User = new InMemoryCollection((u) => ({
    role: 'PLAYER',
    ratings: { bullet: 1200, blitz: 1200, rapid: 1200 },
    stats: {
      bullet: { wins: 0, losses: 0, draws: 0 },
      blitz: { wins: 0, losses: 0, draws: 0 },
      rapid: { wins: 0, losses: 0, draws: 0 },
      vsAI: { wins: 0, losses: 0, draws: 0 },
    },
    isBanned: false,
    flagged: false,
    ...u,
  }));

  const Game = new InMemoryCollection((g) => ({
    rated: true,
    mode: 'MATCHMAKING',
    status: 'WAITING',
    moves: [],
    initialFen: STARTING_FEN,
    fen: STARTING_FEN,
    turn: 'w',
    result: null,
    endReason: null,
    ratingBefore: { w: null, b: null },
    ratingDelta: { w: null, b: null },
    joinedPlayers: { w: false, b: false },
    drawOffer: { by: null, at: null },
    disconnectedAt: { w: null, b: null },
    abortDeadlineAt: null,
    startedAt: null,
    endedAt: null,
    ...g,
    clocks: {
      wMs: g.clocks?.wMs ?? g.timeControl?.baseMs ?? 180000,
      bMs: g.clocks?.bMs ?? g.timeControl?.baseMs ?? 180000,
      lastMoveAt: g.clocks?.lastMoveAt ?? null,
    },
  }));

  const Chat = new InMemoryCollection((c) => ({
    disabled: false,
    mutedUserIds: [],
    messages: [],
    ...c,
  }));

  const RatingHistory = new InMemoryCollection((r) => ({
    at: new Date(),
    ...r,
  }));

  return { User, Game, Chat, RatingHistory };
}
