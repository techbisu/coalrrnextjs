import * as React from 'react'
import { redirect } from 'next/navigation'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { ModuleView } from '@/shared/components/coalrr/views/module-view'

export async function generateMetadata() {
  return {
    title: 'Land Purchase Tally & Benefit Reconciliation | COALRR',
    description:
      'System-of-record tally report reconciling acquired land, cash compensation, colliery employment, and R&R benefits without double-claiming.',
  }
}

export default async function LandPurchaseTallyPage() {
  const auth = await authorizeApi(['acquisition.view', 'payroll.view'])
  if (!auth.success) {
    redirect('/')
  }

  return <ModuleView view="land-purchase-tally" />
}
