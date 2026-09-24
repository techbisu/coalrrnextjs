-- ============================================================================
-- M43: Normalize audit columns (entry_by / updt_by) that are too short
-- ============================================================================
-- Defect (found during M1 pure-UI create-flow testing, 2026-09-14):
--   The application writes the acting user's name into entry_by/updt_by
--   (e.g. "System Super Admin" = 18 chars). master.mine and master.mouza
--   declare these columns as varchar(10), so ANY user with a name longer
--   than 10 characters cannot create mines or mouzas through the UI:
--     "Failed to create master data: ... value too long for column's type"
--   Other master tables already use 20-64 (area=50, project=20,
--   land_plot=64, project_mine.updt_by=64).
--
-- Complication: master.mine_master is a passthrough view over master.mine;
-- PostgreSQL forbids ALTER COLUMN TYPE on columns a view depends on, so the
-- view is dropped and recreated (definition preserved verbatim) inside the
-- same transaction.
--
-- Rollback:
--   DROP VIEW IF EXISTS master.mine_master;
--   ALTER TABLE master.mine  ALTER COLUMN entry_by TYPE varchar(10);
--   ALTER TABLE master.mine  ALTER COLUMN updt_by  TYPE varchar(10);
--   ALTER TABLE master.mouza ALTER COLUMN entry_by TYPE varchar(10);
--   ALTER TABLE master.mouza ALTER COLUMN updt_by  TYPE varchar(10);
--   CREATE VIEW master.mine_master AS SELECT ... FROM master.mine;
--   (rollback fails if any row exceeds 10 chars -- none expected)

BEGIN;

DROP VIEW IF EXISTS master.mine_master;

ALTER TABLE master.mine  ALTER COLUMN entry_by TYPE varchar(64);
ALTER TABLE master.mine  ALTER COLUMN updt_by  TYPE varchar(64);
ALTER TABLE master.mouza ALTER COLUMN entry_by TYPE varchar(64);
ALTER TABLE master.mouza ALTER COLUMN updt_by  TYPE varchar(64);

-- Recreate the passthrough view exactly as it existed before.
CREATE VIEW master.mine_master AS
SELECT mine.mine_cd,
       mine.mine_en,
       mine.mine_loc_vern,
       mine.area_cd,
       mine.area_coverd,
       mine.area_aquired,
       mine.entry_by,
       mine.updt_by,
       mine.entry_ts,
       mine.updt_ts,
       mine.del_ts,
       mine.is_active,
       mine.state_lgd,
       mine.mine_remarks,
       mine.adjacent_mine_ids
  FROM master.mine;

-- Verification: all four columns must now report 64; the view must exist.
SELECT table_name, column_name, character_maximum_length
FROM information_schema.columns
WHERE table_schema = 'master'
  AND table_name IN ('mine', 'mouza')
  AND column_name IN ('entry_by', 'updt_by')
ORDER BY table_name, column_name;

SELECT count(*) AS mine_master_rows_visible
FROM master.mine_master;

COMMIT;
