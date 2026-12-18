-- Migration: M100_employment_ecl_translations.sql
-- Description: Module-wise i18n translations (en/hi/bn) for the two new ECL
--              checklist rule titles and descriptions.
-- Module: employment
-- NOTE: Delivered for manual review/execution. Do NOT auto-run.

BEGIN;

INSERT INTO public.translation (translation_id, module, key, language_id, value, entry_by, updt_by, entry_ts, updt_ts)
VALUES
  (gen_random_uuid()::text, 'employment', 'EMP_ECL_WEBSITE_PUBLICATION_FORM_III.title', 'cmrlquld70002tod0spr3d4h7', 'Copy of ECL Website Publication (Form-III)', 'system', 'M100_migration', NOW(), NOW()),
  (gen_random_uuid()::text, 'employment', 'EMP_ECL_WEBSITE_PUBLICATION_FORM_III.title', 'cmrlquld60001tod0i18lx5ov', 'ईसीएल वेबसाइट प्रकाशन (फॉर्म-III) की प्रति', 'system', 'M100_migration', NOW(), NOW()),
  (gen_random_uuid()::text, 'employment', 'EMP_ECL_WEBSITE_PUBLICATION_FORM_III.title', 'BN', 'ECL ওয়েবসাইট প্রকাশন (ফর্ম-III) এর কপি', 'system', 'M100_migration', NOW(), NOW()),
  (gen_random_uuid()::text, 'employment', 'EMP_ECL_WEBSITE_PUBLICATION_FORM_III.description', 'cmrlquld70002tod0spr3d4h7', 'Copy of the ECL website publication (Form-III) attached during unit verification.', 'system', 'M100_migration', NOW(), NOW()),
  (gen_random_uuid()::text, 'employment', 'EMP_ECL_WEBSITE_PUBLICATION_FORM_III.description', 'cmrlquld60001tod0i18lx5ov', 'इकाई सत्यापन के दौरान संलग्न ईसीएल वेबसाइट प्रकाशन (फॉर्म-III) की प्रति।', 'system', 'M100_migration', NOW(), NOW()),
  (gen_random_uuid()::text, 'employment', 'EMP_ECL_WEBSITE_PUBLICATION_FORM_III.description', 'BN', 'ইউনিট যাচাইকরণের সময় সংযুক্ত ECL ওয়েবসাইট প্রকাশন (ফর্ম-III) এর কপি।', 'system', 'M100_migration', NOW(), NOW()),
  (gen_random_uuid()::text, 'employment', 'EMP_ECL_MUTATED_ROR.title', 'cmrlquld70002tod0spr3d4h7', 'ECL Mutated RoR (Internal Acquisition Record)', 'system', 'M100_migration', NOW(), NOW()),
  (gen_random_uuid()::text, 'employment', 'EMP_ECL_MUTATED_ROR.title', 'cmrlquld60001tod0i18lx5ov', 'ईसीएल म्यूटेटेड रोआर (आंतरिक अधिग्रहण अभिलेख)', 'system', 'M100_migration', NOW(), NOW()),
  (gen_random_uuid()::text, 'employment', 'EMP_ECL_MUTATED_ROR.title', 'BN', 'ECL মিউটেটেড RoR (অভ্যন্তরীণ অধিগ্রহণ রেকর্ড)', 'system', 'M100_migration', NOW(), NOW()),
  (gen_random_uuid()::text, 'employment', 'EMP_ECL_MUTATED_ROR.description', 'cmrlquld70002tod0spr3d4h7', 'ECL mutated record of rights attached during unit verification.', 'system', 'M100_migration', NOW(), NOW()),
  (gen_random_uuid()::text, 'employment', 'EMP_ECL_MUTATED_ROR.description', 'cmrlquld60001tod0i18lx5ov', 'इकाई सत्यापन के दौरान संलग्न ईसीएल म्यूटेटेड अधिकार अभिलेख।', 'system', 'M100_migration', NOW(), NOW()),
  (gen_random_uuid()::text, 'employment', 'EMP_ECL_MUTATED_ROR.description', 'BN', 'ইউনিট যাচাইকরণের সময় সংযুক্ত ECL মিউটেটেড অধিকার রেকর্ড।', 'system', 'M100_migration', NOW(), NOW())
ON CONFLICT (module, key, language_id) DO UPDATE SET
  value = EXCLUDED.value,
  updt_by = 'M100_migration',
  updt_ts = NOW();

COMMIT;
