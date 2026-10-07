-- ═══════════════════════════════════════════════════════════════════════════════
-- MIGRATION M51: MOVE COMPENSATION PAYROLL TABLES TO PAYROLL SCHEMA
--
-- Moves M4 Land Compensation Payroll tables from public schema to dedicated
-- payroll schema to align with documented architecture (docs/payrolls.md) and
-- the existing pattern used by payroll.award_sequence.
-- ═══════════════════════════════════════════════════════════════════════════════

-- ───────────────────────────────────────────────────────────────────────────
-- SECTION 1: ENSURE PAYROLL SCHEMA EXISTS
-- ───────────────────────────────────────────────────────────────────────────

CREATE SCHEMA IF NOT EXISTS payroll;

-- ───────────────────────────────────────────────────────────────────────────
-- SECTION 2: MOVE TABLES FROM PUBLIC TO PAYROLL SCHEMA
-- ───────────────────────────────────────────────────────────────────────────

-- Move compensation_payroll table
ALTER TABLE public.compensation_payroll SET SCHEMA payroll;

-- Move compensation_payroll_line table
ALTER TABLE public.compensation_payroll_line SET SCHEMA payroll;

-- ───────────────────────────────────────────────────────────────────────────
-- SECTION 3: VERIFY TABLES ARE NOW IN PAYROLL SCHEMA
-- ───────────────────────────────────────────────────────────────────────────

SELECT 
  table_schema,
  table_name,
  table_type
FROM information_schema.tables 
WHERE table_name IN ('compensation_payroll', 'compensation_payroll_line')
ORDER BY table_schema, table_name;

-- Expected output:
-- table_schema | table_name                 | table_type
-- -------------+---------------------------+------------
-- payroll      | compensation_payroll       | BASE TABLE
-- payroll      | compensation_payroll_line  | BASE TABLE

-- ───────────────────────────────────────────────────────────────────────────
-- SECTION 4: UPDATE VIEWS THAT REFERENCE THESE TABLES (IF ANY EXIST)
-- ───────────────────────────────────────────────────────────────────────────

-- Note: M35 created views payroll.compensation and payroll.compensation_line
-- that point to public.compensation_payroll*. These views must be recreated
-- to point to the new location. Check if they exist and update them.

DO $$
BEGIN
  -- Check if view payroll.compensation exists and points to old location
  IF EXISTS (
    SELECT 1 FROM information_schema.views 
    WHERE table_schema = 'payroll' AND table_name = 'compensation'
  ) THEN
    -- Recreate view to point to new table location
    EXECUTE 'CREATE OR REPLACE VIEW payroll.compensation AS SELECT * FROM payroll.compensation_payroll';
    RAISE NOTICE 'Updated view payroll.compensation';
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.views 
    WHERE table_schema = 'payroll' AND table_name = 'compensation_line'
  ) THEN
    EXECUTE 'CREATE OR REPLACE VIEW payroll.compensation_line AS SELECT * FROM payroll.compensation_payroll_line';
    RAISE NOTICE 'Updated view payroll.compensation_line';
  END IF;
END $$;

-- ───────────────────────────────────────────────────────────────────────────
-- SECTION 5: VERIFY FOREIGN KEYS STILL WORK (SET SCHEMA preserves FKs)
-- ───────────────────────────────────────────────────────────────────────────

SELECT 
  tc.table_schema,
  tc.table_name,
  kcu.column_name,
  ccu.table_schema AS foreign_table_schema,
  ccu.table_name AS foreign_table_name,
  ccu.column_name AS foreign_column_name
FROM information_schema.table_constraints AS tc
JOIN information_schema.key_column_usage AS kcu
  ON tc.constraint_name = kcu.constraint_name
  AND tc.table_schema = kcu.table_schema
JOIN information_schema.constraint_column_usage AS ccu
  ON ccu.constraint_name = tc.constraint_name
  AND ccu.table_schema = tc.table_schema
WHERE tc.constraint_type = 'FOREIGN KEY'
  AND (tc.table_name IN ('compensation_payroll', 'compensation_payroll_line')
       OR ccu.table_name IN ('compensation_payroll', 'compensation_payroll_line'))
ORDER BY tc.table_schema, tc.table_name;