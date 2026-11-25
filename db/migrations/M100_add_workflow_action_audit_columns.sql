-- db/migrations/M100_add_workflow_action_audit_columns.sql
-- Description: Add user_agent and ip_address to public.workflow_action for tamper-evident HTTP request tracking (DEC-40 / V3)

ALTER TABLE public.workflow_action 
ADD COLUMN IF NOT EXISTS user_agent TEXT,
ADD COLUMN IF NOT EXISTS ip_address VARCHAR(45);

COMMENT ON COLUMN public.workflow_action.user_agent IS 'Client HTTP User-Agent string captured at request boundary';
COMMENT ON COLUMN public.workflow_action.ip_address IS 'Client IPv4/IPv6 address captured at request boundary';
