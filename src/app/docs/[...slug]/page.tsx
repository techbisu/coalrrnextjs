import * as React from 'react';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { getDocBySlug, getAllDocFiles } from '@/lib/docs/docReader';
import { DocMarkdownViewer } from '@/modules/docs/components/DocMarkdownViewer';
import { DocToc } from '@/modules/docs/components/DocToc';
import { DocPagination } from '@/modules/docs/components/DocPagination';
import { Badge } from '@/shared/components/ui/badge';
import { Clock, FileCode, Calendar } from 'lucide-react';

interface DocPageProps {
  params: Promise<{ slug: string[] }>;
}

export async function generateMetadata({ params }: DocPageProps): Promise<Metadata> {
  const { slug } = await params;
  const doc = getDocBySlug(slug);
  if (!doc) return { title: 'Document Not Found — COALRR Docs' };

  return {
    title: `${doc.meta.title} — COALRR Developer Docs`,
    description: `Read ${doc.meta.title} in the COALRR Framework developer documentation.`,
  };
}

export const dynamicParams = true;

export async function generateStaticParams() {
  const allDocs = getAllDocFiles();
  return allDocs.map((doc) => ({
    slug: doc.slug,
  }));
}

export default async function DocSlugPage({ params }: DocPageProps) {
  const { slug } = await params;
  const doc = getDocBySlug(slug);

  if (!doc) {
    notFound();
  }

  const { meta, content, headings, prevDoc, nextDoc } = doc;
  const cleanContent = content.replace(/^#\s+.+$/m, '').trim();

  return (
    <div className="flex-1 flex w-full justify-center">
      {/* Main Formatted Document Reader */}
      <div className="flex-1 min-w-0 max-w-4xl px-4 py-4 md:px-8 md:py-4 space-y-4">
        {/* Document Header Metadata Bar */}
        <div className="space-y-2 pb-4 border-b border-border dark:border-border">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className="text-xs font-semibold py-0.5 px-2.5 bg-brand-soft border-brand/40 text-brand-soft-foreground dark:text-brand-soft-foreground">
              {meta.category}
            </Badge>
            <span className="text-xs text-muted-foreground font-mono">
              {meta.relativePath}
            </span>
          </div>

          <h1 className="text-3xl font-extrabold tracking-tight text-foreground dark:text-foreground">
            {meta.title}
          </h1>

          <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground dark:text-muted-foreground font-mono pt-1">
            <span className="flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-brand" />
              {meta.readingTimeMinutes} min read
            </span>
            <span>•</span>
            <span className="flex items-center gap-1">
              <FileCode className="w-3.5 h-3.5 text-info" />
              {(meta.sizeBytes / 1024).toFixed(1)} KB
            </span>
            <span>•</span>
            <span className="flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5 text-brand" />
              Updated {new Date(meta.updatedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
            </span>
          </div>
        </div>

        {/* Rendered Formatted Markdown View */}
        <DocMarkdownViewer content={cleanContent} />

        {/* Previous / Next Document Footer Links */}
        <DocPagination prevDoc={prevDoc} nextDoc={nextDoc} />
      </div>

      {/* Sticky Table of Contents Navigation (Right Sub-Panel) */}
      <DocToc headings={headings.filter((h) => h.level > 1)} />
    </div>
  );
}
