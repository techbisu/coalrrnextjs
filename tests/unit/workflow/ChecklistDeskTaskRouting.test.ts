import { describe, it, expect, vi, beforeEach } from 'vitest';

// In-memory task store for mocking public.workflow_task
let workflowTasks: any[] = [];
let submissions: any[] = [];

vi.mock('@/lib/db', () => {
  return {
    db: {
      acq_proposal: {
        findUnique: vi.fn(async ({ where }: any) => {
          if (where.proposal_id === 'p1') {
            return {
              proposal_id: 'p1',
              area_cd: '4101',
              mine_cd: '4103',
              cross_colliery_cds: [],
              workflow_code: 'LAND_SCHEDULE_CBA',
              acq_mode_id: 1,
            };
          }
          return null;
        }),
      },
      checklist_requirement_rule: {
        findMany: vi.fn(async ({ where }: any) => {
          if (where.module_code === 'LAND_SCHEDULE') {
            return [
              {
                chk_id: '00000000-0000-0000-0000-000000000001',
                chk_code: 'CBA_SECTION_4_SURVEY',
                module_code: 'LAND_SCHEDULE',
                title: 'Section 4 Land Survey Verification',
                is_mandatory: true,
                is_active: true,
                input_schema: { required_role: 'Surveyor' },
                display_order: 1,
              },
              {
                chk_id: '00000000-0000-0000-0000-000000000002',
                chk_code: 'CBA_SECTION_4_VALUATION',
                module_code: 'LAND_SCHEDULE',
                title: 'Section 4 Valuation Verification',
                is_mandatory: true,
                is_active: true,
                input_schema: { required_role: 'Valuation Officer' },
                display_order: 2,
              },
              {
                chk_id: '00000000-0000-0000-0000-000000000003',
                chk_code: 'CBA_SECTION_4_NON_MANDATORY',
                module_code: 'LAND_SCHEDULE',
                title: 'Optional Note',
                is_mandatory: false,
                is_active: true,
                input_schema: { required_role: 'Surveyor' },
                display_order: 3,
              },
              {
                chk_id: '00000000-0000-0000-0000-000000000004',
                chk_code: 'CBA_SECTION_4_NO_ROLE',
                module_code: 'LAND_SCHEDULE',
                title: 'System Note',
                is_mandatory: true,
                is_active: true,
                input_schema: {},
                display_order: 4,
              },
            ];
          }
          return [];
        }),
      },
      workflow_task: {
        findFirst: vi.fn(async ({ where }: any) => {
          return (
            workflowTasks.find(
              (t) =>
                t.process_instance_id === where.process_instance_id &&
                t.phase_code === where.phase_code &&
                t.task_label === where.task_label &&
                t.task_type === where.task_type &&
                t.status === where.status
            ) || null
          );
        }),
        findMany: vi.fn(async ({ where }: any) => {
          return workflowTasks.filter((t) => {
            if (where.process_instance_id?.in && !where.process_instance_id.in.includes(t.process_instance_id)) return false;
            if (where.process_instance_id && typeof where.process_instance_id === 'string' && t.process_instance_id !== where.process_instance_id) return false;
            if (where.task_type && t.task_type !== where.task_type) return false;
            if (where.status && t.status !== where.status) return false;
            return true;
          });
        }),
        count: vi.fn(async ({ where }: any) => {
          return workflowTasks.filter((t) => {
            if (where.process_instance_id && t.process_instance_id !== where.process_instance_id) return false;
            if (where.phase_code?.in && !where.phase_code.in.includes(t.phase_code)) return false;
            if (where.task_type?.not && t.task_type === where.task_type.not) return false;
            return true;
          }).length;
        }),
        create: vi.fn(async ({ data }: any) => {
          const task = {
            workflow_task_id: `task-${workflowTasks.length + 1}`,
            ...data,
          };
          workflowTasks.push(task);
          return task;
        }),
        createMany: vi.fn(async ({ data }: any) => {
          for (const item of data) {
            workflowTasks.push({
              workflow_task_id: `task-${workflowTasks.length + 1}`,
              ...item,
            });
          }
          return { count: data.length };
        }),
        update: vi.fn(async ({ where, data }: any) => {
          const idx = workflowTasks.findIndex(
            (t) => t.workflow_task_id === where.workflow_task_id
          );
          if (idx !== -1) {
            workflowTasks[idx] = { ...workflowTasks[idx], ...data };
            return workflowTasks[idx];
          }
          return null;
        }),
      },
      model_has_role: {
        findMany: vi.fn(async ({ where }: any) => {
          if (where.role?.name === 'Surveyor') {
            return [{ model_id: '101' }];
          }
          // Valuation Officer has no holders in scope -> vacant desk
          if (where.role?.name === 'Valuation Officer') {
            return [];
          }
          return [];
        }),
      },
      user: {
        findMany: vi.fn(async ({ where }: any) => {
          if (where.user_id?.in?.includes(101)) {
            return [{ user_id: 101, name: 'Mine Surveyor', email: 'surveyor@coalrr.gov.in' }];
          }
          return [];
        }),
      },
      process_instance: {
        findUnique: vi.fn(async ({ where }: any) => {
          if (where.id === 'pi-1') {
            return {
              id: 'pi-1',
              entity_type: 'acq_land_schedule',
              entity_id: 'p1',
              current_phase: 'SECTION_4',
              process_definition: { module_code: 'LAND_SCHEDULE' },
            };
          }
          return null;
        }),
        findMany: vi.fn(async ({ where }: any) => {
          if (where.entity_id === 'p1') {
            return [{ id: 'pi-1', entity_type: 'acq_land_schedule', entity_id: 'p1' }];
          }
          return [];
        }),
      },
      process_step_group: {
        findFirst: vi.fn(async () => null),
      },
      checklist_submission: {
        findMany: vi.fn(async () => []),
      },
      $queryRawUnsafe: vi.fn(async (_sql: string, role: string) => {
        // Surveyor is unit office tier
        if (role === 'Surveyor' || role === 'Valuation Officer') {
          return [{ tier: 'tier.unit_office' }];
        }
        return [{ tier: 'tier.area_office' }];
      }),
    },
  };
});

