'use client'

import React, { useState } from 'react'
import { Card, CardHeader, CardTitle, CardContent } from '@/shared/components/ui/card'
import { Badge } from '@/shared/components/ui/badge'
import { Button } from '@/shared/components/ui/button'
import {
  Compass,
  CheckCircle2,
  AlertTriangle,
  Clock,
  MapPin,
  ChevronDown,
  ChevronUp,
  Loader2,
} from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'

export interface CitizenPossessionStatusCardProps {
  claimId: string
  claimCode: string
}

export function CitizenPossessionStatusCard({ claimId, claimCode }: CitizenPossessionStatusCardProps) {
  const t = useAppTranslation('citizen')
  const [isExpanded, setIsExpanded] = useState(false)

  const { data, isLoading } = useQuery({
    queryKey: ['citizen_possession_status', claimId],
    queryFn: async () => {
      const res = await fetch(`/api/citizen/claims/${claimId}/possession`)
      if (!res.ok) return null
      const json = await res.json()
      return json.success ? json : null
    },
    enabled: isExpanded && Boolean(claimId),
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  })

  const isSurveyDone = data?.survey_status === 'COMPLETED'
  const isEncroachmentClear = data?.encroachment_status === 'CLEAR'
  const isMutationReady = data?.mutation_readiness === 'READY_FOR_S11_MUTATION'

  return (
    <Card className="border border-border/70 shadow-xs">
      <CardHeader className={isExpanded ? 'pb-3 border-b border-border/50 bg-muted/15' : 'py-3 bg-muted/10'}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="rounded-lg bg-brand/10 p-2 text-brand dark:text-brand">
              <Compass className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <CardTitle className="text-sm font-semibold">
                  {t('possession.title', 'Plot Possession & Demarcation Status')}
                </CardTitle>
                {claimCode && (
                  <Badge variant="outline" className="text-xs font-mono">
                    {claimCode}
                  </Badge>
                )}
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">
                {t(
                  'possession.desc',
                  'Inspect field survey, boundary demarcation, encroachment & S-11 mutation readiness'
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isExpanded && data?.possession_status && (
              <Badge variant="outline" className="text-xs font-mono">
                {data.possession_status}
              </Badge>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-expanded={isExpanded}
              onClick={() => setIsExpanded((prev) => !prev)}
              className="h-8 gap-1.5 text-xs cursor-pointer"
            >
              <span>
                {isExpanded
                  ? t('possession.toggle_collapse', 'Hide Status')
                  : t('possession.toggle_expand', 'View Status')}
              </span>
              {isExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </Button>
          </div>
        </div>
      </CardHeader>

      {isExpanded && (
        <CardContent className="pt-3.5 space-y-3">
          {isLoading ? (
            <div className="flex items-center gap-2 py-4 text-xs text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin text-brand" />
              <span>{t('possession.loading', 'Loading possession status…')}</span>
            </div>
          ) : !data ? (
            <p className="text-xs text-muted-foreground py-2">
              {t('possession.unavailable', 'Possession status is not yet available for this claim.')}
            </p>
          ) : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                <div className="p-2 rounded-md bg-muted/20 border border-border/40">
                  <span className="text-xs text-muted-foreground block">
                    {t('possession.survey', 'Field Survey')}
                  </span>
                  <div className="flex items-center gap-1.5 mt-1 font-medium">
                    {isSurveyDone ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-success-600" />
                    ) : (
                      <Clock className="h-3.5 w-3.5 text-warning-600" />
                    )}
                    <span>{data.survey_status}</span>
                  </div>
                </div>

                <div className="p-2 rounded-md bg-muted/20 border border-border/40">
                  <span className="text-xs text-muted-foreground block">
                    {t('possession.pillars', 'Demarcation')}
                  </span>
                  <div className="flex items-center gap-1.5 mt-1 font-medium">
                    <MapPin className="h-3.5 w-3.5 text-primary" />
                    <span>{data.demarcation_status}</span>
                  </div>
                </div>

                <div className="p-2 rounded-md bg-muted/20 border border-border/40">
                  <span className="text-xs text-muted-foreground block">
                    {t('possession.encroachment', 'Encroachment')}
                  </span>
                  <div className="flex items-center gap-1.5 mt-1 font-medium">
                    {isEncroachmentClear ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-success-600" />
                    ) : (
                      <AlertTriangle className="h-3.5 w-3.5 text-destructive" />
                    )}
                    <span
                      className={
                        isEncroachmentClear
                          ? 'text-success-700 dark:text-success-400'
                          : 'text-destructive'
                      }
                    >
                      {data.encroachment_status}
                    </span>
                  </div>
                </div>

                <div className="p-2 rounded-md bg-muted/20 border border-border/40">
                  <span className="text-xs text-muted-foreground block">
                    {t('possession.mutation', 'S-11 Mutation')}
                  </span>
                  <div className="flex items-center gap-1.5 mt-1 font-medium">
                    <Badge variant={isMutationReady ? 'default' : 'secondary'} className="text-xs px-1.5 py-0">
                      {isMutationReady
                        ? t('possession.ready', 'Ready')
                        : t('possession.pending', 'Pending')}
                    </Badge>
                  </div>
                </div>
              </div>

              {data.form_iv_issue_date && (
                <div className="text-xs text-muted-foreground flex items-center justify-between border-t border-border/40 pt-2">
                  <span>{t('possession.form_iv_date', 'Form-IV Issue Date')}</span>
                  <span className="font-mono text-foreground font-medium">
                    {new Date(data.form_iv_issue_date).toLocaleDateString('en-IN')}
                  </span>
                </div>
              )}
            </>
          )}
        </CardContent>
      )}
    </Card>
  )
}
