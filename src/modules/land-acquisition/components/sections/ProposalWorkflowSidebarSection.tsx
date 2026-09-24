'use client';

import * as React from 'react';
import { WorkflowTimelineFeed } from '@/shared/components/coalrr/WorkflowTimelineFeed';
import { ProcessActionCenter } from '@/shared/components/coalrr/ProcessActionCenter';
import { WorkflowActionCommandCenter } from '@/shared/components/coalrr/workflow/WorkflowActionCommandCenter';
import { LimitCheckPanel } from '@/shared/components/coalrr';
import { MODULE_CODES, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config';
import { useWorkflowSnapshot } from '@/shared/hooks/useWorkflowSnapshot';
import type { LimitDetails } from '@/shared/components/coalrr';
import type { WorkflowTransitionOption } from '@/core/workflow/types/snapshot.types';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

export interface ProposalWorkflowSidebarSectionProps {
  proposalId: string;
  currentState: string;
  actorRole: string;
  onActorRoleChange?: (role: string) => void;
  limits: LimitDetails | null;
}

export function ProposalWorkflowSidebarSection({
  proposalId,
  currentState,
  actorRole,
  onActorRoleChange,
  limits,
}: ProposalWorkflowSidebarSectionProps) {
  const queryClient = useQueryClient();
  const [selectedTransition, setSelectedTransition] = React.useState<WorkflowTransitionOption | null>(null);
  const [isDialogOpen, setIsDialogOpen] = React.useState(false);

  const { data: snapshot } = useWorkflowSnapshot(
    MODULE_CODES.LAND_SCHEDULE,
    CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
    proposalId,
    actorRole
  );



  return (
    <div className="space-y-6">
      {snapshot && (
        <ProcessActionCenter
          entityId={proposalId}
          entityCode={MODULE_CODES.LAND_SCHEDULE}
          entityTypeLabel="Land Schedule"
          currentStage={snapshot.currentState.label}
          userRole={actorRole}
          checklistSummary={{
            total: 0,
            completed: 0,
            isComplete: true,
          }}
          availableTransitions={snapshot.availableTransitions.map(t => ({
            name: t.name,
            label: t.label,
            role: t.requiredRole,
            guardFailed: !t.isAllowed ? { reason: t.disabledReason || 'Blocked by prerequisite' } : null
          }))}
          onAction={(t) => {
            const transition = snapshot.availableTransitions.find(x => x.name === t);
            if (transition) {
              setSelectedTransition(transition);
              setIsDialogOpen(true);
            }
          }}
        />
      )}

      {/* 2. Single Primary Assignment-Centric Workflow Timeline & Action Feed */}
      <WorkflowTimelineFeed
        moduleCode={MODULE_CODES.LAND_SCHEDULE}
        entityType={CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE}
        entityId={proposalId}
        userRole={actorRole}
        onExecuteAction={() => {
          if (snapshot?.availableTransitions && snapshot.availableTransitions.length > 0) {
            setSelectedTransition(snapshot.availableTransitions[0]);
            setIsDialogOpen(true);
          }
        }}
      />

      {/* 3. Metadata-Driven Action Command Center */}
      <WorkflowActionCommandCenter
        open={isDialogOpen}
        onOpenChange={setIsDialogOpen}
        proposalId={proposalId}
        transition={selectedTransition as any}
        suggestedRecipient={snapshot?.nextSuggestedRecipient}
        fromUser={snapshot?.fromUser}
        waitingTasks={snapshot?.currentAssignment?.pendingActions as any}
      />

      {/* 4. Project Baseline Limits Gauge */}
      <LimitCheckPanel limits={limits} />
    </div>
  );
}
