'use client';

import * as React from 'react';
import { CitizenDocHeader } from './CitizenDocHeader';
import { CitizenDocSidebar } from './CitizenDocSidebar';
import { CitizenDocSearchModal } from './CitizenDocSearchModal';
import type { DocItem } from '@/lib/docs/docReader';

interface CitizenDocsLayoutClientProps {
  allDocs: DocItem[];
  children: React.ReactNode;
}

export function CitizenDocsLayoutClient({
  allDocs,
  children,
}: CitizenDocsLayoutClientProps) {
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = React.useState(false);
  const [isSearchOpen, setIsSearchOpen] = React.useState(false);

  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  return (
    <div className="h-screen flex flex-col overflow-hidden bg-background font-sans text-foreground">
      <CitizenDocHeader
        totalGuidesCount={allDocs.length}
        onToggleSidebar={() => setIsMobileSidebarOpen(!isMobileSidebarOpen)}
        onOpenSearch={() => setIsSearchOpen(true)}
      />

      {/* App Shell Row: Sidebar and Content scroll independently */}
      <div className="flex-1 flex min-h-0">
        {/* Desktop Sidebar (Left Panel) */}
        <div className="hidden lg:flex w-72 shrink-0 flex-col border-r border-border bg-card print:hidden">
          <CitizenDocSidebar docs={allDocs} />
        </div>

        {/* Mobile Sidebar Overlay Drawer */}
        {isMobileSidebarOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex print:hidden">
            <div
              className="fixed inset-0 bg-black/40 backdrop-blur-sm animate-in fade-in duration-200"
              onClick={() => setIsMobileSidebarOpen(false)}
            />
            <div className="relative w-80 max-w-[85vw] bg-card h-full shadow-2xl z-10 animate-in slide-in-from-left duration-200">
              <CitizenDocSidebar
                docs={allDocs}
                onSelectDoc={() => setIsMobileSidebarOpen(false)}
              />
            </div>
          </div>
        )}

        {/* Main Content Workspace Panel */}
        <main className="flex-1 min-w-0 overflow-y-auto flex flex-col">
          {children}
        </main>
      </div>

      <CitizenDocSearchModal
        isOpen={isSearchOpen}
        onClose={() => setIsSearchOpen(false)}
        allDocs={allDocs}
      />
    </div>
  );
}
