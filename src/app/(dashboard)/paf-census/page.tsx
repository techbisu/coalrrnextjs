import * as React from 'react'
import { PafCensusView } from '@/modules/paf/components/PafCensusView'
import { getTranslations } from 'next-intl/server'

export async function generateMetadata() {
  const t = await getTranslations('pages')
  return { title: t('metadata.paf_census') }
}

export default function PafCensusPage() {
  return <PafCensusView />
}
