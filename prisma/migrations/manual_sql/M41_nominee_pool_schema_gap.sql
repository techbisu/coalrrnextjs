-- M41: Nominee Pool Schema Gap — adds columns required by M9 spec

-- ==========================================
-- 1. Alterations for nominee_pool
-- ==========================================
ALTER TABLE "nominee_pool" 
  -- tracks FORMING -> THRESHOLD_MET -> CONSUMED
  ADD COLUMN "status" TEXT NOT NULL DEFAULT 'FORMING',
  -- DB-maintained flag for when pooled_acreage >= 2.0
  ADD COLUMN "threshold_met" BOOLEAN NOT NULL DEFAULT false,
  -- when threshold was first reached
  ADD COLUMN "threshold_met_ts" TIMESTAMP(3),
  -- full hash of PAN
  ADD COLUMN IF NOT EXISTS "nominee_pan_hash" TEXT,
  -- last 4 digits of PAN for display
  ADD COLUMN "nominee_pan_last4" TEXT,
  -- relationship of nominee to landloser
  ADD COLUMN "relationship_with_landloser" TEXT,
  -- nullable, the landowner who created the pool
  ADD COLUMN "owner_id" TEXT;

-- ==========================================
-- 2. Alterations for nominee_pool_contribution
-- ==========================================
ALTER TABLE "nominee_pool_contribution"
  -- tracks ACTIVE / REVOKED / CONSUMED
  ADD COLUMN "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  -- why revoked (MONETARY_PAYOUT, LANDOWNER_WITHDRAWAL, etc.)
  ADD COLUMN "revoked_reason" TEXT,
  -- when revoked
  ADD COLUMN "revoked_at" TIMESTAMP(3),
  -- FK to claims.share_register (mandatory for XOR checks)
  ADD COLUMN "share_reg_id" TEXT,
  -- PORTAL / INTERNAL
  ADD COLUMN "nomination_source" TEXT NOT NULL DEFAULT 'PORTAL',
  -- the contributor (FK to master.land_owner)
  ADD COLUMN "owner_id" TEXT,
  -- the plot backing this contribution
  ADD COLUMN "plot_id" TEXT,
  -- whether XOR was verified
  ADD COLUMN "xor_checked" BOOLEAN NOT NULL DEFAULT false;

-- ==========================================
-- 3. Indexes for Performance
-- ==========================================
CREATE INDEX "nominee_pool_status_idx" ON "nominee_pool"("status");
CREATE INDEX "npc_pool_status_idx" ON "nominee_pool_contribution"("pool_id", "status");
CREATE INDEX "npc_share_reg_status_idx" ON "nominee_pool_contribution"("share_reg_id", "status");
