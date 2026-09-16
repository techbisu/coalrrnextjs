import * as React from 'react'
import { DisbursementWorkspaceView } from '@/shared/components/coalrr/views/DisbursementWorkspaceView'

export async function generateMetadata() {
  return { title: 'Disbursement & Permanent Ledger Workspace - COALRR' }
}

export default function DisbursementPage() {
  return <DisbursementWorkspaceView />
}
