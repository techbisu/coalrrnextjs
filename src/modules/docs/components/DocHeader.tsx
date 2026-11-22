'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  ChevronRight,
  Clock,
  FileCode,
  Copy,
  Menu,
  X,
  Search,
  BookOpen,
  ArrowLeft,
  Share2,
  Sun,
  Moon,
  Landmark,
} from 'lucide-react';
import { Button } from '@/shared/components/ui/button';
import { Badge } from '@/shared/components/ui/badge';
import { toast } from 'sonner';
import { useTheme } from 'next-themes';
import type { DocItem } from '@/lib/docs/docReader';

interface DocHeaderProps {
  meta?: DocItem;
  allDocsCount?: number;
  onToggleSidebar?: () => void;
  onOpenSearch?: () => void;
  basePath?: string;
  brandTitle?: string;
  homeHref?: string;
  homeLabel?: string;
}

export function DocHeader({
  meta,
  allDocsCount = 130,
  onToggleSidebar,
  onOpenSearch,
  basePath = '/docs',
  brandTitle = 'COALRR Docs',
  homeHref,
  homeLabel,
}: DocHeaderProps) {
  const { resolvedTheme, setTheme } = useTheme()

  const handleCopyPath = () => {
    if (meta) {
      navigator.clipboard.writeText(meta.relativePath);
      toast.success(`Copied path: ${meta.relativePath}`);
    }
  };

  const handleShareLink = () => {
    navigator.clipboard.writeText(window.location.href);
    toast.success('Page link copied to clipboard!');
  };

  return (
    <header className="sticky top-0 z-30 flex items-center h-14 bg-card/90 dark:bg-muted/90 backdrop-blur border-b border-border dark:border-border text-foreground dark:text-foreground">
      {/* Left Brand Area (Matches w-72 Sidebar) */}
      <div className="w-72 shrink-0 hidden lg:flex items-center justify-between px-4 h-full border-r border-border dark:border-border bg-muted/90 dark:bg-background">
        <Link href={basePath} className="flex items-center gap-2.5 group">
          <div className="p-1.5 rounded-lg bg-brand-soft border border-brand/30 text-brand dark:text-brand group-hover:bg-brand-soft/80 transition-colors shadow-xs">
            <BookOpen className="w-4 h-4" />
          </div>
          <div className="flex items-center gap-2">
            <span className="text-sm font-bold text-foreground dark:text-foreground">{brandTitle}</span>
            <Badge
              variant="outline"
              className="text-xs py-0 px-1.5 bg-brand-soft dark:bg-brand-soft/50 border-brand/40 dark:border-brand/60 text-brand-soft-foreground dark:text-brand-soft-foreground font-mono"
            >
              {allDocsCount} {allDocsCount === 1 ? 'guide' : 'guides'}
            </Badge>
          </div>
        </Link>
      </div>

      {/* Right Content Header Bar */}
      <div className="flex-1 flex items-center justify-between px-4 sm:px-6 h-full min-w-0">
        {/* Mobile Toggle & Breadcrumb */}
        <div className="flex items-center gap-2 truncate min-w-0">
          <Button
            variant="ghost"
            size="sm"
            onClick={onToggleSidebar}
            className="lg:hidden p-1.5 h-8 w-8 text-muted-foreground dark:text-muted-foreground"
            aria-label="Toggle Navigation Sidebar"
          >
            <Menu className="w-4 h-4" />
          </Button>

          <Link
            href={basePath}
            className="text-xs font-semibold text-muted-foreground dark:text-muted-foreground hover:text-foreground dark:hover:text-foreground flex items-center gap-1 shrink-0 lg:hidden"
          >
            <BookOpen className="w-3.5 h-3.5 text-brand" />
            <span>{brandTitle}</span>
          </Link>

          {meta ? (
            <>
              <span className="text-xs font-semibold text-muted-foreground dark:text-muted-foreground hidden sm:inline">
                {brandTitle}
              </span>
              <ChevronRight className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
              {meta.slug.length > 1 && (
                <span className="text-xs text-muted-foreground dark:text-muted-foreground truncate hidden sm:inline font-medium">
                  {meta.category}
                  <ChevronRight className="w-3.5 h-3.5 inline mx-1 text-muted-foreground" />
                </span>
              )}
              <span className="text-xs font-bold text-foreground dark:text-foreground truncate">
                {meta.title}
              </span>
            </>
          ) : (
            <span className="text-xs font-bold text-foreground dark:text-foreground">
              {brandTitle} Hub
            </span>
          )}
        </div>

        {/* Right Search & Actions */}
        <div className="flex items-center gap-2 shrink-0">
          {homeHref && (
            <Link
              href={homeHref}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1 text-xs font-semibold hover:bg-muted transition-colors text-muted-foreground hover:text-foreground shadow-2xs"
            >
              <Landmark className="w-3.5 h-3.5 text-brand" />
              <span>{homeLabel || 'Portal Home'}</span>
            </Link>
          )}

          {onOpenSearch && (
            <Button
              variant="outline"
              size="sm"
              onClick={onOpenSearch}
              className="h-8 text-xs gap-2 text-muted-foreground dark:text-muted-foreground border-border dark:border-border hover:bg-muted dark:hover:bg-muted shadow-xs"
            >
              <Search className="w-3.5 h-3.5 text-brand" />
              <span className="hidden sm:inline">Search...</span>
              <kbd className="hidden sm:inline-block px-1.5 py-0.5 text-xs font-mono font-semibold bg-muted dark:bg-muted border border-border dark:border-border rounded text-muted-foreground">
                Ctrl K
              </kbd>
            </Button>
          )}

          <Button
            variant="ghost"
            size="sm"
            onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
            aria-label="Toggle dark mode"
            title="Toggle dark mode"
            className="h-8 w-8 p-1.5 text-muted-foreground dark:text-muted-foreground hover:bg-muted dark:hover:bg-muted"
          >
            <Sun className="w-3.5 h-3.5 hidden dark:block" />
            <Moon className="w-3.5 h-3.5 block dark:hidden" />
          </Button>

          {meta && (
            <>
              <Button
                variant="ghost"
                size="sm"
                onClick={handleCopyPath}
                title={`Copy relative path: ${meta.relativePath}`}
                className="h-8 px-2 text-xs text-muted-foreground dark:text-muted-foreground hover:bg-muted dark:hover:bg-muted"
              >
                <FileCode className="w-3.5 h-3.5 mr-1 text-brand" />
                <span className="hidden sm:inline font-mono text-xs ">{meta.relativePath.split('/').pop()}</span>
              </Button>

              <Button
                variant="ghost"
                size="sm"
                onClick={handleShareLink}
                title="Copy shareable URL"
                className="h-8 p-1.5 text-muted-foreground dark:text-muted-foreground hover:bg-muted dark:hover:bg-muted"
              >
                <Share2 className="w-3.5 h-3.5" />
              </Button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
