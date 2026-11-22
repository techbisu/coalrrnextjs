import * as React from 'react';
import type { Metadata } from 'next';
import { getAllCitizenManualDocs } from '@/lib/docs/citizenManualReader';
import { CitizenDocsLayoutClient } from '@/modules/citizen/manuals/components/CitizenDocsLayoutClient';

export const metadata: Metadata = {
  title: 'Citizen Portal User Manual & Statutory Guides | COALRR',
  description:
    'Comprehensive step-by-step user manual for landlosers and PAFs: filing Form-I claims, pooling land for employment nomination, candidate bio-data, award tracking, and PAF census under CBA Act 1957.',
};

export const dynamic = 'force-dynamic';

export default async function CitizenManualLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const allDocs = getAllCitizenManualDocs();

  return (
    <CitizenDocsLayoutClient allDocs={allDocs}>
      {children}
    </CitizenDocsLayoutClient>
  );
}
