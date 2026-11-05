-- Migration M73: PAF supersession and quarantine logging
-- Schema: paf, rnr

-- 1. Add supersedes_id to paf.paf_family
ALTER TABLE paf.paf_family 
  ADD COLUMN IF NOT EXISTS supersedes_id VARCHAR(64);

-- 2. Add supersedes_id and paf_snapshot to rnr.payroll_line
ALTER TABLE rnr.payroll_line 
  ADD COLUMN IF NOT EXISTS supersedes_id VARCHAR(64),
  ADD COLUMN IF NOT EXISTS paf_snapshot JSONB;

-- 3. Create paf.import_quarantine table
CREATE TABLE IF NOT EXISTS paf.import_quarantine (
  quarantine_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  proposal_id UUID NOT NULL,
  row_number INT NOT NULL,
  raw_payload JSONB NOT NULL,
  error_code VARCHAR(50) NOT NULL,
  error_message TEXT NOT NULL,
  pan_hash CHAR(64),
  pan_last4 VARCHAR(4),
  source VARCHAR(50) NOT NULL DEFAULT 'AGENCY_IMPORT',
  status VARCHAR(30) NOT NULL DEFAULT 'QUARANTINED',
  entry_by VARCHAR(64) NOT NULL,
  entry_ts BIGINT NOT NULL DEFAULT (date_part('epoch'::text, now())),
  resolved_by VARCHAR(64),
  resolved_ts BIGINT,
  CONSTRAINT fk_import_quarantine_proposal FOREIGN KEY (proposal_id) 
    REFERENCES acquisition.acq_proposal(proposal_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_quarantine_proposal ON paf.import_quarantine(proposal_id);
CREATE INDEX IF NOT EXISTS idx_quarantine_pan ON paf.import_quarantine(pan_hash) WHERE pan_hash IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_quarantine_status ON paf.import_quarantine(status);

