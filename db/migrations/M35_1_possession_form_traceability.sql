-- ═══════════════════════════════════════════════════════════════════════
-- MIGRATION M35.1: PHYSICAL POSSESSION MODULE (M5) FORM TRACEABILITY
-- Adds explicit FK traceability links to M3 upstream documents (Form-II, Form-III)
-- ═══════════════════════════════════════════════════════════════════════

ALTER TABLE possession.record
  ADD COLUMN IF NOT EXISTS form_ii_instance_id TEXT,
  ADD COLUMN IF NOT EXISTS form_iii_publication_id UUID;

COMMENT ON COLUMN possession.record.form_ii_instance_id IS
  'FK to M3 document_instance (FORM_II) — the signed land use certificate that was verified as a dispatch prerequisite. M5 links to it, never generates it.';

COMMENT ON COLUMN possession.record.form_iii_publication_id IS
  'FK to M3 claims.notification_publication (FORM_III) — the 21-day public notice whose expiry was verified as a dispatch prerequisite.';
