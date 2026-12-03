/**
 * Stockfish Web Worker Adapter (Member 4 Integration Contract)
 *
 * Connects to Member 4's Stockfish Web Worker module without duplicating
 * any chess engine logic in React. Supports both:
 *   1. Custom worker registry on `window.__STOCKFISH_WORKER_FACTORY__`
 *   2. Static/bundled Web Worker script at `VITE_STOCKFISH_WORKER_PATH`
 *      (default: `/workers/stockfish.worker.js`)
 *
 * Expected Worker Message Protocol (Member 4):
 *   Outbound:
 *     { type: 'init' }
 *     { type: 'bestmove', payload: { fen, skillLevel, depth, movetimeMs } }
 *     // Also supports raw UCI strings if Member 4 exposes a thin UCI worker:
 *     "uci" / "setoption name Skill Level value X" / "position fen <fen>" / "go depth Y"
 *
 *   Inbound:
 *     { type: 'ready' } | "readyok" | "uciok"
 *     { type: 'bestmove', payload: { uci, san?, evaluation?, depth? } }
 *       OR "bestmove e2e4"
 *     { type: 'error', error: { code, message } }
 */

const WORKER_PATH =
  import.meta.env.VITE_STOCKFISH_WORKER_PATH || '/workers/stockfish.worker.js';

export const AI_DIFFICULTY_LEVELS = [
  { level: 1, label: 'Beginner', elo: '~600', skillLevel: 1, depth: 2, movetimeMs: 250 },
  { level: 2, label: 'Novice', elo: '~850', skillLevel: 3, depth: 4, movetimeMs: 350 },
  { level: 3, label: 'Casual', elo: '~1100', skillLevel: 6, depth: 6, movetimeMs: 450 },
  { level: 4, label: 'Club', elo: '~1350', skillLevel: 9, depth: 8, movetimeMs: 600 },
  { level: 5, label: 'Intermediate', elo: '~1600', skillLevel: 12, depth: 10, movetimeMs: 750 },
  { level: 6, label: 'Advanced', elo: '~1850', skillLevel: 15, depth: 12, movetimeMs: 900 },
  { level: 7, label: 'Master', elo: '~2150', skillLevel: 18, depth: 14, movetimeMs: 1100 },
  { level: 8, label: 'Grandmaster', elo: '~2500+', skillLevel: 20, depth: 16, movetimeMs: 1400 },
];

class StockfishWorkerAdapter {
  constructor() {
    this.worker = null;
    this.ready = false;
    this.protocolMode = 'json'; // 'json' | 'uci'
    this.pendingResolve = null;
    this.pendingReject = null;
    this.initPromise = null;
  }

  async init() {
    if (this.worker && this.ready) return true;
    if (this.initPromise) return this.initPromise;

    this.initPromise = new Promise((resolve, reject) => {
      try {
        if (typeof window !== 'undefined' && typeof window.__STOCKFISH_WORKER_FACTORY__ === 'function') {
          this.worker = window.__STOCKFISH_WORKER_FACTORY__();
        } else if (typeof Worker !== 'undefined') {
          this.worker = new Worker(WORKER_PATH, { type: 'module' });
        } else {
          reject(new Error('Web Workers are not supported in this browser.'));
          return;
        }
      } catch (err) {
        this.initPromise = null;
        reject(new Error(`Unable to start Stockfish worker: ${err.message}`));
        return;
      }

      const timeout = setTimeout(() => {
        if (!this.ready) {
          this.terminate();
          reject(
            new Error(
              `Stockfish worker did not respond at ${WORKER_PATH}. Ensure Member 4's worker module is available.`
            )
          );
        }
      }, 6000);

      this.worker.onmessage = (event) => {
        const data = event.data;

        // Handle string-based UCI messages
        if (typeof data === 'string') {
          if (data.includes('uciok') || data.includes('readyok')) {
            this.protocolMode = 'uci';
            this.ready = true;
            clearTimeout(timeout);
            resolve(true);
            return;
          }
          if (data.startsWith('bestmove ')) {
            const parts = data.trim().split(/\s+/);
            const uci = parts[1];
            if (this.pendingResolve) {
              const res = this.pendingResolve;
              this.pendingResolve = null;
              this.pendingReject = null;
              res({ uci: uci && uci !== '(none)' ? uci : null });
            }
            return;
          }
          return;
        }

        // Handle structured JSON messages from Member 4's worker
        if (data && typeof data === 'object') {
          if (data.type === 'ready') {
            this.protocolMode = 'json';
            this.ready = true;
            clearTimeout(timeout);
            resolve(true);
            return;
          }

          if (data.type === 'bestmove') {
            if (this.pendingResolve) {
              const res = this.pendingResolve;
              this.pendingResolve = null;
              this.pendingReject = null;
              res(data.payload || { uci: data.uci });
            }
            return;
          }

          if (data.type === 'error') {
            clearTimeout(timeout);
            const errMsg = data.error?.message || data.message || 'Stockfish worker error';
            if (this.pendingReject) {
              const rej = this.pendingReject;
              this.pendingResolve = null;
              this.pendingReject = null;
              rej(new Error(errMsg));
            } else {
              reject(new Error(errMsg));
            }
          }
        }
      };

      this.worker.onerror = () => {
        clearTimeout(timeout);
        this.terminate();
        const err = new Error(
          `Stockfish worker script could not be loaded (${WORKER_PATH}). Member 4's worker build is required for local AI moves.`
        );
        if (this.pendingReject) {
          const rej = this.pendingReject;
          this.pendingResolve = null;
          this.pendingReject = null;
          rej(err);
        }
        reject(err);
      };

      // Probe both structured init and UCI init
      try {
        this.worker.postMessage({ type: 'init' });
      } catch {
        // Fallback ignored
      }
    });

    try {
      return await this.initPromise;
    } catch (err) {
      this.initPromise = null;
      throw err;
    }
  }

  async getBestMove({ fen, skillLevel = 10, depth = 10, movetimeMs = 800 }) {
    await this.init();

    return new Promise((resolve, reject) => {
      if (!this.worker) {
        reject(new Error('Stockfish worker is not initialized.'));
        return;
      }

      if (this.pendingReject) {
        this.pendingReject(new Error('Superseded by a newer engine request.'));
      }

      this.pendingResolve = resolve;
      this.pendingReject = reject;

      if (this.protocolMode === 'uci') {
        this.worker.postMessage(`setoption name Skill Level value ${skillLevel}`);
        this.worker.postMessage(`position fen ${fen}`);
        this.worker.postMessage(`go depth ${depth} movetime ${movetimeMs}`);
      } else {
        this.worker.postMessage({
          type: 'bestmove',
          payload: { fen, skillLevel, depth, movetimeMs },
        });
      }
    });
  }

  terminate() {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    this.ready = false;
    this.initPromise = null;
    this.pendingResolve = null;
    this.pendingReject = null;
  }
}

export const stockfishAdapter = new StockfishWorkerAdapter();
