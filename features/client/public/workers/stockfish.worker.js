/*
 * Stockfish UCI Web Worker.
 * Place a Stockfish browser build at /stockfish/stockfish.js and its matching
 * WASM/data assets under /stockfish/. The build must expose Stockfish() globally.
 * The worker deliberately keeps all engine work off the UI thread.
 */
let engine = null;
let ready = false;
let outputBuffer = [];
let activeSearch = false;
let activeRequestId = null;

function send(type, payload = {}) { self.postMessage({ type, ...payload }); }
function onLine(line) {
  const text = String(line || '').trim();
  if (!text) return;
  outputBuffer.push(text);
  if (text === 'uciok') engine?.postMessage('isready');
  if (text === 'readyok') { ready = true; send('ready'); }
  if (text.startsWith('info ')) send('info', { line: text });
  if (text.startsWith('bestmove ')) {
    activeSearch = false;
    const tokens = text.split(/\s+/);
    send('bestmove', { requestId: activeRequestId, payload: { uci: tokens[1] === '(none)' ? null : tokens[1], ponder: tokens[3] || null, output: outputBuffer.slice(-80) } });
    activeRequestId = null;
    outputBuffer = [];
  }
}

async function boot() {
  if (engine) return;
  try {
    if (typeof importScripts !== 'function') throw new Error('Classic worker importScripts is unavailable.');
    importScripts('/stockfish/stockfish.js');
    if (typeof self.Stockfish !== 'function') throw new Error('Stockfish() factory not found. Check the copied browser build.');
    engine = await self.Stockfish({ locateFile: (name) => `/stockfish/${name}` });
    engine.addMessageListener(onLine);
    engine.postMessage('uci');
  } catch (error) {
    send('error', { error: { code: 'ENGINE_INIT_FAILED', message: error.message } });
  }
}

self.onmessage = async ({ data }) => {
  try {
    if (typeof data === 'string') {
      if (!engine) await boot();
      else engine.postMessage(data);
      return;
    }
    if (data?.type === 'init') { await boot(); return; }
    if (!engine || !ready) throw new Error('Stockfish engine is not ready.');
    if (data?.type === 'stop') { if (activeSearch) engine.postMessage('stop'); return; }
    if (data?.type === 'bestmove' || data?.type === 'analyze') {
      const p = data.payload || {};
      activeRequestId = p.requestId ?? null;
      if (!p.fen) throw new Error('A valid FEN is required.');
      const skill = Math.max(0, Math.min(20, Number(p.skillLevel ?? 10)));
      const depth = Math.max(1, Math.min(24, Number(p.depth ?? 10)));
      engine.postMessage('stop');
      engine.postMessage(`setoption name Skill Level value ${skill}`);
      engine.postMessage(`position fen ${p.fen}`);
      activeSearch = true;
      if (p.movetimeMs) engine.postMessage(`go depth ${depth} movetime ${Math.max(50, Number(p.movetimeMs))}`);
      else engine.postMessage(`go depth ${depth}`);
    }
  } catch (error) {
    send('error', { error: { code: 'ENGINE_REQUEST_FAILED', message: error.message } });
  }
};
