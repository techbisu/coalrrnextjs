import { getSystemConfigsUseCase } from '@/infrastructure/di/Container'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { redirect } from 'next/navigation'
import { SettingsView } from './SettingsView'
import { getTranslations } from 'next-intl/server'

export default async function SettingsPage() {
  const auth = await authorizeApi('*')
  if (!auth.success) redirect('/')

  const t = await getTranslations('admin')

  const result = await getSystemConfigsUseCase.execute()
  if (!result.isSuccess) {
    return <div className="p-8 text-destructive">{t('errors.load_settings')}: {result.error}</div>
  }

  return (
    <SettingsView initialConfigs={result.value} />
  )
}
