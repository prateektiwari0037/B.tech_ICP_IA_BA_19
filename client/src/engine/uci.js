export function parseUciInfo(line) {
  if (typeof line !== 'string' || !line.startsWith('info ')) return null;
  if (!line.includes(' score ')) return null;
  const depth = Number(line.match(/\bdepth (\d+)/)?.[1] || 0);
  const cp = line.match(/\bscore cp (-?\d+)/);
  const mate = line.match(/\bscore mate (-?\d+)/);
  const pv = line.match(/\bpv (.+)$/)?.[1]?.trim().split(/\s+/) || [];
  return {
    depth,
    cp: cp ? Number(cp[1]) : null,
    mate: mate ? Number(mate[1]) : null,
    pv,
  };
}

export function parseBestMove(line) {
  const match = /^bestmove\s+(\S+)/.exec(String(line || '').trim());
  return match && match[1] !== '(none)' ? match[1] : null;
}
