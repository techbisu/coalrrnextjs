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
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'

export interface CitizenPafModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  pafFamily: any
}

export function CitizenPafModal({ open, onOpenChange, pafFamily }: CitizenPafModalProps) {
  const [activeTab, setActiveTab] = useState<'roster' | 'card' | 'print'>('roster')
  const t = useAppTranslation('citizen')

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
              <div className="p-2.5 bg-brand-100 dark:bg-brand-950 text-brand-700 dark:text-brand-300 rounded-xl">
                <Users className="w-5 h-5" />
              </div>
              <div>
                <DialogTitle className="text-base font-bold text-foreground">
                  {t('paf.modal.title', { name: pafFamily.family_head_name })}
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground">
                  {t('paf.modal.desc')}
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
                {t('paf.print_pdf')}
              </Button>
              <Badge variant="outline" className="bg-success-50 text-success-800 border-success-300 dark:bg-success-950/60 dark:text-success-300 gap-1 text-xs">
                <Lock className="w-3 h-3" />
                Census {pafFamily.census_state || t('paf.locked')}
              </Badge>
            </div>
          </div>
        </DialogHeader>

        <div className="py-2">
          {/* Header Summary Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
            <div className="rounded-lg border border-border/70 bg-card p-3 shadow-2xs">
              <p className="text-xs font-medium text-muted-foreground">{t('paf.paf_id')}</p>
              <p className="text-sm font-bold font-mono text-foreground mt-0.5">
                {PafCardFormatter.formatDisplay(pafFamily.paf_id)}
              </p>
            </div>
            <div className="rounded-lg border border-border/70 bg-card p-3 shadow-2xs">
              <p className="text-xs font-medium text-muted-foreground">{t('paf.category')}</p>
              <p className="text-sm font-bold text-foreground mt-0.5">
                {pafFamily.category || 'LANDOWNER'}
              </p>
            </div>
            <div className="rounded-lg border border-border/70 bg-card p-3 shadow-2xs">
              <p className="text-xs font-medium text-muted-foreground">{t('paf.family_head')}</p>
              <p className="text-sm font-bold text-foreground mt-0.5">
                {pafFamily.family_head_name}
              </p>
            </div>
            <div className="rounded-lg border border-border/70 bg-card p-3 shadow-2xs">
              <p className="text-xs font-medium text-muted-foreground">{t('paf.colliery')}</p>
              <p className="text-sm font-bold text-foreground mt-0.5 truncate" title={pafFamily.proj_cd}>
                {pafFamily.proj_cd || 'Bankola (4103)'}
              </p>
            </div>
          </div>

          <Tabs value={activeTab} onValueChange={(val) => setActiveTab(val as any)}>
            <TabsList className="flex w-full overflow-x-auto sm:grid sm:grid-cols-3 mb-4">
              <TabsTrigger value="roster" className="text-xs gap-1.5">
                <Users className="w-3.5 h-3.5" />
                {t('paf.tab_roster', { count: members.length })}
              </TabsTrigger>
              <TabsTrigger value="card" className="text-xs gap-1.5">
                <CreditCard className="w-3.5 h-3.5" />
                {t('paf.tab_card')}
              </TabsTrigger>
              <TabsTrigger value="print" className="text-xs gap-1.5">
                <Printer className="w-3.5 h-3.5" />
                {t('paf.tab_print')}
              </TabsTrigger>
            </TabsList>

            {/* TAB 1: FAMILY ROSTER */}
            <TabsContent value="roster" className="space-y-4 m-0">
              <div className="rounded-xl border border-border/60 bg-card overflow-hidden shadow-2xs">
                <div className="bg-muted/40 px-4 py-2.5 border-b border-border/60 flex items-center justify-between">
                  <h4 className="text-xs font-semibold text-foreground flex items-center gap-2">
                    <Users className="w-3.5 h-3.5 text-brand-600" />
                    {t('paf.roster_title', { count: members.length })}
                  </h4>
                  <span className="text-xs text-muted-foreground">
                    {t('paf.roster_verified')}
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-muted/20 text-muted-foreground border-b border-border/60">
                      <tr>
                        <th className="py-2.5 px-3 font-semibold">{t('paf.table.member_name')}</th>
                        <th className="py-2.5 px-3 font-semibold">{t('paf.table.relationship')}</th>
                        <th className="py-2.5 px-3 font-semibold">{t('paf.table.age')}</th>
                        <th className="py-2.5 px-3 font-semibold">{t('paf.table.gender')}</th>
                        <th className="py-2.5 px-3 font-semibold">{t('paf.table.aadhaar')}</th>
                        <th className="py-2.5 px-3 font-semibold">{t('paf.table.dependency')}</th>
                        <th className="py-2.5 px-3 font-semibold">{t('paf.table.nominee_role')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {members.map((m: any, idx: number) => (
                        <tr key={m.member_id || idx} className="hover:bg-muted/30 transition-colors">
                          <td className="py-2.5 px-3 font-medium text-foreground">
                            {m.member_name}
                          </td>
                          <td className="py-2.5 px-3">
                            <Badge variant="outline" className="text-xs font-normal">
                              {m.relation}
                            </Badge>
                          </td>
                          <td className="py-2.5 px-3">{m.age} {t('paf.years')}</td>
                          <td className="py-2.5 px-3">{m.gender === 'M' ? t('paf.male') : m.gender === 'F' ? t('paf.female') : m.gender}</td>
                          <td className="py-2.5 px-3 font-mono text-xs">
                            {m.aadhaar_last4 ? `•••• ${m.aadhaar_last4}` : '—'}
                          </td>
                          <td className="py-2.5 px-3">
                            {m.is_dependent ? (
                              <span className="inline-flex items-center gap-1 text-xs text-success-600 dark:text-success-400 font-medium">
                                <CheckCircle2 className="w-3 h-3" /> {t('paf.dependent')}
                              </span>
                            ) : (
                              <span className="text-muted-foreground text-xs">{t('paf.independent')}</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3">
                            {m.pan_last4 ? (
                              <Badge className="text-xs bg-brand-soft text-brand-foreground-strong hover:bg-brand-soft dark:bg-brand-foreground-strong dark:text-brand-soft border border-brand-soft-ring">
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

              {/* Verified Assets Grid */}
              {assets.length > 0 && (
                <div className="rounded-xl border border-border/60 bg-card overflow-hidden shadow-2xs">
                  <div className="bg-muted/40 px-4 py-2.5 border-b border-border/60 flex items-center justify-between">
                    <h4 className="text-xs font-semibold text-foreground flex items-center gap-2">
                      <Home className="w-3.5 h-3.5 text-warning-600" />
                      {t('paf.assets_title', { count: assets.length })}
                    </h4>
                    <span className="text-xs text-muted-foreground">
                      {t('paf.assets_locked')}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-border/60">
                    {assets.map((ast: any, idx: number) => (
                      <div key={ast.asset_id || idx} className="p-3.5 space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                            {ast.asset_class}
                          </span>
                          <Badge variant="outline" className="text-xs">
                            {ast.asset_type}
                          </Badge>
                        </div>
                        <p className="text-xs font-semibold text-foreground line-clamp-1">
                          {ast.description}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {t('paf.quantity')}: <span className="font-semibold text-foreground">{ast.quantity} {ast.unit}</span>
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </TabsContent>

            {/* TAB 2: DIGITAL PAF CARD */}
            <TabsContent value="card" className="space-y-4 m-0">
              <div className="flex justify-center p-4 bg-muted-50/50 dark:bg-muted-900/30 rounded-xl border border-border/60">
                <PafDigitalCard cardData={formattedCardData} side="both" />
              </div>
              <div className="flex items-center justify-between p-3 rounded-lg bg-muted/40 border border-border/60 text-xs">
                <div className="flex items-center gap-2 text-muted-foreground">
                  <ShieldCheck className="w-4 h-4 text-success-600" />
                  <span>{t('paf.card_credential')}</span>
                </div>
                <Button size="sm" onClick={handlePrint} className="gap-1.5 text-xs">
                  <Printer className="w-3.5 h-3.5" />
                  {t('paf.print_card')}
                </Button>
              </div>
            </TabsContent>

            {/* TAB 3: A4 PRINT DOCKET */}
            <TabsContent value="print" className="space-y-4 m-0">
              <div className="border border-border/70 rounded-xl overflow-hidden p-4 bg-white dark:bg-muted-950">
                <PafCardPrintSheet cardData={formattedCardData} />
              </div>
            </TabsContent>
          </Tabs>
        </div>
      </DialogContent>
    </Dialog>
  )
}

