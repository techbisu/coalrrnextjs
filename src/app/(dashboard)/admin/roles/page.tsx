import { getAdminRolesUseCase, getAdminPermissionsUseCase } from '@/infrastructure/di/Container'
import { RolesPermissionsView } from './RolesPermissionsView'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { redirect } from 'next/navigation'
import { getTranslations } from 'next-intl/server'

export const dynamic = 'force-dynamic'

export default async function AdminRolesPermissionsPage() {
  const auth = await authorizeApi('admin.roles.view')
  if (auth.error) redirect('/')

  const t = await getTranslations('admin')

  const [rolesResult, permissionsResult] = await Promise.all([
    getAdminRolesUseCase.execute(),
    getAdminPermissionsUseCase.execute(),
  ])

  if (!rolesResult.isSuccess || !permissionsResult.isSuccess) {
    return <div className="p-8 text-destructive">{t('errors.load_roles')}</div>
  }

  return (
    <RolesPermissionsView 
      initialRoles={rolesResult.value!} 
      initialPermissions={permissionsResult.value!} 
    />
  )
}
