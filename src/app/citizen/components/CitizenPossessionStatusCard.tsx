'use client'

import React from 'react'
import { Card, CardHeader, CardTitle, CardContent } from '@/shared/components/ui/card'
import { Badge } from '@/shared/components/ui/badge'
import { Compass, CheckCircle2, AlertTriangle, Clock, MapPin } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'

export interface CitizenPossessionStatusCardProps {
  claimId: string
  claimCode: string
}

export function CitizenPossessionStatusCard({ claimId, claimCode }: CitizenPossessionStatusCardProps) {
  const { data, isLoading } = useQuery({
    queryKey: ['citizen_possession_status', claimId],
    queryFn: async () => {
      const res = await fetch(`/api/citizen/claims/${claimId}/possession`)
      if (!res.ok) return null
      const json = await res.json()
      return json.success ? json : null
    },
    enabled: Boolean(claimId),
  })

  if (isLoading || !data) return null

  const isSurveyDone = data.survey_status === 'COMPLETED'
  const isEncroachmentClear = data.encroachment_status === 'CLEAR'
  const isMutationReady = data.mutation_readiness === 'READY_FOR_S11_MUTATION'

  return (
    <Card className="border border-border/70 shadow-xs">
      <CardHeader className="pb-3 border-b border-border/50 bg-muted/15">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="rounded-lg bg-purple-500/10 p-2 text-purple-600 dark:text-purple-400">
              <Compass className="h-4 w-4" />
            </div>
            <div>
              <CardTitle className="text-sm font-semibold">
                Cadastral Plot Possession Status
              </CardTitle>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                Physical demarcation & Section 11/14 statutory mutation readiness
              </p>
            </div>
          </div>
          <Badge variant="outline" className="text-[11px] font-mono">
            {data.possession_status}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="pt-3.5 space-y-3">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
          <div className="p-2 rounded-md bg-muted/20 border border-border/40">
            <span className="text-[10px] text-muted-foreground block">Cadastral Survey</span>
            <div className="flex items-center gap-1.5 mt-1 font-medium">
              {isSurveyDone ? (
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <Clock className="h-3.5 w-3.5 text-amber-600" />
              )}
              <span>{data.survey_status}</span>
            </div>
          </div>

          <div className="p-2 rounded-md bg-muted/20 border border-border/40">
            <span className="text-[10px] text-muted-foreground block">Demarcation Pillars</span>
            <div className="flex items-center gap-1.5 mt-1 font-medium">
              <MapPin className="h-3.5 w-3.5 text-primary" />
              <span>{data.demarcation_status}</span>
            </div>
          </div>

          <div className="p-2 rounded-md bg-muted/20 border border-border/40">
            <span className="text-[10px] text-muted-foreground block">Encroachment Gate</span>
            <div className="flex items-center gap-1.5 mt-1 font-medium">
              {isEncroachmentClear ? (
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <AlertTriangle className="h-3.5 w-3.5 text-destructive" />
              )}
              <span className={isEncroachmentClear ? 'text-emerald-700 dark:text-emerald-400' : 'text-destructive'}>
                {data.encroachment_status}
              </span>
            </div>
          </div>

          <div className="p-2 rounded-md bg-muted/20 border border-border/40">
            <span className="text-[10px] text-muted-foreground block">S-11 Mutation Ready</span>
            <div className="flex items-center gap-1.5 mt-1 font-medium">
              <Badge
                variant={isMutationReady ? 'default' : 'secondary'}
                className="text-[10px] px-1.5 py-0"
              >
                {isMutationReady ? 'READY' : 'PENDING'}
              </Badge>
            </div>
          </div>
        </div>

        {data.form_iv_issue_date && (
          <div className="text-[11px] text-muted-foreground flex items-center justify-between border-t border-border/40 pt-2">
            <span>Form-IV Handover Date:</span>
            <span className="font-mono text-foreground font-medium">
              {new Date(data.form_iv_issue_date).toLocaleDateString('en-IN')}
            </span>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
