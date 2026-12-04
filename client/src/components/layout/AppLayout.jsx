import Navbar from './Navbar';
import MobileBottomNav from './MobileBottomNav';
import Footer from './Footer';

export default function AppLayout({ children, showFooter = true, compact = false }) {
  return (
    <div className="flex min-h-[100dvh] flex-col bg-[var(--background)] text-[var(--text-primary)]">
      <Navbar />
      <main
        className={`min-w-0 flex-1 ${
          compact
            ? 'px-2.5 pt-3 pb-24 sm:px-4 sm:py-4 md:pb-4'
            : 'px-3 pt-4 pb-24 sm:px-6 sm:py-6 md:pb-6'
        }`}
      >
        <div className="mx-auto max-w-[1360px]">{children}</div>
      </main>
      {showFooter ? <Footer /> : null}
      <MobileBottomNav />
    </div>
  );
}