// Mock SealDossierUseCase to allow mutations
vi.mock('@/core/workflow/services/SealDossierUseCase', () => ({
  sealDossierUseCase: {
    assertMutationAllowed: vi.fn(async () => ({ isFailure: false, isSuccess: true })),
  },
}));

// Mock EventBus
vi.mock('@/core/notifications/EventBus', () => ({
  EventBus: {
    publish: vi.fn(async () => { }),
  },
}));

import { ChecklistTaskSpawnerService } from '@/core/workflow/services/ChecklistTaskSpawnerService';
import { TaskWorkflowEngine } from '@/core/workflow/TaskWorkflowEngine';
import { UpdateChecklistSubmissionUseCase } from '@/core/checklist/usecases/UpdateChecklistSubmissionUseCase';
import { IChecklistRepository } from '@/core/checklist/interfaces/IChecklistRepository';
import { ChecklistContextRegistry } from '@/core/checklist/registry/ChecklistContextRegistry';

describe('ChecklistDeskTaskRouting (N2, DEC-16)', () => {
  let spawnerService: ChecklistTaskSpawnerService;
  let workflowEngine: TaskWorkflowEngine;
  let updateUseCase: UpdateChecklistSubmissionUseCase;
  let mockRepo: IChecklistRepository;
  let mockRegistry: ChecklistContextRegistry;

  beforeEach(() => {
    vi.clearAllMocks();
    workflowTasks = [];
    submissions = [];
    spawnerService = new ChecklistTaskSpawnerService();
    workflowEngine = new TaskWorkflowEngine();

    mockRepo = {
      findRulesByModule: vi.fn(async () => [
        {
          id: '00000000-0000-0000-0000-000000000001',
          chk_id: '00000000-0000-0000-0000-000000000001',
          chk_code: 'CBA_SECTION_4_SURVEY',
          module_code: 'LAND_SCHEDULE',
          title: 'Section 4 Land Survey Verification',
          is_mandatory: true,
          input_schema: { required_role: 'Surveyor' },
        },
      ]),
      findSubmissions: vi.fn(async () => submissions),
      findSubmission: vi.fn(async () => null),
      upsertSubmission: vi.fn(async (sub: any) => {
        submissions.push(sub);
        return sub;
      }),
    } as unknown as IChecklistRepository;

    mockRegistry = new ChecklistContextRegistry();
    updateUseCase = new UpdateChecklistSubmissionUseCase(mockRepo, mockRegistry);
  });

  it('spawns desk review/action tasks in public.workflow_task for mandatory checklist rules with required_role', async () => {
    const res = await spawnerService.spawnTasksForChecklistStage({
      processInstanceId: 'pi-1',
      moduleCode: 'LAND_SCHEDULE',
      checkableType: 'acq_land_schedule',
      checkableId: 'p1',
      phaseCode: 'CBA_SECTION_4',
      stageCode: 'SECTION_4',
    });

    // 2 rules have required_role (Surveyor & Valuation Officer)
    expect(res.spawned).toBe(2);
    expect(workflowTasks).toHaveLength(2);

    const surveyTask = workflowTasks.find((t) => t.assigned_role === 'Surveyor');
    expect(surveyTask).toBeDefined();
    expect(surveyTask.task_type).toBe('CHECKLIST');
    expect(surveyTask.task_label).toBe('Section 4 Land Survey Verification');
    expect(surveyTask.status).toBe('PENDING');
    expect(surveyTask.is_blocking).toBe(true);
    expect(surveyTask.assigned_user_id).toBe(101);
    expect(surveyTask.assignment_scope).toEqual({
      level: 'UNIT',
      areaCd: '4101',
      mineCd: '4103',
      vacant: false,
    });
    expect(surveyTask.metadata_json).toMatchObject({
      chk_id: '00000000-0000-0000-0000-000000000001',
      chk_code: 'CBA_SECTION_4_SURVEY',
      stage_code: 'SECTION_4',
      required_role: 'Surveyor',
    });
  });

  it('handles vacant desks gracefully when no user holds the role in scope (assigned_user_id: null, vacant: true)', async () => {
    await spawnerService.spawnTasksForChecklistStage({
      processInstanceId: 'pi-1',
      moduleCode: 'LAND_SCHEDULE',
      checkableType: 'acq_land_schedule',
      checkableId: 'p1',
      phaseCode: 'CBA_SECTION_4',
      stageCode: 'SECTION_4',
    });

    const valuationTask = workflowTasks.find((t) => t.assigned_role === 'Valuation Officer');
    expect(valuationTask).toBeDefined();
    expect(valuationTask.assigned_user_id).toBeNull();
    expect(valuationTask.assignment_scope).toEqual({
      level: 'UNIT',
      areaCd: '4101',
      mineCd: '4103',
      vacant: true,
    });
    expect(valuationTask.status).toBe('PENDING');
  });

  it('enforces idempotency: does not duplicate pending tasks for the same phase and item', async () => {
    // First spawn
    const res1 = await spawnerService.spawnTasksForChecklistStage({
      processInstanceId: 'pi-1',
      moduleCode: 'LAND_SCHEDULE',
      checkableType: 'acq_land_schedule',
      checkableId: 'p1',
      phaseCode: 'CBA_SECTION_4',
      stageCode: 'SECTION_4',
    });
    expect(res1.spawned).toBe(2);

    // Second spawn attempt for same phase
    const res2 = await spawnerService.spawnTasksForChecklistStage({
      processInstanceId: 'pi-1',
      moduleCode: 'LAND_SCHEDULE',
      checkableType: 'acq_land_schedule',
      checkableId: 'p1',
      phaseCode: 'CBA_SECTION_4',
      stageCode: 'SECTION_4',
    });
    expect(res2.spawned).toBe(0);
    expect(workflowTasks).toHaveLength(2);
  });

  it('integrates checklist task spawning into TaskWorkflowEngine.spawnPhaseTasks', async () => {
    const res = await workflowEngine.spawnPhaseTasks('LAND_SCHEDULE_CBA', 'pi-1', 'CBA_SECTION_4', []);
    expect(res.isSuccess).toBe(true);
    if (!res.isSuccess) throw new Error(res.error || 'Expected success');
    expect(res.value.spawned).toBe(2);
    expect(workflowTasks).toHaveLength(2);
  });

  it('transitions matching pending workflow_task to COMPLETED upon checklist submission', async () => {
    // 1. First spawn tasks
    await spawnerService.spawnTasksForChecklistStage({
      processInstanceId: 'pi-1',
      moduleCode: 'LAND_SCHEDULE',
      checkableType: 'acq_land_schedule',
      checkableId: 'p1',
      phaseCode: 'CBA_SECTION_4',
      stageCode: 'SECTION_4',
    });

    const pendingTask = workflowTasks.find(
      (t) => t.metadata_json.chk_id === '00000000-0000-0000-0000-000000000001'
    );
    expect(pendingTask.status).toBe('PENDING');
    expect(pendingTask.completed_at).toBeUndefined();

    // 2. Submit the requirement
    const updateRes = await updateUseCase.execute({
      moduleCode: 'LAND_SCHEDULE',
      chk_id: '00000000-0000-0000-0000-000000000001',
      checkableType: 'acq_land_schedule',
      checkableId: 'p1',
      userId: '101',
      userInput: { survey_confirmed: true },
    });

    expect(updateRes.isSuccess).toBe(true);

    // 3. Verify workflow task was completed
    const completedTask = workflowTasks.find(
      (t) => t.metadata_json.chk_id === '00000000-0000-0000-0000-000000000001'
    );
    expect(completedTask.status).toBe('COMPLETED');
    expect(completedTask.completed_by).toBe(101);
    expect(completedTask.completed_at).toBeInstanceOf(Date);

    // Other task remains pending
    const otherTask = workflowTasks.find(
      (t) => t.metadata_json.chk_id === '00000000-0000-0000-0000-000000000002'
    );
    expect(otherTask.status).toBe('PENDING');
  });
});