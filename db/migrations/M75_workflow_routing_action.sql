-- =============================================================================
-- Migration: M75_workflow_routing_action.sql
-- Module: Workflow Engine Routing Actions (COALRR M2 Simplification Phase 4)
-- Invariants: BR-6 (nowEpoch timestamps), BR-9 (sequential migration, idempotent guards,
--             in-file assertions), BR-21 (fail-loud validation), BR-22 (closed enum check),
--             BR-23 (strict RBAC & scope isolation), BR-29 (justification & immutability).
-- =============================================================================

-- ── SECTION 1: CREATE TABLE public.workflow_routing_action ──────────────────
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.tables 
    WHERE table_schema = 'public' 
      AND table_name = 'workflow_routing_action'
  ) THEN
    CREATE TABLE public.workflow_routing_action (
      routing_action_id   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      process_instance_id UUID NOT NULL REFERENCES public.process_instance(id) ON DELETE CASCADE,
      entity_type         VARCHAR(50) NOT NULL,
      entity_id           VARCHAR(100) NOT NULL,
      action_type         VARCHAR(30) NOT NULL,
      from_group          VARCHAR(60) NULL,
      from_state          VARCHAR(60) NULL,
      to_group            VARCHAR(60) NULL,
      to_state            VARCHAR(60) NULL,
      mode                VARCHAR(20) NOT NULL DEFAULT 'AUTO',
      justification       TEXT NOT NULL,
      recommendation      TEXT NULL,
      actioned_by         BIGINT NOT NULL,
      actioned_role       VARCHAR(60) NOT NULL,
      actioned_ts         BIGINT NOT NULL,
      route_snapshot      JSONB NOT NULL DEFAULT '{}'::jsonb,
      status              VARCHAR(20) NOT NULL DEFAULT 'EXECUTED',
      supersedes_id       UUID NULL REFERENCES public.workflow_routing_action(routing_action_id),
      parent_return_id    UUID NULL REFERENCES public.workflow_routing_action(routing_action_id),
      created_at          TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

      CONSTRAINT chk_wra_action_type 
        CHECK (action_type IN ('FORWARD', 'RETURN', 'ESCALATE', 'REVIEW_REQUEST', 'REVIEW_RESPONSE', 'RE_EXECUTE')),
      CONSTRAINT chk_wra_mode 
        CHECK (mode IN ('AUTO', 'SUGGEST', 'OVERRIDE')),
      CONSTRAINT chk_wra_status 
        CHECK (status IN ('EXECUTED', 'SUPERSEDED', 'ROLLED_BACK'))
    );
  END IF;
END $$;

-- ── SECTION 2: INDEXES ───────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_wra_process_instance_id 
  ON public.workflow_routing_action (process_instance_id);

CREATE INDEX IF NOT EXISTS idx_wra_entity 
  ON public.workflow_routing_action (entity_type, entity_id);

CREATE INDEX IF NOT EXISTS idx_wra_actioned_by 
  ON public.workflow_routing_action (actioned_by);

CREATE INDEX IF NOT EXISTS idx_wra_status 
  ON public.workflow_routing_action (status);

CREATE INDEX IF NOT EXISTS idx_wra_created_at 
  ON public.workflow_routing_action (created_at);

