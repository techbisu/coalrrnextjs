-- =========================================================================
-- DROP DEPRECATED LEGACY TABLES
-- Date: 2026-09-24
-- Reason: Old deprecated tables replaced by active employment.* schema models
-- Verified row counts: 0 rows in all 3 tables
-- =========================================================================

DROP TABLE IF EXISTS public.employment_application_legacy CASCADE;
DROP TABLE IF EXISTS public.nominee_pool_contribution_legacy CASCADE;
DROP TABLE IF EXISTS public.nominee_pool_legacy CASCADE;
