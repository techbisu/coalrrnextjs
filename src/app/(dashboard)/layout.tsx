import * as React from 'react'
import { redirect } from 'next/navigation'
import { getCurrentCitizen } from '@/lib/citizen-auth'
import { getCurrentUser } from '@/lib/auth'
import { rethrowIfNextControlFlowError } from '@/lib/utils/nextjs-errors'
import { EnterpriseShell } from '@/shared/components/layout/EnterpriseShell'
import { MasterDataPrefetcher } from '@/core/master-lookup/components/MasterDataPrefetcher'

export const dynamic = 'force-dynamic'

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const citizen = await getCurrentCitizen().catch((err) => {
    rethrowIfNextControlFlowError(err)
    return null
  })
  const user = await getCurrentUser().catch((err) => {
    rethrowIfNextControlFlowError(err)
    return null
  })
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
