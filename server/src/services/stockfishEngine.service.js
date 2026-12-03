import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

export function parseUciInfoLine(line) {
  if (typeof line !== 'string' || !line.startsWith('info ')) return null;
  if (!line.includes(' score ')) return null;
  const depth = Number(line.match(/\bdepth (\d+)/)?.[1] || 0);
  const cpMatch = line.match(/\bscore cp (-?\d+)/);
  const mateMatch = line.match(/\bscore mate (-?\d+)/);
  const pvMatch = line.match(/\bpv (.+)$/);
  return {
    depth,
    cp: cpMatch ? Number(cpMatch[1]) : null,
    mate: mateMatch ? Number(mateMatch[1]) : null,
    pv: pvMatch ? pvMatch[1].trim().split(/\s+/) : [],
  };
}

/**
 * Spawn a single-threaded Stockfish 19 Lite WASM engine in an isolated child Node process.
 * Completely non-blocking to the Express/Socket.io event loop.
 */
export function createServerStockfishSession() {
  const enginePath = require('stockfish').findEngine('lite-single');
  const child = spawn(process.execPath, [enginePath], {
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  let engineVersion = 'Stockfish 19 Lite WASM';
  let lineBuffer = '';
  let listeners = new Set();
  let closed = false;

  const emitLine = (line) => {
    const trimmed = String(line || '').trim();
    if (!trimmed) return;
    if (trimmed.startsWith('id name ')) {
      engineVersion = trimmed.slice(8).trim() || engineVersion;
    }
    for (const fn of listeners) {
      fn(trimmed);
    }
  };

  child.stdout.on('data', (chunk) => {
    lineBuffer += chunk.toString('utf8');
    const parts = lineBuffer.split(/\r?\n/);
    lineBuffer = parts.pop() || '';
    for (const line of parts) emitLine(line);
  });

  const send = (cmd) => {
    if (!closed && child.stdin.writable) {
      child.stdin.write(`${cmd}\n`);
    }
  };

  const waitFor = (predicate, timeoutMs = 15000) =>
    new Promise((resolve, reject) => {
      const lines = [];
      let done = false;

      const onError = (err) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        listeners.delete(onLine);
        reject(err);
      };

      const onExit = (code) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        listeners.delete(onLine);
        reject(new Error(`Stockfish process exited unexpectedly (${code}).`));
      };

      const onLine = (line) => {
        lines.push(line);
        if (predicate(line)) {
          done = true;
          clearTimeout(timer);
          listeners.delete(onLine);
          child.off('error', onError);
          child.off('exit', onExit);
          resolve(lines);
        }
      };

      const timer = setTimeout(() => {
        if (done) return;
        done = true;
        listeners.delete(onLine);
        child.off('error', onError);
        child.off('exit', onExit);
        reject(new Error('Stockfish search timed out.'));
      }, timeoutMs);

      listeners.add(onLine);
      child.once('error', onError);
      child.once('exit', onExit);
    });

  let ready = false;
  async function init() {
    if (ready) return;
    const waitUci = waitFor((l) => l === 'uciok', 15000);
    send('uci');
    await waitUci;
    const waitReady = waitFor((l) => l === 'readyok', 10000);
    send('setoption name Skill Level value 20');
    send('isready');
    await waitReady;
    ready = true;
  }

  async function evaluatePosition({ fen, depth = 10, movetimeMs = 1500 }) {
    await init();
    const infos = [];
    const onInfo = (line) => {
      const parsed = parseUciInfoLine(line);
      if (parsed) infos.push(parsed);
    };
    listeners.add(onInfo);

    try {
      const waitBest = waitFor((l) => l.startsWith('bestmove '), 20000);
      send(`position fen ${fen}`);
      send(`go depth ${depth} movetime ${movetimeMs}`);
      const lines = await waitBest;
      const bestLine = lines.find((l) => l.startsWith('bestmove ')) || '';
      const rawBest = bestLine.split(/\s+/)[1];
      const bestUci = rawBest && rawBest !== '(none)' ? rawBest : null;
      const latest = infos[infos.length - 1] || {
        depth,
        cp: 0,
        mate: null,
        pv: bestUci ? [bestUci] : [],
      };

      return {
        engineVersion,
        depth: latest.depth || depth,
        cp: latest.cp,
        mate: latest.mate,
        pv: latest.pv?.length ? latest.pv : bestUci ? [bestUci] : [],
        bestUci: bestUci || latest.pv?.[0] || null,
      };
    } finally {
      listeners.delete(onInfo);
    }
  }

  function close() {
    if (closed) return;
    closed = true;
    try {
      send('quit');
    } catch {
      // Ignore
    }
    try {
      child.kill();
    } catch {
      // Ignore
    }
  }

  return {
    init,
    evaluatePosition,
    close,
    getEngineVersion: () => engineVersion,
  };
}
