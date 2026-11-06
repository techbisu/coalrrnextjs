import React from 'react'
import { redirect } from 'next/navigation'
import { getCurrentCitizen } from '@/lib/citizen-auth'
import { pafRepository, claimRepository } from '@/infrastructure/di/Container'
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

  let familyMembers: any[] = []
  try {
    const pafFamilies = await pafRepository.findByCitizen(citizen.pan_hash, citizen.owner_id)
    familyMembers = (pafFamilies || []).flatMap((f: any) => f.members || f.paf_family_member || [])
  } catch (err) {
    console.error('Failed to prefetch citizen PAF family members:', err)
  }

  return (
    <CitizenNominationView
      citizen={{
        id: citizen.id,
        full_name: citizen.full_name,
        pan_last4: citizen.pan_last4,
        pan_number: citizen.pan_number,
        kyc_status: citizen.kyc_status,
      }}
      initialFamilyMembers={familyMembers}
    />
  )
}
