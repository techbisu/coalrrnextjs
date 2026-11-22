import React from 'react'
import type { Metadata } from 'next'
import { getCurrentCitizen } from '@/lib/citizen-auth'
import { CitizenManualView } from '@/modules/citizen/manuals/CitizenManualView'
import { citizenConfig } from '@/core/config/citizen.config'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Citizen Portal User Manual & Statutory Guidelines | COALRR',
  description:
    'Comprehensive statutory user manuals for landlosers and PAFs: Form-I land claims, Form-A & Form-V employment nominations, PAF census digital card, compensation tracking, and 21-day public grievances under CBA Act 1957.',
}

export default async function CitizenManualIndexPage() {
  const citizen = await getCurrentCitizen()

  return (
    <CitizenManualView
      initialSlug="form-i-claims"
      citizen={
        citizen
          ? {
              full_name: citizen.full_name,
              pan_last4: citizen.pan_last4,
              kyc_status: citizen.kyc_status,
            }
          : null
      }
    />
  )
}
