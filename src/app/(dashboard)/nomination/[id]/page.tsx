import * as React from 'react'
import { NomineePoolDetailView } from '@/modules/employment/components/details/NomineePoolDetailView'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { redirect } from 'next/navigation'
import { getTranslations } from 'next-intl/server'

export async function generateMetadata() {
  const t = await getTranslations('pages')
  return { title: t('metadata.nominee_pool_detail') }
}

export default async function NomineePoolDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const auth = await authorizeApi('pool.view')
  if (!auth.success) {
    redirect('/')
  }

  const { id } = await params

  return <NomineePoolDetailView poolId={id} />
}
