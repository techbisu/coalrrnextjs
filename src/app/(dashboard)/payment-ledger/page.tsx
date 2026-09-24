import * as React from 'react'
import { PaymentLedgerView } from '@/shared/components/coalrr/views/PaymentLedgerView'
import { getTranslations } from 'next-intl/server'

export async function generateMetadata() {
  const t = await getTranslations('pages')
  return { title: t('metadata.payment_ledger') }
}

export default function PaymentLedgerPage() {
  return <PaymentLedgerView />
}
