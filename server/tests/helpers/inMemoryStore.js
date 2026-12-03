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
    if (key === '$or' && Array.isArray(cond)) {
      if (!cond.some((sub) => matchesFilter(doc, sub))) return false;
      continue;
    }

    const val = getByPath(doc, key);
    if (
      cond !== null &&
      typeof cond === 'object' &&
      !(cond instanceof Date) &&
      !Array.isArray(cond) &&
      !mongoose.isValidObjectId(cond)
    ) {
      if ('$exists' in cond) {
        const exists = val !== undefined;
        if (Boolean(cond.$exists) !== exists) return false;
      }
      if ('$in' in cond) {
        const strVal = val !== undefined && val !== null ? String(val) : val;
        const matched = cond.$in.some(
          (item) =>
            item === val ||
            (item !== null && item !== undefined && String(item) === strVal)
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
      if ('$gte' in cond) {
        if (val === null || val === undefined) return false;
        const lhs = val instanceof Date ? val.getTime() : Number(val);
        const rhs = cond.$gte instanceof Date ? cond.$gte.getTime() : Number(cond.$gte);
        if (!(lhs >= rhs)) return false;
      }
      if ('$gt' in cond) {
        if (val === null || val === undefined) return false;
        const lhs = val instanceof Date ? val.getTime() : Number(val);
        const rhs = cond.$gt instanceof Date ? cond.$gt.getTime() : Number(cond.$gt);
        if (!(lhs > rhs)) return false;
      }
      if ('$regex' in cond) {
        const re = new RegExp(cond.$regex, cond.$options || '');
        if (!re.test(String(val || ''))) return false;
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

function wrapQuery(initialValue, isList = false) {
  let sortSpec = null;
  let skipCount = 0;
  let limitCount = null;

  const exec = async () => {
    let data = await initialValue;
    if (isList && Array.isArray(data)) {
      if (sortSpec) {
        const entries = Object.entries(sortSpec);
        data = [...data].sort((a, b) => {
          for (const [k, dir] of entries) {
            const va = getByPath(a, k);
            const vb = getByPath(b, k);
            const na = va instanceof Date ? va.getTime() : va;
            const nb = vb instanceof Date ? vb.getTime() : vb;
            if (na < nb) return dir >= 0 ? -1 : 1;
            if (na > nb) return dir >= 0 ? 1 : -1;
          }
          return 0;
        });
      }
      if (skipCount > 0) data = data.slice(skipCount);
      if (limitCount !== null) data = data.slice(0, limitCount);
    }
    return data;
  };

  const query = {
    select() {
      return query;
    },
    sort(spec) {
      sortSpec = spec;
      return query;
    },
    skip(n) {
      skipCount = n;
      return query;
    },
    limit(n) {
      limitCount = n;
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
    const now = new Date();
    const doc = this.defaultsFn({
      createdAt: now,
      updatedAt: now,
      ...clone(input),
      _id: id,
    });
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
    return wrapQuery(matched, true);
  }

  countDocuments(filter = {}) {
    let count = 0;
    for (const doc of this.docs.values()) {
      if (matchesFilter(doc, filter)) count += 1;
    }
    return Promise.resolve(count);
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
        return wrapQuery(null);
      }
    }

    const before = clone(target);
    applyUpdate(target, update);
    target.updatedAt = new Date();
    return wrapQuery(clone(options.new ? target : before));
  }

  updateOne(filter, update) {
    for (const doc of this.docs.values()) {
      if (matchesFilter(doc, filter)) {
        applyUpdate(doc, update);
        doc.updatedAt = new Date();
        return Promise.resolve({ matchedCount: 1, modifiedCount: 1 });
      }
    }
    return Promise.resolve({ matchedCount: 0, modifiedCount: 0 });
  }

  deleteMany(filter = {}) {
    let deletedCount = 0;
    for (const [id, doc] of Array.from(this.docs.entries())) {
      if (matchesFilter(doc, filter)) {
        this.docs.delete(id);
        deletedCount += 1;
      }
    }
    return Promise.resolve({ deletedCount });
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

  const Challenge = new InMemoryCollection((c) => ({
    acceptedBy: null,
    ...c,
  }));

  const Report = new InMemoryCollection((r) => ({
    status: 'pending',
    resolutionNote: '',
    reviewedBy: null,
    ...r,
  }));

  const Analysis = new InMemoryCollection((a) => ({
    status: 'PENDING',
    progress: 0,
    depth: 12,
    evals: [],
    moves: [],
    classifications: [],
    accuracy: { w: 0, b: 0 },
    coachExplanations: [],
    createdAt: new Date(),
    ...a,
  }));

  const AuditLog = new InMemoryCollection((l) => ({
    createdAt: new Date(),
    ...l,
  }));

  return { User, Game, Chat, RatingHistory, Challenge, Report, Analysis, AuditLog };
}
