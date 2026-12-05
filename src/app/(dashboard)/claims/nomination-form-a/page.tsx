import { redirect } from 'next/navigation'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { NominationClaimFormAView } from '@/shared/components/coalrr/views/NominationClaimFormAView'

export default async function NominationFormAPage() {
  const auth = await authorizeApi('claim.view')
  if (!auth.success) {
    redirect('/')
  }

  return <NominationClaimFormAView />
}
