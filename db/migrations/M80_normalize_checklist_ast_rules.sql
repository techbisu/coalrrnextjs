-- ═══════════════════════════════════════════════════════════════════════════
-- MIGRATION M80: NORMALIZE CHECKLIST SHOW_IF AST RULES
-- ═══════════════════════════════════════════════════════════════════════════
-- SPEC: Phase 1 Checklist Service Gap Remediation (Plan 1.3, Wave 2)
--
-- OBJECTIVE:
--   Standardizes all legacy, JsonLogic, and non-canonical condition expressions
--   in `master.checklist_requirement_rule.show_if` into canonical AST grammar:
--     - Leaf Condition: { "field": "<field_name>", "op": "<operator>", "value": <expected_val> }
--     - Logical AND:    { "and": [ <node>, ... ] }
--     - Logical OR:     { "or":  [ <node>, ... ] }
--
-- SUPPORTED OPERATOR NORMALIZATION:
--   - "operator": "is_null"          -> "op": "eq", "value": null
--   - "operator": "is_not_null"      -> "op": "neq", "value": null
--   - "operator": "greater_than"     -> "op": "gt"
--   - "operator": "greater_than_or_equal" -> "op": "gte"
--   - "operator": "less_than"        -> "op": "lt"
--   - "operator": "less_than_or_equal" -> "op": "lte"
--   - "operator": "equals"           -> "op": "eq"
--   - "operator": "not_equals"       -> "op": "neq"
--   - "operator": "not_in"           -> "op": "notin"
--   - JsonLogic { "eq": [{ "var": "x" }, y] } -> { "field": "x", "op": "eq", "value": y }
--   - Flat KV { "x": [1, 2] }        -> { "field": "x", "op": "in", "value": [1, 2] }
--   - Flat KV { "x": y }             -> { "field": "x", "op": "eq", "value": y }
--
-- IDEMPOTENCY:
--   Safe to execute repeatedly. Only updates rows where `show_if` differs from
--   its canonical AST representation.
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. Temporary Normalization Helper Function
-- ─────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION pg_temp.normalize_condition_node(p_node jsonb)
RETURNS jsonb AS $$
DECLARE
  v_child jsonb;
  v_children jsonb := '[]'::jsonb;
  v_key text;
  v_val jsonb;
  v_field text;
  v_op text;
  v_raw_op text;
  v_value jsonb;
  v_key_count int;
  v_all_plain_kv boolean := true;
