import { describe, expect, it } from 'vitest';
import { classifyMove, cpToWinPercent, moveAccuracy } from '../client/src/engine/evaluation.js';
describe('Member 4 evaluation utilities', () => {
  it('classifies loss with PS-02 thresholds', () => {
    expect(classifyMove(0.02)).toBe('best'); expect(classifyMove(0.15)).toBe('excellent'); expect(classifyMove(0.4)).toBe('good'); expect(classifyMove(0.8)).toBe('inaccuracy'); expect(classifyMove(1.5)).toBe('mistake'); expect(classifyMove(2.5)).toBe('blunder');
  });
  it('maps equal evaluation to 50% and clamps accuracy', () => {
    expect(cpToWinPercent(0)).toBe(50); expect(moveAccuracy(50, 50)).toBeCloseTo(100, 1); expect(moveAccuracy(100, 0)).toBeGreaterThanOrEqual(0);
  });
});
