import Navbar from './Navbar';
import Sidebar from './Sidebar';
import Footer from './Footer';

export default function AppLayout({ children, showFooter = true, compact = false }) {
  return (
    <div className="flex min-h-screen flex-col bg-[var(--background)] text-[var(--text-primary)]">
      <Navbar />
      <div className="flex flex-1">
        <Sidebar />
        <main className={`min-w-0 flex-1 ${compact ? 'px-2 py-3 sm:px-4 sm:py-4' : 'px-3 py-5 sm:px-6 sm:py-6'}`}>
          <div className="mx-auto max-w-[1360px]">{children}</div>
        </main>
      </div>
      {showFooter ? <Footer /> : null}
    </div>
  );
}
