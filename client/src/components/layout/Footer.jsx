export default function Footer() {
  return (
    <footer className="border-t border-[var(--border-subtle)] bg-[var(--background)] py-4 text-center text-xs text-[var(--text-muted)]">
      <div className="mx-auto max-w-[1440px] px-4 flex flex-col sm:flex-row items-center justify-between gap-2">
        <span>Online Chess Arena &bull; Real-Time Multiplayer &amp; Stockfish Analysis</span>
        <span>Server-authoritative clocks, ratings &amp; anti-cheat validation</span>
      </div>
    </footer>
  );
}
