import * as React from 'react'
import { RnrAssetView } from '@/shared/components/coalrr/views/RnrAssetView'
import { getTranslations } from 'next-intl/server'

export async function generateMetadata() {
  const t = await getTranslations('pages')
  return { title: t('metadata.rnr_asset') }
}

export default function RnrAssetPage() {
  return <RnrAssetView />
}
