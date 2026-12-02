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
          current_phase: 'UNIT_SUBMITTED',
          status: 'ACTIVE',
        },
      };

      const state = resolveCurrentStateSync(proposal);
      expect(state).toBe('UNIT_SUBMITTED');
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
      expect(state).toBe('DRAFTING');
    });

    it('resolves canonical state from preloaded process_instance array picking the ACTIVE instance', () => {
      const proposal = {
        id: 'prop-3',
        process_instance: [
          { current_phase: 'DRAFTING', status: 'COMPLETED' },
          { current_phase: 'AREA_VETTING', status: 'ACTIVE' },
        ],
      };

      const state = resolveCurrentStateSync(proposal);
      expect(state).toBe('AREA_VETTING');
    });

    it('throws MissingProcessInstanceError when process_instance is missing (BR-21 fail loud)', () => {
      const proposal = {
        id: 'prop-orphan',
        overall_status: 'DRAFTING',
      };

      expect(() => resolveCurrentStateSync(proposal)).toThrow(MissingProcessInstanceError);
    });
  });

  describe('resolveCurrentState (Database Resolution)', () => {
    it('resolves state code directly from database process', async () => {
      vi.spyOn(db.process, 'findFirst').mockResolvedValue({
        id: 'proc-1',
        state: 'CROSS_COLLIERY_VERIFICATION',
      } as any);

      const state = await resolveCurrentState('prop-101');
      expect(state).toBe('CROSS_COLLIERY_VERIFICATION');
    });

    it('throws MissingProcessInstanceError if no process is in DB (BR-21 fail loud)', async () => {
      vi.spyOn(db.process, 'findFirst').mockResolvedValue(null);

      await expect(resolveCurrentState('prop-missing')).rejects.toThrow(MissingProcessInstanceError);
    });
  });
});
