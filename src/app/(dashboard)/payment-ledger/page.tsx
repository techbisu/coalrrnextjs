import * as React from 'react'
import { redirect } from 'next/navigation'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { getTranslations } from 'next-intl/server'
import { ModuleView } from '@/shared/components/coalrr/views/module-view'

export async function generateMetadata() {
  const t = await getTranslations('pages')
  return { title: t('metadata.payment_ledger') }
}

export default async function PaymentLedgerPage() {
  const auth = await authorizeApi('disbursement.view')
  if (!auth.success) {
    redirect('/')
  }

  return <ModuleView view="payment-ledger" />
}
