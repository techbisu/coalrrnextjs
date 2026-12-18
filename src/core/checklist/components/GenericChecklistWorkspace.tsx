'use client'

import React, { useState, useEffect } from 'react'
import { SectionCard } from '@/shared/components/coalrr'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { updateChecklistSubmission } from '@/app/actions/checklist.actions'
import { FileText, Loader2, AlertCircle, Lock } from 'lucide-react'
import { DocumentWorkspaceModal } from '@/shared/components/coalrr/DocumentWorkspaceModal'
import { ChecklistHeaderProgress } from './ChecklistHeaderProgress'
import { StageSectionCard } from './StageSectionCard'
import { ACQ_LAND_SCHEDULE, MODULE_CODES } from '@/core/config/module-codes.config'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import type { ChecklistStageDTO } from '../usecases/GetChecklistStatusUseCase'
import { realtimePool } from '@/shared/utils/realtime-client'
import { isGeneratedDocumentChecklistItem } from '../utils/checklist-item-type'

interface GenericChecklistWorkspaceProps {
  moduleCode?: string;
  checkableType?: string;
  checkableId: string;
  userId?: string;
  title?: string;
  description?: string;
  readonly?: boolean;
  action?: (isComplete: boolean) => React.ReactNode;
  onChanged?: () => void;
  proposalContext?: Record<string, any>;
  hideGeneratedForms?: boolean;
}

