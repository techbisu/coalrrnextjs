'use client'

import React, { useState } from 'react'
import Link from 'next/link'
import {
  Users,
  CreditCard,
  Printer,
  ShieldCheck,
  CheckCircle2,
  Lock,
  Home,
  Sprout,
  Droplet,
  FileCheck2,
  ChevronRight,
  ArrowLeft,
  Copy,
  Check,
  Sparkles,
  RotateCw,
  Building2,
  Calendar,
  AlertCircle,
  ExternalLink,
  Phone,
} from 'lucide-react'
import { Button } from '@/shared/components/ui/button'
import { Badge } from '@/shared/components/ui/badge'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/components/ui/tabs'
import { PafDigitalCard } from '@/modules/paf/components/card/PafDigitalCard'
import { PafCardPrintSheet } from '@/modules/paf/components/card/PafCardPrintSheet'
import { PafCardFormatter } from '@/modules/paf/services/PafCardFormatter'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import { citizenConfig } from '@/core/config/citizen.config'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'

export interface CitizenFamilyViewProps {
  citizen: {
    id: string
    full_name: string
    pan_last4?: string | null
    pan_number?: string | null
    kyc_status?: string | null
  }
  initialFamilies: any[]
}

export function CitizenFamilyView({ citizen, initialFamilies }: CitizenFamilyViewProps) {
  const t = useAppTranslation('citizen')
  const [activeTab, setActiveTab] = useState<'roster' | 'assets' | 'card' | 'docket'>('roster')
  const [selectedFamilyIndex, setSelectedFamilyIndex] = useState(0)
  const [isCopied, setIsCopied] = useState(false)
  const [cardSide, setCardSide] = useState<'front' | 'back' | 'both'>('front')
  const [isFlipping, setIsFlipping] = useState(false)

  const pafFamily = initialFamilies[selectedFamilyIndex] || null

  const handleCopyPafId = () => {
    if (!pafFamily?.paf_id) return
    navigator.clipboard.writeText(pafFamily.paf_id)
    setIsCopied(true)
    toast.success('PAF Identification copied to clipboard')
    setTimeout(() => setIsCopied(false), 2000)
  }

  const handleFlipCard = () => {
    setIsFlipping(true)
    setCardSide((prev) => (prev === 'front' ? 'back' : 'front'))
    setTimeout(() => setIsFlipping(false), 300)
  }

  // Handle empty census state
  if (!pafFamily) {
    return (
      <div className="mx-auto max-w-7xl w-full px-4 py-8 sm:py-12 sm:px-6 lg:px-8">
        {/* Breadcrumb Navigation */}
        <nav className="flex items-center gap-2 text-xs text-muted-foreground mb-6" aria-label="Breadcrumb">
          <Link href="/citizen" className="hover:text-foreground transition-colors flex items-center gap-1">
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Home</span>
          </Link>
          <ChevronRight className="h-3.5 w-3.5" />
          <span className="text-foreground font-medium">PAF Family &amp; Asset Census</span>
        </nav>

        <div className="rounded-2xl border border-dashed border-border bg-card p-12 text-center shadow-xs">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-warning-500/10 text-warning-600 dark:text-warning-400 mb-4">
            <AlertCircle className="h-8 w-8" />
          </div>
          <h2 className="text-xl font-bold text-foreground">
            No PAF Family Census Linked Yet
          </h2>
          <p className="mx-auto mt-2 max-w-lg text-sm text-muted-foreground">
            Your identity (PAN •••• {citizen.pan_last4 || '—'}) is verified, but no Project Affected Family (PAF) census record has been linked to your account yet.
          </p>

          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Button asChild variant="default" className="bg-success-600 hover:bg-success-700 text-white">
              <Link href="/citizen">
                Return to Citizen Dashboard
              </Link>
            </Button>
            <Button asChild variant="outline">
              <a href={`tel:${citizenConfig.contact.tollFreeHelpline.replace(/[^0-9]/g, '')}`}>
                <Phone className="h-4 w-4 mr-2" />
                Contact Helpline ({citizenConfig.contact.tollFreeHelpline})
              </a>
            </Button>
          </div>
        </div>
      </div>
    )
  }

  const card = pafFamily.card || null
  const members = pafFamily.members || []
  const assets = pafFamily.assets || []
  const formattedCardData = PafCardFormatter.formatCard(pafFamily, card)

  const totalMembers = members.length
  const dependentCount = members.filter((m: any) => m.is_dependent).length
  const nomineeCount = members.filter((m: any) => !!m.pan_last4).length
  const totalAssets = assets.length

  return (
    <div className="mx-auto max-w-7xl w-full px-4 py-6 sm:py-8 sm:px-6 lg:px-8 space-y-6 sm:space-y-8">
      {/* 1. Breadcrumb Navigation */}
      <nav className="flex items-center gap-2 text-xs text-muted-foreground" aria-label="Breadcrumb">
        <Link
          href="/citizen"
          className="hover:text-foreground transition-colors flex items-center gap-1 font-medium"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Home</span>
        </Link>
        <ChevronRight className="h-3.5 w-3.5 text-muted-400" />
        <span className="text-foreground font-semibold">
          PAF Family &amp; Asset Census
        </span>
      </nav>

      {/* 2. Hero Header */}
      <div className="rounded-2xl border border-border/70 bg-gradient-to-br from-slate-900 via-slate-900 to-brand-foreground-strong p-6 sm:p-8 text-white shadow-md relative overflow-hidden">
        {/* Subtle decorative background watermark */}
        <div className="absolute right-4 -bottom-6 opacity-10 pointer-events-none">
          <Building2 className="w-56 h-56 text-white" />
        </div>

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <Badge
                variant="outline"
                className="bg-success-950/60 text-success-300 border-success-500/40 text-xs px-2.5 py-0.5 gap-1.5 font-semibold"
              >
                <Lock className="w-3 h-3 text-success-400" />
                Census {pafFamily.census_state || 'LOCKED'}
              </Badge>

              <Badge
                variant="outline"
                className="bg-brand-950/60 text-brand-300 border-brand-500/40 text-xs px-2.5 py-0.5 font-semibold"
              >
                {pafFamily.category || 'LANDOWNER'}
              </Badge>

              <div className="flex items-center gap-1 rounded bg-muted-800/80 px-2 py-0.5 text-xs text-muted-300 border border-muted-700 font-mono">
                <span>PAF:</span>
                <span className="font-bold text-white tracking-wider">
                  {PafCardFormatter.formatDisplay(pafFamily.paf_id)}
                </span>
                <button
                  onClick={handleCopyPafId}
                  className="ml-1 p-0.5 hover:text-success-300 transition-colors"
                  title="Copy PAF ID"
                  aria-label="Copy PAF ID"
                >
                  {isCopied ? <Check className="h-3.5 w-3.5 text-success-400" /> : <Copy className="h-3.5 w-3.5" />}
                </button>
              </div>
            </div>

            <div>
              <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white flex items-center gap-2">
                <span>{pafFamily.family_head_name}</span>
              </h1>
              <p className="text-xs sm:text-sm text-muted-300 mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                <span>Project Code: <strong className="text-white font-mono">{pafFamily.proj_cd || 'ECL/4101/4103/0001'}</strong></span>
                <span>•</span>
                <span>Colliery: <strong className="text-white">Bankola Area (4103)</strong></span>
                <span>•</span>
                <span>R&amp;R Mandate: <strong className="text-white">CBA (A&amp;D) Act 1957</strong></span>
              </p>
            </div>
          </div>

          {/* Quick Action Buttons */}
          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              onClick={() => setActiveTab('docket')}
              variant="outline"
              className="bg-white/10 hover:bg-white/20 text-white border-white/20 text-xs gap-1.5 shadow-xs"
            >
              <Printer className="w-3.5 h-3.5 text-success-300" />
              <span>Print A4 Docket</span>
            </Button>
            <Button
              onClick={() => setActiveTab('card')}
              className="bg-success-600 hover:bg-success-500 text-white text-xs gap-1.5 shadow-xs"
            >
              <CreditCard className="w-3.5 h-3.5" />
              <span>View Digital Card</span>
            </Button>
          </div>
        </div>

        {/* Hero Quick Statistics Bar */}
        <div className="mt-6 pt-5 border-t border-muted-800/80 grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
          <div>
            <span className="text-muted-400 block text-xs">Total Members</span>
            <span className="text-lg font-bold text-white mt-0.5 block">{totalMembers} Members</span>
          </div>
          <div>
            <span className="text-muted-400 block text-xs">Statutory Dependents</span>
            <span className="text-lg font-bold text-success-400 mt-0.5 block">{dependentCount} Dependents</span>
          </div>
          <div>
            <span className="text-muted-400 block text-xs">Surveyed Assets</span>
            <span className="text-lg font-bold text-warning-400 mt-0.5 block">{totalAssets} Verified</span>
          </div>
          <div>
            <span className="text-muted-400 block text-xs">Digital Card Status</span>
            <span className="text-lg font-bold text-brand-300 mt-0.5 block">
              {card ? 'Active Credential' : 'Issued'}
            </span>
          </div>
        </div>
      </div>

      {/* 3. Multi-Tab Workspace */}
      <Tabs value={activeTab} onValueChange={(val) => setActiveTab(val as any)} className="w-full space-y-6">
        <TabsList className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 w-full lg:w-auto max-w-4xl h-auto p-1.5 gap-1.5 bg-muted/60 border border-border/70 rounded-xl shadow-2xs">
          <TabsTrigger
            value="roster"
            className="h-10 px-3.5 text-xs sm:text-sm font-semibold gap-2 rounded-lg data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-xs"
          >
            <Users className="w-4 h-4 text-brand-600 dark:text-brand-400 shrink-0" />
            <span>Family Roster ({totalMembers})</span>
          </TabsTrigger>
          <TabsTrigger
            value="assets"
            className="h-10 px-3.5 text-xs sm:text-sm font-semibold gap-2 rounded-lg data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-xs"
          >
            <Home className="w-4 h-4 text-warning-600 dark:text-warning-400 shrink-0" />
            <span>Structures &amp; Assets ({totalAssets})</span>
          </TabsTrigger>
          <TabsTrigger
            value="card"
            className="h-10 px-3.5 text-xs sm:text-sm font-semibold gap-2 rounded-lg data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-xs"
          >
            <CreditCard className="w-4 h-4 text-info-600 dark:text-info-400 shrink-0" />
            <span>Digital PAF Card</span>
          </TabsTrigger>
          <TabsTrigger
            value="docket"
            className="h-10 px-3.5 text-xs sm:text-sm font-semibold gap-2 rounded-lg data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-xs"
          >
            <Printer className="w-4 h-4 text-success-600 dark:text-success-400 shrink-0" />
            <span>A4 Printable Docket</span>
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: STATUTORY FAMILY ROSTER */}
        <TabsContent value="roster" className="space-y-4 m-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-ring">
          <div className="rounded-xl border border-border/70 bg-card overflow-hidden shadow-2xs">
            <div className="bg-muted/40 px-4 py-3 border-b border-border/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                  <Users className="w-4 h-4 text-brand-600 dark:text-brand-400" />
                  Statutory Family Members &amp; Nominee Registry
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Verified under Coal Bearing Areas (A&amp;D) Act R&amp;R Census Clause 3
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <Badge variant="outline" className="border-brand-300 text-brand-800 dark:border-brand-800 dark:text-brand-300">
                  {dependentCount} Dependents
                </Badge>
                <Badge variant="outline" className="border-brand-soft-ring text-brand-foreground-strong dark:border-brand-foreground-strong dark:text-brand-soft">
                  {nomineeCount} Nominees
                </Badge>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-muted/20 text-muted-foreground border-b border-border/60">
                  <tr>
                    <th className="py-3 px-4 font-semibold">Member Name</th>
                    <th className="py-3 px-4 font-semibold">Relationship</th>
                    <th className="py-3 px-4 font-semibold">Age</th>
                    <th className="py-3 px-4 font-semibold">Gender</th>
                    <th className="py-3 px-4 font-semibold">Aadhaar (Last 4)</th>
                    <th className="py-3 px-4 font-semibold">Dependency Status</th>
                    <th className="py-3 px-4 font-semibold">Nominee Role</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {members.map((m: any, idx: number) => (
                    <tr key={m.member_id || idx} className="hover:bg-muted/30 transition-colors">
                      <td className="py-3 px-4 font-semibold text-foreground">
                        {m.member_name}
                      </td>
                      <td className="py-3 px-4">
                        <Badge variant="outline" className="text-xs font-normal">
                          {m.relation}
                        </Badge>
                      </td>
                      <td className="py-3 px-4 text-muted-700 dark:text-muted-300">
                        {m.age} yrs
                      </td>
                      <td className="py-3 px-4 text-muted-700 dark:text-muted-300">
                        {m.gender === 'M' ? 'Male' : m.gender === 'F' ? 'Female' : m.gender}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs">
                        {m.aadhaar_last4 ? `•••• ${m.aadhaar_last4}` : '—'}
                      </td>
                      <td className="py-3 px-4">
                        {m.is_dependent ? (
                          <span className="inline-flex items-center gap-1 text-xs text-success-600 dark:text-success-400 font-semibold">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Dependent
                          </span>
                        ) : (
                          <span className="text-muted-foreground text-xs">Independent</span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        {m.pan_last4 ? (
                          <Badge className="text-xs bg-brand-soft text-brand-foreground-strong hover:bg-brand-soft dark:bg-brand-foreground-strong dark:text-brand-soft border border-brand-soft-ring dark:border-brand-foreground-strong">
                            Nominee (PAN ••••{m.pan_last4})
                          </Badge>
                        ) : (
                          <span className="text-muted-foreground text-xs">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </TabsContent>

        {/* TAB 2: SURVEYED STRUCTURES & ASSETS */}
        <TabsContent value="assets" className="space-y-4 m-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-ring">
          <div className="rounded-xl border border-border/70 bg-card overflow-hidden shadow-2xs">
            <div className="bg-muted/40 px-4 py-3 border-b border-border/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                  <Home className="w-4 h-4 text-warning-600 dark:text-warning-400" />
                  Field-Surveyed Homesteads, Structures &amp; Immovable Assets
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Locked for R&amp;R award determination and valuation under CBA Act Section 13
                </p>
              </div>
              <Badge variant="outline" className="border-warning-300 text-warning-800 dark:border-warning-800 dark:text-warning-300 text-xs">
                {totalAssets} Verified Assets
              </Badge>
            </div>

            {assets.length === 0 ? (
              <div className="p-8 text-center text-muted-foreground text-xs">
                No immovable structures or trees recorded in this census docket.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-border/60">
                {assets.map((ast: any, idx: number) => (
                  <div key={ast.asset_id || idx} className="p-4 space-y-2 hover:bg-muted/20 transition-colors">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                        {ast.asset_class}
                      </span>
                      <Badge variant="outline" className="text-xs">
                        {ast.asset_type}
                      </Badge>
                    </div>
                    <p className="text-sm font-bold text-foreground line-clamp-2">
                      {ast.description}
                    </p>
                    <div className="text-xs text-muted-foreground space-y-1">
                      <p>
                        Quantity: <strong className="text-foreground">{ast.quantity} {ast.unit}</strong>
                      </p>
                      {ast.dimensions && (
                        <p className="font-mono text-xs">
                          Dimensions: {typeof ast.dimensions === 'object' ? JSON.stringify(ast.dimensions) : String(ast.dimensions)}
                        </p>
                      )}
                    </div>
                    <div className="pt-2 flex items-center gap-1.5 text-xs text-success-600 dark:text-success-400 font-medium">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Statutory Valuation Locked</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </TabsContent>

        {/* TAB 3: DIGITAL PAF CARD */}
        <TabsContent value="card" className="space-y-4 m-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-ring">
          <div className="rounded-xl border border-border/70 bg-card p-6 shadow-2xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-border/60">
              <div>
                <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                  <CreditCard className="w-4 h-4 text-info-600 dark:text-info-400" />
                  Official CR-80 Digital PAF Identity Card
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Official tamper-evident biometric &amp; demographic credential issued under ECL R&amp;R Policy
                </p>
              </div>

              {/* 3D Flip & View Mode Controls */}
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleFlipCard}
                  className="gap-1.5 text-xs border-info-300 text-info-700 hover:bg-info-50 dark:border-info-800 dark:text-info-300 dark:hover:bg-info-950/40"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  <span>Flip Card (3D)</span>
                </Button>

                <div className="flex rounded-lg border border-border p-0.5 bg-muted/40">
                  <button
                    onClick={() => setCardSide('front')}
                    className={cn(
                      'px-2.5 py-1 text-xs rounded-md font-medium transition-colors',
                      cardSide === 'front' ? 'bg-card text-foreground shadow-2xs' : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    Front
                  </button>
                  <button
                    onClick={() => setCardSide('back')}
                    className={cn(
                      'px-2.5 py-1 text-xs rounded-md font-medium transition-colors',
                      cardSide === 'back' ? 'bg-card text-foreground shadow-2xs' : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    Back
                  </button>
                  <button
                    onClick={() => setCardSide('both')}
                    className={cn(
                      'px-2.5 py-1 text-xs rounded-md font-medium transition-colors',
                      cardSide === 'both' ? 'bg-card text-foreground shadow-2xs' : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    Both Sides
                  </button>
                </div>
              </div>
            </div>

            {/* Interactive Card Presentation Stage */}
            <div className="py-8 flex flex-col items-center justify-center bg-muted-50/50 dark:bg-muted-900/40 rounded-xl my-4 border border-border/40 overflow-x-auto w-full max-w-full px-2 sm:px-4">
              <div className={cn('transition-transform duration-300 max-w-full', isFlipping && 'scale-95')}>
                <PafDigitalCard cardData={formattedCardData} side={cardSide} />
              </div>

              <div className="mt-6 flex flex-wrap items-center justify-center gap-3 text-xs text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-warning-500" />
                  ISO CR-80 Standard Dimensions: 85.6mm × 53.98mm
                </span>
                <span>•</span>
                <span className="flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-success-500" />
                  Encrypted QR Statutory Payload
                </span>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-muted/40 border border-border/60 text-xs">
              <div className="flex items-center gap-2 text-muted-foreground">
                <ShieldCheck className="w-4 h-4 text-success-600 dark:text-success-400 shrink-0" />
                <span>
                  This credential is statutory proof of PAF status for land loser employment, monetary grant, and resettlement plot allocation.
                </span>
              </div>
              <Button
                size="sm"
                onClick={() => setActiveTab('docket')}
                className="gap-1.5 text-xs bg-success-600 hover:bg-success-700 text-white shrink-0"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Download Printable A4 Sheet</span>
              </Button>
            </div>
          </div>
        </TabsContent>

        {/* TAB 4: OFFICIAL A4 PRINTABLE DOCKET & PDF EXPORT */}
        <TabsContent value="docket" className="space-y-4 m-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-ring">
          <div className="border border-border/70 rounded-2xl overflow-x-auto p-4 sm:p-8 bg-white dark:bg-muted-950 shadow-md w-full">
            <PafCardPrintSheet cardData={formattedCardData} />
          </div>
        </TabsContent>
      </Tabs>
    </div>
  )
}
