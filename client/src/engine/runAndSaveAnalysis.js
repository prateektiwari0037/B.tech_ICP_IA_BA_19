import { createAnalysisRunner } from './analysisRunner';
import { analyzeCompletedGame } from './gameAnalyzer';

const engine = createAnalysisRunner();

export async function runAndSaveGameAnalysis({
  game,
  saveAnalysis,
  depth = 10,
  onProgress,
}) {
  if (typeof saveAnalysis !== 'function') {
    throw new Error('saveAnalysis callback is required.');
  }
  const result = await analyzeCompletedGame({
    game,
    engine,
    depth,
    onProgress,
  });
  try {
    return await saveAnalysis(game._id || game.id || game.gameId, result);
  } catch (err) {
    if (err?.status === 401 || err?.code === 'UNAUTHORIZED') {
      return {
        ...result,
        status: 'complete',
        localOnly: true,
      };
    }
    throw err;
  }
}

export function stopGameAnalysis() {
  engine.stop();
}

export function terminateGameAnalysis() {
  engine.terminate();
}
