import * as React from 'react';
import type { Metadata } from 'next';
import { getAllCitizenManualDocs, getCitizenManualTree } from '@/lib/docs/citizenManualReader';
import { DocsLayoutClient } from '@/modules/docs/components/DocsLayoutClient';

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
  const tree = getCitizenManualTree();

  return (
    <DocsLayoutClient
      tree={tree}
      allDocs={allDocs}
      basePath="/citizen/manual"
      brandTitle="Citizen User Manual"
      homeHref="/citizen"
      homeLabel="Citizen Portal"
      brandFooterText="Citizen Public Portal"
    >
      {children}
    </DocsLayoutClient>
  );
}
