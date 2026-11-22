'use client';

import * as React from 'react';
import { DocSidebar } from './DocSidebar';
import { DocHeader } from './DocHeader';
import { DocSearchModal } from './DocSearchModal';
import type { DocItem, DocFolder } from '@/lib/docs/docReader';

interface DocsLayoutClientProps {
  tree: { files: DocItem[]; subfolders: DocFolder[] };
  allDocs: DocItem[];
  children: React.ReactNode;
  basePath?: string;
  brandTitle?: string;
  homeHref?: string;
  homeLabel?: string;
  brandFooterText?: string;
}

export function DocsLayoutClient({
  tree,
  allDocs,
  children,
  basePath = '/docs',
  brandTitle = 'COALRR Docs',
  homeHref,
  homeLabel,
  brandFooterText = 'COALRR Framework',
}: DocsLayoutClientProps) {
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
    <div className="h-screen flex flex-col overflow-hidden bg-background font-sans text-foreground selection:bg-brand-soft selection:text-brand-soft-foreground">
      <DocHeader
        allDocsCount={allDocs.length}
        onToggleSidebar={() => setIsMobileSidebarOpen(!isMobileSidebarOpen)}
        onOpenSearch={() => setIsSearchOpen(true)}
        basePath={basePath}
        brandTitle={brandTitle}
        homeHref={homeHref}
        homeLabel={homeLabel}
      />

      {/* Height-constrained row: the page itself never scrolls — the sidebar,
          content, and TOC each scroll independently (app-shell layout). */}
      <div className="flex-1 flex min-h-0">
        {/* Desktop Sidebar (Left Panel) */}
        <div className="hidden lg:flex w-72 shrink-0 flex-col border-r border-border bg-card">
          <DocSidebar
            tree={tree}
            allDocsCount={allDocs.length}
            basePath={basePath}
            brandFooterText={brandFooterText}
          />
        </div>

        {/* Mobile Sidebar Overlay Drawer */}
        {isMobileSidebarOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <div
              className="fixed inset-0 bg-black/40 backdrop-blur-sm animate-in fade-in duration-200"
              onClick={() => setIsMobileSidebarOpen(false)}
            />
            <div className="relative w-80 max-w-[85vw] bg-card h-full shadow-2xl z-10 animate-in slide-in-from-left duration-200">
              <DocSidebar
                tree={tree}
                allDocsCount={allDocs.length}
                onSelectDoc={() => setIsMobileSidebarOpen(false)}
                basePath={basePath}
                brandFooterText={brandFooterText}
              />
            </div>
          </div>
        )}

        {/* Main Content Workspace Panel */}
        <main className="flex-1 min-w-0 overflow-y-auto flex flex-col">
          {children}
        </main>
      </div>

      <DocSearchModal
        isOpen={isSearchOpen}
        onClose={() => setIsSearchOpen(false)}
        allDocs={allDocs}
        basePath={basePath}
      />
    </div>
  );
}
