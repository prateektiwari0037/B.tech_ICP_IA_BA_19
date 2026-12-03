export default function ConnectionStatus({ status = 'disconnected' }) {
  const config = {
    connected: {
      dot: 'bg-[#46a758]',
      text: 'text-[#46a758]',
      label: 'Connected',
    },
    reconnecting: {
      dot: 'bg-[#F5A524] animate-pulse',
      text: 'text-[#F5A524]',
      label: 'Reconnecting',
    },
    disconnected: {
      dot: 'bg-[#E5484D]',
      text: 'text-[#E5484D]',
      label: 'Disconnected',
    },
  }[status] || {
    dot: 'bg-[#E5484D]',
    text: 'text-[#E5484D]',
    label: 'Disconnected',
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className="inline-flex items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--background)] px-2.5 py-1 text-xs font-medium"
    >
      <span className={`h-2 w-2 rounded-full ${config.dot}`} />
      <span className={config.text}>{config.label}</span>
    </div>
  );
}
