export const CLASSIFICATION_THRESHOLDS = Object.freeze({
  best: 0.05, excellent: 0.2, good: 0.5, inaccuracy: 1, mistake: 2,
});

export function normalizeEvaluation({ cp = 0, mate = null, turn = 'w' }) {
  if (mate !== null && mate !== undefined) return { cp: null, mate: Number(mate) * (turn === 'w' ? 1 : -1) };
  return { cp: Number(cp) * (turn === 'w' ? 1 : -1), mate: null };
}

export function classifyMove(lossPawns) {
  if (!Number.isFinite(lossPawns)) return 'unknown';
  const loss = Math.max(0, lossPawns);
  if (loss <= CLASSIFICATION_THRESHOLDS.best) return 'best';
  if (loss <= CLASSIFICATION_THRESHOLDS.excellent) return 'excellent';
  if (loss <= CLASSIFICATION_THRESHOLDS.good) return 'good';
  if (loss <= CLASSIFICATION_THRESHOLDS.inaccuracy) return 'inaccuracy';
  if (loss <= CLASSIFICATION_THRESHOLDS.mistake) return 'mistake';
  return 'blunder';
}

// Approximate win-probability conversion used to make centipawn changes comparable.
export function cpToWinPercent(cp) {
  const x = Math.max(-10000, Math.min(10000, Number(cp) || 0));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * x)) - 1);
}

export function moveAccuracy(winBefore, winAfter) {
  const delta = Math.max(0, Number(winBefore) - Number(winAfter));
  const score = 103.1668 * Math.exp(-0.04354 * delta) - 3.1669;
  return Math.max(0, Math.min(100, Number.isFinite(score) ? score : 0));
}

export function buildAccuracySummary(moveResults = []) {
  const byColor = { w: [], b: [] };
  for (const item of moveResults) if (byColor[item.color]) byColor[item.color].push(item.accuracy);
  const average = (values) => values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : null;
  return { white: average(byColor.w), black: average(byColor.b) };
}
