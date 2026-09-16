import * as React from 'react'
import { PayrollBuilderView } from '@/shared/components/coalrr/views/PayrollBuilderView'
import { getTranslations } from 'next-intl/server'

export async function generateMetadata() {
  const t = await getTranslations('pages')
  return { title: t('metadata.payrolls') }
}

export default function PayrollsPage() {
  return <PayrollBuilderView />
}
