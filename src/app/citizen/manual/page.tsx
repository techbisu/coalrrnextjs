import * as React from 'react';
import Link from 'next/link';
import {
  FileText,
  Briefcase,
  Users,
  CreditCard,
  ShieldCheck,
  HelpCircle,
  Clock,
  ArrowRight,
  Landmark,
  Phone,
  Scale,
  Sparkles,
  Printer,
} from 'lucide-react';
import { Badge } from '@/shared/components/ui/badge';
import { getAllCitizenManualDocs } from '@/lib/docs/citizenManualReader';
import { citizenConfig } from '@/core/config/citizen.config';

export const dynamic = 'force-dynamic';

const GUIDE_METADATA: Record<
  string,
  {
    icon: any;
    badge: string;
    statutoryRef: string;
    description: string;
  }
> = {
  '01-how-to-file-form-i-land-compensation-claim': {
    icon: FileText,
    badge: 'CBA Act 1957 Statutory',
    statutoryRef: 'Sections 4, 7, 9 & 11 of CBA Act 1957',
    description:
      'Step-by-step intake wizard guide for filing land claims, selecting gazetted plots, AES-256 bank linking, mandatory document uploads, and downloading the official Form-I Acknowledgment Slip.',
  },
  '02-how-to-nominate-for-employment-form-a': {
    icon: Briefcase,
    badge: 'CIL R&R Policy 2012',
    statutoryRef: 'Clauses 4.1 & 4.2; BR-1, BR-2, BR-10 & BR-56 Rules',
    description:
      'How landowners pool fractional plots to meet the 2.0000-acre threshold, check nominee relations, and execute separate Form-A deeds with 2 regular ECL colliery witnesses.',
  },
  '03-how-nominated-candidate-applies-for-employment-form-v': {
    icon: Users,
    badge: 'Candidate Recruitment',
    statutoryRef: 'NCWA & Category-I Medical Standards',
    description:
      'Step-by-step guide for candidates to submit Form-V bio-data, educational certificates, navigate the 8-Gate internal review, attend Medical Board & Police verification, and download the Appointment Order.',
  },
  '04-how-to-check-compensation-award-and-dbt-payment': {
    icon: CreditCard,
    badge: 'Award Apportionment',
    statutoryRef: 'Section 11 CBA Act 1957 & RFCTLARR Act 2013',
    description:
      'Itemized compensation calculation (BMV, 100% Solatium, 12% Additional Comp, Structures/Trees), Share Register Invariant (B + C = T), and tracking the 4 payment stages to Bank DBT credit.',
  },
  '05-how-to-participate-in-paf-census-and-get-card': {
    icon: ShieldCheck,
    badge: 'PAF Rehabilitation',
    statutoryRef: 'National Policy on R&R & CIL R&R Policy 2012',
    description:
      'Guide for displaced families to verify family member rosters, participate in the on-site homestead survey, select resettlement packages, and print the verified CR-80 Digital PAF Identity Card with QR code.',
  },
  '06-how-to-view-public-notices-and-file-objections': {
    icon: HelpCircle,
    badge: '21-Day Transparency',
    statutoryRef: 'Sections 8, 14 & 17 of CBA Act 1957; CPGRAMS',
    description:
      'How to inspect published 21-day public notices, legitimate grounds to file formal Section 8 objections, Dispute Tribunal court deposit procedures, and toll-free helpline assistance.',
  },
};

