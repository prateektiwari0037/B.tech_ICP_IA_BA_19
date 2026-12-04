import { Loader2, RefreshCw, Sparkles } from 'lucide-react';
import ErrorState from '../common/ErrorState';

export default function CoachPanel({
  currentPly,
  moveSan = '',
  explanation = null,
  loading = false,
  error = null,
  disabled = false,
  disabledReason = '',
  onExplain,
  onRetry,
}) {
  const canExplain = currentPly > 0 && !disabled;

  return (
    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
          <Sparkles className="h-3.5 w-3.5 text-[#F5A524]" />
          <span>AI Coach</span>
          {explanation?.cached ? (
            <span className="rounded bg-white/5 px-1.5 py-0.5 text-[10px] font-normal lowercase text-[var(--text-muted)]">
              cached
            </span>
          ) : null}
        </div>

        <button
          type="button"
          disabled={!canExplain || loading}
          onClick={onExplain}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#F5A524] px-3 py-1.5 text-xs font-semibold text-[#161512] hover:bg-[#ffb43b] disabled:cursor-not-allowed disabled:opacity-45 transition-colors"
        >
          {loading ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Analyzing...
            </>
          ) : (
            <>
              <Sparkles className="h-3.5 w-3.5" />
              Explain this move
            </>
          )}
        </button>
      </div>

      {disabled ? (
        <p className="text-xs text-[var(--text-muted)]">
          {disabledReason || 'AI Coach is only available after the game finishes.'}
        </p>
      ) : !canExplain ? (
        <p className="text-xs text-[var(--text-muted)]">
          Select any move from the move list or evaluation graph to ask the AI Coach for an explanation.
        </p>
      ) : loading ? (
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--background)] p-4 text-center text-xs text-[var(--text-secondary)]">
          Generating coaching insight for move <strong className="text-[var(--text-primary)]">{moveSan}</strong>...
        </div>
      ) : error ? (
        <ErrorState
          title="AI Coach unavailable"
          message={error}
          onRetry={onRetry || onExplain}
          className="p-4"
        />
      ) : explanation ? (
        <div className="space-y-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--background)] p-3.5 text-xs">
          {explanation.source === 'engine-fallback' ? (
            <div className="flex items-center justify-between gap-2 rounded-md border border-[#F5A524]/30 bg-[#F5A524]/10 px-2.5 py-1.5 text-[11px] text-[#F5A524]">
              <div>
                <span>Engine-grounded fallback (LLM unavailable)</span>
                {explanation.fallbackReason ? (
                  <p className="mt-0.5 text-[10px] opacity-85">{explanation.fallbackReason}</p>
                ) : null}
              </div>
              {onRetry ? (
                <button
                  type="button"
                  onClick={onRetry}
                  className="inline-flex items-center gap-1 font-semibold underline hover:opacity-80"
                >
                  <RefreshCw className="h-3 w-3" />
                  Retry
                </button>
              ) : null}
            </div>
          ) : null}

          {explanation.summary || explanation.reason || explanation.whyBad ? (
            <div>
              <p className="font-semibold text-[#F5A524]">Move Assessment</p>
              <p className="mt-0.5 leading-relaxed text-[var(--text-primary)]">
                {explanation.whyBad || explanation.reason || explanation.summary}
              </p>
            </div>
          ) : null}

          {explanation.bestMove ? (
            <div>
              <p className="font-semibold text-[#46a758]">Engine Best Move</p>
              <p className="font-mono-tabular mt-0.5 text-[var(--text-primary)]">{explanation.bestMove}</p>
            </div>
          ) : null}

          {explanation.missedThreat ? (
            <div>
              <p className="font-semibold text-[#E5484D]">Tactical / Positional Note</p>
              <p className="mt-0.5 leading-relaxed text-[var(--text-primary)]">{explanation.missedThreat}</p>
            </div>
          ) : null}

          {Array.isArray(explanation.validatedPv) && explanation.validatedPv.length > 0 ? (
            <div>
              <p className="font-semibold text-[var(--text-secondary)]">Engine Line (PV)</p>
              <p className="font-mono-tabular mt-0.5 text-[var(--text-primary)]">
                {explanation.validatedPv.join(' ')}
              </p>
            </div>
          ) : null}

          {explanation.takeaway || explanation.improvement || explanation.lesson ? (
            <div>
              <p className="font-semibold text-[var(--text-secondary)]">Improvement Tip</p>
              <p className="mt-0.5 leading-relaxed text-[var(--text-primary)]">
                {explanation.improvement || explanation.takeaway || explanation.lesson}
              </p>
            </div>
          ) : null}

          {typeof explanation === 'string' ? (
            <p className="leading-relaxed text-[var(--text-primary)]">{explanation}</p>
          ) : null}
        </div>
      ) : (
        <p className="text-xs text-[var(--text-secondary)]">
          Click <strong className="text-[var(--text-primary)]">Explain this move</strong> to inspect{' '}
          <span className="font-mono-tabular text-[#F5A524]">{moveSan || `ply ${currentPly}`}</span>.
        </p>
      )}
    </div>
  );
}
