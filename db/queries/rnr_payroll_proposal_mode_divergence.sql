-- READ-ONLY: this script writes nothing and can be run at any time, repeatedly.
--
-- M7 / BR-65 audit — existing R&R payrolls whose own acquisition mode (or whose
-- is_rfctlarr_mode flag) disagrees with the mode of the proposal it was drawn
-- from. The proposal is the statutory source of truth for entitlements, so every
-- row returned here is a payroll whose lines cannot be sanctioned under the right
-- framework: re-align the payroll (or drop and re-populate its lines) before the
-- award is published.
--
-- The two divergences reported:
--   PAYROLL_MODE_DIFFERS_FROM_PROPOSAL        — rnr.payroll.acq_mode_id <> proposal mode
--   RFCTLARR_FLAG_DIFFERS_FROM_PROPOSAL        — is_rfctlarr_mode set on a non-RFCTLARR proposal
--
-- 2 is ACQ_MODE_ID.RFCTLARR (src/core/config/module-codes.config.ts); the same
-- literal is used by the create()/populate guards and db/migrations/M78.
--
-- Run: psql "$DATABASE_URL" -f db/queries/rnr_payroll_proposal_mode_divergence.sql

SELECT
  p.id                        AS payroll_id,
  p.payroll_code,
  p.state                     AS payroll_state,
  p.proposal_id,
  p.acq_mode_id               AS payroll_acq_mode_id,
  ap.acq_mode_id              AS proposal_acq_mode_id,
  p.is_rfctlarr_mode,
  CASE
    WHEN p.acq_mode_id IS DISTINCT FROM ap.acq_mode_id
      THEN 'PAYROLL_MODE_DIFFERS_FROM_PROPOSAL'
    ELSE 'RFCTLARR_FLAG_DIFFERS_FROM_PROPOSAL'
  END                         AS divergence,
  p.entry_ts,
  p.updt_ts
FROM rnr.payroll p
JOIN acquisition.acq_proposal ap
  ON ap.proposal_id = p.proposal_id
WHERE p.proposal_id IS NOT NULL
  AND (
        p.acq_mode_id IS DISTINCT FROM ap.acq_mode_id
     OR (p.is_rfctlarr_mode AND ap.acq_mode_id IS DISTINCT FROM 2)
  )
ORDER BY p.entry_ts DESC;

-- Count-only companion (same predicate, for a quick sweep):
--
-- SELECT count(*) AS divergent_payrolls
-- FROM rnr.payroll p
-- JOIN acquisition.acq_proposal ap ON ap.proposal_id = p.proposal_id
-- WHERE p.proposal_id IS NOT NULL
--   AND (
--         p.acq_mode_id IS DISTINCT FROM ap.acq_mode_id
--      OR (p.is_rfctlarr_mode AND ap.acq_mode_id IS DISTINCT FROM 2)
--   );
