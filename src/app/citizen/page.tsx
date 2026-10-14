import React from 'react'
import { redirect } from 'next/navigation'
import { getCurrentCitizen } from '@/lib/citizen-auth'
import { CitizenDashboard, type FormIClaimDTO } from './CitizenDashboard'
import { claimRepository } from '@/infrastructure/di/Container'

export const dynamic = 'force-dynamic'

export default async function CitizenHomePage() {
  const citizen = await getCurrentCitizen()
  if (!citizen) redirect('/')

  let initialClaims: FormIClaimDTO[] = []
  try {
    const rawClaims = await claimRepository.findByCitizen({
      pan_hash: citizen.pan_hash,
      citizen_id: citizen.id,
    })

    initialClaims = (rawClaims || []).map((c: any) => ({
      id: c.id,
      claim_code: c.claim_code,
      claimant_name: citizen.full_name || 'Citizen',
      father_husband_name: c.father_husband_name || '',
      pan_number_masked: citizen.pan_last4 ? `•••• ${citizen.pan_last4}` : '',
      state: c.state,
      submitted_at: c.submitted_at ? new Date(c.submitted_at).toISOString() : null,
      transparency_window_ends_at: c.transparency_window_ends_at
        ? new Date(c.transparency_window_ends_at).toISOString()
        : null,
      daysRemaining: null,
      ecl_approval_status: c.ecl_approval_status || null,
      plots: (c.form_i_claim_plot || []).map((p: any) => ({
        id: p.id,
        plot_no: p.plot_no,
        khatian_no: p.khatian_no,
        own_share_acres: p.own_share_acres != null ? Number(p.own_share_acres) : 0,
        opted_monetary: p.opted_monetary_in_lieu ?? p.opted_monetary_in_lieu_of_employment ?? false,
        title_approval_status: p.title_approval_status,
      })),
      plot_count: c.form_i_claim_plot?.length || 1,
      own_share_acres:
        c.form_i_claim_plot?.reduce(
          (acc: number, p: any) => acc + Number(p.own_share_acres || 0),
          0
        ) || 0,
      bank_name: c.bank_name || null,
      bank_branch: c.bank_branch || null,
      bank_account_number: c.bank_account_number || null,
      bank_ifsc: c.bank_ifsc || null,
      entry_ts: c.submitted_at
        ? new Date(c.submitted_at).toISOString()
        : c.entry_ts
        ? new Date(c.entry_ts).toISOString()
        : new Date().toISOString(),
      plot_id: '',
      plot_number: '',
      mouza: '',
      land_type: '',
      opted_monetary_in_lieu_of_employment: false,
    })) as FormIClaimDTO[]
  } catch (err) {
    console.error('Failed to prefetch citizen claims:', err)
  }

  return (
    <CitizenDashboard
      fullName={citizen.full_name}
      panLast4={citizen.pan_last4}
      kycStatus={citizen.kyc_status}
      initialKycStatus={citizen.kyc_status}
      initialClaims={initialClaims}
    />
  )
}
