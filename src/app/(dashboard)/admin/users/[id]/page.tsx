import { db } from '@/lib/db'
import { redirect } from 'next/navigation'
import { ProfileView } from '@/app/(dashboard)/profile/ProfileView'
import { authorizeApi } from '@/authorization/middleware/authorize'
import { getTranslations } from 'next-intl/server'

export const dynamic = 'force-dynamic'

export async function generateMetadata() {
  const t = await getTranslations('admin')
  return { title: t('profile.metadata_title') }
}

export default async function AdminUserProfilePage({ params }: { params: Promise<{ id: string }> }) {
  // Check admin authorization
  const auth = await authorizeApi('role.manage')
  if (auth.error) redirect('/')

  const { id } = await params

  const numericId = parseInt(id, 10);
  if (isNaN(numericId)) redirect('/admin/users');

  // Load full profile data server-side
  const fullUser = await db.user.findUnique({
    where: { user_id: numericId },
    select: {
      user_id: true, name: true, email: true, mobile: true,
      designation: true,
      entry_ts: true,
      tenant: true,
      auth_session: {
        where: { expires_at: { gt: new Date() } },
        select: { auth_session_id: true }
      }
    }
  })

  if (!fullUser) redirect('/admin/users')

  const activeScope = await db.user_org_scope.findFirst({
    where: { user_id: numericId, effective_to: null },
    include: {
      area: { select: { area_cd: true, area_en: true } },
      mine: { select: { mine_cd: true, mine_en: true } },
    },
    orderBy: { effective_from: 'desc' }
  })

  const assignedRoles = await db.model_has_role.findMany({
    where: { model_id: id, model_type: 'user' },
    include: { role: { select: { role_id: true, name: true, display_name: true } } }
  })

  return (
    <ProfileView
      initialUser={{ ...fullUser, id: fullUser.user_id.toString(), isOnline: fullUser.auth_session && fullUser.auth_session.length > 0, tenant_name: fullUser.tenant?.tenantName || null } as any}
      scope={activeScope ? { ...activeScope, user_id: activeScope.user_id.toString() } as any : null}
      roles={assignedRoles.map(r => ({ ...r.role, id: r.role.role_id }))}
      readOnly={true}
    />
  )
}
