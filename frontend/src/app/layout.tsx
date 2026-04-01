import type { Metadata } from 'next';
import { Toaster } from 'react-hot-toast';
import '@/styles/globals.css';

export const metadata: Metadata = {
  title: 'DocFlow — Async Document Processing',
  description: 'Upload, process, review and export documents with real-time progress tracking.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <div className="min-h-screen flex flex-col">
          <Header />
          <main className="flex-1">{children}</main>
        </div>
        <Toaster
          position="bottom-right"
          toastOptions={{
            style: {
              background: 'hsl(222 14% 13%)',
              color: 'hsl(210 20% 92%)',
              border: '1px solid hsl(226 10% 22%)',
              borderRadius: '10px',
              fontSize: '13.5px',
              fontFamily: 'var(--font-sans)',
            },
          }}
        />
      </body>
    </html>
  );
}

function Header() {
  return (
    <header
      style={{
        background: 'hsl(222 14% 9%)',
        borderBottom: '1px solid hsl(226 10% 16%)',
      }}
      className="sticky top-0 z-50"
    >
      <div className="max-w-7xl mx-auto px-6 h-14 flex items-center justify-between">
        <a href="/" className="flex items-center gap-3 no-underline">
          <div
            style={{
              width: 30,
              height: 30,
              background: 'linear-gradient(135deg, hsl(199 89% 48%), hsl(199 89% 35%))',
              borderRadius: 8,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 16,
            }}
          >
            ⚡
          </div>
          <span
            className="font-display font-bold text-lg tracking-tight"
            style={{ color: 'hsl(210 20% 95%)' }}
          >
            DocFlow
          </span>
          <span
            className="text-xs font-mono px-1.5 py-0.5 rounded"
            style={{
              background: 'hsl(199 89% 48% / 0.12)',
              color: 'hsl(199 89% 55%)',
              border: '1px solid hsl(199 89% 48% / 0.2)',
            }}
          >
            v1.0
          </span>
        </a>
        <nav className="flex items-center gap-1">
          <NavLink href="/">Dashboard</NavLink>
          <NavLink href="/upload">Upload</NavLink>
        </nav>
      </div>
    </header>
  );
}

function NavLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      className="px-3 py-1.5 rounded-lg text-sm font-medium transition-colors"
      style={{ color: 'hsl(214 14% 60%)' }}
      onMouseEnter={(e) => {
        (e.target as HTMLElement).style.color = 'hsl(210 20% 92%)';
        (e.target as HTMLElement).style.background = 'hsl(224 12% 15%)';
      }}
      onMouseLeave={(e) => {
        (e.target as HTMLElement).style.color = 'hsl(214 14% 60%)';
        (e.target as HTMLElement).style.background = 'transparent';
      }}
    >
      {children}
    </a>
  );
}
