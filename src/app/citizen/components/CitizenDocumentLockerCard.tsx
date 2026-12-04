'use client'

import React from 'react'
import { Card, CardHeader, CardTitle, CardContent } from '@/shared/components/ui/card'
import { Button } from '@/shared/components/ui/button'
import { Badge } from '@/shared/components/ui/badge'
import { Download, FileText, CheckCircle2, ShieldCheck, Clock, Award, CreditCard, Compass } from 'lucide-react'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'

export interface ClaimDocRecord {
  id: string
  claim_code: string
  state: string
  total_award?: number | null
  disbursement_status?: string | null
}

export interface CitizenDocumentLockerCardProps {
  claims: ClaimDocRecord[]
}

export function CitizenDocumentLockerCard({ claims }: CitizenDocumentLockerCardProps) {
  const t = useAppTranslation('citizen')
  if (!claims || claims.length === 0) return null

  return (
    <Card className="border border-border/80 shadow-xs">
      <CardHeader className="pb-3 border-b border-border/60 bg-muted/20">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="rounded-lg bg-primary/10 p-2 text-primary">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <CardTitle className="text-base font-semibold">{t('locker.title')}</CardTitle>
              <p className="text-xs text-muted-foreground mt-0.5">
                {t('locker.desc')}
              </p>
            </div>
          </div>
          <Badge variant="outline" className="text-xs font-mono bg-background">
            {claims.length} {claims.length === 1 ? t('locker.claim_singular') : t('locker.claim_plural')}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="pt-4 space-y-4">
        {claims.map((claim) => (
          <div
            key={claim.id}
            className="rounded-lg border border-border/60 bg-card p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/40 pb-2">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-sm text-foreground">
                  {t('locker.claim_label', { code: claim.claim_code })}
                </span>
                <Badge variant="secondary" className="text-xs">
                  {claim.state}
                </Badge>
              </div>
            </div>

            {/* Document Badges & Download Actions */}
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5 pt-1">
              {/* Form-I Claim Application */}
              <div className="flex items-center justify-between p-2.5 rounded-md border border-border/50 bg-muted/20">
                <div className="flex items-center gap-2">
                  <FileText className="h-4 w-4 text-primary shrink-0" />
                  <div>
                    <p className="text-xs font-medium leading-none">{t('locker.form_i.title')}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">{t('locker.form_i.subtitle')}</p>
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-9 text-xs px-2 gap-1"
                  asChild
                >
                  <a href={`/api/claims/${claim.id}/download?format=pdf`} download>
                    <Download className="h-3 w-3" /> {t('common.pdf')}
                  </a>
                </Button>
              </div>

              {/* Form-II Scrutiny Report */}
              <div className="flex items-center justify-between p-2.5 rounded-md border border-border/50 bg-muted/20">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-success-600 shrink-0" />
                  <div>
                    <p className="text-xs font-medium leading-none">{t('locker.form_ii.title')}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">{t('locker.form_ii.subtitle')}</p>
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-9 text-xs px-2 gap-1"
                  asChild
                >
                  <a href={`/api/citizen/claims/${claim.id}/form-ii`} download>
                    <Download className="h-3 w-3" /> PDF
                  </a>
                </Button>
              </div>

              {/* Form-III 21-Day Notice */}
              <div className="flex items-center justify-between p-2.5 rounded-md border border-border/50 bg-muted/20">
                <div className="flex items-center gap-2">
                  <Clock className="h-4 w-4 text-warning-600 shrink-0" />
                  <div>
                    <p className="text-xs font-medium leading-none">{t('locker.form_iii.title')}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">{t('locker.form_iii.subtitle')}</p>
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-9 text-xs px-2 gap-1"
                  asChild
                >
                  <a href={`/api/citizen/claims/${claim.id}/form-iii`} download>
                    <Download className="h-3 w-3" /> {t('common.pdf')}
                  </a>
                </Button>
              </div>

              {/* Form-IV Possession Certificate */}
              <div className="flex items-center justify-between p-2.5 rounded-md border border-border/50 bg-muted/20">
                <div className="flex items-center gap-2">
                  <Compass className="h-4 w-4 text-brand shrink-0" />
                  <div>
                    <p className="text-xs font-medium leading-none">{t('locker.form_iv.title')}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">{t('locker.form_iv.subtitle')}</p>
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-9 text-xs px-2 gap-1"
                  asChild
                >
                  <a href={`/api/citizen/claims/${claim.id}/form-iv`} download>
                    <Download className="h-3 w-3" /> {t('common.pdf')}
                  </a>
                </Button>
              </div>

              {/* Award Calculation Sheet */}
              <div className="flex items-center justify-between p-2.5 rounded-md border border-border/50 bg-muted/20">
                <div className="flex items-center gap-2">
                  <Award className="h-4 w-4 text-info-600 shrink-0" />
                  <div>
                    <p className="text-xs font-medium leading-none">{t('locker.award.title')}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">{t('locker.award.subtitle')}</p>
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-9 text-xs px-2 gap-1"
                  asChild
                >
                  <a href={`/api/citizen/claims/${claim.id}/award`} download>
                    <Download className="h-3 w-3" /> {t('common.pdf')}
                  </a>
                </Button>
              </div>

              {/* Payment Slip / Advice */}
              <div className="flex items-center justify-between p-2.5 rounded-md border border-border/50 bg-muted/20">
                <div className="flex items-center gap-2">
                  <CreditCard className="h-4 w-4 text-brand-600 shrink-0" />
                  <div>
                    <p className="text-xs font-medium leading-none">{t('locker.payment.title')}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">{t('locker.payment.subtitle')}</p>
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-9 text-xs px-2 gap-1"
                  asChild
                >
                  <a href={`/api/citizen/claims/${claim.id}/payment-receipt`} download>
                    <Download className="h-3 w-3" /> {t('common.pdf')}
                  </a>
                </Button>
              </div>
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  )
}
