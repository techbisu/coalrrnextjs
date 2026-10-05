-- AlterTable
-- Adds ECL (Eastern Coalfields Limited) approval audit and status columns to claims.form_i_claim
-- Idempotent with IF NOT EXISTS to guarantee safe deployment across all environments.

ALTER TABLE "claims"."form_i_claim" 
ADD COLUMN IF NOT EXISTS "ecl_approval_status" VARCHAR(50) DEFAULT 'PENDING',
ADD COLUMN IF NOT EXISTS "ecl_approved_at" TIMESTAMP(6),
ADD COLUMN IF NOT EXISTS "ecl_approved_by" VARCHAR(64);

-- Comment
COMMENT ON COLUMN "claims"."form_i_claim"."ecl_approval_status" IS 'ECL legal review approval status: PENDING, APPROVED, or REJECTED';
COMMENT ON COLUMN "claims"."form_i_claim"."ecl_approved_at" IS 'Timestamp when ECL legal lawyer approved all claim plots';
COMMENT ON COLUMN "claims"."form_i_claim"."ecl_approved_by" IS 'Identity or username of the approving legal officer';
