'use client'

import { useState, useCallback } from 'react'

export type PreverifiedProfile = {
  family_head_name?: string | null
  gender?: string | null
  contact_number?: string | null
  address?: string | null
  date_of_birth?: string | null
  father_spouse_name?: string | null
  caste_category?: string | null
  occupation?: string | null
  bank_details?: {
    bank_name?: string | null
    account_number?: string | null
    ifsc_code?: string | null
    branch_name?: string | null
    account_type?: string | null
  } | null
}

export type PanCheckResult = {
  status: 'ok' | 'DUPLICATE_IN_PROPOS' | 'WARNING_CROSS_PROJECT' | 'ERROR'
  existingPafId?: string
  is_preverified?: boolean
  matched_source?: 'LAND_OWNER' | 'CITIZEN' | 'NOMINEE' | 'CLAIM' | 'PAF'
  matched_owner_id?: string | null
  profile?: PreverifiedProfile
  message?: string
}

export function usePanCheck(proposalId: string) {
  const [isChecking, setIsChecking] = useState(false)
  const [result, setResult] = useState<PanCheckResult | null>(null)

  const checkPan = useCallback(async (pan: string) => {
    if (!pan || !proposalId) return

    setIsChecking(true)
    setResult(null)

    try {
      const res = await fetch('/api/paf/pan/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pan, proposal_id: proposalId }),
      })

      const data = await res.json()

      if (res.ok) {
        const payload = data?.data || data
        setResult({
          status: payload.status,
          existingPafId: payload.existing_paf_id || payload.existingPafId,
          is_preverified: Boolean(payload.is_preverified),
          matched_source: payload.matched_source,
          matched_owner_id: payload.matched_owner_id,
          profile: payload.profile,
        })
      } else {
        setResult({
          status: 'ERROR',
          message: data?.error || 'Failed to check PAN',
        })
      }
    } catch (error) {
      setResult({
        status: 'ERROR',
        message: 'Network error while checking PAN',
      })
    } finally {
      setIsChecking(false)
    }
  }, [proposalId])

  return { checkPan, isChecking, result }
}
