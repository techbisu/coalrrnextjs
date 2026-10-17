import { describe, it, expect, vi, beforeEach } from 'vitest';
import { db } from '@/lib/db';
import {
  resolveCurrentState,
  resolveCurrentStateSync,
  MissingProcessInstanceError,
  UnresolvedWorkflowStateError,
} from '@/core/workflow/services/resolveCurrentState';

describe('resolveCurrentState (Phase 1 Single Spine Accessor)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe('resolveCurrentStateSync (Preloaded Inputs)', () => {
    it('resolves canonical state from preloaded process_instance with direct state', () => {
      const proposal = {
        id: 'prop-1',
        process_instance: {
          current_phase: 'UnitSubmitted',
          status: 'ACTIVE',
        },
      };

      const state = resolveCurrentStateSync(proposal);
      expect(state).toBe('UnitSubmitted');
    });

    it('resolves canonical state from preloaded process_instance with known step group code', () => {
      const proposal = {
        id: 'prop-2',
        process_instance: {
          current_phase: 'CBA_SECTION_4',
          status: 'ACTIVE',
        },
      };

      const state = resolveCurrentStateSync(proposal);
      expect(state).toBe('Drafting');
    });

    it('resolves canonical state from preloaded process_instance array picking the ACTIVE instance', () => {
      const proposal = {
        id: 'prop-3',
        process_instance: [
          { current_phase: 'Drafting', status: 'COMPLETED' },
          { current_phase: 'AreaVetting', status: 'ACTIVE' },
        ],
      };

      const state = resolveCurrentStateSync(proposal);
      expect(state).toBe('AreaVetting');
    });

    it('throws MissingProcessInstanceError when process_instance is missing (BR-21 fail loud)', () => {
      const proposal = {
        id: 'prop-orphan',
        overall_status: 'Drafting',
      };

      expect(() => resolveCurrentStateSync(proposal)).toThrow(MissingProcessInstanceError);
    });
  });

  describe('resolveCurrentState (Database Resolution)', () => {
    it('resolves state code directly from database process_instance', async () => {
      vi.spyOn(db.process_instance, 'findFirst').mockResolvedValue({
        id: 'pi-1',
        current_phase: 'CrossCollieryVerification',
        status: 'ACTIVE',
      } as any);

      vi.spyOn(db.workflow_states, 'findFirst').mockResolvedValue({
        state_code: 'CrossCollieryVerification',
      } as any);

      const state = await resolveCurrentState('prop-101');
      expect(state).toBe('CrossCollieryVerification');
    });

    it('resolves step group code mapping via process_step_group table', async () => {
      vi.spyOn(db.process_instance, 'findFirst').mockResolvedValue({
        id: 'pi-2',
        current_phase: 'CBA_UNIT_VERIFICATION',
        status: 'ACTIVE',
      } as any);

      const state = await resolveCurrentState('prop-102');
      expect(state).toBe('UnitSubmitted');
    });

    it('throws MissingProcessInstanceError if no active instance is in DB (BR-21 fail loud)', async () => {
      vi.spyOn(db.process_instance, 'findFirst').mockResolvedValue(null);

      await expect(resolveCurrentState('prop-missing')).rejects.toThrow(MissingProcessInstanceError);
    });

    it('throws UnresolvedWorkflowStateError if phase does not map to any canonical state (BR-21)', async () => {
      vi.spyOn(db.process_instance, 'findFirst').mockResolvedValue({
        id: 'pi-4',
        current_phase: 'UNKNOWN_CUSTOM_PHASE_XYZ',
        status: 'ACTIVE',
      } as any);

      vi.spyOn(db.workflow_states, 'findFirst').mockResolvedValue(null);
      vi.spyOn(db.process_step_group, 'findFirst').mockResolvedValue(null);

      await expect(resolveCurrentState('prop-unmapped')).rejects.toThrow(UnresolvedWorkflowStateError);
    });
  });
});
