import React from 'react'
import { redirect } from 'next/navigation'
import { headers } from 'next/headers'
import { getCurrentCitizen } from '@/lib/citizen-auth'
import { CitizenHeader } from './components/CitizenHeader'
import { CitizenFooter } from './components/CitizenFooter'

export const dynamic = 'force-dynamic'

export default async function CitizenLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const citizen = await getCurrentCitizen()

  let isPublicManualRoute = false
  try {
    const headersList = await headers()
    const pathname =
      headersList.get('x-pathname') ||
      headersList.get('next-url') ||
      headersList.get('x-invoke-path') ||
      headersList.get('referer') ||
      ''

    if (pathname.includes('/citizen/manual')) {
      isPublicManualRoute = true
    }
  } catch {
    // In environments where headers() is not available (e.g. unit tests)
  }

  // Allow public visitors to view the citizen manual even without logging in
  if (!citizen && !isPublicManualRoute) {
    redirect('/')
  }

  // If on the citizen manual route, return children directly without CitizenHeader and CitizenFooter
  // to prevent duplicate headers (the DocsLayoutClient provides its own full app-shell layout).
  if (isPublicManualRoute) {
    return <>{children}</>
  }

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground antialiased selection:bg-success-500/20 selection:text-success-900 dark:selection:text-success-200">
      <CitizenHeader citizen={citizen} />
      <main className="flex-1 flex flex-col w-full">
        {children}
      </main>
      <CitizenFooter />
    </div>
  )
}
