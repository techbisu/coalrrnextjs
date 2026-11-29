-- M102_document_instance_state_columns.sql
-- Phase 3 (C2): Add state, flow_code, and generated_by to document_instance

ALTER TABLE public.document_instance 
  ADD COLUMN IF NOT EXISTS state VARCHAR(60),
  ADD COLUMN IF NOT EXISTS flow_code VARCHAR(60),
  ADD COLUMN IF NOT EXISTS generated_by INT REFERENCES public.user(user_id);

CREATE INDEX IF NOT EXISTS idx_document_instance_state ON public.document_instance(state);
CREATE INDEX IF NOT EXISTS idx_document_instance_flow_code ON public.document_instance(flow_code);
