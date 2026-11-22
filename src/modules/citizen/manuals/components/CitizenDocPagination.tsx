'use client';

import * as React from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import type { DocItem } from '@/lib/docs/docReader';

interface CitizenDocPaginationProps {
  prevDoc: DocItem | null;
  nextDoc: DocItem | null;
}

export function CitizenDocPagination({ prevDoc, nextDoc }: CitizenDocPaginationProps) {
  if (!prevDoc && !nextDoc) return null;

  return (
    <div className="mt-12 pt-6 border-t border-border grid grid-cols-1 sm:grid-cols-2 gap-4 print:hidden">
      {prevDoc ? (
        <Link
          href={`/citizen/manual/${prevDoc.slugPath}`}
          className="flex flex-col p-4 rounded-xl border border-border/80 hover:border-emerald-500/50 bg-card hover:bg-muted/40 transition-all group shadow-2xs"
        >
          <span className="text-xs font-semibold text-muted-foreground flex items-center gap-1 uppercase tracking-wider mb-1">
            <ArrowLeft className="w-3 h-3 text-emerald-600 dark:text-emerald-400 group-hover:-translate-x-1 transition-transform" />
            Previous Guide
          </span>
          <span className="text-sm font-bold text-foreground group-hover:text-emerald-600 dark:group-hover:text-emerald-400 truncate">
            {prevDoc.title}
          </span>
          <span className="text-xs text-muted-foreground truncate mt-0.5">
            Step-by-Step Citizen Guide
          </span>
        </Link>
      ) : (
        <div />
      )}

      {nextDoc ? (
        <Link
          href={`/citizen/manual/${nextDoc.slugPath}`}
          className="flex flex-col items-end text-right p-4 rounded-xl border border-border/80 hover:border-emerald-500/50 bg-card hover:bg-muted/40 transition-all group shadow-2xs"
        >
          <span className="text-xs font-semibold text-muted-foreground flex items-center gap-1 uppercase tracking-wider mb-1">
            Next Guide
            <ArrowRight className="w-3 h-3 text-emerald-600 dark:text-emerald-400 group-hover:translate-x-1 transition-transform" />
          </span>
          <span className="text-sm font-bold text-foreground group-hover:text-emerald-600 dark:group-hover:text-emerald-400 truncate">
            {nextDoc.title}
          </span>
          <span className="text-xs text-muted-foreground truncate mt-0.5">
            Step-by-Step Citizen Guide
          </span>
        </Link>
      ) : (
        <div />
      )}
    </div>
  );
}
