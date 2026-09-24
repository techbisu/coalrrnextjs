-- ═══════════════════════════════════════════════════════════════════════
-- M51: Unfiled DDL Consolidation + Residue/Dead-View Cleanup
-- Companion to docs/db-audit-report.md (Category B, findings #5/#3).
--
-- ⚠ MANUAL EXECUTION ONLY (AGENTS.md SQL protocol):
--     psql -U postgres -d coalrrnextjs -f db/migrations/M51_unfiled_ddl_consolidation.sql
-- Afterwards sync the Prisma schema:
--     npx prisma db pull && npx prisma generate
--
-- What this does:
--   Part 1 — checks in reproducible DDL for 7 tables that existed in the DB
--            with no migration file (audit B6). Idempotent (IF NOT EXISTS).
--            * claims.share_register / form_i_claim_plot / notification_publication:
--              canonical M3 module tables — this is their first checked-in DDL.
--            * public.user: documentation-only (1 row of real data lives here;
--              do NOT recreate on a fresh DB from this file alone — sequence
--              guard included for completeness).
--            * 3 x public.*_legacy: legacy test tables — their CREATE
--              blocks are kept only for state reproducibility; Part 2 drops them.
--   Part 2 — drops the 3 legacy-residue tables. FK-child first
--            (rnr_asset_payroll_line_legacy -> rnr_asset_payroll_legacy).
--            Premise correction verified: all data in dev is test data; legacy
--            tables are dropped as housekeeping (downgraded from P0 forensic migration).
--            No incoming FKs, no function or trigger references.
--   Part 3 — drops dead views + legacy-bridge views (public.form_d_ledger_entry,
--            public.rnr_asset_payroll, public.rnr_asset_payroll_line).
--            master.project_quota_status is KEPT (in active use). paf.asset,
--            paf.family, payroll.compensation, master.mine_master are KEPT
--            (function-referenced — see audit DEPRECATED #3).
--
-- Sequence guard: public.user.id defaults to user_id_seq; create it first
-- so the IF NOT EXISTS table block is truly reproducible.
-- ═══════════════════════════════════════════════════════════════════════
BEGIN;

-- Sequence for public.user serial PK (guarded)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_class WHERE relname='user_id_seq' AND relnamespace='public'::regnamespace) THEN
    CREATE SEQUENCE public.user_id_seq AS integer START WITH 1 INCREMENT BY 1;
    RAISE NOTICE 'M51: created public.user_id_seq';
  END IF;
END $$;

-- ═════════════════════════════════════════════════════════════════
-- Generated from LIVE catalog 2026-09-16T07:19:39.930Z
-- Paste into db/migrations/M51_unfiled_ddl_consolidation.sql
-- ═════════════════════════════════════════════════════════════════

-- ── Part 1: Unfiled base tables (reproducible DDL) ──

-- claims.share_register
CREATE TABLE IF NOT EXISTS claims."share_register" (
  "share_reg_id" text NOT NULL,
  "proposal_id" uuid NOT NULL,
  "schedule_id" bigint NOT NULL,
  "acq_mode_id" bigint NOT NULL,
  "plot_id" bigint NOT NULL,
  "khatian_id" uuid,
  "owner_id" uuid,
  "owner_type" varchar(20) NOT NULL DEFAULT 'CITIZEN'::character varying,
  "dept_code" text,
  "dept_name" text,
  "dept_account_enc" bytea,
  "share_status" varchar(20) NOT NULL DEFAULT 'UNCLAIMED'::character varying,
  "claim_id" text,
  "claim_source" varchar(10),
  "register_locked_ts" bigint,
  "entry_by" varchar(64) NOT NULL,
  "entry_ts" bigint NOT NULL DEFAULT date_part('epoch'::text, now()),
  "updt_by" varchar(64),
  "updt_ts" bigint,
  CONSTRAINT "chk_sr_citizen" CHECK (((((owner_type)::text = ANY (ARRAY[('CITIZEN'::character varying)::text, ('PATTA_HOLDER'::character varying)::text])) AND ((khatian_id IS NOT NULL) OR (owner_id IS NOT NULL))) OR (((owner_type)::text = ANY (ARRAY[('GOVT_DEPARTMENT'::character varying)::text, ('FOREST_DEPARTMENT'::character varying)::text])) AND (dept_code IS NOT NULL)))),
  CONSTRAINT "chk_sr_owner_type" CHECK (((owner_type)::text = ANY (ARRAY[('CITIZEN'::character varying)::text, ('PATTA_HOLDER'::character varying)::text, ('GOVT_DEPARTMENT'::character varying)::text, ('FOREST_DEPARTMENT'::character varying)::text]))),
  CONSTRAINT "chk_sr_share_status" CHECK (((share_status)::text = ANY (ARRAY[('UNCLAIMED'::character varying)::text, ('CLAIMED'::character varying)::text, ('AUTO_CLAIMED'::character varying)::text, ('CONFIRMED'::character varying)::text, ('DISPUTED'::character varying)::text, ('PAID'::character varying)::text, ('TRIBUNAL_DEPOSITED'::character varying)::text, ('EXHAUSTED_MONETARY'::character varying)::text, ('EXHAUSTED_EMPLOYMENT'::character varying)::text, ('SUPERSEDED'::character varying)::text])))
);

-- claims.form_i_claim_plot
CREATE TABLE IF NOT EXISTS claims."form_i_claim_plot" (
  "id" varchar(36) NOT NULL DEFAULT (gen_random_uuid())::text,
  "form_i_claim_id" varchar(36) NOT NULL,
  "share_reg_id" text,
  "khatian_id" uuid,
  "plot_id" bigint,
  "plot_schedule_id" varchar(36),
  "plot_no" varchar(30),
  "khatian_no" varchar(20),
  "own_share_acres" numeric(10,4) NOT NULL DEFAULT 0,
  "total_ror_area" numeric(10,4),
  "link_deed_no" varchar(50),
  "ownership_date" timestamp(6),
  "transferor_name" varchar(200),
  "title_approval_status" varchar(50) DEFAULT 'PENDING'::character varying,
  "title_verified_by" varchar(64),
  "title_verified_ts" timestamp(6),
  "legal_searching_doc_id" varchar(255),
  "scrutiny_remarks" text,
  "opted_monetary_in_lieu" boolean NOT NULL DEFAULT false,
  "opted_monetary_ts" timestamp(6),
  "entry_ts" timestamp(6) DEFAULT now(),
  "updt_ts" timestamp(6),
  CONSTRAINT "chk_fcp_title" CHECK ((title_approval_status IS NOT NULL))
);

-- claims.notification_publication
CREATE TABLE IF NOT EXISTS claims."notification_publication" (
  "publication_id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "publication_type" varchar(20) NOT NULL,
  "entity_type" varchar(50),
  "entity_id" uuid,
  "claim_id" text,
  "proposal_id" uuid,
  "window_days" integer NOT NULL DEFAULT 21,
  "published_ts" bigint,
  "window_expires_ts" bigint,
  "is_window_clear" boolean NOT NULL DEFAULT false,
  "gazette_ref" varchar(120),
  "web_url" varchar(500),
  "newspaper1_file_id" text,
  "newspaper2_file_id" text,
  "website_screenshot_file_id" text,
  CONSTRAINT "chk_pub_type" CHECK (((publication_type)::text = ANY (ARRAY[('FORM_III'::character varying)::text, ('AWARD'::character varying)::text, ('EMPLOYMENT_NOTICE'::character varying)::text, ('CLAIM_INTAKE'::character varying)::text])))
);

-- public.user
CREATE TABLE IF NOT EXISTS public."user" (
  "email" text,
  "mobile" text,
  "aadhaar_hash" text,
  "name" text NOT NULL,
  "password_hash" text,
  "designation" text,
  "verified_at" timestamp(3),
  "entry_ts" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updt_ts" timestamp(3) NOT NULL,
  "entry_by" text,
  "updt_by" text,
  "is_active" boolean NOT NULL DEFAULT true,
  "id" integer NOT NULL DEFAULT nextval('user_id_seq'::regclass),
  "otp_enabled" boolean NOT NULL DEFAULT true,
  "tenant_id" varchar(50),
  "entryby" varchar(64) DEFAULT 'system'::character varying,
  "entryts" timestamptz(6) DEFAULT CURRENT_TIMESTAMP,
  "updtby" varchar(64),
  "updtts" timestamptz(6) DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("id"),
  CONSTRAINT "fk_user_tenant" FOREIGN KEY ("tenant_id") REFERENCES master.tenant ("tenant_id") ON DELETE NO ACTION ON UPDATE NO ACTION
);
CREATE INDEX IF NOT EXISTS idx_user_tenant_id ON public."user" USING btree (tenant_id);

-- public.form_d_ledger_entry_legacy
CREATE TABLE IF NOT EXISTS public."form_d_ledger_entry_legacy" (
  "id" text NOT NULL,
  "project_id" text NOT NULL,
  "plot_id" text NOT NULL,
  "amount_land" numeric(15,2) NOT NULL,
  "amount_rnr" numeric(15,2) NOT NULL,
  "payee_type" text NOT NULL,
  "payee_name" text NOT NULL,
  "rtgs_utr_reference" text,
  "row_hash" text,
  "previous_hash" text,
  "paid_at" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "state" text NOT NULL DEFAULT 'pending'::text,
  "entry_ts" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updt_ts" timestamp(3) NOT NULL,
  "entry_by" text,
  "updt_by" text,
  PRIMARY KEY ("id")
);

-- public.rnr_asset_payroll_legacy
CREATE TABLE IF NOT EXISTS public."rnr_asset_payroll_legacy" (
  "id" text NOT NULL,
  "project_id" text NOT NULL,
  "payroll_code" text NOT NULL,
  "state" text NOT NULL DEFAULT 'Drafting'::text,
  "total_value" numeric(15,2) NOT NULL DEFAULT 0.00,
  "entry_ts" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updt_ts" timestamp(3) NOT NULL,
  "entry_by" text,
  "updt_by" text,
  PRIMARY KEY ("id")
);

-- public.rnr_asset_payroll_line_legacy
CREATE TABLE IF NOT EXISTS public."rnr_asset_payroll_line_legacy" (
  "id" text NOT NULL,
  "payroll_id" text NOT NULL,
  "beneficiary_name" text NOT NULL,
  "entitlement_type" text NOT NULL,
  "valuation_amount" numeric(15,2) NOT NULL,
  "pwd_rate_reference" text,
  "formula_snapshot" text NOT NULL,
  "entry_ts" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updt_ts" timestamp(3) NOT NULL,
  "entry_by" text,
  "updt_by" text,
  "paf_asset_id" text,
  "quantity" numeric(12,2),
  "unit" text,
  "rate_snapshot" jsonb,
  PRIMARY KEY ("id"),
  CONSTRAINT "rnr_asset_payroll_line_payroll_id_fkey" FOREIGN KEY ("payroll_id") REFERENCES rnr_asset_payroll_legacy ("id") ON DELETE NO ACTION ON UPDATE NO ACTION,
  CONSTRAINT "rnr_asset_payroll_line_paf_asset_id_fkey" FOREIGN KEY ("paf_asset_id") REFERENCES paf.paf_asset ("asset_id") ON DELETE NO ACTION ON UPDATE NO ACTION
);

-- ── Part 2: Rename-residue drops (FK-child first, verify 0 rows first) ──
DROP TABLE IF EXISTS public."rnr_asset_payroll_line_legacy";
DROP TABLE IF EXISTS public."form_d_ledger_entry_legacy";
DROP TABLE IF EXISTS public."rnr_asset_payroll_legacy";

-- ── Part 3: Dead view drops (0 code refs, 0 function refs — audit-verified) ──
DROP VIEW IF EXISTS paf."card";
DROP VIEW IF EXISTS paf."family_member";
DROP VIEW IF EXISTS paf."id_sequence";
DROP VIEW IF EXISTS payroll."compensation_line";
DROP VIEW IF EXISTS public."form_d_ledger_entry";
DROP VIEW IF EXISTS public."rnr_asset_payroll";
DROP VIEW IF EXISTS public."rnr_asset_payroll_line";
-- ═══════════════════════════════════════════════════════════════════════
-- Verification
-- ═══════════════════════════════════════════════════════════════════════
DO $$
DECLARE
  v INT;
BEGIN
  SELECT COUNT(*) INTO v FROM pg_tables
   WHERE (schemaname, tablename) IN (('claims','share_register'),('claims','form_i_claim_plot'),('claims','notification_publication'),('public','user'));
  IF v < 4 THEN RAISE EXCEPTION 'M51 VERIFY FAILED: expected 4 base tables, found %', v; END IF;

  SELECT COUNT(*) INTO v FROM pg_tables
   WHERE (schemaname, tablename) IN (('public','form_d_ledger_entry_legacy'),('public','rnr_asset_payroll_legacy'),('public','rnr_asset_payroll_line_legacy'));
  IF v <> 0 THEN RAISE EXCEPTION 'M51 VERIFY FAILED: % residue table(s) still present', v; END IF;

  SELECT COUNT(*) INTO v FROM pg_views
   WHERE (schemaname, viewname) IN (('paf','card'),('paf','family_member'),('paf','id_sequence'),('payroll','compensation_line'),('public','form_d_ledger_entry'),('public','rnr_asset_payroll'),('public','rnr_asset_payroll_line'));
  IF v <> 0 THEN RAISE EXCEPTION 'M51 VERIFY FAILED: % dead view(s) still present', v; END IF;

  RAISE NOTICE '✅ M51 verified: unfiled DDL checked in, residue tables dropped, dead views dropped';
END $$;

COMMIT;
