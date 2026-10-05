-- M49 (M9) - Pool progress trigger + threshold_met CHECK + drop orphan pool_contribution.
-- Applied after M48. Requires employment.nominee_pool_contribution to exist (M47/M48).
-- C1: trg_pool_progress fires AFTER INSERT/UPDATE/DELETE on nominee_pool_contribution
-- C2: threshold_met DB CHECK = (pooled_acreage >= 2.0000) enforced atomically
-- C3: Orphan employment.pool_contribution (M40, never used by app) dropped
BEGIN;

-- 1. Drop the orphan table created by M40 - never used by application code.
--    Prisma model uses employment.nominee_pool_contribution (M47/M48), not this one.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables
             WHERE table_schema = 'employment' AND table_name = 'pool_contribution') THEN
    DROP TABLE employment.pool_contribution;
    RAISE NOTICE 'M49: dropped orphan employment.pool_contribution';
  ELSE
    RAISE NOTICE 'M49: employment.pool_contribution already absent - skipping';
  END IF;
END $$;

-- 2. Add threshold_met CHECK constraint.
--    Atomically ties threshold_met BOOLEAN to (pooled_acreage >= 2.0000).
--    The trigger below updates both columns in a single UPDATE, satisfying this CHECK.
ALTER TABLE employment.nominee_pool
  DROP CONSTRAINT IF EXISTS chk_threshold_met;
ALTER TABLE employment.nominee_pool
  ADD CONSTRAINT chk_threshold_met
  CHECK (threshold_met = (pooled_acreage >= 2.0000));

-- 3. Create the trigger function.
--    Recalculates pool progress after every INSERT/UPDATE/DELETE on nominee_pool_contribution.
--    SECURITY INVOKER (PostgreSQL default) - no SECURITY DEFINER.
CREATE OR REPLACE FUNCTION employment.fn_update_pool_progress()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
  v_pool_id   UUID;
  v_total     NUMERIC(10,4);
  v_threshold NUMERIC(10,4) := 2.0000; -- mirrors employmentConfig.minPoolAcreage
BEGIN
  v_pool_id := COALESCE(NEW.pool_id, OLD.pool_id);

  -- Sum ACTIVE contributions only. REVOKED and CONSUMED do not count.
  SELECT COALESCE(SUM(share_acres), 0.0000)
    INTO v_total
    FROM employment.nominee_pool_contribution
   WHERE pool_id = v_pool_id
     AND status = 'ACTIVE';

  -- Update pool. CONSUMED is a permanent terminal state - never regress it.
  UPDATE employment.nominee_pool
     SET pooled_acreage        = v_total,
         threshold_met         = (v_total >= v_threshold),
         apply_button_unlocked = CASE
           WHEN status = 'CONSUMED' THEN FALSE   -- never re-unlock a consumed pool
           ELSE (v_total >= v_threshold)
         END,
         status                = CASE
           WHEN status = 'CONSUMED' THEN 'CONSUMED'   -- permanent terminal state
           WHEN v_total >= v_threshold THEN 'THRESHOLD_MET'
           ELSE 'FORMING'
         END,
         updt_ts               = date_part('epoch', now())
   WHERE pool_id = v_pool_id
     AND status <> 'CONSUMED';  -- double guard: CONSUMED pools skipped entirely

  RETURN NULL; -- AFTER trigger, return value ignored
END;
$$;

-- 4. Attach trigger to nominee_pool_contribution.
DROP TRIGGER IF EXISTS trg_pool_progress ON employment.nominee_pool_contribution;
CREATE TRIGGER trg_pool_progress
  AFTER INSERT OR UPDATE OR DELETE
  ON employment.nominee_pool_contribution
  FOR EACH ROW
  EXECUTE FUNCTION employment.fn_update_pool_progress();

-- 5. Verification assertions - migration aborts if any check fails.
DO $$ DECLARE v_n INT; BEGIN
  -- Trigger must exist on the correct table (DISTINCT handles multi-event triggers returning 3 rows in info_schema)
  SELECT COUNT(DISTINCT trigger_name) INTO v_n FROM information_schema.triggers
   WHERE event_object_schema = 'employment'
     AND event_object_table  = 'nominee_pool_contribution'
     AND trigger_name        = 'trg_pool_progress';
  IF v_n <> 1 THEN RAISE EXCEPTION 'M49: trg_pool_progress missing'; END IF;

  -- CHECK constraint must exist
  SELECT COUNT(*) INTO v_n FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = 'employment' AND c.relname = 'nominee_pool'
     AND con.conname = 'chk_threshold_met';
  IF v_n <> 1 THEN RAISE EXCEPTION 'M49: chk_threshold_met missing'; END IF;

  -- Orphan table must be gone
  SELECT COUNT(*) INTO v_n FROM information_schema.tables
   WHERE table_schema = 'employment' AND table_name = 'pool_contribution';
  IF v_n <> 0 THEN RAISE EXCEPTION 'M49: orphan pool_contribution still exists'; END IF;

  RAISE NOTICE 'M49 verified: trigger active, CHECK constraint set, orphan table dropped';
END $$;

COMMIT;
