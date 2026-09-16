'use client'

import { useState, useCallback } from 'react'

type PanCheckResult = {
  status: 'ok' | 'DUPLICATE_IN_PROPOS' | 'WARNING_CROSS_PROJECT' | 'ERROR'
  existingPafId?: string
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
