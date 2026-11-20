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
      <DialogContent className="max-w-5xl max-h-[92vh] overflow-y-auto p-6">
        <DialogHeader className="border-b pb-4">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300 rounded-xl">
                <CreditCard className="w-5 h-5" />
              </div>
              <div>
                <DialogTitle className="text-base font-bold text-slate-900 dark:text-white">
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

        <div className="py-2">
          <Tabs value={activeTab} onValueChange={(val) => setActiveTab(val as 'preview' | 'a4')}>
            <div className="flex items-center justify-between mb-4">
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

            {/* TAB 1: Dual Card Interactive Preview */}
            <TabsContent value="preview" className="mt-0 space-y-6">
              <div className="p-6 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 flex flex-col items-center justify-center">
                <PafDigitalCard cardData={formattedData} side="both" />
              </div>

              {/* Card Metadata Details */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="p-3 bg-muted/40 rounded-lg border">
                  <span className="text-muted-foreground block text-[10px] uppercase font-semibold">{t('card.card_number_label', { defaultMessage: 'Card Number' })}</span>
                  <span className="font-mono font-bold text-foreground text-xs truncate block">{formattedData.cardNo}</span>
                </div>
                <div className="p-3 bg-muted/40 rounded-lg border">
                  <span className="text-muted-foreground block text-[10px] uppercase font-semibold">{t('card.security_token_label', { defaultMessage: 'Security Token' })}</span>
                  <span className="font-mono font-bold text-blue-700 dark:text-blue-400 text-xs truncate block">{formattedData.securityIdentifier}</span>
                </div>
                <div className="p-3 bg-muted/40 rounded-lg border">
                  <span className="text-muted-foreground block text-[10px] uppercase font-semibold">{t('card.family_reference_label', { defaultMessage: 'Family Reference' })}</span>
                  <span className="font-mono font-bold text-foreground text-xs truncate block">{formattedData.pafId}</span>
                </div>
                <div className="p-3 bg-muted/40 rounded-lg border">
                  <span className="text-muted-foreground block text-[10px] uppercase font-semibold">{t('card.issuing_entity_label', { defaultMessage: 'Issuing Entity' })}</span>
                  <span className="font-medium text-foreground text-xs truncate block">Eastern Coalfields Limited</span>
                </div>
              </div>
            </TabsContent>

            {/* TAB 2: A4 Printable Sheet */}
            <TabsContent value="a4" className="mt-0">
              <PafCardPrintSheet cardData={formattedData} />
            </TabsContent>
          </Tabs>
        </div>
      </DialogContent>
    </Dialog>
  )
}
