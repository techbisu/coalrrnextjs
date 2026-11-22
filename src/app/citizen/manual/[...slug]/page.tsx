import * as React from 'react';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import {
  getCitizenManualDocBySlug,
  getAllCitizenManualDocs,
} from '@/lib/docs/citizenManualReader';
import { DocMarkdownViewer } from '@/modules/docs/components/DocMarkdownViewer';
import { DocToc } from '@/modules/docs/components/DocToc';
import { CitizenDocPagination } from '@/modules/citizen/manuals/components/CitizenDocPagination';
import { Badge } from '@/shared/components/ui/badge';
import { Clock, FileText, Printer, Scale, Landmark } from 'lucide-react';
import Link from 'next/link';

interface CitizenDocPageProps {
  params: Promise<{ slug: string[] }>;
}

export async function generateMetadata({
  params,
}: CitizenDocPageProps): Promise<Metadata> {
  const { slug } = await params;
  const doc = getCitizenManualDocBySlug(slug);
  if (!doc) return { title: 'Guide Not Found — Citizen User Manual' };

  return {
    title: `${doc.meta.title} — Citizen User Manual | COALRR`,
    description: `Read ${doc.meta.title} in the COALRR Citizen Portal User Manual.`,
  };
}

export const dynamicParams = true;

export async function generateStaticParams() {
  const allDocs = getAllCitizenManualDocs();
  return allDocs.map((doc) => ({
    slug: doc.slug,
  }));
}

export default async function CitizenManualSlugPage({ params }: CitizenDocPageProps) {
  const { slug } = await params;
  const doc = getCitizenManualDocBySlug(slug);

  if (!doc) {
    notFound();
    return null;
  }

  const { meta, content, headings, prevDoc, nextDoc } = doc;
  // Strip the top # title as we render a dedicated hero header
  const cleanContent = content.replace(/^#\s+.+$/m, '').trim();

  return (
    <div className="flex-1 flex w-full justify-center">
      {/* Main Formatted Document Reader */}
      <div className="flex-1 min-w-0 max-w-4xl px-4 py-6 md:px-8 md:py-6 space-y-6">
        {/* Document Header Metadata Bar */}
        <div className="space-y-3 pb-4 border-b border-border">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                variant="outline"
                className="text-xs font-semibold py-0.5 px-2.5 bg-emerald-50 border-emerald-400 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
              >
                <Scale className="h-3 w-3 mr-1 inline" />
                Statutory Citizen Guide
              </Badge>
              <span className="text-xs text-muted-foreground font-mono">
                {meta.relativePath}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground font-mono flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                {meta.readingTimeMinutes} min read
              </span>
            </div>
          </div>

          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
            {meta.title}
          </h1>
        </div>

        {/* Markdown Rendered Content */}
        <article className="prose prose-slate dark:prose-invert max-w-none">
          <DocMarkdownViewer content={cleanContent} />
        </article>

        {/* Pagination to next and previous guide */}
        <CitizenDocPagination prevDoc={prevDoc} nextDoc={nextDoc} />
      </div>

      {/* Right Column Sticky Table of Contents */}
      <div className="hidden xl:block">
        <DocToc headings={headings} />
      </div>
    </div>
  );
}
