export const CLASSIFICATION_META = {
  brilliant: {
    symbol: '!!',
    label: 'Brilliant',
    classes: 'border-[#26c2a3]/40 bg-[#26c2a3]/15 text-[#26c2a3]',
  },
  best: {
    symbol: '!',
    label: 'Best',
    classes: 'border-[#46a758]/40 bg-[#46a758]/15 text-[#46a758]',
  },
  excellent: {
    symbol: '!',
    label: 'Excellent',
    classes: 'border-[#769656]/50 bg-[#769656]/20 text-[#a5cc7e]',
  },
  good: {
    symbol: '✓',
    label: 'Good',
    classes:
      'border-[var(--border-subtle)] bg-[var(--surface-hover-subtle)] text-[var(--text-primary)]',
  },
  inaccuracy: {
    symbol: '?!',
    label: 'Inaccuracy',
    classes: 'border-[#F5A524]/40 bg-[#F5A524]/15 text-[#F5A524]',
  },
  mistake: {
    symbol: '?',
    label: 'Mistake',
    classes: 'border-orange-500/40 bg-orange-500/15 text-orange-400',
  },
  blunder: {
    symbol: '??',
    label: 'Blunder',
    classes: 'border-[#E5484D]/50 bg-[#E5484D]/15 text-[#E5484D]',
  },
};

export function getClassificationMeta(classification) {
  if (!classification) return null;
  return CLASSIFICATION_META[String(classification).toLowerCase()] || null;
}
