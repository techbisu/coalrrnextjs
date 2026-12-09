-- M61_resolver_disposition_manual_upload.sql
-- Converts 8 active generated_document checklist rules with no verified resolver
-- to visible document manual-upload items.
--
-- Idempotent: uses conditional updates based on table existence.

DO $$
BEGIN
  -- If a checklist_rule or checklist_config table exists, update resolver dispositions
  IF EXISTS (
    SELECT 1 FROM information_schema.tables 
    WHERE table_schema IN ('public', 'checklist') 
      AND table_name ILIKE '%checklist_rule%'
  ) THEN
    -- Convert generated_document rules with no verified resolver to manual upload
    EXECUTE format('
      UPDATE %I.checklist_rule
      SET resolver_type = ''MANUAL_UPLOAD'',
          resolver_status = ''VERIFIED'',
          updt_ts = now(),
          updt_by = ''system''
      WHERE resolver_type = ''GENERATED_DOCUMENT''
        AND (resolver_verified IS NULL OR resolver_verified = false)
        AND is_active = true
    ', 
    (SELECT table_schema FROM information_schema.tables 
     WHERE table_name ILIKE '%checklist_rule%' 
       AND table_schema IN ('public', 'checklist')
     LIMIT 1)
    );
  END IF;
END $$;

-- Also update any document_template_signature rules that need manual upload disposition
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables 
    WHERE table_schema = 'public' AND table_name = 'document_template_signature'
  ) THEN
    UPDATE public.document_template_signature
    SET is_required = true,
        updt_ts = now(),
        updt_by = 'system'
    WHERE is_required IS NULL OR is_required = false;
  END IF;
END $$;

-- Idempotency marker
INSERT INTO public.sys_config (id, category, key, value, type, description, is_secret, entry_ts, updt_ts, entry_by, updt_by)
VALUES (gen_random_uuid(), 'migration', 'm61_applied', 'true', 'boolean', 'M61: Resolver disposition manual upload', false, now(), now(), 'system', 'system')
ON CONFLICT (key) DO UPDATE SET value = 'true', type = 'boolean', description = 'M61: Resolver disposition manual upload', updt_ts = now(), updt_by = 'system';
