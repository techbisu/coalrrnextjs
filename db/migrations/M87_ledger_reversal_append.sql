-- M87: DATABASE-OWNED LEDGER REVERSAL APPEND
-- M87: database-owned Form-D reversal append
-- Requires explicit approval before live execution.

BEGIN;

CREATE OR REPLACE FUNCTION disbursement.append_ledger_reversal(
  p_entry_id text,
  p_reversal_reason text,
  p_entry_by varchar
)
RETURNS TABLE(success boolean, entry_id text, already_reversed boolean)
LANGUAGE plpgsql
AS $$
DECLARE
  v_original disbursement.form_d_ledger%ROWTYPE;
  v_reversal_key text;
  v_entry_id text;
  v_snapshot jsonb;
BEGIN
  IF p_entry_id IS NULL OR btrim(p_entry_id) = ''
     OR p_reversal_reason IS NULL OR btrim(p_reversal_reason) = ''
     OR p_entry_by IS NULL OR btrim(p_entry_by) = '' THEN
    RAISE EXCEPTION 'entry_id, reversal_reason, and entry_by are required';
  END IF;

  SELECT * INTO STRICT v_original
  FROM disbursement.form_d_ledger
  WHERE id = p_entry_id
  FOR SHARE;

  v_reversal_key := 'REV:' || p_entry_id || ':' || encode(digest(btrim(p_reversal_reason), 'sha256'), 'hex');

  IF EXISTS (
    SELECT 1 FROM disbursement.form_d_ledger
    WHERE idempotency_key = v_reversal_key
  ) THEN
    RETURN QUERY SELECT FALSE, NULL::text, TRUE;
    RETURN;
  END IF;

  PERFORM pg_advisory_xact_lock(
    hashtextextended(COALESCE(v_original.proposal_id::text, 'GENESIS'), 0)
  );

  v_entry_id := gen_random_uuid()::text;
  v_snapshot := jsonb_build_object(
    'reversal_reason', btrim(p_reversal_reason),
    'reversed_by', p_entry_by,
    'original_entry_id', p_entry_id
  ) || COALESCE(v_original.rate_snapshot, '{}'::jsonb);

  INSERT INTO disbursement.form_d_ledger (
    id, order_id, proposal_id, plot_id, payee_type, payee_pan_hash,
    payee_dept_code, payee_name, amount_land, amount_rnr,
    rtgs_utr_reference, rate_snapshot, idempotency_key, paid_at,
    state, entry_by
  ) VALUES (
    v_entry_id, v_original.order_id, v_original.proposal_id, v_original.plot_id,
    v_original.payee_type, v_original.payee_pan_hash, v_original.payee_dept_code,
    COALESCE('REV: ' || v_original.payee_name, 'Reversal'),
    -abs(v_original.amount_land), -abs(v_original.amount_rnr),
    v_original.rtgs_utr_reference, v_snapshot, v_reversal_key, now(),
    'reversed', p_entry_by
  );

  RETURN QUERY SELECT TRUE, v_entry_id, FALSE;
EXCEPTION
  WHEN no_data_found THEN
    RAISE EXCEPTION 'ledger entry % does not exist', p_entry_id;
  WHEN unique_violation THEN
    RETURN QUERY SELECT FALSE, NULL::text, TRUE;
END; $$;

COMMIT;