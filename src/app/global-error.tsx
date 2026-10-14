'use client'

import { useEffect } from 'react'

import { AlertTriangle } from 'lucide-react'
import { Button } from '@/shared/components/ui/button'

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    console.error(error)
  }, [error])

  return (
    <html lang="en">
      <body style={{ fontFamily: 'system-ui, sans-serif' }}>
        <div
          style={{
            minHeight: '100vh',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '1rem',
            padding: '1.5rem',
            textAlign: 'center',
          }}
        >
          <AlertTriangle style={{ width: 48, height: 48, opacity: 0.6 }} aria-hidden />
          <p style={{ fontSize: '1.5rem', fontWeight: 700 }}>Something went wrong</p>
          <p style={{ fontSize: '0.875rem', opacity: 0.7, maxWidth: '28rem' }}>
            An unexpected error occurred. Please try again.
          </p>
          <Button onClick={() => reset()}>Try again</Button>
        </div>
      </body>
    </html>
  )
}
