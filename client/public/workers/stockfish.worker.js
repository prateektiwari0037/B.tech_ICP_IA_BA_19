/*
 * Stockfish UCI Web Worker bridge for Online Chess Arena.
 * Runs Stockfish 19 Lite single-threaded WASM inside a dedicated Worker thread
 * so neither Play vs AI nor full-game Review ever blocks the React UI thread.
 */
let engineWorker = null;
let ready = false;
let outputBuffer = [];
let activeSearch = false;
let activeRequestId = null;

function send(type, payload = {}) {
  self.postMessage({ type, ...payload });
}

function onEngineLine(line) {
  const text = String(line || '').trim();
  if (!text) return;
  outputBuffer.push(text);

  if (text === 'uciok') {
    engineWorker?.postMessage('isready');
    return;
  }
  if (text === 'readyok') {
    ready = true;
    send('ready');
    return;
  }
  if (text.startsWith('info ')) {
    send('info', { line: text });
    return;
  }
  if (text.startsWith('bestmove ')) {
    activeSearch = false;
    const tokens = text.split(/\s+/);
    send('bestmove', {
      requestId: activeRequestId,
      payload: {
        uci: tokens[1] === '(none)' ? null : tokens[1],
        ponder: tokens[3] || null,
        output: outputBuffer.slice(-80),
      },
    });
    activeRequestId = null;
    outputBuffer = [];
  }
}

function boot() {
  if (engineWorker) return;
  try {
    engineWorker = new Worker('/stockfish/stockfish-19-lite-single.js');
    engineWorker.onmessage = (ev) => onEngineLine(ev.data);
    engineWorker.onerror = (err) => {
      send('error', {
        error: {
          code: 'ENGINE_INIT_FAILED',
          message: err?.message || 'Stockfish WASM worker failed to load.',
        },
      });
    };
    engineWorker.postMessage('uci');
  } catch (error) {
    send('error', {
      error: {
        code: 'ENGINE_INIT_FAILED',
        message: error?.message || 'Unable to boot Stockfish worker.',
      },
    });
  }
}

self.onmessage = ({ data }) => {
  try {
    if (typeof data === 'string') {
      if (!engineWorker) boot();
      else engineWorker.postMessage(data);
      return;
    }

    if (data?.type === 'init') {
      boot();
      return;
    }

    if (!engineWorker || !ready) {
      throw new Error('Stockfish engine is not ready yet.');
    }

    if (data?.type === 'stop') {
      if (activeSearch) engineWorker.postMessage('stop');
      return;
    }

    if (data?.type === 'bestmove' || data?.type === 'analyze') {
      const p = data.payload || {};
      activeRequestId = p.requestId ?? null;
      if (!p.fen) throw new Error('A valid FEN is required.');
      const skill = Math.max(0, Math.min(20, Number(p.skillLevel ?? 10)));
      const depth = Math.max(1, Math.min(24, Number(p.depth ?? 12)));

      if (activeSearch) {
        engineWorker.postMessage('stop');
      }
      outputBuffer = [];
      engineWorker.postMessage(`setoption name Skill Level value ${skill}`);
      engineWorker.postMessage(`position fen ${p.fen}`);
      activeSearch = true;

      if (p.movetimeMs) {
        engineWorker.postMessage(
          `go depth ${depth} movetime ${Math.max(50, Number(p.movetimeMs))}`
        );
      } else {
        engineWorker.postMessage(`go depth ${depth}`);
      }
    }
  } catch (error) {
    send('error', {
      error: {
        code: 'ENGINE_REQUEST_FAILED',
        message: error?.message || 'Stockfish analysis request failed.',
      },
    });
  }
};
