import * as React from 'react'
import Link from 'next/link'
import { Button } from '@/shared/components/ui/button'
import { ArrowLeft, Layers } from 'lucide-react'
import { ShareRegisterPanel } from '@/shared/components/coalrr/claims/ShareRegisterPanel'

export const metadata = {
  title: 'Share Register & RoR - COALRR',
  description: 'M3 Statutory Bridge connecting acquisition proposals to citizen claims and compensation payroll',
}

export default function ShareRegisterPage() {
  return (
    <div className="space-y-4 max-w-7xl mx-auto pb-8">
      {/* Top Breadcrumb / Navigation */}
      <div className="flex items-center justify-between gap-2 border-b pb-2">
        <div className="flex items-center gap-2">
          <Link href="/claims">
            <Button variant="ghost" size="sm" className="h-8 gap-1.5 text-xs text-muted-foreground hover:text-foreground">
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Form 1 Claims</span>
            </Button>
          </Link>
          <span className="text-muted-foreground/40">/</span>
          <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-primary" />
            Share Register &amp; RoR Bridge
          </span>
        </div>
      </div>

      <ShareRegisterPanel />
    </div>
  )
}
