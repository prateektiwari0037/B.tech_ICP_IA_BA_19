import { AlertTriangle, RefreshCw } from 'lucide-react';

export default function ErrorState({
  title = 'Something went wrong',
  message = 'Unable to load the requested data.',
  onRetry = null,
  actionLabel = 'Try again',
  className = '',
}) {
  return (
    <div
      role="alert"
      className={`rounded-xl border border-[#E5484D]/30 bg-[#262421] p-6 text-center ${className}`}
    >
      <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-[#E5484D]/15 text-[#E5484D]">
        <AlertTriangle className="h-5 w-5" />
      </div>
      <h3 className="text-base font-semibold text-[#eceae4]">{title}</h3>
      <p className="mt-1.5 text-sm text-[#a8a49c]">{message}</p>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="mt-4 inline-flex items-center gap-2 rounded-lg bg-[#2f2c28] px-4 py-2 text-sm font-medium text-[#eceae4] border border-white/10 hover:bg-[#383530] transition-colors"
        >
          <RefreshCw className="h-4 w-4" />
          {actionLabel}
        </button>
      ) : null}
    </div>
  );
}
