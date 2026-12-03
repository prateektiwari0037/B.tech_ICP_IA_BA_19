import { parseBestMove, parseUciInfo } from './uci';

export function createAnalysisRunner(workerUrl = '/workers/stockfish.worker.js') {
  let worker;
  let readyPromise;
  let requestId = 0;
  const pending = new Map();

  function ensureWorker() {
    if (worker) return readyPromise;
    worker = new Worker(workerUrl);
    readyPromise = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Stockfish initialization timed out.')), 15000);
      worker.onmessage = ({ data }) => {
        if (data.type === 'ready') { clearTimeout(timer); resolve(); return; }
        if (data.type === 'error') {
          const error = new Error(data.error?.message || 'Stockfish error');
          for (const task of pending.values()) task.reject(error);
          pending.clear();
          return;
        }
        if (data.type === 'info') {
          const info = parseUciInfo(data.line);
          if (info) for (const task of pending.values()) task.onInfo?.(info);
        }
        if (data.type === 'bestmove') {
          const task = pending.get(data.requestId) || pending.values().next().value;
          if (task) { pending.delete(task.id); task.resolve({ ...data.payload, uci: data.payload?.uci || parseBestMove(data.line) }); }
        }
      };
      worker.onerror = () => reject(new Error('Could not load Stockfish worker assets.'));
      worker.postMessage({ type: 'init' });
    });
    return readyPromise;
  }

  return {
    async search({ fen, skillLevel = 10, depth = 12, movetimeMs, onInfo }) {
      await ensureWorker();
      const id = ++requestId;
      return new Promise((resolve, reject) => {
        pending.set(id, { id, resolve, reject, onInfo });
        worker.postMessage({ type: 'bestmove', payload: { fen, skillLevel, depth, movetimeMs, requestId: id } });
      });
    },
    stop() { worker?.postMessage({ type: 'stop' }); },
    terminate() { worker?.terminate(); worker = null; readyPromise = null; for (const p of pending.values()) p.reject(new Error('Engine terminated')); pending.clear(); },
  };
}
