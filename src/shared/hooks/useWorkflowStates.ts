'use client';

import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';

export interface WorkflowStateMeta {
  state_code: string;
  label: string;
  is_terminal?: boolean;
}

const NO_STATES: WorkflowStateMeta[] = [];

interface UseWorkflowStatesOptions {
  entityType?: string;
  entityId?: string;
  /** Resolved flow code; skips the header-summary lookup when provided. */
  flowCode?: string;
  enabled?: boolean;
}

/**
 * Flow state metadata for an entity: the state list plus a state-code -> label
 * lookup for rendering audit records without exposing raw UPPER_SNAKE codes.
 */
export function useWorkflowStates({
  entityType,
  entityId,
  flowCode,
  enabled = true,
}: UseWorkflowStatesOptions) {
  const headerQuery = useQuery<{ data: { flowCode?: string } } | null>({
    queryKey: ['workflow-header', entityType, entityId],
    queryFn: async () => {
      const res = await fetch(
        `/api/workflow/header-summary?entityType=${encodeURIComponent(
          entityType ?? ''
        )}&entityId=${encodeURIComponent(entityId ?? '')}`
      );
      if (!res.ok) return null;
      return res.json();
    },
    enabled: enabled && !flowCode && Boolean(entityType && entityId),
    staleTime: 15 * 1000,
  });

  const resolvedFlowCode = flowCode || headerQuery.data?.data?.flowCode || '';

  const statesQuery = useQuery<{ states: WorkflowStateMeta[] }>({
    queryKey: ['workflow-states', resolvedFlowCode],
    queryFn: async () => {
      const res = await fetch(`/api/workflow/states?workflowCode=${encodeURIComponent(resolvedFlowCode)}`);
      if (!res.ok) return { states: NO_STATES };
      return res.json();
    },
    enabled: enabled && Boolean(resolvedFlowCode),
    staleTime: 60 * 1000,
  });

  const labelByCode = useMemo(
    () => new Map((statesQuery.data?.states ?? NO_STATES).map((s) => [s.state_code, s.label] as const)),
    [statesQuery.data?.states]
  );

  return { states: statesQuery.data?.states ?? NO_STATES, labelByCode };
}
