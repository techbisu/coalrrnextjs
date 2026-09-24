import * as React from 'react';
import Link from 'next/link';
import {
  BookOpen,
  Layers,
  Compass,
  ShieldCheck,
  FileCode,
  ArrowRight,
  Code2,
  Database,
  CheckCircle2,
  Workflow,
  Sparkles,
  FileText,
  Search,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/components/ui/card';
import { Badge } from '@/shared/components/ui/badge';
import { getAllDocFiles, getDocTree } from '@/lib/docs/docReader';

export const metadata = {
  title: 'Documentation Hub — COALRR Framework',
  description: 'Explore developer guides, architecture plans, core services, and SOPs for COALRR.',
};

export default async function DocsIndexPage() {
  const allDocs = getAllDocFiles();
  const tree = getDocTree();

  // Root General Documentation files
  const generalDocs = allDocs.filter(
    (d) => !d.slugPath.includes('/') || d.category === 'General Documentation'
  );

  // Featured documents for quick access
  const featured = [
    { title: 'Developer Guide', slug: 'developer-guide', icon: Code2, desc: 'Quickstart setup, development workflow, and coding conventions.' },
    { title: 'Technical Design Document', slug: 'technical_design_document', icon: FileText, desc: 'Complete architecture design & core data structures.' },
    { title: 'Architecture Overview', slug: 'architecture/application', icon: Layers, desc: 'Clean Architecture layering, dependency injection & boundaries.' },
    { title: 'Workflow Setup Guide', slug: 'docs_workflow_setup', icon: Workflow, desc: 'Adding workflow states, transitions, & recommendation engines.' },
    { title: 'Checklist Service Setup', slug: 'docs_checklist_setup', icon: CheckCircle2, desc: 'Configuring dynamic checklist rules & condition AST rules.' },
    { title: 'Database Analysis & Schema', slug: 'database_analysis', icon: Database, desc: 'Comprehensive Postgres & Prisma database model reference.' },
  ];

  return (
    <div className="flex-1 p-4 md:p-8 max-w-6xl mx-auto space-y-8">
      {/* Hero Banner */}
      <div className="relative rounded-2xl p-6 sm:p-8 bg-gradient-to-br from-brand-soft via-background to-brand-soft/60 text-foreground border border-border shadow-xl overflow-hidden">
        <div className="absolute -right-10 -bottom-10 opacity-10 pointer-events-none">
          <BookOpen className="w-80 h-80 text-brand" />
        </div>

        <div className="relative space-y-3 max-w-2xl">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-brand-soft border border-brand/40 text-brand-soft-foreground dark:text-brand-soft-foreground text-xs font-semibold">
            <Sparkles className="w-3.5 h-3.5" />
            Developer Knowledge Base
          </div>

          <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-brand-foreground-strong dark:text-brand-soft-foreground leading-tight">
            COALRR Framework Documentation
          </h1>

          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            Welcome to the official developer documentation hub. Access technical specifications, architecture patterns, standard operating procedures, and setup guides.
          </p>

          <div className="pt-2 flex flex-wrap items-center gap-4 text-xs font-mono text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <FileText className="w-4 h-4 text-brand" />
              {allDocs.length} Documents Available
            </span>
            <span>•</span>
            <span className="flex items-center gap-1.5">
              <Layers className="w-4 h-4 text-info" />
              {tree.subfolders.length} Main Categories
            </span>
            <span>•</span>
            <span className="text-brand-foreground-strong dark:text-brand-soft-foreground font-semibold">Press Ctrl + K to Search</span>
          </div>
        </div>
      </div>

      {/* Featured Quick Start Cards */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base sm:text-lg font-bold tracking-tight text-foreground dark:text-foreground flex items-center gap-2">
            <BookOpen className="w-4 h-4 sm:w-5 sm:h-5 text-brand" />
            Featured Technical Guides
          </h2>
          <span className="text-xs text-muted-foreground">Most requested by developers</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {featured.map((item) => {
            const Icon = item.icon;
            return (
              <Link key={item.slug} href={`/docs/${item.slug}`} className="group">
                <Card className="h-full border border-border dark:border-border bg-card hover:border-brand/50 hover:shadow-md transition-all">
                  <CardHeader className="pb-2 space-y-2 p-4">
                    <div className="flex items-center justify-between">
                      <div className="p-1.5 rounded-lg bg-brand-soft text-brand dark:text-brand border border-brand/30 group-hover:scale-105 transition-transform">
                        <Icon className="w-4 h-4" />
                      </div>
                      <ArrowRight className="w-4 h-4 text-muted-foreground opacity-0 group-hover:opacity-100 group-hover:translate-x-1 transition-all" />
                    </div>
                    <CardTitle className="text-sm font-bold text-foreground dark:text-foreground group-hover:text-brand-foreground-strong dark:group-hover:text-brand-soft-foreground transition-colors">
                      {item.title}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="p-4 pt-0">
                    <CardDescription className="text-xs text-muted-foreground dark:text-muted-foreground line-clamp-2 leading-relaxed">
                      {item.desc}
                    </CardDescription>
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </div>
      </div>

      {/* 1. General Documentation Section (Shown First) */}
      <div className="space-y-4">
        <div className="flex items-center justify-between border-b border-border dark:border-border pb-2">
          <h2 className="text-base sm:text-lg font-bold tracking-tight text-foreground dark:text-foreground flex items-center gap-2">
            <BookOpen className="w-4 h-4 sm:w-5 sm:h-5 text-brand" />
            General Documentation & Core Guides ({generalDocs.length})
          </h2>
          <span className="text-xs text-muted-foreground">Root developer specifications</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          {generalDocs.map((doc) => (
            <Link
              key={doc.id}
              href={`/docs/${doc.slugPath}`}
              className="flex items-center justify-between p-3 rounded-xl border border-border dark:border-border bg-card hover:border-brand/50 hover:bg-muted/50 transition-all group shadow-xs"
            >
              <div className="flex items-center gap-2.5 truncate min-w-0 pr-2">
                <FileText className="w-4 h-4 text-brand shrink-0 group-hover:scale-110 transition-transform" />
                <span className="font-semibold text-foreground dark:text-foreground group-hover:text-brand-foreground-strong dark:group-hover:text-brand-soft-foreground truncate">
                  {doc.title}
                </span>
              </div>
              <ArrowRight className="w-3.5 h-3.5 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
            </Link>
          ))}
        </div>
      </div>

      {/* 2. Main Categories Section (Folders) */}
      <div className="space-y-4 pt-2">
        <h2 className="text-base sm:text-lg font-bold tracking-tight text-foreground dark:text-foreground flex items-center gap-2 border-b border-border dark:border-border pb-2">
          <Layers className="w-4 h-4 sm:w-5 sm:h-5 text-info" />
          Documentation Categories
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Category: Architecture */}
          <Card className="border border-border dark:border-border bg-card">
            <CardHeader className="pb-3 border-b border-border dark:border-border/80">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-lg bg-info-solid/10 text-info border border-info/20">
                  <Layers className="w-4 h-4" />
                </div>
                <div>
                  <CardTitle className="text-sm font-bold text-foreground dark:text-foreground">
                    Architecture & Layering
                  </CardTitle>
                  <CardDescription className="text-xs text-muted-foreground">
                    Clean Architecture pattern, domain entities, use cases & services
                  </CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="p-4 space-y-1.5 text-xs">
              {allDocs
                .filter((d) => d.slugPath.startsWith('architecture/'))
                .slice(0, 6)
                .map((doc) => (
                  <Link
                    key={doc.id}
                    href={`/docs/${doc.slugPath}`}
                    className="flex items-center justify-between p-2 rounded-md hover:bg-muted dark:hover:bg-muted text-foreground dark:text-muted-foreground hover:text-brand-foreground-strong dark:hover:text-brand-soft-foreground transition-colors group"
                  >
                    <span className="font-medium truncate">{doc.title}</span>
                    <ArrowRight className="w-3.5 h-3.5 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity shrink-0 ml-2" />
                  </Link>
                ))}
              <div className="pt-2 text-right">
                <Link href="/docs/architecture/application" className="text-xs font-bold text-info-soft-foreground hover:underline">
                  View all architecture files →
                </Link>
              </div>
            </CardContent>
          </Card>

          {/* Category: Standard Operating Procedures (SOP) */}
          <Card className="border border-border dark:border-border bg-card">
            <CardHeader className="pb-3 border-b border-border dark:border-border/80">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-lg bg-warning/10 text-brand border border-warning/20">
                  <Compass className="w-4 h-4" />
                </div>
                <div>
                  <CardTitle className="text-sm font-bold text-foreground dark:text-foreground">
                    Standard Operating Procedures (SOP)
                  </CardTitle>
                  <CardDescription className="text-xs text-muted-foreground">
                    Legal circulars, process flows, checklists & statutory guidelines
                  </CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="p-4 space-y-1.5 text-xs">
              {allDocs
                .filter((d) => d.slugPath.startsWith('sop/'))
                .slice(0, 6)
                .map((doc) => (
                  <Link
                    key={doc.id}
                    href={`/docs/${doc.slugPath}`}
                    className="flex items-center justify-between p-2 rounded-md hover:bg-muted dark:hover:bg-muted text-foreground dark:text-muted-foreground hover:text-brand-foreground-strong dark:hover:text-brand-soft-foreground transition-colors group"
                  >
                    <span className="font-medium truncate">{doc.title}</span>
                    <ArrowRight className="w-3.5 h-3.5 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity shrink-0 ml-2" />
                  </Link>
                ))}
              <div className="pt-2 text-right">
                <Link href="/docs/sop/PART%20A-%20ALL%20STEPS%20FOR%20PRINT" className="text-xs font-bold text-brand-foreground-strong dark:text-brand-soft-foreground hover:underline">
                  View all SOP guidelines →
                </Link>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
