'use client'

import React from 'react'
import { Progress } from '@/shared/components/ui/progress'
import { Badge } from '@/shared/components/ui/badge'
import { CheckCircle2, AlertTriangle, FileText, Sparkles } from 'lucide-react'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'

interface ChecklistHeaderProgressProps {
  totalItems: number;
  satisfiedItemsCount: number;
  mandatoryItemsCount: number;
  satisfiedMandatoryCount: number;
  generatedFormsCount: number;
  operationalItemsCount: number;
}

export function ChecklistHeaderProgress({
  totalItems,
  satisfiedItemsCount,
  mandatoryItemsCount,
  satisfiedMandatoryCount,
  generatedFormsCount,
  operationalItemsCount
}: ChecklistHeaderProgressProps) {
  const t = useAppTranslation('common')
  const overallPercentage = totalItems > 0 ? Math.round((satisfiedItemsCount / totalItems) * 100) : 0;
  const isAllMandatorySatisfied = mandatoryItemsCount === 0 || satisfiedMandatoryCount === mandatoryItemsCount;

  return (
    <div className="rounded-xl border border-border bg-gradient-to-br from-card via-card to-muted/20 p-4 shadow-sm space-y-3">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h3 className="text-base font-bold text-foreground">{t('checklist_ui.status_title')}</h3>
            {isAllMandatorySatisfied ? (
              <Badge className="bg-success text-success-foreground gap-1 text-xs">
                <CheckCircle2 className="w-3.5 h-3.5" /> {t('checklist_ui.all_mandatory_met')}
              </Badge>
            ) : (
              <Badge variant="outline" className="bg-destructive-soft text-destructive-soft-foreground border-destructive dark:bg-destructive-soft dark:text-destructive-soft-foreground dark:border-destructive gap-1 text-xs">
                <AlertTriangle className="w-3.5 h-3.5" /> {t('checklist_ui.mandatory_pending')}
              </Badge>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            {t('checklist_ui.mandatory_progress', {
              satisfied: satisfiedMandatoryCount,
              mandatory: mandatoryItemsCount,
              total_satisfied: satisfiedItemsCount,
              total: totalItems
            })}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {generatedFormsCount > 0 && (
            <Badge variant="outline" className="bg-info-soft text-info-soft-foreground border-info dark:bg-info-soft dark:text-info-soft-foreground dark:border-info text-xs py-1 px-2.5">
              <Sparkles className="w-3.5 h-3.5 me-1" />
              {t('checklist_ui.generated_forms', { count: generatedFormsCount })}
            </Badge>
          )}
          <Badge variant="outline" className="bg-info-soft text-info-soft-foreground border-info dark:bg-info-soft dark:text-info-soft-foreground dark:border-info text-xs py-1 px-2.5">
            <FileText className="w-3.5 h-3.5 me-1" />
            {t('checklist_ui.operational_items', { count: operationalItemsCount })}
          </Badge>
        </div>
      </div>

      <div className="space-y-1.5 pt-1">
        <div className="flex justify-between text-xs font-semibold">
          <span className="text-muted-foreground">{t('checklist_ui.overall_completion')}</span>
          <span className="text-foreground font-mono">{overallPercentage}%</span>
        </div>
        <Progress value={overallPercentage} className="h-2.5 bg-muted/60" indicatorClassName={overallPercentage === 100 ? 'bg-success/10' : 'bg-primary'} />
      </div>
    </div>
  )
}
