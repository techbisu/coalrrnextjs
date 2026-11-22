'use client';

import * as React from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, BookOpen } from 'lucide-react';
import type { DocItem } from '@/lib/docs/docReader';

interface DocPaginationProps {
  prevDoc: DocItem | null;
  nextDoc: DocItem | null;
  basePath?: string;
}

export function DocPagination({ prevDoc, nextDoc, basePath = '/docs' }: DocPaginationProps) {
  if (!prevDoc && !nextDoc) return null;
  const prefix = basePath.endsWith('/') ? basePath : `${basePath}/`;

  return (
    <div className="mt-12 pt-6 border-t border-border dark:border-border grid grid-cols-1 sm:grid-cols-2 gap-4">
      {prevDoc ? (
        <Link
          href={`${prefix}${prevDoc.slugPath}`}
          className="flex flex-col p-4 rounded-xl border border-border dark:border-border hover:border-brand/50 bg-muted/50 dark:bg-muted/40 hover:bg-muted dark:hover:bg-muted transition-all group"
        >
          <span className="text-xs font-semibold text-muted-foreground flex items-center gap-1 uppercase tracking-wider mb-1">
            <ArrowLeft className="w-3 h-3 text-brand group-hover:-translate-x-1 transition-transform" />
            Previous
          </span>
          <span className="text-sm font-bold text-foreground dark:text-foreground group-hover:text-brand-foreground-strong dark:group-hover:text-brand-soft-foreground truncate">
            {prevDoc.title}
          </span>
          <span className="text-xs text-muted-foreground truncate mt-0.5">
            {prevDoc.category}
          </span>
        </Link>
      ) : (
        <div />
      )}

      {nextDoc ? (
        <Link
          href={`${prefix}${nextDoc.slugPath}`}
          className="flex flex-col items-end text-right p-4 rounded-xl border border-border dark:border-border hover:border-brand/50 bg-muted/50 dark:bg-muted/40 hover:bg-muted dark:hover:bg-muted transition-all group"
        >
          <span className="text-xs font-semibold text-muted-foreground flex items-center gap-1 uppercase tracking-wider mb-1">
            Next
            <ArrowRight className="w-3 h-3 text-brand group-hover:translate-x-1 transition-transform" />
          </span>
          <span className="text-sm font-bold text-foreground dark:text-foreground group-hover:text-brand-foreground-strong dark:group-hover:text-brand-soft-foreground truncate">
            {nextDoc.title}
          </span>
          <span className="text-xs text-muted-foreground truncate mt-0.5">
            {nextDoc.category}
          </span>
        </Link>
      ) : (
        <div />
      )}
    </div>
  );
}
