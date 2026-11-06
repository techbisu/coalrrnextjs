import React from 'react'
import { redirect } from 'next/navigation'
import { getCurrentCitizen } from '@/lib/citizen-auth'
import { pafFamilyRepository, pafRepository } from '@/infrastructure/di/Container'
import { CitizenFamilyView } from './CitizenFamilyView'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'PAF Family & Asset Census | COALRR Citizen Portal',
  description: 'Statutory Project Affected Family (PAF) member roster, verified immovable assets, and official digital CR-80 identity card.',
}

export default async function CitizenFamilyPage() {
  const citizen = await getCurrentCitizen()
  if (!citizen) {
    redirect('/')
  }

  let families: any[] = []
  try {
    const repo = pafFamilyRepository || pafRepository
    const rawFamilies = await repo.findByCitizen(citizen.pan_hash, citizen.owner_id)
    // Serialize BigInt properties safely for RSC to Client Component boundary
    families = JSON.parse(
      JSON.stringify(rawFamilies || [], (_key, value) =>
        typeof value === 'bigint' ? value.toString() : value
      )
    )
  } catch (err) {
    console.error('Failed to load citizen PAF families:', err)
  }

  return (
    <CitizenFamilyView
      citizen={{
        id: citizen.id,
        full_name: citizen.full_name,
        pan_last4: citizen.pan_last4,
        pan_number: citizen.pan_number,
        kyc_status: citizen.kyc_status,
      }}
      initialFamilies={families}
    />
  )
}
