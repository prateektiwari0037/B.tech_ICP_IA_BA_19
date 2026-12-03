import { analyzeCompletedGame } from './gameAnalyzer';
import { createAnalysisRunner } from './analysisRunner';

const engine = createAnalysisRunner();
export async function runAndSaveGameAnalysis({ game, saveAnalysis, onProgress }) {
  if (typeof saveAnalysis !== 'function') throw new Error('Pass the existing analysis API save function.');
  const result = await analyzeCompletedGame({ game, engine, depth: 12, onProgress });
  return saveAnalysis(game._id || game.id, result);
}
export function stopGameAnalysis() { engine.stop(); }
export function terminateGameAnalysis() { engine.terminate(); }
