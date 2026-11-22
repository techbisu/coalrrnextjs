import React from 'react'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getCurrentCitizen } from '@/lib/citizen-auth'
import { CitizenManualView } from '@/modules/citizen/manuals/CitizenManualView'
import {
  getCitizenManualBySlug,
  isValidManualSlug,
  getAllCitizenManuals,
} from '@/modules/citizen/manuals/citizenManualData'
import { CitizenManualSlug } from '@/modules/citizen/manuals/types'

export const dynamic = 'force-dynamic'

interface CitizenManualApplicationPageProps {
  params: Promise<{
    application: string
  }>
}

export async function generateMetadata({
  params,
}: CitizenManualApplicationPageProps): Promise<Metadata> {
  const { application } = await params
  const manual = getCitizenManualBySlug(application)

  if (!manual) {
    return {
      title: 'Citizen Portal User Manual | COALRR',
      description: 'Official statutory guide for the COALRR Citizen Portal.',
    }
  }

  return {
    title: `${manual.shortTitle} — Citizen User Manual | COALRR`,
    description: manual.description,
  }
}

export default async function CitizenManualApplicationPage({
  params,
}: CitizenManualApplicationPageProps) {
  const { application } = await params

  if (!isValidManualSlug(application)) {
    notFound()
  }

  const citizen = await getCurrentCitizen()

  return (
    <CitizenManualView
      initialSlug={application as CitizenManualSlug}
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
