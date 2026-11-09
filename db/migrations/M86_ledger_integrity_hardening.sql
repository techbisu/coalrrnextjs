-- M86: LEDGER INTEGRITY HARDENING
-- Ledger integrity hardening review draft
-- Target: coalrrnextjsv2 / disbursement
--
-- Preconditions:
--   1. Confirm the application runtime role separately from the audit superuser.
--   2. Confirm all callers pass a real disbursement.order_id.
--   3. Run the duplicate/orphan preflight below and abort on any non-zero result.
--   4. This file is executed only after review and explicit approval.
--
-- M86 is a forward-only manual migration. Runtime-role privilege changes are
-- intentionally excluded because local development currently uses postgres.

BEGIN;

-- PRECONDITION 1: no ledger duplicate idempotency keys.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM disbursement.form_d_ledger
    WHERE idempotency_key IS NOT NULL
    GROUP BY idempotency_key
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'ABORT: duplicate form_d_ledger idempotency keys exist';
  END IF;
END $$;

-- PRECONDITION 2: every order line has exactly one payroll source key.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM disbursement.order_line
    WHERE payroll_line_id IS NULL OR btrim(payroll_line_id) = ''
  ) THEN
    RAISE EXCEPTION 'ABORT: order_line contains NULL/blank payroll_line_id';
  END IF;
END $$;

-- PRECONDITION 3: no orphan order lines.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM disbursement.order_line ol
    LEFT JOIN disbursement."order" o ON o.order_id = ol.order_id
    WHERE o.order_id IS NULL
  ) THEN
    RAISE EXCEPTION 'ABORT: orphan order_line rows exist';
  END IF;
END $$;

-- Polymorphic source integrity: payroll and R&R use different physical tables,
-- so a direct cross-table FK is impossible. Enforce the discriminator and source
-- existence in one trigger instead.
CREATE OR REPLACE FUNCTION disbursement.validate_order_line_source() RETURNS trigger AS $$
BEGIN
  IF NEW.source_module = 'payroll.compensation' THEN
    IF NOT EXISTS (SELECT 1 FROM payroll.compensation_payroll_line WHERE id = NEW.payroll_line_id) THEN
      RAISE EXCEPTION 'ABORT: payroll source line % does not exist', NEW.payroll_line_id;
    END IF;
  ELSIF NEW.source_module = 'rnr.payroll' THEN
    IF NOT EXISTS (SELECT 1 FROM rnr.payroll_line WHERE id = NEW.payroll_line_id) THEN
      RAISE EXCEPTION 'ABORT: R&R source line % does not exist', NEW.payroll_line_id;
    END IF;
  ELSE
    RAISE EXCEPTION 'ABORT: unsupported order_line source_module %', NEW.source_module;
  END IF;
  RETURN NEW;
END; $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_validate_order_line_source ON disbursement.order_line;
CREATE TRIGGER trg_validate_order_line_source
BEFORE INSERT OR UPDATE OF source_module, payroll_line_id
ON disbursement.order_line
FOR EACH ROW EXECUTE FUNCTION disbursement.validate_order_line_source();

-- Serialize concurrent inserts for the same proposal before selecting the
-- previous chain row. This prevents two transactions from selecting one
-- identical predecessor and creating competing branches.
CREATE OR REPLACE FUNCTION disbursement.compute_ledger_hash() RETURNS trigger AS $$
DECLARE
  v_prev_hash TEXT;
  v_lock_key  BIGINT;
BEGIN
  v_lock_key := hashtextextended(COALESCE(NEW.proposal_id::text, 'GENESIS'), 0);
  PERFORM pg_advisory_xact_lock(v_lock_key);

  SELECT row_hash INTO v_prev_hash
  FROM disbursement.form_d_ledger
  WHERE id <> NEW.id
    AND proposal_id IS NOT DISTINCT FROM NEW.proposal_id
  ORDER BY entry_ts DESC, id DESC
  LIMIT 1;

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

-- Fail closed when the order or its proposal cannot be resolved. The existing
-- LIMIT 1 fallback is unsafe because it can attach a payment to another case.
CREATE OR REPLACE FUNCTION disbursement.append_ledger_entry(
  p_order_id uuid,
  p_payroll_line_id text,
  p_idempotency_key text,
  p_payee_type varchar,
  p_payee_pan_hash char,
  p_payee_name varchar,
  p_amount_land numeric,
  p_amount_rnr numeric,
  p_rtgs_urn text,
  p_rate_snapshot jsonb,
  p_entry_by varchar
)
RETURNS TABLE(success boolean, entry_id text, already_paid boolean)
LANGUAGE plpgsql
AS $$
DECLARE
  v_entry_id TEXT;
  v_proposal_id UUID;
