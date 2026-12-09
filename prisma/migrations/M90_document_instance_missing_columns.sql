-- M90_document_instance_missing_columns.sql
-- Adds columns defined in schema.prisma but missing from the database.
-- These columns are referenced by generationUpdateColumns in
-- PrismaDocumentInstanceRepository.ts and used by GenerateDocumentUseCase
-- via the generation-lease update path (raw SQL).
--
-- WARNING: This migration must be applied against the live database before
-- GenerateDocumentUseCase can successfully update document instances with
-- a generation lease token.

-- 1. PDF artifact columns
ALTER TABLE public.document_instance
  ADD COLUMN IF NOT EXISTS pdf_file_id VARCHAR(64);

ALTER TABLE public.document_instance
  ADD COLUMN IF NOT EXISTS pdf_fingerprint VARCHAR(64);

ALTER TABLE public.document_instance
  ADD COLUMN IF NOT EXISTS pdf_status VARCHAR(20) DEFAULT 'NONE';

ALTER TABLE public.document_instance
  ADD COLUMN IF NOT EXISTS pdf_generated_ts BIGINT;

ALTER TABLE public.document_instance
  ADD COLUMN IF NOT EXISTS pdf_error_details TEXT;

-- 2. Workflow / state columns
ALTER TABLE public.document_instance
  ADD COLUMN IF NOT EXISTS state VARCHAR(60);

ALTER TABLE public.document_instance
  ADD COLUMN IF NOT EXISTS flow_code VARCHAR(60);

-- 3. Document fingerprint column
ALTER TABLE public.document_instance
  ADD COLUMN IF NOT EXISTS document_fingerprint VARCHAR(64);

-- 4. Generation lease columns
ALTER TABLE public.document_instance
  ADD COLUMN IF NOT EXISTS generation_lease_token UUID;

ALTER TABLE public.document_instance
  ADD COLUMN IF NOT EXISTS generation_lease_expires_at TIMESTAMPTZ(6);

-- 5. Submission / user columns
ALTER TABLE public.document_instance
  ADD COLUMN IF NOT EXISTS form_submitted_at TIMESTAMPTZ(6);

ALTER TABLE public.document_instance
  ADD COLUMN IF NOT EXISTS generated_by INTEGER;

-- 6. Indexes
CREATE INDEX IF NOT EXISTS idx_document_instance_state
  ON public.document_instance (state);

CREATE INDEX IF NOT EXISTS idx_document_instance_flow_code
  ON public.document_instance (flow_code);

CREATE INDEX IF NOT EXISTS idx_doc_instance_context
  ON public.document_instance (application_id, context_id);

CREATE INDEX IF NOT EXISTS idx_document_instance_pdf_lookup
  ON public.document_instance (document_instance_id, pdf_fingerprint);

CREATE INDEX IF NOT EXISTS idx_document_instance_pdf_status
  ON public.document_instance (pdf_status)
  WHERE pdf_status = ANY (ARRAY['STALE'::varchar, 'GENERATING'::varchar]);

-- 7. Foreign keys
ALTER TABLE public.document_instance
  ADD CONSTRAINT document_instance_generated_by_fkey
  FOREIGN KEY (generated_by) REFERENCES public.user(user_id)
  ON DELETE NO ACTION ON UPDATE NO ACTION;

ALTER TABLE public.document_instance
  ADD CONSTRAINT document_instance_pdf_file_id_fkey
  FOREIGN KEY (pdf_file_id) REFERENCES public.file_record(file_id)
  ON UPDATE NO ACTION ON DELETE NO ACTION;
