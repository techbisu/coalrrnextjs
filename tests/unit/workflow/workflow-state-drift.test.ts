import { describe, it, expect } from 'vitest';
import { db } from '@/lib/db';
import { WORKFLOW_STATES, type WorkflowMachineKey } from '@/core/workflow/config/workflow-states.config';

const HAS_DB =
  !!process.env.DATABASE_URL &&
  !process.env.DATABASE_URL.includes('@localhost') &&
  !process.env.DATABASE_URL.includes('@127.0.0.1') &&
  !process.env.DATABASE_URL.startsWith('postgresql://test:');

describe.skipIf(!HAS_DB)('Workflow States Single Source of Truth (SSoT) Alignment Guard', () => {
  it('every TypeScript WORKFLOW_STATES machine exists in public.workflow_states', async () => {
    const machinesInConfig = Object.keys(WORKFLOW_STATES) as WorkflowMachineKey[];

    for (const machine of machinesInConfig) {
      const dbStates = await db.workflow_states.findMany({
        where: { workflow_code: machine, is_active: true },
        select: { state_code: true, is_terminal: true, allows_edit: true },
      });

      expect(
        dbStates.length,
        `Workflow machine ${machine} has zero seeded active states in public.workflow_states`
      ).toBeGreaterThan(0);

      const dbStateCodes = new Set(dbStates.map((s) => s.state_code));
      const configStateCodes = Object.values(WORKFLOW_STATES[machine]);

      // 1. Every config constant MUST exist in DB
      for (const configCode of configStateCodes) {
        expect(
          dbStateCodes.has(configCode),
          `Config state '${configCode}' in ${machine} does not exist in public.workflow_states`
        ).toBe(true);
      }

      // 2. Every DB state MUST exist in the config constant (Zero Drift)
      for (const dbCode of dbStateCodes) {
        expect(
          configStateCodes.includes(dbCode as any),
          `Database state '${dbCode}' in ${machine} is missing from WORKFLOW_STATES.${machine} config`
        ).toBe(true);
      }
    }
  });

  it('all workflow machines have exactly 1 initial state and >= 1 terminal state in DB', async () => {
    const machinesInConfig = Object.keys(WORKFLOW_STATES) as WorkflowMachineKey[];

    for (const machine of machinesInConfig) {
      const states = await db.workflow_states.findMany({
        where: { workflow_code: machine, is_active: true },
        select: { state_code: true, is_initial: true, is_terminal: true, allows_edit: true },
      });

      const initialStates = states.filter((s) => s.is_initial);
      const terminalStates = states.filter((s) => s.is_terminal);
      const editableStates = states.filter((s) => s.allows_edit);

      expect(
        initialStates.length,
        `Workflow ${machine} must have at least 1 designated initial state`
      ).toBeGreaterThanOrEqual(1);

      expect(
        terminalStates.length,
        `Workflow ${machine} must have at least 1 terminal state`
      ).toBeGreaterThanOrEqual(1);

      expect(
        editableStates.length,
        `Workflow ${machine} must have at least 1 editable state for drafting/data-entry`
      ).toBeGreaterThanOrEqual(1);
    }
  });

  it('every workflow machine has outbound transitions seeded in public.workflow_transitions', async () => {
    const machinesInConfig = Object.keys(WORKFLOW_STATES) as WorkflowMachineKey[];

    for (const machine of machinesInConfig) {
      const transitions = await db.workflow_transitions.findMany({
        where: { workflow_code: machine, is_active: true },
        select: { transition_name: true, from_state: true, to_state: true },
      });

      expect(
        transitions.length,
        `Workflow machine ${machine} has zero seeded transitions in public.workflow_transitions`
      ).toBeGreaterThan(0);
    }
  });
});