BEGIN
  IF p_order_id IS NULL OR p_idempotency_key IS NULL OR btrim(p_idempotency_key) = '' THEN
    RAISE EXCEPTION 'order_id and non-blank idempotency_key are required';
  END IF;

  IF EXISTS (
    SELECT 1 FROM disbursement.form_d_ledger
    WHERE idempotency_key = p_idempotency_key
  ) THEN
    RETURN QUERY SELECT FALSE, NULL::text, TRUE;
    RETURN;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM disbursement.order_line ol
    WHERE ol.order_id = p_order_id
      AND ol.payroll_line_id = p_payroll_line_id
  ) THEN
    RAISE EXCEPTION 'ABORT: payroll line % is not an order line for order %', p_payroll_line_id, p_order_id;
  END IF;

  SELECT o.proposal_id
    INTO STRICT v_proposal_id
  FROM disbursement."order" o
  WHERE o.order_id = p_order_id;

  IF v_proposal_id IS NULL THEN
    RAISE EXCEPTION 'ABORT: disbursement order % has no proposal_id', p_order_id;
  END IF;

  v_entry_id := gen_random_uuid()::text;

  INSERT INTO disbursement.form_d_ledger (
    id, order_id, proposal_id, payee_type, payee_pan_hash, payee_name,
    amount_land, amount_rnr, rtgs_utr_reference, rate_snapshot,
    idempotency_key, paid_at, state, entry_by
  ) VALUES (
    v_entry_id, p_order_id, v_proposal_id, p_payee_type, p_payee_pan_hash,
    p_payee_name, COALESCE(p_amount_land, 0), COALESCE(p_amount_rnr, 0),
    p_rtgs_urn, p_rate_snapshot, p_idempotency_key, now(), 'executed', p_entry_by
  );

  RETURN QUERY SELECT TRUE, v_entry_id, FALSE;
EXCEPTION
  WHEN no_data_found THEN
    RAISE EXCEPTION 'ABORT: disbursement order % does not exist', p_order_id;
  WHEN unique_violation THEN
    RETURN QUERY SELECT FALSE, NULL::text, TRUE;
END; $$;

-- Deterministic chain inspection. This function reports malformed links; it
-- does not repair data.
CREATE OR REPLACE FUNCTION disbursement.verify_ledger_chain(p_proposal_id uuid DEFAULT NULL)
RETURNS TABLE(
  proposal_id uuid,
  row_count bigint,
  broken_links bigint,
  null_hashes bigint,
  duplicate_hashes bigint
)
LANGUAGE sql
STABLE
AS $$
  WITH chain AS (
    SELECT l.proposal_id, l.row_hash, l.previous_hash,
           lag(l.row_hash) OVER (
             PARTITION BY l.proposal_id ORDER BY l.entry_ts, l.id
           ) AS expected_previous
    FROM disbursement.form_d_ledger l
    WHERE p_proposal_id IS NULL OR l.proposal_id = p_proposal_id
  ), grouped AS (
    SELECT proposal_id,
           count(*) AS row_count,
           count(*) FILTER (
             WHERE coalesce(previous_hash, 'GENESIS') <> coalesce(expected_previous, 'GENESIS')
           ) AS broken_links,
           count(*) FILTER (WHERE row_hash IS NULL) AS null_hashes
    FROM chain
    GROUP BY proposal_id
  ), duplicates AS (
    SELECT proposal_id, count(*) - count(DISTINCT row_hash) AS duplicate_hashes
    FROM chain
    WHERE row_hash IS NOT NULL
    GROUP BY proposal_id
  )
  SELECT g.proposal_id, g.row_count, g.broken_links, g.null_hashes,
         coalesce(d.duplicate_hashes, 0)
  FROM grouped g
  LEFT JOIN duplicates d USING (proposal_id)
  ORDER BY g.proposal_id;
$$;

-- POSTCONDITION: all current chains pass the deterministic inspection.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM disbursement.verify_ledger_chain(NULL)
    WHERE broken_links <> 0 OR null_hashes <> 0 OR duplicate_hashes <> 0
  ) THEN
    RAISE EXCEPTION 'ABORT: existing ledger chain verification failed';
  END IF;
END $$;

-- Runtime-role grants are intentionally not changed here. Identify the actual
-- runtime role first; then revoke UPDATE/DELETE/TRUNCATE from that role and
-- verify it is not the table owner or a superuser.

COMMIT;