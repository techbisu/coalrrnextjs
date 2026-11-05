'use client'

import React, { useState } from 'react'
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
} from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/shared/components/ui/dialog'
import { Button } from '@/shared/components/ui/button'
import { Badge } from '@/shared/components/ui/badge'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/components/ui/tabs'
import { PafDigitalCard } from '@/modules/paf/components/card/PafDigitalCard'
import { PafCardPrintSheet } from '@/modules/paf/components/card/PafCardPrintSheet'
import { PafCardFormatter } from '@/modules/paf/services/PafCardFormatter'

export interface CitizenPafModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  pafFamily: any
}

export function CitizenPafModal({ open, onOpenChange, pafFamily }: CitizenPafModalProps) {
  const [activeTab, setActiveTab] = useState<'roster' | 'card' | 'print'>('roster')

  if (!pafFamily) return null

  const card = pafFamily.card
  const members = pafFamily.members || []
  const assets = pafFamily.assets || []
  const formattedCardData = PafCardFormatter.formatCard(pafFamily, card)

  const handlePrint = () => {
    setActiveTab('print')
    setTimeout(() => {
      window.print()
    }, 150)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[92vh] overflow-y-auto p-6">
        <DialogHeader className="border-b pb-4">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-teal-100 dark:bg-teal-950 text-teal-700 dark:text-teal-300 rounded-xl">
                <Users className="w-5 h-5" />
              </div>
              <div>
                <DialogTitle className="text-base font-bold text-foreground">
                  M6: PAF Census &amp; Family Roster — {pafFamily.family_head_name}
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground">
                  Project Affected Family (PAF) census, statutory member roster, verified assets &amp; digital identification card.
                </DialogDescription>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={handlePrint}
                className="gap-1.5 text-xs shadow-xs"
              >
                <Printer className="w-3.5 h-3.5" />
                Print / Save PDF
              </Button>
              <Badge variant="outline" className="bg-emerald-50 text-emerald-800 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 gap-1 text-xs">
                <Lock className="w-3 h-3" />
                Census {pafFamily.census_state || 'LOCKED'}
              </Badge>
            </div>
          </div>
        </DialogHeader>

        <div className="py-2">
          {/* Header Summary Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
            <div className="rounded-lg border border-border/70 bg-card p-3 shadow-2xs">
              <p className="text-[11px] font-medium text-muted-foreground">PAF Identification</p>
              <p className="text-sm font-bold font-mono text-foreground mt-0.5">
                {PafCardFormatter.formatDisplay(pafFamily.paf_id)}
              </p>
            </div>
            <div className="rounded-lg border border-border/70 bg-card p-3 shadow-2xs">
              <p className="text-[11px] font-medium text-muted-foreground">Census Category</p>
              <p className="text-sm font-bold text-foreground mt-0.5">
                {pafFamily.category || 'LANDOWNER'}
              </p>
            </div>
            <div className="rounded-lg border border-border/70 bg-card p-3 shadow-2xs">
              <p className="text-[11px] font-medium text-muted-foreground">Family Head</p>
              <p className="text-sm font-bold text-foreground mt-0.5">
                {pafFamily.family_head_name}
              </p>
            </div>
            <div className="rounded-lg border border-border/70 bg-card p-3 shadow-2xs">
              <p className="text-[11px] font-medium text-muted-foreground">Colliery / Mine</p>
              <p className="text-sm font-bold text-foreground mt-0.5 truncate" title={pafFamily.proj_cd}>
                {pafFamily.proj_cd || 'Bankola (4103)'}
              </p>
            </div>
          </div>

          <Tabs value={activeTab} onValueChange={(val) => setActiveTab(val as any)}>
            <TabsList className="grid w-full sm:w-[420px] grid-cols-3 mb-4">
              <TabsTrigger value="roster" className="text-xs gap-1.5">
                <Users className="w-3.5 h-3.5" />
                Family Roster ({members.length})
              </TabsTrigger>
              <TabsTrigger value="card" className="text-xs gap-1.5">
                <CreditCard className="w-3.5 h-3.5" />
                Digital PAF Card
              </TabsTrigger>
              <TabsTrigger value="print" className="text-xs gap-1.5">
                <Printer className="w-3.5 h-3.5" />
                A4 Docket
              </TabsTrigger>
            </TabsList>

            {/* TAB 1: FAMILY ROSTER */}
            <TabsContent value="roster" className="space-y-4 m-0">
              <div className="rounded-xl border border-border/60 bg-card overflow-hidden shadow-2xs">
                <div className="bg-muted/40 px-4 py-2.5 border-b border-border/60 flex items-center justify-between">
                  <h4 className="text-xs font-semibold text-foreground flex items-center gap-2">
                    <Users className="w-3.5 h-3.5 text-teal-600" />
                    Statutory Family Members &amp; Nominees ({members.length})
                  </h4>
                  <span className="text-[11px] text-muted-foreground">
                    Verified under CL-3 R&amp;R Census
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-muted/20 text-muted-foreground border-b border-border/60">
                      <tr>
                        <th className="py-2.5 px-3 font-semibold">Member Name</th>
                        <th className="py-2.5 px-3 font-semibold">Relationship</th>
                        <th className="py-2.5 px-3 font-semibold">Age</th>
                        <th className="py-2.5 px-3 font-semibold">Gender</th>
                        <th className="py-2.5 px-3 font-semibold">Aadhaar (Last 4)</th>
                        <th className="py-2.5 px-3 font-semibold">Dependency</th>
                        <th className="py-2.5 px-3 font-semibold">Nominee Role</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {members.map((m: any, idx: number) => (
                        <tr key={m.member_id || idx} className="hover:bg-muted/30 transition-colors">
                          <td className="py-2.5 px-3 font-medium text-foreground">
                            {m.member_name}
                          </td>
                          <td className="py-2.5 px-3">
                            <Badge variant="outline" className="text-[10px] font-normal">
                              {m.relation}
                            </Badge>
                          </td>
                          <td className="py-2.5 px-3">{m.age} yrs</td>
                          <td className="py-2.5 px-3">{m.gender === 'M' ? 'Male' : m.gender === 'F' ? 'Female' : m.gender}</td>
                          <td className="py-2.5 px-3 font-mono text-[11px]">
                            {m.aadhaar_last4 ? `•••• ${m.aadhaar_last4}` : '—'}
                          </td>
                          <td className="py-2.5 px-3">
                            {m.is_dependent ? (
                              <span className="inline-flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
                                <CheckCircle2 className="w-3 h-3" /> Dependent
                              </span>
                            ) : (
                              <span className="text-muted-foreground text-[11px]">Independent</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3">
                            {m.pan_last4 ? (
                              <Badge className="text-[10px] bg-purple-100 text-purple-800 hover:bg-purple-100 dark:bg-purple-950 dark:text-purple-300 border border-purple-300">
                                Nominee (PAN ••••{m.pan_last4})
                              </Badge>
                            ) : (
                              <span className="text-muted-foreground text-[11px]">—</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Verified Assets Grid */}
              {assets.length > 0 && (
                <div className="rounded-xl border border-border/60 bg-card overflow-hidden shadow-2xs">
                  <div className="bg-muted/40 px-4 py-2.5 border-b border-border/60 flex items-center justify-between">
                    <h4 className="text-xs font-semibold text-foreground flex items-center gap-2">
                      <Home className="w-3.5 h-3.5 text-amber-600" />
                      Field-Surveyed &amp; Verified Assets ({assets.length})
                    </h4>
                    <span className="text-[11px] text-muted-foreground">
                      Locked for R&amp;R award determination
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-border/60">
                    {assets.map((ast: any, idx: number) => (
                      <div key={ast.asset_id || idx} className="p-3.5 space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                            {ast.asset_class}
                          </span>
                          <Badge variant="outline" className="text-[10px]">
                            {ast.asset_type}
                          </Badge>
                        </div>
                        <p className="text-xs font-semibold text-foreground line-clamp-1">
                          {ast.description}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Quantity: <span className="font-semibold text-foreground">{ast.quantity} {ast.unit}</span>
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </TabsContent>

            {/* TAB 2: DIGITAL PAF CARD */}
            <TabsContent value="card" className="space-y-4 m-0">
              <div className="flex justify-center p-4 bg-slate-50/50 dark:bg-slate-900/30 rounded-xl border border-border/60">
                <PafDigitalCard cardData={formattedCardData} side="both" />
              </div>
              <div className="flex items-center justify-between p-3 rounded-lg bg-muted/40 border border-border/60 text-xs">
                <div className="flex items-center gap-2 text-muted-foreground">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  <span>Official CR-80 PVC credential issued under ECL Land &amp; R&amp;R Policy.</span>
                </div>
                <Button size="sm" onClick={handlePrint} className="gap-1.5 text-xs">
                  <Printer className="w-3.5 h-3.5" />
                  Print / Save Card
                </Button>
              </div>
            </TabsContent>

            {/* TAB 3: A4 PRINT DOCKET */}
            <TabsContent value="print" className="space-y-4 m-0">
              <div className="border border-border/70 rounded-xl overflow-hidden p-4 bg-white dark:bg-slate-950">
                <PafCardPrintSheet cardData={formattedCardData} />
              </div>
            </TabsContent>
          </Tabs>
        </div>
      </DialogContent>
    </Dialog>
  )
}

