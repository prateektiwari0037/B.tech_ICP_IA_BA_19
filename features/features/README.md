# Member 4 — AI & Game Analysis deliverable

This folder contains the Member 4 implementation package for **Online Chess Arena (PS-02)**:

- Stockfish Web Worker (UCI protocol; no engine computation on the React main thread)
- Stockfish adapter compatibility with the existing `stockfishAdapter.js`
- Difficulty configuration remains in the existing adapter (levels 1–8)
- Position/game analysis runner
- Evaluation parsing, move classification and accuracy utilities
- Analysis persistence model and API router
- AI Coach service grounded only in saved Stockfish analysis
- AI game API route module using the existing `Game` model and `applyMove()` service
- Focused unit tests for evaluation calculations

## 1. Stockfish browser assets are required

The engine binary is intentionally not embedded in this source folder. Obtain a browser/WASM build of Stockfish and place the matching files here:

```text
client/public/stockfish/stockfish.js
client/public/stockfish/stockfish.wasm
# plus any companion .wasm/.data files shipped by that exact build
```

The build must expose a `Stockfish()` factory on `self` and support `addMessageListener()` / `postMessage()` UCI methods. Keep the `.js`, `.wasm`, and `.data` files from the same Stockfish release. Do not mix builds. The worker is served from `/workers/stockfish.worker.js`.

## 2. Files in this package

```text
Member-4-AI-Analysis/
├── client/
│   ├── public/workers/stockfish.worker.js
│   └── src/engine/
│       ├── analysisRunner.js
│       ├── evaluation.js
│       ├── gameAnalyzer.js
│       ├── runAndSaveAnalysis.js
│       └── uci.js
├── server/src/
│   ├── models/Analysis.js
│   ├── routes/aiGame.routes.js
│   ├── routes/analysis.routes.js
│   └── services/
│       ├── analysis.service.js
│       └── coach.service.js
└── tests/evaluation.test.js
```

## 3. Integration steps

1. Copy `client/public/workers/stockfish.worker.js` to the existing `client/public/workers/` directory. It has already been copied into the project root in this delivered archive.
2. Copy the engine modules into `client/src/engine/`.
3. Keep the existing `client/src/services/stockfishAdapter.js`; it already expects `/workers/stockfish.worker.js` and understands the structured `{ type: 'ready' }` and `{ type: 'bestmove', payload }` messages.
4. Copy `Analysis.js` into `server/src/models/`.
5. Copy the analysis/coach services into `server/src/services/`.
6. Copy the route factories into `server/src/routes/`. These factories deliberately accept Member 2's existing `requireAuth` middleware; do not create another JWT implementation. When copying `aiGame.routes.js` into the real server tree, change its `applyMove` import to `../services/game.service.js` (the package version imports the existing project service by relative path).
7. Mount both route factories in Member 2's existing `/api/v1` router:

```js
apiRouter.use(createAiGameRouter({ requireAuth }));
apiRouter.use(createAnalysisRouter({ requireAuth }));
```

8. Set `AI_API_KEY` and optionally `AI_MODEL` in the server `.env`. Never put the LLM key in Vite/client environment variables.

## 4. Analysis workflow

- Fetch the completed game and reconstruct every position from `initialFen` plus stored UCI moves.
- Evaluate each position with Stockfish using the worker.
- Store one evaluation per position (therefore `moves.length + 1` evaluations).
- Attach the move classification, best move, PV, depth and accuracy to each played move.
- POST the results to `POST /api/v1/games/:gameId/analysis`.
- The server verifies that the authenticated user belongs to the game, that the game is finished, and that the number of submitted moves/evaluations matches the persisted game.
- The unique `gameId` index makes the Analysis record reusable instead of creating duplicates.

**Important:** this package uses client-side WASM for the heavy search, as permitted for P0. The API does not pretend that a server analysis job is running when no engine job exists. The review UI must call `runAndSaveGameAnalysis(game, onProgress)` after it has fetched a finished game, then refresh the analysis endpoint.

## 5. Move classification and accuracy

Classification uses evaluation loss from the mover's perspective:

- Best: <= 0.05 pawns
- Excellent: <= 0.20
- Good: <= 0.50
- Inaccuracy: <= 1.00
- Mistake: <= 2.00
- Blunder: > 2.00

The `evaluation.js` helpers normalize the evaluation and compute a bounded accuracy score. Mate scores are kept separately from centipawns. Accuracy here is an approximation inspired by common chess-site win-probability methods, not an official FIDE metric. Validate mate transitions and endgame cases before presenting it as a precise rating.

## 6. AI Coach

`coach.service.js` retrieves the stored move analysis and sends only the move's classification, evaluation, best move and principal variation to Gemini. It explicitly tells the model not to invent tactics or variations. The endpoint refuses to explain a move before completed engine analysis exists.

## 7. Tests and verification

From the project root, after installing dependencies:

```bash
cd client
npm test
npm run build
```

The included Member 4 test file is `Member-4-AI-Analysis/tests/evaluation.test.js`. Copy it into `client/src/engine/` or your Vitest test folder and run it with the existing Vitest setup. The full app, route mounting, Stockfish binary, MongoDB persistence and live AI game must still be verified in your environment.

## Known integration requirements / not falsely marked complete

- A matching Stockfish WASM distribution must be supplied under `client/public/stockfish/`; it is not included in this archive.
- The existing project does not expose Member 2's JWT middleware in the current source tree, so the route factories require it to be injected when mounting.
- The analysis routes accept results produced by the browser worker; they do not yet provide a server-side worker queue.
- The AI-game route module must be mounted in Member 2's API router and uses the existing `applyMove()` game service. Confirm the exact `req.user` shape in the authentication middleware.
- Review page orchestration (automatically calling `runAndSaveGameAnalysis`) must be wired into the existing `Review.jsx`/analysis store as a final integration step.
- No automated test is claimed as passed until run against the merged project and actual Stockfish assets.
