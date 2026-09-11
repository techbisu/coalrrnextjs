import React from 'react'
import { redirect } from 'next/navigation'
import { getCurrentCitizen } from '@/lib/citizen-auth'
import { CitizenDashboard } from './CitizenDashboard'

export const dynamic = 'force-dynamic'

export default async function CitizenHomePage() {
  const citizen = await getCurrentCitizen()
  if (!citizen) redirect('/citizen/portal')

  return <CitizenDashboard fullName={citizen.full_name} panLast4={citizen.pan_last4} kycStatus={citizen.kyc_status} />
}
