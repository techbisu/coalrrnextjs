import { notFound } from 'next/navigation'
import { getMasterDataUseCase } from '@/infrastructure/di/Container'
import { MASTER_REGISTRY, toClientConfig } from '@/core/config/master.config'
import { MasterDataView } from './MasterDataView'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { redirect } from 'next/navigation'
import { getTranslations } from 'next-intl/server'

export const dynamic = 'force-dynamic'

export default async function MasterDataPage({ params }: { params: Promise<{ table: string }> }) {
  const auth = await authorizeApi('project.view') // placeholder permission
  if (auth.error) redirect('/')

  const t = await getTranslations('admin')

  const resolvedParams = await params
  const tableName = resolvedParams.table
  const config = MASTER_REGISTRY[tableName]

  if (!config) {
    throw new Error(`Table not found in registry. Requested: "${tableName}". Available keys: ${Object.keys(MASTER_REGISTRY).join(', ')}`)
  }

  const result = await getMasterDataUseCase.execute(config.modelName)
  if (!result.isSuccess) {
    return <div className="p-8 text-destructive">{t('errors.load_master_table')} {config.title}: {result.error}</div>
  }

  return <MasterDataView config={toClientConfig(config)} initialData={result.value!} />
}
