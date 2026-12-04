'use client'

import * as React from 'react'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from '@/shared/components/ui/card'
import { Badge } from '@/shared/components/ui/badge'
import { CollapsibleSectionCard } from '@/shared/components/coalrr/CollapsibleSectionCard'
import { Home, AlertTriangle, CheckCircle2, Building, ShieldAlert } from 'lucide-react'
import { PossessionRecordEntity } from '@/modules/possession/interfaces/IPossessionRepository'

interface StructureItem {
  id: string
  structure_type: string
  paf_family_name: string
  paf_code: string
  status: 'DEMOLISHED' | 'VACATED' | 'STANDING' | 'NOT_FOUND'
  remarks?: string
}

interface PossessionStructuresTabProps {
  possession?: PossessionRecordEntity | null
}

export function PossessionStructuresTab({ possession }: PossessionStructuresTabProps) {
  const t = useAppTranslation('possession')
  // Use structures from possession.structure_check
  const rawStructures = (possession?.structure_check as any[]) || []
  const structures: StructureItem[] = rawStructures.map((s: any, idx: number) => ({
    id: s.id || `STR-${idx + 1}`,
    structure_type: s.structure_type || s.type || 'Dwelling',
    paf_family_name: s.paf_family_name || 'PAF Head',
    paf_code: s.paf_code || `PAF-00${idx + 1}`,
    status: s.status || 'STANDING',
    remarks: s.remarks,
  }))

  const standingCount = structures.filter((s) => s.status === 'STANDING').length
  const freezeDiff = possession?.freeze_diff || {
    total_structures: structures.length,
    matched: structures.filter((s) => s.status !== 'STANDING').length,
    flagged: standingCount,
  }

  return (
    <div className="space-y-6">
      {/* PAF Census Cross-Reference Card */}
      <Card className="border-border bg-card shadow-sm">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-sm font-bold flex items-center gap-2">
                <Home className="h-4 w-4 text-primary" />
                {t('ui.workspace.tab_structures')}
              </CardTitle>
              <CardDescription className="text-xs">
                {t('ui.structures.desc')}
              </CardDescription>
            </div>
            {standingCount > 0 ? (
              <Badge variant="outline" className="border-destructive bg-destructive-soft text-destructive-soft-foreground text-xs">
                <AlertTriangle className="mr-1 h-3.5 w-3.5 text-destructive" />
                {t('ui.structures.badge_standing', { count: standingCount })}
              </Badge>
            ) : structures.length > 0 ? (
              <Badge variant="outline" className="border-success bg-success-soft text-success-soft-foreground text-xs">
                <CheckCircle2 className="mr-1 h-3.5 w-3.5 text-success" />
                {t('ui.structures.badge_all_vacated')}
              </Badge>
            ) : (
              <Badge variant="outline" className="border-muted text-muted-foreground bg-muted/20 text-xs">
                <CheckCircle2 className="mr-1 h-3.5 w-3.5 text-muted-foreground" />
                {t('ui.structures.badge_none_recorded')}
              </Badge>
            )}
          </div>
        </CardHeader>
        <CardContent>
          {structures.length === 0 ? (
            <div className="py-8 text-center text-muted-foreground text-xs">
              {t('ui.structures.empty')}
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-xs text-left">
                <thead className="bg-muted/40 text-muted-foreground font-semibold border-b">
                  <tr>
                    <th className="py-2.5 px-3">{t('ui.structures.col_structure')}</th>
                    <th className="py-2.5 px-3">{t('ui.structures.col_paf_head')}</th>
                    <th className="py-2.5 px-3">{t('ui.structures.col_status')}</th>
                    <th className="py-2.5 px-3">{t('ui.structures.col_remarks')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                {structures.map((s) => (
                  <tr key={s.id} className="hover:bg-muted/20">
                    <td className="py-2.5 px-3 font-medium">
                      <div className="flex items-center gap-2">
                        <Building className="h-3.5 w-3.5 text-muted-foreground" />
                        <span>{s.structure_type}</span>
                      </div>
                    </td>
                    <td className="py-2.5 px-3">
                      <span className="font-semibold">{s.paf_family_name}</span>
                      <span className="ml-1 text-xs font-mono text-muted-foreground">({s.paf_code})</span>
                    </td>
                    <td className="py-2.5 px-3">
                      {s.status === 'DEMOLISHED' && (
                        <Badge variant="outline" className="border-success bg-success-soft text-success-soft-foreground text-xs ">
                          {t('ui.structures.status_demolished')}
                        </Badge>
                      )}
                      {s.status === 'VACATED' && (
                        <Badge variant="outline" className="border-info text-info-soft-foreground bg-info-soft text-xs ">
                          {t('ui.structures.status_vacated')}
                        </Badge>
                      )}
                      {s.status === 'STANDING' && (
                        <Badge variant="outline" className="border-destructive bg-destructive-soft text-destructive-soft-foreground text-xs ">
                          {t('ui.structures.status_standing')}
                        </Badge>
                      )}
                      {s.status === 'NOT_FOUND' && (
                        <Badge variant="outline" className="border-muted text-muted-foreground text-xs ">
                          {t('ui.structures.status_not_found')}
                        </Badge>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-muted-foreground text-xs ">
                      {s.remarks || t('ui.structures.remarks_default')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Satellite Freeze-Diff Summary */}
      <CollapsibleSectionCard
        title={t('ui.structures.freeze_title')}
        defaultOpen={true}
      >
        <div className="space-y-3 pt-2 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3 rounded-lg border bg-muted/20">
              <span className="text-muted-foreground text-xs block">{t('ui.structures.freeze_baseline_label')}</span>
              <span className="font-semibold text-foreground font-mono">{t('ui.structures.freeze_baseline_value')}</span>
            </div>
            <div className="p-3 rounded-lg border bg-muted/20">
              <span className="text-muted-foreground text-xs block">{t('ui.structures.freeze_matched_label')}</span>
              <span className="font-semibold text-success font-mono">
                {t('ui.structures.freeze_matched_value', { count: freezeDiff.matched ?? 0 })}
              </span>
            </div>
            <div className="p-3 rounded-lg border bg-muted/20">
              <span className="text-muted-foreground text-xs block">{t('ui.structures.freeze_flagged_label')}</span>
              <span className="font-semibold text-foreground font-mono">
                {t('ui.structures.freeze_flagged_value', { count: freezeDiff.flagged ?? 0 })}
              </span>
            </div>
          </div>
          <p className="text-muted-foreground text-xs ">
            {t('ui.structures.freeze_desc')}
          </p>
        </div>
      </CollapsibleSectionCard>
    </div>
  )
}
