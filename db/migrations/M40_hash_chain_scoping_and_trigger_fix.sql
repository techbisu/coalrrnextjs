-- ═══════════════════════════════════════════════════════════════════════════
-- MIGRATION M40: HASH CHAIN PER-PROPOSAL SCOPING
--
-- Fixes:
--   1. compute_ledger_hash() now scopes the chain to the same proposal_id
--      instead of globally. Two concurrent proposals won't interleave hashes.
--
-- All operations are idempotent — safe to run multiple times.
-- ═══════════════════════════════════════════════════════════════════════════

-- ── Fix 1: Scope hash chain to per-proposal ───────────────────────────────
--
-- ROOT CAUSE:
--   The old trigger ordered globally: `ORDER BY entry_ts DESC, id DESC LIMIT 1`
--   Under concurrent inserts from different proposals, entry A (proposal X)
--   could become the "previous" for entry B (proposal Y), breaking per-proposal
--   chain integrity.
--
-- FIX:
--   Add `WHERE proposal_id = NEW.proposal_id` so each proposal maintains
--   its own independent hash chain.

CREATE OR REPLACE FUNCTION disbursement.compute_ledger_hash() RETURNS trigger AS $$ DECLARE
  v_prev_hash TEXT;
BEGIN
  -- Get the previous entry's hash scoped to the SAME proposal:
  SELECT row_hash INTO v_prev_hash
  FROM disbursement.form_d_ledger
  WHERE id != NEW.id
    AND proposal_id = NEW.proposal_id
  ORDER BY entry_ts DESC, id DESC
  LIMIT 1;

  -- Compute this row's hash:
  NEW.row_hash := encode(digest(
    coalesce(NEW.id,'') || '|' ||
    coalesce(NEW.order_id::text,'') || '|' ||
    coalesce(NEW.proposal_id::text,'') || '|' ||
    coalesce(NEW.payee_type,'') || '|' ||
    coalesce(NEW.payee_pan_hash,'') || '|' ||
    coalesce(NEW.amount_land::text,'0') || '|' ||
    coalesce(NEW.amount_rnr::text,'0') || '|' ||
    coalesce(NEW.rtgs_utr_reference,'') || '|' ||
    coalesce(v_prev_hash,'GENESIS'),
    'sha256'), 'hex');

  NEW.previous_hash := v_prev_hash;

  RETURN NEW;
END; $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_ledger_hash ON disbursement.form_d_ledger;
CREATE TRIGGER trg_ledger_hash BEFORE INSERT ON disbursement.form_d_ledger
  FOR EACH ROW EXECUTE FUNCTION disbursement.compute_ledger_hash();

COMMENT ON FUNCTION disbursement.compute_ledger_hash IS
  'BEFORE INSERT trigger: computes SHA-256 row_hash and sets previous_hash.
   Scoped per-proposal — entries from different proposals maintain independent chains.
   M40 fix: added WHERE proposal_id = NEW.proposal_id to prevent cross-proposal chain links.';
