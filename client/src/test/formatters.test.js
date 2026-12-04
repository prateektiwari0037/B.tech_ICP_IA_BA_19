import { describe, expect, it } from 'vitest';
import {
  formatClockMs,
  formatEvalScore,
  formatTimeControl,
  getRatingCategory,
} from '../utils/formatters';

describe('formatters', () => {
  it('formats clocks with tenths below 10 seconds and mm:ss above', () => {
    expect(formatClockMs(180000)).toBe('3:00');
    expect(formatClockMs(15200)).toBe('0:16');
    expect(formatClockMs(9450)).toBe('0:09.4');
    expect(formatClockMs(0)).toBe('0:00.0');
  });

  it('formats time controls from string or object', () => {
    expect(formatTimeControl('3+2')).toBe('3+2');
    expect(formatTimeControl({ baseMs: 180000, incMs: 2000, category: 'blitz' })).toBe('3+2');
    expect(formatTimeControl({ baseMs: 0, incMs: 0 })).toBe('Untimed');
    expect(formatTimeControl({ initialSeconds: 300, incrementSeconds: 0 })).toBe('5+0');
    expect(formatTimeControl({ label: '10+0' })).toBe('10+0');
    expect(getRatingCategory({ baseMs: 60000, incMs: 0, category: 'bullet' })).toBe('bullet');
    expect(getRatingCategory({ baseMs: 600000, incMs: 0 })).toBe('rapid');
  });

  it('formats centipawn and mate evaluation scores', () => {
    expect(formatEvalScore(145, null)).toBe('+1.5');
    expect(formatEvalScore(-230, null)).toBe('-2.3');
    expect(formatEvalScore(0, 3)).toBe('M3');
    expect(formatEvalScore(0, -2)).toBe('M2');
  });
});
