'use client'

import { useState, useCallback, useRef } from 'react'
import { debounce } from '@/shared/utils/debounce'

export function usePafDraft(pafId?: string) {
  const [isSaving, setIsSaving] = useState(false)
  const [lastSaved, setLastSaved] = useState<Date | null>(null)
  const [error, setError] = useState<string | null>(null)

  // Debounced save function to avoid spamming the API
  const debouncedSave = useRef(
    debounce(async (id: string, data: any) => {
      setIsSaving(true)
      setError(null)
      try {
        const res = await fetch(`/api/paf/family/${id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data),
        })

        if (!res.ok) {
          const errData = await res.json()
          throw new Error(errData.error || 'Failed to save draft')
        }

        setLastSaved(new Date())
      } catch (err: any) {
        setError(err.message)
      } finally {
        setIsSaving(false)
      }
    }, 1000)
  ).current

  const saveDraft = useCallback(
    (data: any) => {
      if (!pafId) return // Cannot save draft without an ID
      debouncedSave(pafId, data)
    },
    [pafId, debouncedSave]
  )

  return { saveDraft, isSaving, lastSaved, error }
}
