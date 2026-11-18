-- M90_anti_duplication_tally_integrity.sql
-- Critical data integrity CHECK constraints for land purchase tally report
-- Prevents: invalid types, over-acquisition, missing PAN, fraud vectors
-- Applied: 2026-11-13

-- 1. Khatian: enforce valid type codes (1=LR, 2=RS, 3=CS)
ALTER TABLE master.khatian 
  ADD CONSTRAINT chk_khatian_type_valid 
  CHECK (khatian_type IN ('1','2','3','LR','RS','CS'));

-- 2. Plot schedule: enforce valid plot type
ALTER TABLE acquisition.plot_schedule 
  ADD CONSTRAINT chk_plot_ty_valid 
  CHECK (plot_ty IN ('1','2','3','LR','RS','CS'));

-- 3. Plot schedule: prevent to_be_acquired > total_ror_area
ALTER TABLE acquisition.plot_schedule 
  ADD CONSTRAINT chk_acquired_not_exceed_total 
  CHECK (to_be_acquired_area <= total_ror_area);

-- 4. Land owner: PAN mandatory for PERSON type
ALTER TABLE master.land_owner 
  ADD CONSTRAINT chk_land_owner_pan_required 
  CHECK (owner_type <> 'PERSON' OR pan_hash IS NOT NULL);

-- 5. Share register: claimed shares must have PAN
ALTER TABLE claims.share_register 
  ADD CONSTRAINT chk_share_register_pan_when_claimed 
  CHECK (share_status = 'UNCLAIMED' OR pan_hash IS NOT NULL);

-- 6. PAF family: superseded records must have original PAN
ALTER TABLE paf.paf_family 
  ADD CONSTRAINT chk_paf_superseded_has_pan 
  CHECK (superseded_by IS NULL OR pan_hash IS NOT NULL);