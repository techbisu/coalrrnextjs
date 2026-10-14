-- ==============================================================================
-- Migration M71: Align Khatian Share Unique Constraint to Plot Extent
-- Module: M2 (Land Acquisition / RoR) & M3 (Claims / Share Register)
-- Author: Antigravity Agent
-- Date: 2026-10-13
-- Protocol: DEC-1, DEC-2, DEC-6, BR-14, BR-19
-- ==============================================================================

BEGIN;

-- 1. Drop the legacy unique index that restricted one active share per (khatian_id, owner_id)
DROP INDEX IF EXISTS master.uq_khatian_owner_active;

-- 2. Create the corrected unique index scoped to (khatian_plot_id, owner_id)
-- An owner can own shares across multiple plots within the same khatian,
-- but cannot have duplicate active shares within the same plot-extent.
CREATE UNIQUE INDEX IF NOT EXISTS uq_khatian_plot_owner_active
  ON master.khatian_share (khatian_plot_id, owner_id)
  WHERE status = 'ACTIVE';

-- 3. Safety fallback for any unlinked legacy rows where khatian_plot_id is NULL
CREATE UNIQUE INDEX IF NOT EXISTS uq_khatian_owner_legacy_active
  ON master.khatian_share (khatian_id, owner_id)
  WHERE status = 'ACTIVE' AND khatian_plot_id IS NULL;

COMMIT;
