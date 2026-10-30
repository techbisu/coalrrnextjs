-- =============================================================================
-- Migration: M80_workflow_spine.sql
-- Module: Workflow Spine (Phase 7 Wave 1)
-- Invariants: DEC-6 (FK Name Identity: public."user"(user_id)),
--             DEC-40 (Code-Defined Typed Workflow Spine with Derived Projections),
--             BR-29 (≥20 non-whitespace justification DDL CHECK constraint),
--             BR-30 (Pin-to-desk working claim claimed_by),
--             BR-48 (Single-Writer State Mutex & Atomic Row Locking).
-- =============================================================================

BEGIN;

-- ── 1. Create table public.process ──────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.process (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type      VARCHAR(100) NOT NULL,
  entity_id        VARCHAR(100) NOT NULL,
  flow_code        VARCHAR(100) NOT NULL,
  state            VARCHAR(100) NOT NULL,
  claimed_by       BIGINT REFERENCES public."user"(user_id) ON DELETE SET NULL,
  pending_review   JSONB DEFAULT NULL,
  state_entered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_process_entity_flow UNIQUE (entity_type, entity_id, flow_code)
);

CREATE INDEX IF NOT EXISTS idx_process_flow_state ON public.process (flow_code, state);
CREATE INDEX IF NOT EXISTS idx_process_entity ON public.process (entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_process_claimed_by ON public.process (claimed_by);

-- ── 2. Create table public.workflow_action ──────────────────────────────────
CREATE TABLE IF NOT EXISTS public.workflow_action (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  process_id     UUID NOT NULL REFERENCES public.process(id) ON DELETE CASCADE,
  action         VARCHAR(50) NOT NULL,
  from_state     VARCHAR(100) NOT NULL,
  to_state       VARCHAR(100) NOT NULL,
  actor_id       BIGINT NOT NULL REFERENCES public."user"(user_id),
  justification  TEXT NOT NULL,
  recommendation TEXT,
  in_reply_to    UUID REFERENCES public.workflow_action(id) ON DELETE SET NULL,
  meta           JSONB DEFAULT '{}'::jsonb,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_workflow_action_justification CHECK (length(btrim(justification)) >= 20)
);

CREATE INDEX IF NOT EXISTS idx_workflow_action_process_created ON public.workflow_action (process_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_workflow_action_actor ON public.workflow_action (actor_id);

COMMIT;
