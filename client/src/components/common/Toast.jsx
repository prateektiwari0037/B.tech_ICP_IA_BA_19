import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { useUiStore } from '../../store/uiStore';

const STYLES = {
  success: {
    border: 'border-[#46a758]/40',
    icon: CheckCircle2,
    iconColor: 'text-[#46a758]',
  },
  error: {
    border: 'border-[#E5484D]/50',
    icon: AlertCircle,
    iconColor: 'text-[#E5484D]',
  },
  info: {
    border: 'border-[#F5A524]/40',
    icon: Info,
    iconColor: 'text-[#F5A524]',
  },
};

export default function ToastContainer() {
  const toasts = useUiStore((s) => s.toasts);
  const removeToast = useUiStore((s) => s.removeToast);

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed bottom-4 right-4 z-[60] flex max-w-sm flex-col gap-2.5 px-2 sm:px-0"
    >
      {toasts.map((toast) => {
        const cfg = STYLES[toast.type] || STYLES.info;
        const Icon = cfg.icon;
        return (
          <div
            key={toast.id}
            role="status"
            className={`flex items-start gap-3 rounded-xl border ${cfg.border} bg-[#262421] px-4 py-3 shadow-xl`}
          >
            <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${cfg.iconColor}`} />
            <div className="min-w-0 flex-1">
              {toast.title ? (
                <p className="text-sm font-semibold text-[#eceae4]">{toast.title}</p>
              ) : null}
              {toast.message ? (
                <p className="text-xs text-[#a8a49c] break-words">{toast.message}</p>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => removeToast(toast.id)}
              aria-label="Dismiss notification"
              className="rounded p-1 text-[#78746c] hover:bg-white/10 hover:text-[#eceae4]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
