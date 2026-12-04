'use client'

import React, { useState } from 'react'
import { CheckCircle2, Clock, ChevronDown, FileText, Check, ShieldCheck, Lock } from 'lucide-react'
import { Badge } from '@/shared/components/ui/badge'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/components/ui/tabs'
import { GeneratedFormsSection } from './sections/GeneratedFormsSection'
import { OperationalChecklistSection } from './sections/OperationalChecklistSection'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import type { ChecklistStageDTO } from '../usecases/GetChecklistStatusUseCase'

interface StageSectionCardProps {
  stage: ChecklistStageDTO;
  isExpanded: boolean;
  onToggleExpand: () => void;
  openDocWorkspace: (templateCode: string, contextId?: string) => void;
  onSubmitRequirement: (requirementId: string, documentId?: string, userInput?: any) => Promise<void>;
  checkableType: string;
  checkableId: string;
  moduleCode: string;
  readonly: boolean;
  proposalContext?: Record<string, any>;
}

export function StageSectionCard({
  stage,
  isExpanded,
  onToggleExpand,
  openDocWorkspace,
  onSubmitRequirement,
  checkableType,
  checkableId,
  moduleCode,
  readonly,
  proposalContext,
}: StageSectionCardProps) {
  const t = useAppTranslation('common');

  const items = stage.items || [];
  const totalItems = items.length;
  const satisfiedCount = items.filter((item: any) => item.isSatisfied === true).length;
  const isCompleted = stage.status === 'COMPLETED';
  const isCurrent = stage.status === 'CURRENT';
  const isReadOnly = readonly || stage.isReadOnly;

  const isGeneratedDoc = (item: any) =>
    item.type === 'generated_document' ||
    item.type === 'GENERATED_DOCUMENT' ||
    item.inputSchema?.type === 'generated_document' ||
    Boolean(item.templateCode && item.templateCode !== 'UNKNOWN') ||
    Boolean(item.inputSchema?.template_code) ||
    Boolean(item.chkCode?.toUpperCase().includes('FORM_VII'));

  const generatedForms = items.filter(isGeneratedDoc);
  const operationalItems = items.filter((item: any) => !isGeneratedDoc(item));

  return (
    <div
      className={`rounded-xl border transition-all duration-200 overflow-hidden shadow-sm ${
        isCurrent
          ? 'border-primary/40 bg-card ring-1 ring-primary/20'
          : isCompleted
          ? 'border-success-500/20 bg-card/60'
          : 'border-border bg-card/40'
      }`}
    >
      {/* Header bar / Accordion trigger */}
      <button
        type="button"
        onClick={onToggleExpand}
        className="w-full flex items-center justify-between p-4 text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
        aria-expanded={isExpanded}
      >
        <div className="flex items-center gap-3 min-w-0">
          {/* Status Indicator Icon */}
          <div
            className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border ${
              isCompleted
                ? 'bg-success-50 border-success-200 text-success-600 dark:bg-success-950/40 dark:border-success-800 dark:text-success-400'
                : isCurrent
                ? 'bg-primary/10 border-primary/20 text-primary animate-pulse'
                : 'bg-muted border-border text-muted-foreground'
            }`}
          >
            {isCompleted ? (
              <CheckCircle2 className="w-5 h-5" />
            ) : isCurrent ? (
              <Clock className="w-5 h-5" />
            ) : (
              <ShieldCheck className="w-5 h-5" />
            )}
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm font-semibold text-foreground tracking-tight truncate">
                {stage.label}
              </h3>

              {/* Status Badge */}
              {isCompleted ? (
                <Badge
                  variant="outline"
                  className="bg-success-50 text-success-700 border-success-300 dark:bg-success-950/40 dark:text-success-400 dark:border-success-800 text-xs font-semibold uppercase px-2 py-0.5 tracking-wider"
                >
                  {t('checklist_ui.status_completed', 'Completed')}
                </Badge>
              ) : isCurrent ? (
                <Badge
                  variant="outline"
                  className="bg-primary/10 text-primary border-primary/30 text-xs font-semibold uppercase px-2 py-0.5 tracking-wider"
                >
                  {t('checklist_ui.status_current', 'Current Stage')}
                </Badge>
              ) : null}
            </div>

            <p className="text-xs text-muted-foreground mt-0.5">
              {totalItems > 0 ? (
                <span>
                  {satisfiedCount} of {totalItems} requirements verified
                  {satisfiedCount === totalItems && totalItems > 0 && (
                    <span className="ml-1 text-success-600 font-medium">✓</span>
                  )}
                </span>
              ) : (
                <span>No active requirements in this stage</span>
              )}
            </p>
          </div>
        </div>

        {/* Right side controls */}
        <div className="flex items-center gap-3 shrink-0 ml-2">
          {totalItems > 0 && (
            <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-muted/60 text-muted-foreground border border-border/40">
              <span>{Math.round((satisfiedCount / (totalItems || 1)) * 100)}%</span>
            </div>
          )}

          <ChevronDown
            className={`w-4 h-4 text-muted-foreground transition-transform duration-200 ${
              isExpanded ? 'rotate-180' : ''
            }`}
          />
        </div>
      </button>

      {/* Expanded Stage Content */}
      {isExpanded && (
        <div className="border-t border-border/60 p-4 sm:p-5 space-y-5 bg-card/50">
          {isReadOnly && isCompleted && (
            <div className="flex items-center gap-2 p-2.5 rounded-lg bg-success-500/10 border border-success-500/20 text-xs text-success-700 dark:text-success-300">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-success-600 dark:text-success-400" />
              <span>
                {t(
                  'checklist_ui.completed_stage_notice',
                  'This statutory stage is completed. All checklist submissions are archived in read-only mode.'
                )}
              </span>
            </div>
          )}

          {totalItems === 0 ? (
            <div className="p-8 text-center text-xs text-muted-foreground bg-muted/20 rounded-lg border border-dashed border-border/60">
              {t('checklist_ui.no_stage_items', 'No statutory items configured for this stage.')}
            </div>
          ) : generatedForms.length > 0 && operationalItems.length > 0 ? (
            /* Dual Tabs when stage has both generated forms and operational items */
            <Tabs
              defaultValue={generatedForms.length > 0 ? 'generated' : 'operational'}
              className="space-y-4"
            >
              <TabsList className="flex w-full overflow-x-auto sm:grid sm:grid-cols-2 p-1 bg-muted/60 rounded-xl">
                <TabsTrigger
                  value="generated"
                  className="rounded-lg text-xs font-semibold py-2 data-[state=active]:bg-card data-[state=active]:shadow-sm"
                >
                  {t('checklist_ui.tab_generated', { count: generatedForms.length }, `Statutory Forms (${generatedForms.length})`)}
                </TabsTrigger>
                <TabsTrigger
                  value="operational"
                  className="rounded-lg text-xs font-semibold py-2 data-[state=active]:bg-card data-[state=active]:shadow-sm"
                >
                  {t('checklist_ui.tab_operational', { count: operationalItems.length }, `Operational Clearances (${operationalItems.length})`)}
                </TabsTrigger>
              </TabsList>

              <TabsContent value="generated" className="mt-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-ring">
                <GeneratedFormsSection
                  items={generatedForms}
                  onOpenWorkspace={openDocWorkspace}
                  onSubmitRequirement={onSubmitRequirement}
                  checkableType={checkableType}
                  checkableId={checkableId}
                  moduleCode={moduleCode}
                  readonly={isReadOnly}
                />
              </TabsContent>

              <TabsContent value="operational" className="mt-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-ring">
                <OperationalChecklistSection
                  items={operationalItems}
                  checkableType={checkableType}
                  checkableId={checkableId}
                  moduleCode={moduleCode}
                  onSubmit={onSubmitRequirement}
                  readonly={isReadOnly}
                  proposalContext={proposalContext}
                  onOpenWorkspace={openDocWorkspace}
                />
              </TabsContent>
            </Tabs>
          ) : generatedForms.length > 0 ? (
            <div className="space-y-2">
              <GeneratedFormsSection
                items={generatedForms}
                onOpenWorkspace={openDocWorkspace}
                onSubmitRequirement={onSubmitRequirement}
                checkableType={checkableType}
                checkableId={checkableId}
                moduleCode={moduleCode}
                readonly={isReadOnly}
              />
            </div>
          ) : (
            <div className="space-y-2">
              <OperationalChecklistSection
                items={operationalItems}
                checkableType={checkableType}
                checkableId={checkableId}
                moduleCode={moduleCode}
                onSubmit={onSubmitRequirement}
                readonly={isReadOnly}
                proposalContext={proposalContext}
                onOpenWorkspace={openDocWorkspace}
              />
            </div>
          )}
        </div>
      )}
    </div>
  )
}