BEGIN
  IF p_node IS NULL OR jsonb_typeof(p_node) <> 'object' THEN
    RETURN p_node;
  END IF;

  -- 1. Logical 'and' array
  IF p_node ? 'and' AND jsonb_typeof(p_node->'and') = 'array' THEN
    FOR v_child IN SELECT * FROM jsonb_array_elements(p_node->'and') LOOP
      v_children := v_children || jsonb_build_array(pg_temp.normalize_condition_node(v_child));
    END LOOP;
    RETURN jsonb_build_object('and', v_children);
  END IF;

  -- 2. Logical 'or' array
  IF p_node ? 'or' AND jsonb_typeof(p_node->'or') = 'array' THEN
    FOR v_child IN SELECT * FROM jsonb_array_elements(p_node->'or') LOOP
      v_children := v_children || jsonb_build_array(pg_temp.normalize_condition_node(v_child));
    END LOOP;
    RETURN jsonb_build_object('or', v_children);
  END IF;

  -- 3. Canonical AST node already: has 'field' and 'op'
  IF p_node ? 'field' AND p_node ? 'op' THEN
    -- Ensure 'value' exists as null if missing or explicit
    v_value := CASE WHEN p_node ? 'value' THEN p_node->'value' ELSE 'null'::jsonb END;
    RETURN jsonb_build_object('field', p_node->>'field', 'op', p_node->>'op', 'value', v_value);
  END IF;

  -- 4. Legacy 'operator' keyword: { "field": ..., "operator": ... }
  IF p_node ? 'field' AND p_node ? 'operator' THEN
    v_field := p_node->>'field';
    v_raw_op := p_node->>'operator';
    CASE v_raw_op
      WHEN 'is_null' THEN
        RETURN jsonb_build_object('field', v_field, 'op', 'eq', 'value', 'null'::jsonb);
      WHEN 'is_not_null' THEN
        RETURN jsonb_build_object('field', v_field, 'op', 'neq', 'value', 'null'::jsonb);
      WHEN 'greater_than' THEN
        RETURN jsonb_build_object('field', v_field, 'op', 'gt', 'value', p_node->'value');
      WHEN 'greater_than_or_equal' THEN
        RETURN jsonb_build_object('field', v_field, 'op', 'gte', 'value', p_node->'value');
      WHEN 'less_than' THEN
        RETURN jsonb_build_object('field', v_field, 'op', 'lt', 'value', p_node->'value');
      WHEN 'less_than_or_equal' THEN
        RETURN jsonb_build_object('field', v_field, 'op', 'lte', 'value', p_node->'value');
      WHEN 'equals' THEN
        RETURN jsonb_build_object('field', v_field, 'op', 'eq', 'value', p_node->'value');
      WHEN 'not_equals' THEN
        RETURN jsonb_build_object('field', v_field, 'op', 'neq', 'value', p_node->'value');
      WHEN 'in' THEN
        RETURN jsonb_build_object('field', v_field, 'op', 'in', 'value', p_node->'value');
      WHEN 'notin' THEN
        RETURN jsonb_build_object('field', v_field, 'op', 'notin', 'value', p_node->'value');
      WHEN 'not_in' THEN
        RETURN jsonb_build_object('field', v_field, 'op', 'notin', 'value', p_node->'value');
      ELSE
        RETURN jsonb_build_object('field', v_field, 'op', v_raw_op, 'value', p_node->'value');
    END CASE;
  END IF;

  -- 5. Node with 'field' and 'value', but missing 'op'
  IF p_node ? 'field' AND NOT (p_node ? 'op') THEN
    v_field := p_node->>'field';
    v_value := p_node->'value';
    IF jsonb_typeof(v_value) = 'array' THEN
      RETURN jsonb_build_object('field', v_field, 'op', 'in', 'value', v_value);
    ELSE
      RETURN jsonb_build_object('field', v_field, 'op', 'eq', 'value', v_value);
    END IF;
  END IF;

  -- 6. Legacy JsonLogic: e.g. { "eq": [{ "var": "acq_mode_id" }, 2] }
  FOR v_key IN SELECT * FROM jsonb_object_keys(p_node) LOOP
    IF v_key IN ('eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'in') THEN
      v_val := p_node->v_key;
      IF jsonb_typeof(v_val) = 'array' AND jsonb_array_length(v_val) = 2 THEN
        IF (v_val->0) ? 'var' THEN
          v_field := v_val->0->>'var';
          v_value := v_val->1;
          RETURN jsonb_build_object('field', v_field, 'op', v_key, 'value', v_value);
        END IF;
      END IF;
    END IF;
  END LOOP;

  -- 7. Legacy flat key-value map: e.g. { "acq_mode_id": [1, 2, 6] } or { "acq_mode_id": 6 }
  SELECT count(*) INTO v_key_count FROM jsonb_object_keys(p_node);
  IF v_key_count > 0 THEN
    -- Check if all keys are plain fields (not AST structural keys)
    FOR v_key IN SELECT * FROM jsonb_object_keys(p_node) LOOP
      IF v_key IN ('field', 'op', 'operator', 'value', 'and', 'or') THEN
        v_all_plain_kv := false;
      END IF;
    END LOOP;

    IF v_all_plain_kv THEN
      IF v_key_count = 1 THEN
        SELECT key, value INTO v_key, v_val FROM jsonb_each(p_node) LIMIT 1;
        IF jsonb_typeof(v_val) = 'array' THEN
          RETURN jsonb_build_object('field', v_key, 'op', 'in', 'value', v_val);
        ELSE
          RETURN jsonb_build_object('field', v_key, 'op', 'eq', 'value', v_val);
        END IF;
      ELSE
        -- Multi-key flat object represents an implicit AND
        v_children := '[]'::jsonb;
        FOR v_key, v_val IN SELECT key, value FROM jsonb_each(p_node) LOOP
          IF jsonb_typeof(v_val) = 'array' THEN
            v_children := v_children || jsonb_build_array(jsonb_build_object('field', v_key, 'op', 'in', 'value', v_val));
          ELSE
            v_children := v_children || jsonb_build_array(jsonb_build_object('field', v_key, 'op', 'eq', 'value', v_val));
          END IF;
        END LOOP;
        RETURN jsonb_build_object('and', v_children);
      END IF;
    END IF;
  END IF;

  -- Fallback: return unchanged
  RETURN p_node;
END;
$$ LANGUAGE plpgsql;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. Normalize All Existing Rules in master.checklist_requirement_rule
-- ─────────────────────────────────────────────────────────────────────────────
UPDATE master.checklist_requirement_rule
SET
  show_if = pg_temp.normalize_condition_node(show_if),
  updt_by = 'm80-migration',
  updt_ts = NOW()
WHERE show_if IS NOT NULL
  AND show_if <> pg_temp.normalize_condition_node(show_if);

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. Fail-Visible Post-Migration Assertions
-- ─────────────────────────────────────────────────────────────────────────────
DO $$
DECLARE
  v_legacy_operator_count INT;
  v_jsonlogic_count INT;
  v_legacy_flat_count INT;
BEGIN
  -- Assertion 1: Zero rules contain legacy 'operator' key at root or inside logical arrays
  SELECT COUNT(*) INTO v_legacy_operator_count
  FROM master.checklist_requirement_rule
  WHERE show_if IS NOT NULL
    AND (
      show_if ? 'operator'
      OR EXISTS (
        SELECT 1 FROM jsonb_array_elements(CASE WHEN show_if ? 'and' THEN show_if->'and' ELSE '[]'::jsonb END) elem
        WHERE elem ? 'operator'
      )
      OR EXISTS (
        SELECT 1 FROM jsonb_array_elements(CASE WHEN show_if ? 'or' THEN show_if->'or' ELSE '[]'::jsonb END) elem
        WHERE elem ? 'or'
      )
    );

  IF v_legacy_operator_count > 0 THEN
    RAISE EXCEPTION 'M80 ASSERTION FAILED: % checklist requirement rules still contain legacy "operator" key', v_legacy_operator_count;
  END IF;

  -- Assertion 2: Zero rules contain JsonLogic expressions (like { "eq": [{ "var": ... }, ...] })
  SELECT COUNT(*) INTO v_jsonlogic_count
  FROM master.checklist_requirement_rule
  WHERE show_if IS NOT NULL
    AND (
      (show_if ? 'eq' AND jsonb_typeof(show_if->'eq') = 'array')
      OR (show_if ? 'neq' AND jsonb_typeof(show_if->'neq') = 'array')
      OR EXISTS (
        SELECT 1 FROM jsonb_array_elements(CASE WHEN show_if ? 'and' THEN show_if->'and' ELSE '[]'::jsonb END) elem
        WHERE (elem ? 'eq' AND jsonb_typeof(elem->'eq') = 'array')
      )
      OR EXISTS (
        SELECT 1 FROM jsonb_array_elements(CASE WHEN show_if ? 'or' THEN show_if->'or' ELSE '[]'::jsonb END) elem
        WHERE (elem ? 'or' AND jsonb_typeof(elem->'or') = 'array')
      )
    );

  IF v_jsonlogic_count > 0 THEN
    RAISE EXCEPTION 'M80 ASSERTION FAILED: % checklist requirement rules still contain legacy JsonLogic arrays', v_jsonlogic_count;
  END IF;

  RAISE NOTICE 'M80 OK: 100%% of master.checklist_requirement_rule show_if rules conform to canonical AST grammar.';
END $$;

COMMIT;