-- ── SECTION 3: BACKFILL FROM workflow_action_history ────────────────────────
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables 
    WHERE table_schema = 'public' 
      AND table_name = 'workflow_action_history'
  ) THEN
    INSERT INTO public.workflow_routing_action (
      process_instance_id,
      entity_type,
      entity_id,
      action_type,
      from_state,
      to_state,
      mode,
      justification,
      recommendation,
      actioned_by,
      actioned_role,
      actioned_ts,
      route_snapshot,
      status,
      created_at
    )
    SELECT
      pi.id AS process_instance_id,
      wah.entity_type,
      wah.entity_id,
      CASE
        WHEN UPPER(wah.action) IN ('FORWARD', 'SUBMIT', 'APPROVE') THEN 'FORWARD'
        WHEN UPPER(wah.action) IN ('RETURN', 'REJECT') THEN 'RETURN'
        WHEN UPPER(wah.action) = 'ESCALATE' THEN 'ESCALATE'
        WHEN UPPER(wah.action) IN ('REVIEW_REQUEST', 'REFER') THEN 'REVIEW_REQUEST'
        WHEN UPPER(wah.action) = 'REVIEW_RESPONSE' THEN 'REVIEW_RESPONSE'
        WHEN UPPER(wah.action) = 'RE_EXECUTE' THEN 'RE_EXECUTE'
        ELSE 'FORWARD'
      END AS action_type,
      wah.from_state,
      wah.to_state,
      'AUTO' AS mode,
      COALESCE(
        CASE WHEN LENGTH(TRIM(wah.comments)) >= 20 THEN wah.comments ELSE NULL END,
        'Legacy workflow action backfilled from workflow_action_history'
      ) AS justification,
      wah.recommendations_json::text AS recommendation,
      COALESCE(wah.user_id, 1)::bigint AS actioned_by,
      COALESCE(wah.entry_by, 'System') AS actioned_role,
      COALESCE(EXTRACT(EPOCH FROM wah.entry_ts)::bigint, EXTRACT(EPOCH FROM CURRENT_TIMESTAMP)::bigint) AS actioned_ts,
      '{}'::jsonb AS route_snapshot,
      'EXECUTED' AS status,
      COALESCE(wah.entry_ts, CURRENT_TIMESTAMP) AS created_at
    FROM public.workflow_action_history wah
    INNER JOIN public.process_instance pi 
      ON pi.entity_type = wah.entity_type AND pi.entity_id = wah.entity_id
    WHERE NOT EXISTS (
      SELECT 1 FROM public.workflow_routing_action wra
      WHERE wra.process_instance_id = pi.id
        AND wra.created_at = wah.entry_ts
    );
  END IF;
END $$;

-- ── SECTION 4: IN-FILE ASSERTIONS (FAIL-LOUD VALIDATION) ─────────────────────
DO $$
DECLARE
  v_table_exists BOOLEAN;
  v_chk_action BOOLEAN;
  v_chk_mode BOOLEAN;
  v_chk_status BOOLEAN;
  v_index_count INT;
BEGIN
  -- Assertion 1: Table exists
  SELECT EXISTS (
    SELECT 1 FROM information_schema.tables 
    WHERE table_schema = 'public' 
      AND table_name = 'workflow_routing_action'
  ) INTO v_table_exists;

  IF NOT v_table_exists THEN
    RAISE EXCEPTION '[M75-ASSERTION-FAILED] Table public.workflow_routing_action does not exist.';
  END IF;

  -- Assertion 2: Check constraints exist
  SELECT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_wra_action_type') INTO v_chk_action;
  SELECT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_wra_mode') INTO v_chk_mode;
  SELECT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_wra_status') INTO v_chk_status;

  IF NOT (v_chk_action AND v_chk_mode AND v_chk_status) THEN
    RAISE EXCEPTION '[M75-ASSERTION-FAILED] One or more check constraints missing on workflow_routing_action.';
  END IF;

  -- Assertion 3: Indexes exist
  SELECT count(*) INTO v_index_count
  FROM pg_indexes 
  WHERE schemaname = 'public' 
    AND tablename = 'workflow_routing_action'
    AND indexname IN (
      'idx_wra_process_instance_id',
      'idx_wra_entity',
      'idx_wra_actioned_by',
      'idx_wra_status',
      'idx_wra_created_at'
    );

  IF v_index_count < 5 THEN
    RAISE EXCEPTION '[M75-ASSERTION-FAILED] Missing required indexes on workflow_routing_action. Found: %/5', v_index_count;
  END IF;

  RAISE NOTICE '[M75-SUCCESS] Table public.workflow_routing_action created, verified, and backfilled successfully.';
END $$;
