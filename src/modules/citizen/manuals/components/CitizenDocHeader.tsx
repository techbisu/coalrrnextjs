'use client';

import * as React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { Search, Menu, Phone, Landmark, ArrowLeft, Printer } from 'lucide-react';
import { Button } from '@/shared/components/ui/button';
import { Badge } from '@/shared/components/ui/badge';
import { citizenConfig } from '@/core/config/citizen.config';

interface CitizenDocHeaderProps {
  totalGuidesCount: number;
  onToggleSidebar: () => void;
  onOpenSearch: () => void;
}

export function CitizenDocHeader({
  totalGuidesCount,
  onToggleSidebar,
  onOpenSearch,
}: CitizenDocHeaderProps) {
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-card/95 backdrop-blur-md shadow-2xs print:hidden">
      {/* Top statutory micro banner */}
      <div className="hidden sm:block border-b border-border/40 bg-muted/40 px-4 py-1 text-[11px] text-muted-foreground">
        <div className="mx-auto flex max-w-7xl items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-foreground/80">{citizenConfig.company.govtOfIndiaEn}</span>
            <span>•</span>
            <span>{citizenConfig.company.ministryNameEn}</span>
            <span>•</span>
            <span>{citizenConfig.company.nameEn}</span>
          </div>
          <div className="flex items-center gap-3">
            <a
              href={`tel:${citizenConfig.contact.tollFreeHelpline.replace(/[^0-9]/g, '')}`}
              className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400 hover:text-foreground transition-colors font-medium"
            >
              <Phone className="h-3 w-3" />
              <span>Toll-Free Helpline: {citizenConfig.contact.tollFreeHelpline}</span>
            </a>
          </div>
        </div>
      </div>

      {/* Main App-Shell Header */}
      <div className="flex h-14 items-center justify-between px-4 sm:px-6">
        <div className="flex items-center gap-3">
          {/* Mobile hamburger */}
          <Button
            variant="ghost"
            size="icon"
            onClick={onToggleSidebar}
            className="lg:hidden h-8 w-8 text-muted-foreground"
            aria-label="Toggle navigation menu"
          >
            <Menu className="h-5 w-5" />
          </Button>

          {/* Logo & Portal Identity */}
          <Link
            href="/citizen"
            className="flex items-center gap-2.5 transition-opacity hover:opacity-90"
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10 border border-emerald-500/20 shadow-xs">
              <Image
                src={citizenConfig.company.logoUrl}
                alt={citizenConfig.company.shortName}
                width={28}
                height={28}
                priority
                unoptimized
                className="h-full w-full object-contain p-0.5"
              />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold tracking-tight text-foreground">
                  Citizen Portal User Manual
                </span>
                <Badge variant="outline" className="text-[10px] font-semibold py-0 px-1.5 h-4 border-emerald-400 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                  {totalGuidesCount} Guides
                </Badge>
              </div>
            </div>
          </Link>
        </div>

        {/* Right Search & Actions */}
        <div className="flex items-center gap-2">
          {/* Quick search button */}
          <button
            onClick={onOpenSearch}
            className="hidden sm:flex items-center gap-2 rounded-lg border border-border/80 bg-muted/40 px-3 py-1.5 text-xs text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
          >
            <Search className="h-3.5 w-3.5" />
            <span>Search guides…</span>
            <kbd className="pointer-events-none ml-2 select-none rounded bg-background px-1.5 py-0.5 font-mono text-[10px] font-medium text-muted-foreground border border-border">
              Ctrl K
            </kbd>
          </button>

          {/* Print Guide Button */}
          <Button
            variant="outline"
            size="sm"
            onClick={() => window.print()}
            className="h-8 gap-1.5 text-xs border-border/80 text-muted-foreground hover:text-foreground"
            title="Print clean A4 reference guide"
          >
            <Printer className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            <span className="hidden md:inline">Print (A4)</span>
          </Button>

          {/* Back to Citizen Portal */}
          <Link
            href="/citizen"
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 text-xs font-semibold shadow-2xs transition-colors"
          >
            <Landmark className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Citizen Portal</span>
          </Link>
        </div>
      </div>
    </header>
  );
}
