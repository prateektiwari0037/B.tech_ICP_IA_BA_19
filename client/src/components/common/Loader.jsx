export default function Loader({ label = 'Loading...', size = 'md', className = '' }) {
  const sizeMap = {
    sm: 'h-4 w-4 border-2',
    md: 'h-7 w-7 border-2',
    lg: 'h-10 w-10 border-[3px]',
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex flex-col items-center justify-center gap-3 text-[var(--text-secondary)] ${className}`}
    >
      <div
        className={`animate-spin rounded-full border-[#F5A524]/30 border-t-[#F5A524] ${sizeMap[size] || sizeMap.md}`}
      />
      {label ? <span className="text-sm font-medium">{label}</span> : null}
    </div>
  );
}
