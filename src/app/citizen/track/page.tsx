import React from 'react'
import { PublicClaimTrackerView } from '@/shared/components/coalrr/views/PublicClaimTrackerView'

export const metadata = {
  title: 'Public Claim Tracker | COALRR Citizen Portal',
  description: 'Track the live statutory status of your Form-I land claim without logging in.',
}

export default function CitizenTrackPage() {
  return <PublicClaimTrackerView />
}