export function GenericChecklistWorkspace({
  moduleCode = MODULE_CODES.LAND_SCHEDULE,
  checkableType = ACQ_LAND_SCHEDULE,
  checkableId,
  userId,
  title = "Project Files & Statutory Clearances",
  description = "Dynamic rules engine managing operational compliance and legal document generation",
  readonly = false,
  action,
  onChanged,
  proposalContext,
  hideGeneratedForms = false,
}: GenericChecklistWorkspaceProps) {
  const t = useAppTranslation('common')
  const queryClient = useQueryClient()
  const [docWorkspaceOpen, setDocWorkspaceOpen] = useState(false)
  const [selectedTemplate, setSelectedTemplate] = useState<string | null>(null)
  const [selectedContextId, setSelectedContextId] = useState<string | undefined>()
  const [expandedStages, setExpandedStages] = useState<Record<string, boolean>>({})

  // Real-time SSE synchronization across colliery desks (multiplexed via shared pool)
  useEffect(() => {
    if (!checkableId || typeof window === 'undefined') return

    const streamUrl = `/api/workflow/realtime/stream?entityType=${encodeURIComponent(checkableType)}&entityId=${encodeURIComponent(checkableId)}`

    const handleChecklistEvent = () => {
      try {
        queryClient.invalidateQueries({
          queryKey: ['checklist', moduleCode, checkableType, checkableId],
        })
        if (onChanged) {
          onChanged()
        }
      } catch (err) {
        console.error('[GenericChecklistWorkspace] Error handling SSE event:', err)
      }
    }

    const unsub1 = realtimePool.subscribe(streamUrl, 'CHECKLIST_UPDATED', handleChecklistEvent)
    const unsub2 = realtimePool.subscribe(streamUrl, 'CHECKLIST_STAGE_SATISFIED', handleChecklistEvent)
    const unsub3 = realtimePool.subscribe(streamUrl, 'WORKFLOW_UPDATED', handleChecklistEvent)
    const unsub4 = realtimePool.subscribe(streamUrl, 'DOCUMENT_GENERATED', handleChecklistEvent)
    const unsub5 = realtimePool.subscribe(streamUrl, 'DOCUMENT_PDF_READY', handleChecklistEvent)

    return () => {
      unsub1()
      unsub2()
      unsub3()
      unsub4()
      unsub5()
    }
  }, [checkableId, checkableType, moduleCode, queryClient, onChanged])

  const openDocWorkspace = (templateCode: string, contextId?: string) => {
    setSelectedTemplate(templateCode)
    setSelectedContextId(contextId)
    setDocWorkspaceOpen(true)
  }

  const { data, isLoading: loading, refetch, isError, error } = useQuery({
    queryKey: ['checklist', moduleCode, checkableType, checkableId],
    queryFn: async () => {
      console.log('[ChecklistWorkspace] fetching via REST for', checkableId);
      const res = await fetch(`/api/checklists/status?moduleCode=${moduleCode}&checkableType=${checkableType}&checkableId=${checkableId}`);
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Failed to fetch checklist');
      }
      return await res.json();
    },
    enabled: !!checkableId
  })

  // Expand current stage by default on data load
  useEffect(() => {
    if (data?.currentStage?.code) {
      setExpandedStages(prev => {
        if (prev[data.currentStage.code] === undefined) {
          return { ...prev, [data.currentStage.code]: true };
        }
        return prev;
      });
    }
  }, [data?.currentStage?.code]);

  const toggleStageExpand = (stageCode: string) => {
    setExpandedStages(prev => ({
      ...prev,
      [stageCode]: !prev[stageCode]
    }));
  };

  const handleSubmitRequirement = async (requirementId: string, documentId?: string, userInput?: any) => {
    try {
      await updateChecklistSubmission({
        moduleCode,
        requirementId,
        checkableType,
        checkableId,
        documentId,
        userInput
      });
      await refetch();
      if (onChanged) onChanged();
    } catch (err) {
      console.error('Error submitting checklist requirement:', err);
    }
  }

  if (loading) return (
    <SectionCard title={title} icon={FileText} description={description}>
      <div className="flex items-center justify-center gap-3 p-12 text-sm text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin text-primary" />
        <span>{t('checklist_ui.loading')}</span>
      </div>
    </SectionCard>
  )

  if (isError) return (
    <SectionCard title={title} icon={FileText} description={description}>
      <div className="flex items-center gap-3 p-6 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-sm">
        <AlertCircle className="h-5 w-5 shrink-0" />
        <div>
          <p className="font-semibold">{t('checklist_ui.load_error_title')}</p>
          <p className="text-xs opacity-90">{error?.message || t('checklist_ui.load_error_unknown')}</p>
        </div>
      </div>
    </SectionCard>
  )

  if (!data || !Array.isArray(data.items)) return (
    <SectionCard title={title} icon={FileText} description={description}>
      <div className="p-6 text-sm text-muted-foreground text-center">
        {t('checklist_ui.no_rules', { module: moduleCode })}
      </div>
    </SectionCard>
  )

  const allItems = data.items;
    const stages: ChecklistStageDTO[] = (data.stages && data.stages.length > 0)
      ? data.stages
      : [{
          code: 'DEFAULT',
          label: 'Statutory Compliance & Operational Clearances',
          order: 1,
          status: 'CURRENT',
          isReadOnly: false,
          items: allItems,
        }];

    const generatedForms = allItems.filter(isGeneratedDocumentChecklistItem);
    const operationalItems = allItems.filter((item: any) => !isGeneratedDocumentChecklistItem(item));

    // Filter items based on hideGeneratedForms prop
    const displayItems = hideGeneratedForms ? operationalItems : allItems;
    const displayStages = displayItems.length === allItems.length
      ? stages
      : stages.map(stage => ({
          ...stage,
          items: stage.items.filter((item: any) => !isGeneratedDocumentChecklistItem(item))
        }));

    // Overall Status Metrics — using authoritative `item.isSatisfied` from DTO
    const totalItems = displayItems.length;
    const satisfiedItemsCount = displayItems.filter((item: any) => item.isSatisfied === true).length;

    const mandatoryItems = displayItems.filter((item: any) => item.isMandatory);
    const satisfiedMandatoryCount = mandatoryItems.filter((item: any) => item.isSatisfied === true).length;

    const isComplete = mandatoryItems.length === 0 || satisfiedMandatoryCount === mandatoryItems.length;

    return (
      <SectionCard title={title} icon={FileText} description={description}>
        <div className="space-y-6">
          {readonly && (
            <div
              role="status"
              data-testid="checklist-readonly-banner"
              className="flex items-center gap-2 rounded-lg border border-warning/30 bg-warning-soft text-warning-soft-foreground p-3 text-xs font-medium"
            >
              <Lock className="h-4 w-4 shrink-0" />
              <span>
                {t(
                  'checklist_ui.locked_readonly',
                  'Checklist is locked in read-only mode while the record is frozen or finalized.'
                )}
              </span>
            </div>
          )}

          {/* Header Progress Banner */}
          <ChecklistHeaderProgress
            totalItems={totalItems}
            satisfiedItemsCount={satisfiedItemsCount}
            mandatoryItemsCount={mandatoryItems.length}
            satisfiedMandatoryCount={satisfiedMandatoryCount}
            generatedFormsCount={hideGeneratedForms ? 0 : generatedForms.length}
            operationalItemsCount={operationalItems.length}
          />

        {/* Grouped Statutory Stage Sections */}
                <div className="space-y-4">
                  {displayStages.map((stage) => {
                    const isExpanded =
                      expandedStages[stage.code] ?? (stage.status === 'CURRENT' || displayStages.length === 1);

                    return (
                      <StageSectionCard
                        key={stage.code}
                        stage={stage}
                        isExpanded={isExpanded}
                        onToggleExpand={() => toggleStageExpand(stage.code)}
                        openDocWorkspace={openDocWorkspace}
                        onSubmitRequirement={handleSubmitRequirement}
                        checkableType={checkableType}
                        checkableId={checkableId}
                        moduleCode={moduleCode}
                        readonly={readonly || stage.isReadOnly}
                        proposalContext={proposalContext}
                      />
                    );
                  })}
                </div>

        {action && (
          <div className="pt-4 border-t border-border">
            {action(isComplete)}
          </div>
        )}
      </div>

      {/* Docx Engine Workspace Modal */}
      {docWorkspaceOpen && selectedTemplate && (
        <DocumentWorkspaceModal
          isOpen={docWorkspaceOpen}
          onOpenChange={(open) => {
            setDocWorkspaceOpen(open)
            if (!open) {
              refetch()
            }
          }}
          templateCode={selectedTemplate}
          businessId={checkableId}
          contextId={selectedContextId}
          readOnly={readonly}
        />
      )}
    </SectionCard>
  )
}
