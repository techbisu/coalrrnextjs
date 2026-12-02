import * as React from 'react'
import ClaimsPageClient from './ClaimsPageClient'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { redirect } from 'next/navigation'
import { ShieldAlert, ExternalLink } from 'lucide-react'

export const metadata = {
  title: 'Claims Registry - COALRR',
}

/**
 * Strict Realm Isolation Invariant (DEC-38):
 * Internal colliery and enterprise administrative staff operating in the dashboard
 * are strictly restricted to the Claims Registry, inquiry notice, and allotment review.
 * Land losers must apply exclusively via the external citizen portal or authorized offline intake.
 */
export const CLAIMS_OFFICER_PANEL_ALLOW_APPLY = false

export default async function ClaimsPage({
  searchParams,
}: {
  searchParams?: Promise<{ mode?: string; create?: string }>
}) {
  const auth = await authorizeApi('claim.view')
  if (!auth.success) {
    redirect('/')
  }

  const sp = searchParams ? await searchParams : {}
  // In internal ECL panel, creating a new Form-I claim is disabled; citizen applications occur on the citizen portal
  // Bar any navigation attempting mode === 'wizard' or create === 'true'
  const initialMode = sp.mode === 'ecl_view' || sp.mode === 'view' ? sp.mode : 'list'

  return (
    <div className="space-y-4 p-6">
      {/* DEC-38 Strict Realm Isolation Statutory Banner */}
      <div
        data-testid="dec38-realm-isolation-banner"
        className="rounded-xl border border-info-300/80 bg-info-50/70 p-4 text-xs text-info-950 dark:border-info-900/60 dark:bg-info-950/40 dark:text-info-200 flex items-start gap-3 shadow-xs"
      >
        <ShieldAlert className="h-5 w-5 text-info-600 dark:text-info-400 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <div className="font-bold text-sm text-info-900 dark:text-info-100 flex items-center gap-2">
            <span>Citizen Intake Realm Isolation (DEC-38)</span>
            <span className="text-xs bg-info-200/80 text-info-900 dark:bg-info-800 dark:text-info-100 px-2 py-0.5 rounded-full font-mono font-semibold">
              Registry Review Only
            </span>
          </div>
          <p className="text-info-800/90 dark:text-info-300 leading-relaxed">
            Form-I claims are statutory applications that must be initiated directly by displaced land losers through the public citizen portal (<a href="/citizen/portal" className="underline font-semibold hover:text-info-950 dark:hover:text-info-100 inline-flex items-center gap-0.5">/citizen/portal <ExternalLink className="h-3 w-3" /></a>), or via the authorized offline intake desk (<a href="/claims/offline-intake" className="underline font-semibold hover:text-info-950 dark:hover:text-info-100 inline-flex items-center gap-0.5">/claims/offline-intake <ExternalLink className="h-3 w-3" /></a>) with explicit surveyor/clerk attestation. Internal staff cannot originate self-filed claims.
          </p>
        </div>
      </div>

      <ClaimsPageClient initialMode={initialMode} allowApply={CLAIMS_OFFICER_PANEL_ALLOW_APPLY} />
    </div>
  )
}
