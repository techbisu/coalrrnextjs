import { getCurrentUser } from '@/lib/auth'
import { redirect } from 'next/navigation'
import { db } from '@/lib/db'
import { ProfileView } from './ProfileView'
import { authConfig } from '@/core/config/auth.config'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'

export const dynamic = 'force-dynamic'

export async function generateMetadata() {
  const t = await getTranslations('profile');
  return { title: t('metadata_title') };
}

export default async function ProfilePage() {
  const user = await getCurrentUser()
  if (!user) redirect('/api/auth/login')

  const isCitizen = user.roles?.some((r: string) => r.toLowerCase().includes('citizen')) || user.tenant_id === 'public'
  const numericUserId = parseInt(user.id, 10)
  const isValidNumericId = !isNaN(numericUserId)

  let profileUserData: {
    id: string
    name: string
    email: string | null
    mobile: string | null
    designation: string | null
    tenant_name: string | null
    entry_ts: Date
    isOnline?: boolean
    pan_number?: string | null
    pan_masked?: string | null
    kyc_status?: string | null
    date_of_birth?: string | null
  } = {
    id: user.id.toString(),
    name: user.name || 'User',
    email: user.email || null,
    mobile: user.mobile || null,
    designation: user.designation || null,
    tenant_name: user.tenant_id === 'public' ? 'Public Citizen Portal' : null,
    entry_ts: new Date(),
    isOnline: true,
  }
  let activeScope: any = null
  let assignedRoles: any[] = []
  let notificationPrefs: any[] = []
  let initialOtpEnabled = true

  if (!isCitizen && isValidNumericId) {
    const fullUser = await db.user.findUnique({
      where: { id: numericUserId },
      select: {
        id: true,
        name: true,
        email: true,
        mobile: true,
        designation: true,
        entry_ts: true,
        tenant: true,
        otp_enabled: true,
      },
    })

    if (fullUser) {
      profileUserData = {
        id: fullUser.id.toString(),
        name: fullUser.name,
        email: fullUser.email,
        mobile: fullUser.mobile,
        designation: fullUser.designation,
        tenant_name: fullUser.tenant?.tenantName || null,
        entry_ts: fullUser.entry_ts ? new Date(fullUser.entry_ts) : new Date(),
        isOnline: true,
      }
      initialOtpEnabled = fullUser.otp_enabled ?? true
    }

    activeScope = await db.user_org_scope.findFirst({
      where: { user_id: numericUserId, effective_to: null },
      include: {
        area: { select: { area_cd: true, area_en: true } },
        mine: { select: { mine_cd: true, mine_en: true } },
      },
      orderBy: { effective_from: 'desc' },
    })

    const dbRoles = await db.model_has_role.findMany({
      where: { model_id: user.id.toString(), model_type: 'user' },
      include: { role: { select: { id: true, name: true, display_name: true } } },
    })
    assignedRoles = dbRoles.map((r) => r.role)

    notificationPrefs = await db.notification_preference.findMany({
      where: { user_id: user.id.toString() },
      select: { channel: true, is_enabled: true },
    })
  } else {
    // Citizen Account resolution
    try {
      const citizenAccount = await db.citizen_account.findUnique({
        where: { id: user.id },
      })

      if (citizenAccount) {
        const plainMobile = citizenAccount.mobile_number_enc
          ? IdentityCryptoService.decrypt(citizenAccount.mobile_number_enc)
          : user.mobile

        const plainPan = citizenAccount.pan_number_enc
          ? IdentityCryptoService.decrypt(citizenAccount.pan_number_enc)
          : null

        const maskedPan = plainPan
          ? IdentityCryptoService.mask(plainPan, 'PAN')
          : null

        profileUserData = {
          id: citizenAccount.id,
          name: citizenAccount.full_name,
          email: user.email || null,
          mobile: plainMobile || null,
          designation: 'Citizen / Land Owner',
          tenant_name: 'Public Citizen Portal',
          entry_ts: citizenAccount.entry_ts
            ? new Date(Number(citizenAccount.entry_ts) * 1000)
            : new Date(),
          isOnline: true,
          pan_number: plainPan,
          pan_masked: maskedPan,
          kyc_status: citizenAccount.kyc_status,
          date_of_birth: citizenAccount.date_of_birth || null,
        }
      }
    } catch {}

    assignedRoles = [
      {
        id: 'citizen',
        name: 'citizen',
        display_name: 'Land Owner / Citizen',
      },
    ]
  }

  return (
    <ProfileView
      initialUser={profileUserData}
      scope={activeScope as any}
      roles={assignedRoles}
      notificationPrefs={notificationPrefs}
      initialOtpEnabled={initialOtpEnabled}
      globalOtpEnabled={authConfig.globalOtpEnabled}
      isCitizen={isCitizen}
    />
  )
}
