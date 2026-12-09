import React from 'react'
import { redirect } from 'next/navigation'
import { getCurrentCitizen } from '@/lib/citizen-auth'
import { pafRepository } from '@/infrastructure/di/Container'
import { CitizenNominationView } from './CitizenNominationView'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Form-A Nomination Act | COALRR Citizen Portal',
  description: 'Statutory Form-A Land Loser Employment Nomination, Acreage Pooling, Pre-filled Form Generation, and Physical Document Upload.',
}

export default async function CitizenNominationPage() {
  const citizen = await getCurrentCitizen()
  if (!citizen) {
    redirect('/')
  }

  let familyMembers: Array<{
    member_id: string
    member_name: string
    relation: string
    gender: string | null
    pan_last4: string | null
    aadhaar_last4: string | null
  }> = []
  try {
    const pafFamilies = await pafRepository.findByCitizen(citizen.pan_hash, citizen.owner_id)
    familyMembers = (pafFamilies || [])
      .flatMap((f: any) => f.members || f.paf_family_member || [])
      .map((m: any) => ({
        member_id: String(m.member_id ?? m.id ?? ''),
        member_name: String(m.member_name ?? m.name ?? ''),
        relation: String(m.relation ?? m.relationship ?? ''),
        gender: m.gender ?? null,
        pan_last4: m.pan_last4 ?? null,
        aadhaar_last4: m.aadhaar_last4 ?? null,
      }))
  } catch (err) {
    console.error('Failed to prefetch citizen PAF family members:', err)
  }

  return (
    <CitizenNominationView
      citizen={{
        id: citizen.id,
        full_name: citizen.full_name,
        pan_last4: citizen.pan_last4,
        kyc_status: citizen.kyc_status,
      }}
      initialFamilyMembers={familyMembers}
    />
  )
}