export default async function CitizenManualHubPage() {
  const docs = getAllCitizenManualDocs();

  return (
    <div className="flex-1 p-4 md:p-8 max-w-6xl mx-auto space-y-8">
      {/* Hero Banner */}
      <div className="relative rounded-2xl p-6 sm:p-8 bg-gradient-to-br from-emerald-500/10 via-card to-emerald-500/5 text-foreground border border-emerald-500/20 shadow-xs overflow-hidden">
        <div className="space-y-4 max-w-3xl relative z-10">
          <div className="flex flex-wrap items-center gap-2">
            <Badge
              variant="outline"
              className="border-emerald-500/40 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 text-xs font-semibold py-0.5 px-2"
            >
              <Scale className="h-3 w-3 mr-1 inline" />
              Statutory Citizen Guides
            </Badge>
            <Badge variant="outline" className="text-xs font-mono text-muted-foreground py-0.5 px-2">
              Version {citizenConfig.portal.version}
            </Badge>
          </div>

          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
              Citizen Portal User Manual &amp; Step-by-Step Guides
            </h1>
            <p className="mt-2 text-sm text-muted-foreground leading-relaxed">
              Official step-by-step guidance for landlosers, project affected families (PAF), and
              nominated candidates under the Coal Bearing Areas (A&amp;D) Act 1957 and CIL R&amp;R Policy 2012.
            </p>
          </div>

          {/* Quick Helpline Ribbon */}
          <div className="pt-2 flex flex-wrap items-center gap-4 text-xs">
            <a
              href={`tel:${citizenConfig.contact.tollFreeHelpline.replace(/[^0-9]/g, '')}`}
              className="inline-flex items-center gap-1.5 font-bold text-emerald-700 dark:text-emerald-300 hover:underline"
            >
              <Phone className="h-3.5 w-3.5" />
              <span>Toll-Free Helpline: {citizenConfig.contact.tollFreeHelpline}</span>
            </a>
            <span className="text-muted-foreground hidden sm:inline">•</span>
            <span className="text-muted-foreground">Mon–Sat (09:30 AM – 05:30 PM)</span>
          </div>
        </div>
      </div>

      {/* Grid of Step-by-Step Guides */}
      <div className="space-y-4">
        <div className="flex items-center justify-between border-b border-border/80 pb-2">
          <h2 className="text-base font-bold text-foreground">
            Complete Application Guides ({docs.length} Sections)
          </h2>
          <span className="text-xs text-muted-foreground">Select a guide to read instructions</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {docs.map((doc, idx) => {
            const meta = GUIDE_METADATA[doc.slugPath] || {
              icon: FileText,
              badge: 'Citizen Guide',
              statutoryRef: 'CBA Act 1957',
              description: 'Step-by-step statutory instructions for citizens.',
            };
            const Icon = meta.icon;

            return (
              <Link
                key={doc.id}
                href={`/citizen/manual/${doc.slugPath}`}
                className="group relative rounded-xl border border-border/80 bg-card p-5 hover:border-emerald-500/50 hover:shadow-md transition-all flex flex-col justify-between"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 group-hover:bg-emerald-600 group-hover:text-white transition-colors">
                      <Icon className="h-5 w-5" />
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="outline" className="text-[10px] font-semibold py-0 px-2 h-4 border-emerald-300 text-emerald-700 dark:border-emerald-800 dark:text-emerald-300">
                        {meta.badge}
                      </Badge>
                      <span className="text-[10px] font-mono text-muted-foreground flex items-center gap-1">
                        <Clock className="h-2.5 w-2.5" />
                        {doc.readingTimeMinutes} min
                      </span>
                    </div>
                  </div>

                  <div>
                    <h3 className="text-sm font-bold text-foreground group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors leading-snug">
                      {idx + 1}. {doc.title}
                    </h3>
                    <p className="mt-1 text-xs text-muted-foreground leading-relaxed line-clamp-3">
                      {meta.description}
                    </p>
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-border/60 flex items-center justify-between text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                  <span className="text-[10.5px] font-mono text-muted-foreground truncate max-w-[200px]">
                    {meta.statutoryRef}
                  </span>
                  <span className="flex items-center gap-1 group-hover:translate-x-1 transition-transform">
                    <span>Read Guide</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      </div>

      {/* Statutory Footer Warning Notice */}
      <div className="rounded-xl border border-border/80 bg-muted/20 p-5 space-y-2 text-xs text-muted-foreground">
        <div className="flex items-center gap-2 font-bold text-foreground">
          <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          <span>Statutory Compliance &amp; DPDP Act 2023 Disclosure</span>
        </div>
        <p className="leading-relaxed">
          {citizenConfig.statutory.dpdpNotice} All filings, bio-data entries, and document uploads on
          this portal are recorded into the tamper-proof Land Ledger under Sections 9 and 11 of the Coal Bearing Areas
          (Acquisition &amp; Development) Act 1957.
        </p>
      </div>
    </div>
  );
}
