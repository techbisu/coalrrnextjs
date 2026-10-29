-- ═══════════════════════════════════════════════════════════════════════════
-- M76: Seed Checklist Notification Templates (N4, DEC-22)
-- ═══════════════════════════════════════════════════════════════════════════
-- Seeds notification templates:
--   - CHECKLIST_ACTION_REQUIRED: alerts desk assignee of required checklist item
--   - CHECKLIST_STAGE_CLEARED: alerts stakeholders when all stage requirements cleared
--
-- Single Source of Truth (SSoT): DEC-22
--
-- Manual Review Execution:
--   psql -d coalrr -f db/migrations/M76_checklist_notification_templates.sql
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

INSERT INTO public.notification_template (
    id,
    code,
    channel,
    subject,
    body,
    language,
    is_active,
    entry_ts,
    updt_ts,
    entry_by,
    updt_by
) VALUES 
(
    gen_random_uuid()::text,
    'CHECKLIST_ACTION_REQUIRED',
    'IN_APP',
    'Action Required: Checklist Item for {{entity_no}}',
    'Action is required on checklist item "{{item_title}}" in stage {{stage_label}} for entity {{entity_no}}.',
    'en',
    true,
    NOW(),
    NOW(),
    'system',
    'system'
),
(
    gen_random_uuid()::text,
    'CHECKLIST_STAGE_CLEARED',
    'IN_APP',
    'Checklist Stage Cleared: {{stage_label}} for {{entity_no}}',
    'All mandatory requirements for stage {{stage_label}} have been cleared for entity {{entity_no}}.',
    'en',
    true,
    NOW(),
    NOW(),
    'system',
    'system'
)
ON CONFLICT (code) DO UPDATE SET
    channel = EXCLUDED.channel,
    subject = EXCLUDED.subject,
    body = EXCLUDED.body,
    language = EXCLUDED.language,
    is_active = EXCLUDED.is_active,
    updt_ts = NOW(),
    updt_by = 'system';

COMMIT;

