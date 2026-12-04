export function formatClockMs(ms) {
  const safeMs = Math.max(0, Number(ms) || 0);
  const totalSeconds = safeMs / 1000;

  if (totalSeconds < 10) {
    const secs = Math.floor(totalSeconds);
    const tenths = Math.floor((safeMs % 1000) / 100);
    return `0:0${secs}.${tenths}`;
  }

  const totalWholeSeconds = Math.ceil(totalSeconds);
  const hours = Math.floor(totalWholeSeconds / 3600);
  const minutes = Math.floor((totalWholeSeconds % 3600) / 60);
  const seconds = totalWholeSeconds % 60;

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

export function formatTimeControl(tc) {
  if (!tc) return 'Standard';
  if (typeof tc === 'string') return tc;
  if (typeof tc === 'object') {
    if (tc.label) return tc.label;
    if (tc.baseMs !== undefined) {
      const base = Number(tc.baseMs) || 0;
      if (base <= 0) return 'Untimed';
      const mins = Math.round(base / 60000);
      const incSecs = Math.round((Number(tc.incMs) || 0) / 1000);
      return `${mins}+${incSecs}`;
    }
    if (tc.initialSeconds !== undefined) {
      const mins = Math.round(tc.initialSeconds / 60);
      return `${mins}+${tc.incrementSeconds || 0}`;
    }
    if (tc.minutes !== undefined) {
      return `${tc.minutes}+${tc.increment || 0}`;
    }
  }
  return String(tc);
}

export function formatRelativeDate(dateStr) {
  if (!dateStr) return '—';
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatTimeShort(dateStr) {
  if (!dateStr) return '';
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatEvalScore(cp, mate) {
  if (mate !== null && mate !== undefined) {
    return `M${Math.abs(mate)}`;
  }
  const roundedTenths = Math.round((Number(cp) || 0) / 10) / 10;
  const sign = roundedTenths > 0 ? '+' : '';
  return `${sign}${roundedTenths.toFixed(1)}`;
}

export function getRatingCategory(tc) {
  if (!tc) return 'blitz';
  if (typeof tc === 'object') {
    const cat = String(tc.category || '').toLowerCase();
    if (cat === 'bullet' || cat === 'blitz' || cat === 'rapid') return cat;
    const baseMs = Number(tc.baseMs);
    if (Number.isFinite(baseMs) && baseMs > 0) {
      if (baseMs < 180000) return 'bullet';
      if (baseMs >= 600000) return 'rapid';
      return 'blitz';
    }
  }
  const normalized = String(tc).toLowerCase();
  if (normalized.includes('1+0') || normalized.includes('bullet')) return 'bullet';
  if (normalized.includes('10+0') || normalized.includes('15+10') || normalized.includes('rapid')) {
    return 'rapid';
  }
  return 'blitz';
}

export function getInitials(username) {
  if (!username) return '?';
  return username.slice(0, 2).toUpperCase();
}
