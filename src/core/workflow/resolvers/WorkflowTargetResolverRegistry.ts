import 'server-only';
import { db } from '@/lib/db';

export interface WorkflowEntityStatus {
  currentStateCode: string;
  workflowCode?: string;
  title?: string;
}

export interface TargetFulfillmentStatus {
  targetType: 'MILESTONE' | 'CHECKLIST' | 'DOCUMENT_SIGNATURE' | 'WORKFLOW_ACTION';
  targetCode: string;
  isFulfilled: boolean;
  label?: string;
}

export interface WorkflowTargetResolver {
  canResolve(moduleCode: string, entityType: string): boolean;
  resolveEntityStatus(moduleCode: string, entityType: string, entityId: string): Promise<WorkflowEntityStatus | null>;
}

class WorkflowTargetResolverRegistry {
  private resolvers: WorkflowTargetResolver[] = [];

  public registerResolver(resolver: WorkflowTargetResolver): void {
    this.resolvers.push(resolver);
  }

  public async resolveStatus(moduleCode: string, entityType: string, entityId: string): Promise<WorkflowEntityStatus> {
    for (const resolver of this.resolvers) {
      if (resolver.canResolve(moduleCode, entityType)) {
        const res = await resolver.resolveEntityStatus(moduleCode, entityType, entityId);
        if (res) return res;
      }
    }

    // DEC-40: Query authoritative runtime table (public.process) for entity workflow state
    try {
      const proc = await db.process.findFirst({
        where: {
          entity_id: entityId,
        },
        select: {
          state: true,
          flow_code: true,
        },
        orderBy: {
          created_at: 'desc',
        },
      });
      if (proc?.state) {
        return {
          currentStateCode: proc.state,
          workflowCode: proc.flow_code || moduleCode,
          title: `${entityType}:${entityId}`,
        };
      }
    } catch {}

    return {
      currentStateCode: 'DRAFTING',
      workflowCode: moduleCode,
      title: `${entityType}:${entityId}`,
    };
  }

  /**
   * Generic batch resolution of target fulfillment from authoritative target services (0 N+1 Queries).
   */
  public async resolveTargetFulfillmentBatch(
    entityType: string,
    entityId: string,
    targets: Array<{ targetType: 'MILESTONE' | 'CHECKLIST' | 'DOCUMENT_SIGNATURE' | 'WORKFLOW_ACTION'; targetCode: string }>
  ): Promise<Map<string, TargetFulfillmentStatus>> {
    const resultMap = new Map<string, TargetFulfillmentStatus>();
    if (!targets.length) return resultMap;

    const milestones = targets.filter((t) => t.targetType === 'MILESTONE');
    const checklists = targets.filter((t) => t.targetType === 'CHECKLIST');
    const docSigs = targets.filter((t) => t.targetType === 'DOCUMENT_SIGNATURE');
    const actions = targets.filter((t) => t.targetType === 'WORKFLOW_ACTION');

    const milestoneRows: any[] = milestones.length
      ? await db.manual_milestone.findMany({
          where: { entity_id: entityId, milestone_type: { in: milestones.map((m) => m.targetCode) } },
        })
      : []

    const checklistRows: any[] = checklists.length
      ? await db.checklist_submission.findMany({
          where: {
            checkable_id: entityId,
            checklist_requirement_rule: { chk_code: { in: checklists.map((c) => c.targetCode) } },
          },
          include: { checklist_requirement_rule: true },
        })
      : []

    const docRows: any[] = docSigs.length
      ? await db.document_instance.findMany({
          where: { application_id: entityId, template_code: { in: docSigs.map((d) => d.targetCode) } },
        })
      : []

    const actionRows: any[] = actions.length
      ? await db.workflow_action.findMany({
          where: { process: { entity_id: entityId }, action: { in: actions.map((a) => a.targetCode) } },
        })
      : []

    const completedMilestones = new Map(milestoneRows.map((m) => [m.milestone_type, m] as const));
    const checklistSubs = new Map(checklistRows.map((c) => [c.checklist_requirement_rule.chk_code, c] as const));
    const docMap = new Map(docRows.map((d) => [d.template_code, d] as const));
    const actionMap = new Map(actionRows.map((a) => [a.action, a] as const));

    for (const t of targets) {
      const key = `${t.targetType}:${t.targetCode}`;
      if (t.targetType === 'MILESTONE') {
        const m = completedMilestones.get(t.targetCode);
        // manual_milestone has no status column — a recorded milestone row IS the fulfillment
        // (outcome vocabulary is free-form; same presence-based convention as WORKFLOW_ACTION below).
        resultMap.set(key, {
          targetType: t.targetType,
          targetCode: t.targetCode,
          isFulfilled: !!m,
          label: t.targetCode.replace(/_/g, ' '),
        });
      } else if (t.targetType === 'CHECKLIST') {
        const c = checklistSubs.get(t.targetCode);
        resultMap.set(key, {
          targetType: t.targetType,
          targetCode: t.targetCode,
          isFulfilled: ['COMPLETED', 'SUBMITTED', 'APPROVED'].includes(c?.status || ''),
          label: c?.checklist_requirement_rule.title || t.targetCode,
        });
      } else if (t.targetType === 'DOCUMENT_SIGNATURE') {
        const d = docMap.get(t.targetCode);
        const sigs = (d?.signature_data_json as any[]) || [];
        resultMap.set(key, {
          targetType: t.targetType,
          targetCode: t.targetCode,
          isFulfilled: sigs.length > 0,
          label: `Signature ${t.targetCode}`,
        });
      } else if (t.targetType === 'WORKFLOW_ACTION') {
        const a = actionMap.get(t.targetCode);
        resultMap.set(key, {
          targetType: t.targetType,
          targetCode: t.targetCode,
          isFulfilled: !!a,
          label: t.targetCode.replace(/_/g, ' '),
        });
      }
    }

    return resultMap;
  }
}

export const workflowTargetResolverRegistry = new WorkflowTargetResolverRegistry();
