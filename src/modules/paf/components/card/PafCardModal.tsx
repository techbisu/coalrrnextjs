'use client'

import React, { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useTranslations } from 'next-intl'
import { CreditCard, Printer, FileText, CheckCircle2, X, Loader2 } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/shared/components/ui/dialog'
import { Button } from '@/shared/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/components/ui/tabs'
import { PafDigitalCard } from './PafDigitalCard'
import { PafCardPrintSheet } from './PafCardPrintSheet'
import { PafCardFormatter, type FormattedPafCardData } from '@/modules/paf/services/PafCardFormatter'

export interface PafCardModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  family: any
  card?: any
}

export function PafCardModal({
  open,
  onOpenChange,
  family,
  card,
}: PafCardModalProps) {
  const t = useTranslations('paf_census')
  const [activeTab, setActiveTab] = useState<'preview' | 'a4'>('preview')

  const { data: cardApiData, isLoading: loadingCard } = useQuery({
    queryKey: ['paf-card-api', family?.paf_id],
    queryFn: async () => {
      const res = await fetch(`/api/paf/family/${family.paf_id}/card`)
      if (!res.ok) return null
      return res.json()
    },
    enabled: open && !!family?.paf_id,
  })

  if (!family) return null

  const resolvedCard = cardApiData?.card || card
  const formattedData: FormattedPafCardData =
    cardApiData?.formattedCard || PafCardFormatter.formatCard(family, resolvedCard)

  const handleDirectPrint = () => {
    setActiveTab('a4')
    setTimeout(() => {
      window.print()
    }, 150)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[96vw] sm:max-w-[95vw] lg:max-w-[1280px] xl:max-w-[1440px] w-full max-h-[96vh] h-[95vh] flex flex-col p-0 overflow-hidden rounded-2xl border-slate-200 dark:border-slate-800 shadow-2xl bg-background">
        <DialogHeader className="px-6 py-4 border-b shrink-0 bg-background/95 backdrop-blur z-20">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300 rounded-xl">
                <CreditCard className="w-5 h-5" />
              </div>
              <div>
                <DialogTitle className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                  {t('card.modal_title', {
                    holderName: formattedData.holderName || family.family_head_name || '',
                    defaultMessage: 'PAF Identity Card — {holderName}',
                  })}
                </DialogTitle>
                <DialogDescription className="text-xs text-slate-500">
                  {t('card.modal_desc', { defaultMessage: 'Statutory CR-80 identification card with security verification token and A4 cutting docket.' })}
                </DialogDescription>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Button
                variant="default"
                size="sm"
                onClick={handleDirectPrint}
                className="gap-1.5 text-xs bg-primary text-primary-foreground hover:bg-primary/90 shadow-sm"
              >
                <Printer className="w-3.5 h-3.5" />
                {t('card.print_save_pdf', { defaultMessage: 'Print / Save PDF' })}
              </Button>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {formattedData.cardStatus} ({formattedData.cardType})
              </span>
            </div>
          </div>
        </DialogHeader>

        <Tabs value={activeTab} onValueChange={(val) => setActiveTab(val as 'preview' | 'a4')} className="flex-1 flex flex-col min-h-0 overflow-hidden">
          <div className="px-6 py-2.5 border-b bg-muted/40 shrink-0 flex items-center justify-between flex-wrap gap-2">
            <TabsList className="grid w-[320px] grid-cols-2">
              <TabsTrigger value="preview" className="text-xs gap-1.5">
                <CreditCard className="w-3.5 h-3.5" />
                {t('card.tab_interactive', { defaultMessage: 'Interactive Card' })}
              </TabsTrigger>
              <TabsTrigger value="a4" className="text-xs gap-1.5">
                <Printer className="w-3.5 h-3.5" />
                {t('card.tab_a4', { defaultMessage: 'A4 Printable Docket' })}
              </TabsTrigger>
            </TabsList>

            {activeTab === 'preview' && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setActiveTab('a4')}
                className="gap-2 text-xs"
              >
                <Printer className="w-3.5 h-3.5 text-blue-600" />
                {t('card.print_download_a4', { defaultMessage: 'Print / Download A4 Page' })}
              </Button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-100/70 dark:bg-slate-950/40">
            {/* TAB 1: Dual Card Interactive Preview */}
            <TabsContent value="preview" className="mt-0 space-y-6 max-w-5xl mx-auto">
              <div className="p-8 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col items-center justify-center">
                <PafDigitalCard cardData={formattedData} side="both" />
              </div>

              {/* Card Metadata Details */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="p-3.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-2xs">
                  <span className="text-muted-foreground block text-[10px] uppercase font-semibold">{t('card.card_number_label', { defaultMessage: 'Card Number' })}</span>
                  <span className="font-mono font-bold text-foreground text-xs truncate block mt-0.5">{formattedData.cardNo}</span>
                </div>
                <div className="p-3.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-2xs">
                  <span className="text-muted-foreground block text-[10px] uppercase font-semibold">{t('card.security_token_label', { defaultMessage: 'Security Token' })}</span>
                  <span className="font-mono font-bold text-blue-700 dark:text-blue-400 text-xs truncate block mt-0.5">{formattedData.securityIdentifier}</span>
                </div>
                <div className="p-3.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-2xs">
                  <span className="text-muted-foreground block text-[10px] uppercase font-semibold">{t('card.family_reference_label', { defaultMessage: 'Family Reference' })}</span>
                  <span className="font-mono font-bold text-foreground text-xs truncate block mt-0.5">{formattedData.pafId}</span>
                </div>
                <div className="p-3.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-2xs">
                  <span className="text-muted-foreground block text-[10px] uppercase font-semibold">{t('card.issuing_entity_label', { defaultMessage: 'Issuing Entity' })}</span>
                  <span className="font-medium text-foreground text-xs truncate block mt-0.5">Eastern Coalfields Limited</span>
                </div>
              </div>
            </TabsContent>

            {/* TAB 2: A4 Printable Sheet */}
            <TabsContent value="a4" className="mt-0">
              <PafCardPrintSheet cardData={formattedData} />
            </TabsContent>
          </div>
        </Tabs>
      </DialogContent>
    </Dialog>
  )
}
