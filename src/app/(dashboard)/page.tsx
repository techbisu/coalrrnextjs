import * as React from 'react'
import { DashboardView } from '@/shared/components/coalrr/views/DashboardView'
import { getTranslations } from 'next-intl/server'

export async function generateMetadata({ params }: { params?: Promise<{ locale?: string }> }) {
  const resolvedParams = await params
  const locale = resolvedParams?.locale ?? 'en'
  const t = await getTranslations({ locale, namespace: 'Dashboard' })
  return {
    title: t('metadata.title'),
  }
}

export default function DashboardPage() {
  return <DashboardView />
}
