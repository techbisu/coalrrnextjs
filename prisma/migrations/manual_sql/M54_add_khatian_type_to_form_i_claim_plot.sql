-- Migration: Add khatian_type column to claims.form_i_claim_plot
-- Aligns with plot_ty codes: 1=LR, 2=RS, 3=CS

ALTER TABLE claims.form_i_claim_plot 
ADD COLUMN IF NOT EXISTS khatian_type VARCHAR(4);

COMMENT ON COLUMN claims.form_i_claim_plot.khatian_type IS 'Khatian classification code: 1=LR, 2=RS, 3=CS';
