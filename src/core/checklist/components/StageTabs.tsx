'use client';

import * as React from 'react';
import { CheckCircle2, Clock, ShieldCheck } from 'lucide-react';
import { Badge } from '@/shared/components/ui/badge';
import { useAppTranslation } from '@/localization/hooks/useAppTranslation';
import type { ChecklistStageDTO } from '../usecases/GetChecklistStatusUseCase';

/** Local alias so the hook name stays short in JSX below. */
const useAppTranslationHook = useAppTranslation;

export interface StageTabsProps {
  stages: ChecklistStageDTO[];
  selectedStageCode: string;
  onSelectStage: (stageCode: string) => void;
  className?: string;
}

export function StageTabs({
  stages,
  selectedStageCode,
  onSelectStage,
  className = '',
}: StageTabsProps) {
  // Rules of Hooks: must run unconditionally, before any early return.
  // Scope to 'common' — checklist_ui.* keys are seeded in the common namespace.
  const t = useAppTranslationHook('common');

  if (!stages || stages.length <= 1) return null;

  return (
    <div className={`space-y-2 ${className}`}>
      <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5 mb-2">
        <ShieldCheck className="w-3.5 h-3.5 text-primary" />
        <span>{t('checklist_ui.stage_context')}</span>
      </div>

      <div className="flex flex-wrap gap-2 p-1.5 bg-muted/40 rounded-xl border border-border/50">
        {stages.map((stage) => {
          const isSelected = stage.code === selectedStageCode;
          const isCompleted = stage.status === 'COMPLETED';
          const isCurrent = stage.status === 'CURRENT';

          return (
            <button
              key={stage.code}
              type="button"
              onClick={() => onSelectStage(stage.code)}
              aria-pressed={isSelected}
              className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                isSelected
                  ? 'bg-card text-foreground shadow-sm ring-1 ring-border'
                  : 'text-muted-foreground hover:text-foreground hover:bg-card/50'
              }`}
            >
              {isCompleted && (
                <CheckCircle2 className="w-3.5 h-3.5 text-success shrink-0" />
              )}
              {isCurrent && (
                <span className="w-2 h-2 rounded-full bg-warning animate-pulse shrink-0" aria-hidden="true" />
              )}

              <span>{stage.label}</span>

              {isCompleted && (
                <Badge variant="outline" className="bg-success-soft text-success-soft-foreground border-success text-xs py-0 px-1.5 font-medium">
                  {t('checklist_ui.stage_completed')}
                </Badge>
              )}

              {isCurrent && (
                <Badge className="bg-warning-soft text-warning-soft-foreground border-warning text-xs py-0 px-1.5 font-medium">
                  {t('checklist_ui.stage_current')}
                </Badge>
              )}

              {stage.items && (
                <span className="text-xs text-muted-foreground font-normal">
                  ({stage.items.length})
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
