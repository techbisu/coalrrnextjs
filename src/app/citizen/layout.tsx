import React from 'react'
import { redirect } from 'next/navigation'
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
  if (!citizen) {
    redirect('/')
  }

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground antialiased selection:bg-emerald-500/20 selection:text-emerald-900 dark:selection:text-emerald-200">
      <CitizenHeader citizen={citizen} />
      <main className="flex-1 flex flex-col w-full">
        {children}
      </main>
      <CitizenFooter />
    </div>
  )
}
