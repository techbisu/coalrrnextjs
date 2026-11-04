import React from 'react'
import { redirect } from 'next/navigation'
import { getCurrentCitizen } from '@/lib/citizen-auth'
import { CitizenDashboard, type FormIClaimDTO } from './CitizenDashboard'
import { claimRepository } from '@/infrastructure/di/Container'
import { db } from '@/lib/db'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'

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

    const claimIds = (rawClaims || []).map((c: any) => c.id).filter(Boolean)
    const photoMap = new Map<string, string>()
    if (claimIds.length > 0) {
      try {
        const photoFiles = await db.file_attachment.findMany({
          where: {
            entity_id: { in: claimIds },
            module: 'LAND_LOSER_PHOTO',
          },
          select: { entity_id: true, file_id: true },
        })
        photoFiles.forEach((pf) => {
          if (pf.entity_id && pf.file_id) photoMap.set(pf.entity_id, pf.file_id)
        })
      } catch {}
    }

    initialClaims = (rawClaims || []).map((c: any) => {
      const now = Date.now()
      const submittedAt = c.submitted_at ? new Date(c.submitted_at) : (c.entry_ts ? new Date(c.entry_ts) : null)
      const twEndsDate = c.transparency_window_ends_at
        ? new Date(c.transparency_window_ends_at)
        : (submittedAt ? new Date(submittedAt.getTime() + 21 * 86400000) : null)
      const twEnds = twEndsDate ? twEndsDate.getTime() : null
      const daysRemaining = twEnds ? Math.ceil((twEnds - now) / 86400000) : null

      const plainEpic =
        c.epic_no ||
        (c.epic_no_enc ? IdentityCryptoService.decrypt(c.epic_no_enc) : null) ||
        null
      const maskedEpic =
        c.epic_no_masked ||
        (c.epic_no_enc
          ? IdentityCryptoService.mask(IdentityCryptoService.decrypt(c.epic_no_enc), 'EPIC')
          : (plainEpic ? IdentityCryptoService.mask(plainEpic, 'EPIC') : null))

      return {
        id: c.id,
        claim_code: c.claim_code,
        claimant_name: citizen.full_name || 'Citizen',
        father_husband_name: c.father_husband_name || citizen.father_husband_name || '',
        pan_number_masked: citizen.pan_last4 ? `•••• ${citizen.pan_last4}` : '',
        pan_number: citizen.pan_number || null,
        photo_doc_id: c.photo_doc_id || photoMap.get(c.id) || null,
        gender: c.gender || citizen.gender || null,
        state: c.state,
        submitted_at: submittedAt ? submittedAt.toISOString() : null,
        transparency_window_ends_at: twEndsDate ? twEndsDate.toISOString() : null,
        daysRemaining,
        signed_form_i_doc_id: c.signed_form_i_doc_id || null,
        ecl_approval_status: c.ecl_approval_status || null,
        epic_no: plainEpic,
        epic_no_masked: maskedEpic,
        date_of_birth: c.date_of_birth || citizen.date_of_birth || null,
        present_address: c.present_address || null,
        permanent_address: c.permanent_address || null,
        occupation: c.occupation || null,
        nationality: c.nationality || 'Indian',
        religion: c.religion || null,
        caste_category: c.caste_category || null,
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
    }
  }) as FormIClaimDTO[]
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
