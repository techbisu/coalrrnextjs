import * as React from 'react'
import { NominationView } from '@/shared/components/coalrr/views/NominationView'
import { getTranslations } from 'next-intl/server'

export async function generateMetadata() {
  const t = await getTranslations('pages')
  return { title: t('metadata.nomination') }
}

export default function NominationPage() {
  return <NominationView />
}
