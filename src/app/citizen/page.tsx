import React from 'react'
import { redirect } from 'next/navigation'
import { getCurrentCitizen } from '@/lib/citizen-auth'
import { CitizenDashboard, type FormIClaimDTO } from './CitizenDashboard'
import { citizenCapabilitiesService } from '@/infrastructure/di/Container'
import type {
  CitizenCapabilitiesDTO,
  SafeCitizenProfileDTO,
} from '@/application/services/citizen/CitizenCapabilitiesService'

export const dynamic = 'force-dynamic'

export default async function CitizenHomePage() {
  const citizen = await getCurrentCitizen()
  if (!citizen) redirect('/')

  let safeCitizen: SafeCitizenProfileDTO = {
    id: citizen.id,
    name: citizen.name || citizen.full_name,
    full_name: citizen.full_name,
    pan_hash: citizen.pan_hash,
    pan_last4: citizen.pan_last4,
    pan_number_masked: citizen.pan_last4 ? `•••• ${citizen.pan_last4}` : '',
    father_husband_name: citizen.father_husband_name ?? null,
    gender: citizen.gender ?? null,
    date_of_birth: citizen.date_of_birth ?? null,
    kyc_status: citizen.kyc_status,
    status: citizen.status,
    owner_id: citizen.owner_id,
  }
  let initialCapabilities: CitizenCapabilitiesDTO | null = null
  let initialClaims: FormIClaimDTO[] = []

  try {
    const result = await citizenCapabilitiesService.getCapabilities(citizen)
    safeCitizen = result.citizen
    initialCapabilities = result.capabilities
    initialClaims = (result.capabilities.claims || []).map((c) => ({
      id: c.id,
      claim_code: c.claim_code,
      claimant_name: c.claimant_name || safeCitizen.full_name || 'Citizen',
      father_husband_name: c.father_husband_name || safeCitizen.father_husband_name || '',
      pan_number_masked: c.pan_number_masked || safeCitizen.pan_number_masked,
      photo_doc_id: c.photo_doc_id || null,
      gender: c.gender || safeCitizen.gender || null,
      state: c.state,
      submitted_at: c.submitted_at,
      transparency_window_ends_at: c.transparency_window_ends_at,
      daysRemaining: c.daysRemaining,
      signed_form_i_doc_id: c.signed_form_i_doc_id || null,
      ecl_approval_status: c.ecl_approval_status || null,
      plots: (c.plots || []).map((p) => ({
        id: p.id,
        plot_no: p.plot_no,
        khatian_no: p.khatian_no,
        own_share_acres: p.own_share_acres,
        opted_monetary: p.opted_monetary,
        title_approval_status: p.title_approval_status,
      })),
      plot_count: c.plot_count || 1,
      own_share_acres: c.own_share_acres || 0,
      bank_name: c.bank_name || null,
      bank_branch: c.bank_branch || null,
      bank_account_number_mask: c.bank_account_number_mask || null,
      bank_ifsc: c.bank_ifsc || null,
      entry_ts: c.entry_ts || new Date().toISOString(),
      plot_id: '',
      plot_number: '',
      mouza: '',
      land_type: '',
      opted_monetary_in_lieu_of_employment: false,
    })) as FormIClaimDTO[]
  } catch (err) {
    console.error('Failed to prefetch citizen capabilities:', err)
  }

  return (
    <CitizenDashboard
      fullName={safeCitizen.full_name}
      panLast4={safeCitizen.pan_last4}
      kycStatus={safeCitizen.kyc_status}
      initialKycStatus={safeCitizen.kyc_status}
      initialCapabilities={initialCapabilities}
      initialClaims={initialClaims}
      citizenProfile={safeCitizen}
    />
  )
}
