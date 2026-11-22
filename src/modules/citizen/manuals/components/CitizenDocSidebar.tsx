'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  FileText,
  Briefcase,
  Users,
  CreditCard,
  HelpCircle,
  Search,
  BookOpen,
  Phone,
  Clock,
  ChevronRight,
  ShieldCheck,
} from 'lucide-react';
import { Input } from '@/shared/components/ui/input';
import { Badge } from '@/shared/components/ui/badge';
import { cn } from '@/lib/utils';
import type { DocItem } from '@/lib/docs/docReader';
import { citizenConfig } from '@/core/config/citizen.config';

interface CitizenDocSidebarProps {
  docs: DocItem[];
  onSelectDoc?: () => void;
}

const GUIDE_ICONS = [
  FileText,     // 01: Form-I Claims
  Briefcase,    // 02: Employment Nomination (Form-A)
  Users,        // 03: Candidate Bio-Data (Form-V)
  CreditCard,   // 04: Compensation Award & DBT
  ShieldCheck,  // 05: PAF Census & Card
  HelpCircle,   // 06: Objections & Grievances
];

export function CitizenDocSidebar({ docs, onSelectDoc }: CitizenDocSidebarProps) {
  const pathname = usePathname();
  const [searchFilter, setSearchFilter] = React.useState('');

  const filteredDocs = React.useMemo(() => {
    if (!searchFilter.trim()) return docs;
    const q = searchFilter.toLowerCase().trim();
    return docs.filter((d) => d.title.toLowerCase().includes(q));
  }, [docs, searchFilter]);

  return (
    <div className="flex h-full flex-col bg-card border-r border-border">
      {/* Search Input Box */}
      <div className="p-3 border-b border-border/80">
        <div className="relative">
          <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
          <Input
            type="search"
            placeholder="Filter guides…"
            value={searchFilter}
            onChange={(e) => setSearchFilter(e.target.value)}
            className="pl-8 text-xs h-8 bg-muted/30 border-border/80 focus-visible:ring-emerald-500"
          />
        </div>
      </div>

      {/* Guide List Header */}
      <div className="px-4 py-2 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-muted-foreground border-b border-border/40 bg-muted/20">
        <span>Step-by-Step Manuals</span>
        <span className="font-mono">{docs.length} Guides</span>
      </div>

      {/* Scrollable List of Guides */}
      <div className="flex-1 overflow-y-auto p-2 space-y-1">
        {filteredDocs.map((doc, idx) => {
          const Icon = GUIDE_ICONS[idx % GUIDE_ICONS.length] || FileText;
          const href = `/citizen/manual/${doc.slugPath}`;
          const isActive = pathname === href || pathname === `/citizen/manual/${doc.slug[0]}`;

          return (
            <Link
              key={doc.id}
              href={href}
              onClick={onSelectDoc}
              className={cn(
                'group flex items-start gap-2.5 rounded-lg p-2.5 text-xs transition-all',
                isActive
                  ? 'bg-emerald-500/10 text-emerald-950 dark:text-emerald-100 border border-emerald-500/30 font-semibold shadow-2xs'
                  : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground'
              )}
            >
              <div
                className={cn(
                  'mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md transition-colors',
                  isActive
                    ? 'bg-emerald-600 text-white'
                    : 'bg-muted text-muted-foreground group-hover:text-foreground'
                )}
              >
                <Icon className="h-3.5 w-3.5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-1">
                  <p className="line-clamp-2 leading-snug">{doc.title}</p>
                </div>
                <div className="mt-1 flex items-center gap-2 text-[10px] text-muted-foreground">
                  <span className="flex items-center gap-1 font-mono">
                    <Clock className="h-2.5 w-2.5" />
                    {doc.readingTimeMinutes} min
                  </span>
                  <span>•</span>
                  <span>Step {idx + 1}</span>
                </div>
              </div>
              {isActive && (
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-600 shrink-0 self-center" />
              )}
            </Link>
          );
        })}
      </div>

      {/* Bottom Assistance Box */}
      <div className="p-3 border-t border-border/80 bg-muted/20">
        <div className="rounded-lg bg-emerald-950/10 dark:bg-emerald-950/30 border border-emerald-500/20 p-2.5 space-y-1.5">
          <p className="text-[11px] font-bold text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
            <Phone className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
            Toll-Free Helpline
          </p>
          <p className="text-[10px] text-muted-foreground leading-tight">
            Assistance in Bengali, Hindi, & English.
          </p>
          <a
            href={`tel:${citizenConfig.contact.tollFreeHelpline.replace(/[^0-9]/g, '')}`}
            className="block text-xs font-mono font-bold text-emerald-700 dark:text-emerald-300 hover:underline"
          >
            {citizenConfig.contact.tollFreeHelpline}
          </a>
        </div>
      </div>
    </div>
  );
}
