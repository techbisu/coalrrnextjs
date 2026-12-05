import * as React from 'react'
import { redirect } from 'next/navigation'
import { getCurrentCitizen } from '@/lib/citizen-auth'
import { getCurrentUser } from '@/lib/auth'
import { EnterpriseShell } from '@/shared/components/layout/EnterpriseShell'
import { MasterDataPrefetcher } from '@/core/master-lookup/components/MasterDataPrefetcher'

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const citizen = await getCurrentCitizen().catch(() => null)
  const user = await getCurrentUser().catch(() => null)
  if (citizen && !user) {
    redirect('/citizen')
  }

  return (
    <>
      <MasterDataPrefetcher />
      <EnterpriseShell>
        {children}
      </EnterpriseShell>
    </>
  )
}
