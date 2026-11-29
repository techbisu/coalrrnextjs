-- M104_add_form_submitted_at_to_document_instance.sql
-- M2-4: Track form submission timestamp to lock document form_data against post-submission edits

ALTER TABLE public.document_instance
  ADD COLUMN IF NOT EXISTS form_submitted_at TIMESTAMPTZ;
