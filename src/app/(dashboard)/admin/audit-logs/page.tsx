export const dynamic = 'force-dynamic'

import { Suspense } from 'react';
import { AuditLogPageClient } from './AuditLogPageClient';
import { fetchAuditLogsAction } from '@/modules/audit-log/actions';
import { BackButton } from '@/shared/components/ui/back-button';
import { authorizeApi } from '@/core/authorization/middleware/authorize';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';

export async function generateMetadata() {
  const t = await getTranslations('admin');
  return { title: t('audit.metadata_title'), description: t('audit.metadata_desc') };
}

export default async function AuditLogsPage() {
  const auth = await authorizeApi('audit.view');
  if (auth.error) redirect('/');

  const t = await getTranslations('admin');

  // Pre-fetch initial data to SSR the first page
  let initialData: any = { data: [], total: 0, page: 1, limit: 20, totalPages: 0 };
  
  try {
    initialData = await fetchAuditLogsAction({ page: 1, limit: 20 });
  } catch (error) {
    console.error('Failed to pre-fetch audit logs:', error);
  }

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-2">
        <BackButton iconOnly />
        <div>
          <h1 className="text-3xl font-bold tracking-tight">{t('audit.title')}</h1>
          <p className="text-muted-foreground">{t('audit.desc')}</p>
        </div>
      </div>

      <Suspense fallback={<div className="h-64 flex items-center justify-center">{t('audit.loading')}</div>}>
        <AuditLogPageClient initialData={initialData} />
      </Suspense>
    </div>
  );
}
