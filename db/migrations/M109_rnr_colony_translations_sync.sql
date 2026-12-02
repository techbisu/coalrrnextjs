-- =========================================================================================
-- COALRR MIGRATION M109: R&R COLONY TRANSLATIONS & MODULE/MILESTONE SYNC
-- =========================================================================================
-- Migration File : db/migrations/M109_rnr_colony_translations_sync.sql
-- Purpose        :
--   1. Ensure 'en' and 'hi' rows exist in public.language (idempotent guard).
--   2. Upsert all 111 'rnr' UI/validation translation keys (222 en + hi rows) from
--      prisma/seed/translations.seed.ts into public.translation without running
--      `npx prisma db seed`.
--   3. Re-verify / sync 'RNR_COLONY' in master.app_modules and 'RNR_CMD_SANCTION' /
--      'RNR_BOARD_APPROVAL' in public.milestone_definition (matches M108 + seed).
--   4. Fail-visible verification block asserting expected row counts.
--
-- Execution Policy (AGENTS.md):
--   - Data-only (no DDL). Safe to review and execute manually against PostgreSQL.
--   - `npx prisma db pull && npx prisma generate` and `npx prisma db seed` are NOT needed.
--   - Safe to re-run (transaction-wrapped and 100% idempotent).
-- =========================================================================================

BEGIN;

-- -----------------------------------------------------------------------------------------
-- 1. SYNC RNR_COLONY MODULE & MILESTONE DEFINITIONS (matches M108 + milestone_definition.seed.ts)
-- -----------------------------------------------------------------------------------------
INSERT INTO master.app_modules (
  module_code,
  name,
  description,
  is_active,
  entry_by,
  updt_by
)
VALUES (
  'RNR_COLONY',
  'Resettlement Colony',
  'Resettlement colony planning, civic amenities certification, and displaced PAF plot allotment',
  TRUE,
  'M109',
  'M109'
)
ON CONFLICT (module_code) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  is_active = TRUE,
  updt_by = 'M109',
  updt_ts = NOW();

INSERT INTO public.milestone_definition (
  id,
  module_code,
  milestone_code,
  name,
  description,
  entity_type,
  metadata_schema,
  is_active,
  entry_by,
  updt_by,
  entry_ts,
  updt_ts
)
VALUES
  (
    gen_random_uuid(),
    'RNR_COLONY',
    'RNR_CMD_SANCTION',
    'CMD Administrative Sanction for Resettlement Colony',
    'Offline CMD Administrative Sanction Order approving resettlement colony layout, budget, and civic infrastructure',
    'rnr_colony',
    '{"category":"FINANCIAL","required_roles":["GM LRE","Land Officer LRE","Super Administrator"]}'::jsonb,
    TRUE,
    'M109',
    'M109',
    NOW(),
    EXTRACT(EPOCH FROM clock_timestamp())::BIGINT
  ),
  (
    gen_random_uuid(),
    'RNR_COLONY',
    'RNR_BOARD_APPROVAL',
    'Corporate Board Resolution for Resettlement Colony',
    'Offline Corporate Board of Directors approval resolution for resettlement colony establishment',
    'rnr_colony',
    '{"category":"FINANCIAL","required_roles":["GM LRE","Land Officer LRE","Super Administrator"]}'::jsonb,
    TRUE,
    'M109',
    'M109',
    NOW(),
    EXTRACT(EPOCH FROM clock_timestamp())::BIGINT
  )
ON CONFLICT (module_code, milestone_code) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  entity_type = EXCLUDED.entity_type,
  metadata_schema = EXCLUDED.metadata_schema,
  is_active = TRUE,
  updt_by = 'M109',
  updt_ts = EXTRACT(EPOCH FROM clock_timestamp())::BIGINT;

-- -----------------------------------------------------------------------------------------
-- 2. ENSURE EN / HI LANGUAGES & UPSERT R&R COLONY TRANSLATIONS (111 keys x 2 = 222 rows)
-- -----------------------------------------------------------------------------------------
INSERT INTO public.language (
  language_id,
  code,
  name,
  native_name,
  is_default,
  is_active,
  entry_by,
  updt_by,
  updt_ts
)
VALUES
  (gen_random_uuid()::text, 'en', 'English', 'English', TRUE, TRUE, 'M109', 'M109', NOW()),
  (gen_random_uuid()::text, 'hi', 'Hindi', 'हिन्दी', FALSE, TRUE, 'M109', 'M109', NOW())
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.translation (
  translation_id,
  module,
  key,
  value,
  language_id,
  entry_by,
  entry_ts,
  updt_by,
  updt_ts
)
SELECT
  gen_random_uuid()::text,
  v.module,
  v.key,
  v.value,
  l.language_id,
  'M109',
  NOW(),
  'M109',
  NOW()
FROM (
  VALUES
    ('rnr', 'colony.page_title', 'en', 'Resettlement Colony Management'),
    ('rnr', 'colony.page_title', 'hi', 'पुनर्वास कॉलोनी प्रबंधन'),
    ('rnr', 'colony.module_badge', 'en', 'Module 10'),
    ('rnr', 'colony.module_badge', 'hi', 'मॉड्यूल 10'),
    ('rnr', 'colony.page_subtitle', 'en', 'Statutory residential township planning, approval workflow, civic amenities certification, and displaced PAF allotment dockets'),
    ('rnr', 'colony.page_subtitle', 'hi', 'वैधानिक आवासीय टाउनशिप योजना, अनुमोदन कार्यप्रवाह, नागरिक सुविधा प्रमाणन और विस्थापित पीएएफ आवंटन डॉकेट'),
    ('rnr', 'colony.new_colony_btn', 'en', 'New Resettlement Colony'),
    ('rnr', 'colony.new_colony_btn', 'hi', 'नई पुनर्वास कॉलोनी'),
    ('rnr', 'colony.no_mapped_mouza', 'en', 'This project has no mouzas mapped or baseline-approved. Map mouzas in Project Master before registering a colony.'),
    ('rnr', 'colony.no_mapped_mouza', 'hi', 'इस परियोजना में कोई मौज़ा मैप या बेसलाइन-अनुमोदित नहीं है। कॉलोनी पंजीकृत करने से पहले प्रोजेक्ट मास्टर में मौज़ा मैप करें।'),
    ('rnr', 'colony.metric_total_colonies', 'en', 'Total Colonies'),
    ('rnr', 'colony.metric_total_colonies', 'hi', 'कुल कॉलोनियाँ'),
    ('rnr', 'colony.metric_total_colonies_sub', 'en', 'Master township sites'),
    ('rnr', 'colony.metric_total_colonies_sub', 'hi', 'मास्टर टाउनशिप स्थल'),
    ('rnr', 'colony.metric_demarcated_plots', 'en', 'Demarcated Plots'),
    ('rnr', 'colony.metric_demarcated_plots', 'hi', 'सीमांकित भूखंड'),
    ('rnr', 'colony.metric_demarcated_plots_sub', 'en', 'Total planned parcels'),
    ('rnr', 'colony.metric_demarcated_plots_sub', 'hi', 'कुल नियोजित भूखंड'),
    ('rnr', 'colony.metric_allotted', 'en', 'Allotted / Handed Over'),
    ('rnr', 'colony.metric_allotted', 'hi', 'आवंटित / सौंपे गए'),
    ('rnr', 'colony.metric_vacant', 'en', 'Available Vacant'),
    ('rnr', 'colony.metric_vacant', 'hi', 'उपलब्ध रिक्त'),
    ('rnr', 'colony.metric_vacant_sub', 'en', 'Ready for pairing (BR-46)'),
    ('rnr', 'colony.metric_vacant_sub', 'hi', 'आवंटन हेतु तैयार (BR-46)'),
    ('rnr', 'colony.select_colony_label', 'en', 'Select Colony:'),
    ('rnr', 'colony.select_colony_label', 'hi', 'कॉलोनी चुनें:'),
    ('rnr', 'colony.no_colonies_yet', 'en', 'No colonies registered yet. Create one above.'),
    ('rnr', 'colony.no_colonies_yet', 'hi', 'अभी तक कोई कॉलोनी पंजीकृत नहीं है। ऊपर से एक बनाएँ।'),
    ('rnr', 'colony.standard_plot_size', 'en', 'Standard Plot Size:'),
    ('rnr', 'colony.standard_plot_size', 'hi', 'मानक भूखंड आकार:'),
    ('rnr', 'colony.layout_capacity', 'en', 'Layout Capacity:'),
    ('rnr', 'colony.layout_capacity', 'hi', 'लेआउट क्षमता:'),
    ('rnr', 'colony.statutory_invariant', 'en', 'Statutory Invariant:'),
    ('rnr', 'colony.statutory_invariant', 'hi', 'वैधानिक नियम:'),
    ('rnr', 'colony.approval_status_label', 'en', 'Colony Approval Status:'),
    ('rnr', 'colony.approval_status_label', 'hi', 'कॉलोनी अनुमोदन स्थिति:'),
    ('rnr', 'colony.amenities_certified_badge', 'en', 'Civic Amenities Certified'),
    ('rnr', 'colony.amenities_certified_badge', 'hi', 'नागरिक सुविधाएँ प्रमाणित'),
    ('rnr', 'colony.amenities_pending_badge', 'en', 'Civic Amenities Certification Pending'),
    ('rnr', 'colony.amenities_pending_badge', 'hi', 'नागरिक सुविधा प्रमाणन लंबित'),
    ('rnr', 'colony.certify_amenities_btn', 'en', 'Certify Civic Amenities'),
    ('rnr', 'colony.certify_amenities_btn', 'hi', 'नागरिक सुविधाएँ प्रमाणित करें'),
    ('rnr', 'colony.amenities_certified_success', 'en', 'Civic Amenities Certified'),
    ('rnr', 'colony.amenities_certified_success', 'hi', 'नागरिक सुविधाएँ प्रमाणित हुईं'),
    ('rnr', 'colony.amenities_certified_desc', 'en', 'Plot possession handover is now unlocked for this colony.'),
    ('rnr', 'colony.amenities_certified_desc', 'hi', 'इस कॉलोनी के लिए भूखंड कब्ज़ा हस्तांतरण अब अनलॉक है।'),
    ('rnr', 'colony.amenities_certify_failed', 'en', 'Certification Failed'),
    ('rnr', 'colony.amenities_certify_failed', 'hi', 'प्रमाणन विफल'),
    ('rnr', 'colony.claim_to_desk', 'en', 'Claim to My Desk'),
    ('rnr', 'colony.claim_to_desk', 'hi', 'मेरे डेस्क पर क्लेम करें'),
    ('rnr', 'colony.claimed_to_desk', 'en', 'Colony workflow claimed to your desk'),
    ('rnr', 'colony.claimed_to_desk', 'hi', 'कॉलोनी कार्यप्रवाह आपके डेस्क पर क्लेम किया गया'),
    ('rnr', 'colony.claim_failed', 'en', 'Failed to claim workflow'),
    ('rnr', 'colony.claim_failed', 'hi', 'कार्यप्रवाह क्लेम करने में विफल'),
    ('rnr', 'colony.workflow_advanced', 'en', 'Colony workflow updated'),
    ('rnr', 'colony.workflow_advanced', 'hi', 'कॉलोनी कार्यप्रवाह अपडेट किया गया'),
    ('rnr', 'colony.workflow_advance_failed', 'en', 'Workflow transition blocked'),
    ('rnr', 'colony.workflow_advance_failed', 'hi', 'कार्यप्रवाह संक्रमण अवरुद्ध'),
    ('rnr', 'colony.allotment_locked_notice_title', 'en', 'Plot Allotment Disabled Until Colony is ACTIVE'),
    ('rnr', 'colony.allotment_locked_notice_title', 'hi', 'कॉलोनी ACTIVE होने तक भूखंड आवंटन अक्षम है'),
    ('rnr', 'colony.allotment_locked_notice_desc', 'en', 'Complete Unit, Area, and HQ L&RE approval (with offline CMD Sanction milestone) to activate this colony before initiating PAF plot allotment dockets.'),
    ('rnr', 'colony.allotment_locked_notice_desc', 'hi', 'पीएएफ भूखंड आवंटन डॉकेट शुरू करने से पहले इस कॉलोनी को सक्रिय करने हेतु यूनिट, क्षेत्र और मुख्यालय एलएंडआरई अनुमोदन (ऑफ़लाइन सीएमडी स्वीकृति माइलस्टोन सहित) पूर्ण करें।'),
    ('rnr', 'colony.hq_milestones_title', 'en', 'Offline Apex Sanctions (CMD Sanction / Corporate Board)'),
    ('rnr', 'colony.hq_milestones_title', 'hi', 'ऑफ़लाइन शीर्ष स्वीकृतियाँ (सीएमडी स्वीकृति / कॉर्पोरेट बोर्ड)'),
    ('rnr', 'colony.hq_milestones_desc', 'en', 'Record RNR_CMD_SANCTION (and RNR_BOARD_APPROVAL if policy relaxation applies) to activate this colony.'),
    ('rnr', 'colony.hq_milestones_desc', 'hi', 'इस कॉलोनी को सक्रिय करने के लिए RNR_CMD_SANCTION (और यदि नीति छूट लागू हो तो RNR_BOARD_APPROVAL) दर्ज करें।'),
    ('rnr', 'colony.plot_matrix_title', 'en', 'Interactive Cadastral Plot Matrix'),
    ('rnr', 'colony.plot_matrix_title', 'hi', 'इंटरैक्टिव कैडस्ट्रल भूखंड मैट्रिक्स'),
    ('rnr', 'colony.plot_matrix_desc_active', 'en', 'Color-coded demarcation grid. Click any vacant green parcel to initiate a DRAFT allotment docket for an eligible displaced PAF.'),
    ('rnr', 'colony.plot_matrix_desc_active', 'hi', 'रंग-कोडित सीमांकन ग्रिड। पात्र विस्थापित पीएएफ के लिए DRAFT आवंटन डॉकेट शुरू करने हेतु किसी भी रिक्त हरे भूखंड पर क्लिक करें।'),
    ('rnr', 'colony.plot_matrix_desc_locked', 'en', 'Preview mode — plot pairing is locked until this resettlement colony reaches ACTIVE status.'),
    ('rnr', 'colony.plot_matrix_desc_locked', 'hi', 'पूर्वावलोकन मोड — इस पुनर्वास कॉलोनी के ACTIVE स्थिति तक पहुँचने तक भूखंड आवंटन लॉक है।'),
    ('rnr', 'colony.filter_all', 'en', 'All'),
    ('rnr', 'colony.filter_all', 'hi', 'सभी'),
    ('rnr', 'colony.status_vacant', 'en', 'Vacant'),
    ('rnr', 'colony.status_vacant', 'hi', 'रिक्त'),
    ('rnr', 'colony.status_reserved', 'en', 'Reserved'),
    ('rnr', 'colony.status_reserved', 'hi', 'आरक्षित'),
    ('rnr', 'colony.status_allotted', 'en', 'Allotted'),
    ('rnr', 'colony.status_allotted', 'hi', 'आवंटित'),
    ('rnr', 'colony.status_handed_over', 'en', 'Handed Over'),
    ('rnr', 'colony.status_handed_over', 'hi', 'सौंपा गया'),
    ('rnr', 'colony.search_plots_ph', 'en', 'Search plot or PAF ID...'),
    ('rnr', 'colony.search_plots_ph', 'hi', 'भूखंड या पीएएफ आईडी खोजें...'),
    ('rnr', 'colony.loading_plots', 'en', 'Demarcating colony plot grid...'),
    ('rnr', 'colony.loading_plots', 'hi', 'कॉलोनी भूखंड ग्रिड लोड हो रहा है...'),
    ('rnr', 'colony.no_plots_found', 'en', 'No plots found matching filter'),
    ('rnr', 'colony.no_plots_found', 'hi', 'फ़िल्टर से मेल खाने वाला कोई भूखंड नहीं मिला'),
    ('rnr', 'colony.no_plots_hint', 'en', 'Try resetting the status filter or search query'),
    ('rnr', 'colony.no_plots_hint', 'hi', 'स्थिति फ़िल्टर या खोज क्वेरी रीसेट करके देखें'),
    ('rnr', 'colony.vacant_plot_desc', 'en', 'Demarcated & available for displaced family allotment.'),
    ('rnr', 'colony.vacant_plot_desc', 'hi', 'सीमांकित एवं विस्थापित परिवार आवंटन के लिए उपलब्ध।'),
    ('rnr', 'colony.pair_paf_cta', 'en', 'Initiate Allotment Docket'),
    ('rnr', 'colony.pair_paf_cta', 'hi', 'आवंटन डॉकेट शुरू करें'),
    ('rnr', 'colony.locked_until_active', 'en', 'Awaiting Colony Activation'),
    ('rnr', 'colony.locked_until_active', 'hi', 'कॉलोनी सक्रियण की प्रतीक्षा'),
    ('rnr', 'colony.earmarked_for', 'en', 'Reserved For:'),
    ('rnr', 'colony.earmarked_for', 'hi', 'के लिए आरक्षित:'),
    ('rnr', 'colony.handed_over_to', 'en', 'Handed Over:'),
    ('rnr', 'colony.handed_over_to', 'hi', 'सौंपा गया:'),
    ('rnr', 'colony.occupant_label', 'en', 'Occupant:'),
    ('rnr', 'colony.occupant_label', 'hi', 'कब्ज़ाधारी:'),
    ('rnr', 'colony.reserved_civic_desc', 'en', 'Earmarked for Civic Amenities / Community Infrastructure.'),
    ('rnr', 'colony.reserved_civic_desc', 'hi', 'नागरिक सुविधाओं / सामुदायिक अवसंरचना के लिए आरक्षित।'),
    ('rnr', 'colony.dockets_section_title', 'en', 'Allotment Dockets'),
    ('rnr', 'colony.dockets_section_title', 'hi', 'आवंटन डॉकेट'),
    ('rnr', 'colony.dockets_section_desc', 'en', 'Track 10-stage plot allotment workflows from DRAFT through SANCTIONED, POSSESSION_GIVEN, and deed CLOSED.'),
    ('rnr', 'colony.dockets_section_desc', 'hi', 'DRAFT से SANCTIONED, POSSESSION_GIVEN और विलेख CLOSED तक 10-चरणीय भूखंड आवंटन कार्यप्रवाह ट्रैक करें।'),
    ('rnr', 'colony.no_dockets_yet', 'en', 'No allotment dockets initiated for this colony yet. Activate the colony and click a VACANT plot to initiate a DRAFT docket.'),
    ('rnr', 'colony.no_dockets_yet', 'hi', 'इस कॉलोनी के लिए अभी तक कोई आवंटन डॉकेट शुरू नहीं किया गया है। कॉलोनी को सक्रिय करें और DRAFT डॉकेट शुरू करने के लिए किसी VACANT भूखंड पर क्लिक करें।'),
    ('rnr', 'colony.open_docket_btn', 'en', 'Open Docket'),
    ('rnr', 'colony.open_docket_btn', 'hi', 'डॉकेट खोलें'),
    ('rnr', 'colony.draft_docket_created', 'en', 'Draft Allotment Docket Created'),
    ('rnr', 'colony.draft_docket_created', 'hi', 'ड्राफ्ट आवंटन डॉकेट बनाया गया'),
    ('rnr', 'colony.draft_docket_banner_title', 'en', 'Draft Allotment Docket Initiated'),
    ('rnr', 'colony.draft_docket_banner_title', 'hi', 'ड्राफ्ट आवंटन डॉकेट प्रारंभ किया गया'),
    ('rnr', 'colony.draft_docket_banner_desc', 'en', 'PAF {paf_id} / Plot {plot_no} is in DRAFT. Open the docket to advance verification, earmark the plot, sanction, and hand over possession.'),
    ('rnr', 'colony.draft_docket_banner_desc', 'hi', 'पीएएफ {paf_id} / भूखंड {plot_no} DRAFT स्थिति में है। सत्यापन, भूखंड चयन, स्वीकृति और कब्ज़ा हस्तांतरण आगे बढ़ाने के लिए डॉकेट खोलें।'),
    ('rnr', 'colony.allotment_blocked', 'en', 'Allotment Blocked by Statutory Invariant'),
    ('rnr', 'colony.allotment_blocked', 'hi', 'वैधानिक नियम द्वारा आवंटन अवरुद्ध'),
    ('rnr', 'colony.select_paf_required', 'en', 'Please select an eligible displaced PAF to initiate a docket'),
    ('rnr', 'colony.select_paf_required', 'hi', 'डॉकेट शुरू करने के लिए कृपया एक पात्र विस्थापित पीएएफ चुनें'),
    ('rnr', 'colony.pairing_modal_title', 'en', 'Initiate Allotment Docket for Plot {plot_no}'),
    ('rnr', 'colony.pairing_modal_title', 'hi', 'भूखंड {plot_no} के लिए आवंटन डॉकेट शुरू करें'),
    ('rnr', 'colony.pairing_modal_desc', 'en', 'Create a DRAFT resettlement allotment docket in {colony_name} ({area_sqm} m²) from the verified R&R candidate pipeline.'),
    ('rnr', 'colony.pairing_modal_desc', 'hi', 'सत्यापित आरएंडआर उम्मीदवार पाइपलाइन से {colony_name} ({area_sqm} m²) में DRAFT पुनर्वास आवंटन डॉकेट बनाएँ।'),
    ('rnr', 'colony.pairing_invariant_title', 'en', 'Statutory Invariant Verification (BR-46 / DEC-36)'),
    ('rnr', 'colony.pairing_invariant_title', 'hi', 'वैधानिक नियम सत्यापन (BR-46 / DEC-36)'),
    ('rnr', 'colony.pairing_invariant_desc', 'en', 'Only verified displaced PAFs opting for PLOT with a published R&R award (and no cash-in-lieu or existing plot) appear below. Plot reservation occurs when the docket advances to PLOT_SELECTED.'),
    ('rnr', 'colony.pairing_invariant_desc', 'hi', 'नीचे केवल प्रकाशित आरएंडआर अधिनिर्णय वाले विस्थापित पीएएफ दिखते हैं जिन्होंने PLOT विकल्प चुना है। भूखंड आरक्षण डॉकेट के PLOT_SELECTED चरण पर पहुँचने पर होता है।'),
    ('rnr', 'colony.search_pafs_ph', 'en', 'Search eligible displaced families by name or PAF ID...'),
    ('rnr', 'colony.search_pafs_ph', 'hi', 'नाम या पीएएफ आईडी से पात्र विस्थापित परिवार खोजें...'),
    ('rnr', 'colony.loading_pafs', 'en', 'Resolving eligible displaced families (BR-46)...'),
    ('rnr', 'colony.loading_pafs', 'hi', 'पात्र विस्थापित परिवारों का समाधान हो रहा है (BR-46)...'),
    ('rnr', 'colony.no_eligible_pafs', 'en', 'No unallotted displaced families found'),
    ('rnr', 'colony.no_eligible_pafs', 'hi', 'कोई अनावंटित विस्थापित परिवार नहीं मिला'),
    ('rnr', 'colony.no_eligible_pafs_desc', 'en', 'All verified displaced PLOT candidates in this project have dockets or no R&R award has published eligible candidates yet.'),
    ('rnr', 'colony.no_eligible_pafs_desc', 'hi', 'इस परियोजना के सभी सत्यापित विस्थापित PLOT उम्मीदवारों के पास डॉकेट हैं या अभी तक किसी आरएंडआर अधिनिर्णय ने पात्र उम्मीदवार प्रकाशित नहीं किए हैं।'),
    ('rnr', 'colony.create_draft_docket_btn', 'en', 'Initiate DRAFT Docket'),
    ('rnr', 'colony.create_draft_docket_btn', 'hi', 'DRAFT डॉकेट शुरू करें'),
    ('rnr', 'colony.justification_label', 'en', 'Statutory Justification (min 20 characters) *'),
    ('rnr', 'colony.justification_label', 'hi', 'वैधानिक औचित्य (न्यूनतम 20 अक्षर) *'),
    ('rnr', 'colony.justification_placeholder', 'en', 'Record site inspection, vetting observations, or approval basis (at least 20 characters)...'),
    ('rnr', 'colony.justification_placeholder', 'hi', 'स्थल निरीक्षण, जांच टिप्पणी या अनुमोदन आधार दर्ज करें (कम से कम 20 अक्षर)...'),
    ('rnr', 'colony.confirm_transition_btn', 'en', 'Submit Transition'),
    ('rnr', 'colony.confirm_transition_btn', 'hi', 'संक्रमण सबमिट करें'),
    ('rnr', 'docket.col_ref', 'en', 'Docket Ref'),
    ('rnr', 'docket.col_ref', 'hi', 'डॉकेट संदर्भ'),
    ('rnr', 'docket.col_paf', 'en', 'PAF ID / Family Head'),
    ('rnr', 'docket.col_paf', 'hi', 'पीएएफ आईडी / परिवार मुखिया'),
    ('rnr', 'docket.col_plot', 'en', 'Plot No'),
    ('rnr', 'docket.col_plot', 'hi', 'भूखंड सं.'),
    ('rnr', 'docket.col_stage', 'en', 'Docket Stage'),
    ('rnr', 'docket.col_stage', 'hi', 'डॉकेट चरण'),
    ('rnr', 'docket.col_possession', 'en', 'Possession'),
    ('rnr', 'docket.col_possession', 'hi', 'कब्ज़ा'),
    ('rnr', 'docket.col_deed', 'en', 'Deed Reg No'),
    ('rnr', 'docket.col_deed', 'hi', 'विलेख पंजीकरण सं.'),
    ('rnr', 'docket.col_action', 'en', 'Action'),
    ('rnr', 'docket.col_action', 'hi', 'कार्रवाई'),
    ('rnr', 'docket.loading', 'en', 'Loading allotment docket...'),
    ('rnr', 'docket.loading', 'hi', 'आवंटन डॉकेट लोड हो रहा है...'),
    ('rnr', 'docket.back_to_colonies', 'en', 'Back to Resettlement Colonies'),
    ('rnr', 'docket.back_to_colonies', 'hi', 'पुनर्वास कॉलोनियों पर वापस जाएँ'),
    ('rnr', 'docket.not_found', 'en', 'Allotment docket not found'),
    ('rnr', 'docket.not_found', 'hi', 'आवंटन डॉकेट नहीं मिला'),
    ('rnr', 'docket.subtitle', 'en', 'Statutory 10-stage resettlement colony plot allotment docket under BR-46 / DEC-36'),
    ('rnr', 'docket.subtitle', 'hi', 'BR-46 / DEC-36 के अंतर्गत वैधानिक 10-चरणीय पुनर्वास कॉलोनी भूखंड आवंटन डॉकेट'),
    ('rnr', 'docket.stepper_title', 'en', 'Allotment Lifecycle Progression (10-State Machine)'),
    ('rnr', 'docket.stepper_title', 'hi', 'आवंटन जीवनचक्र प्रगति (10-चरण मशीन)'),
    ('rnr', 'docket.paf_card_title', 'en', 'Displaced PAF Details'),
    ('rnr', 'docket.paf_card_title', 'hi', 'विस्थापित पीएएफ विवरण'),
    ('rnr', 'docket.paf_id', 'en', 'PAF ID'),
    ('rnr', 'docket.paf_id', 'hi', 'पीएएफ आईडी'),
    ('rnr', 'docket.family_head', 'en', 'Family Head'),
    ('rnr', 'docket.family_head', 'hi', 'परिवार मुखिया'),
    ('rnr', 'docket.category', 'en', 'Category'),
    ('rnr', 'docket.category', 'hi', 'श्रेणी'),
    ('rnr', 'docket.resettlement_option', 'en', 'Resettlement Option'),
    ('rnr', 'docket.resettlement_option', 'hi', 'पुनर्वास विकल्प'),
    ('rnr', 'docket.colony_plot_card_title', 'en', 'Colony & Plot Allocation'),
    ('rnr', 'docket.colony_plot_card_title', 'hi', 'कॉलोनी एवं भूखंड आवंटन'),
    ('rnr', 'docket.colony', 'en', 'Colony'),
    ('rnr', 'docket.colony', 'hi', 'कॉलोनी'),
    ('rnr', 'docket.plot_no', 'en', 'Plot No'),
    ('rnr', 'docket.plot_no', 'hi', 'भूखंड सं.'),
    ('rnr', 'docket.possession_status', 'en', 'Possession Status'),
    ('rnr', 'docket.possession_status', 'hi', 'कब्ज़ा स्थिति'),
    ('rnr', 'docket.deed_reg_no', 'en', 'Deed Reg No'),
    ('rnr', 'docket.deed_reg_no', 'hi', 'विलेख पंजीकरण सं.'),
    ('rnr', 'docket.action_panel_title', 'en', 'Workflow Action Panel'),
    ('rnr', 'docket.action_panel_title', 'hi', 'कार्यप्रवाह कार्रवाई पैनल'),
    ('rnr', 'docket.action_panel_desc', 'en', 'Advance, return, or cancel this docket with mandatory statutory justification (minimum 20 characters).'),
    ('rnr', 'docket.action_panel_desc', 'hi', 'अनिवार्य वैधानिक औचित्य (न्यूनतम 20 अक्षर) के साथ इस डॉकेट को आगे बढ़ाएँ, लौटाएँ या रद्द करें।'),
    ('rnr', 'docket.terminal_notice', 'en', 'This docket is in a terminal state ({status}). No further transitions are available.'),
    ('rnr', 'docket.terminal_notice', 'hi', 'यह डॉकेट अंतिम स्थिति ({status}) में है। आगे कोई संक्रमण उपलब्ध नहीं है।'),
    ('rnr', 'docket.select_plot_label', 'en', 'Colony Plot Number (Earmark on PLOT_SELECTED)'),
    ('rnr', 'docket.select_plot_label', 'hi', 'कॉलोनी भूखंड संख्या (PLOT_SELECTED पर चिह्नित करें)'),
    ('rnr', 'docket.deed_reg_no_label', 'en', 'Registered Title Deed No *'),
    ('rnr', 'docket.deed_reg_no_label', 'hi', 'पंजीकृत स्वत्व विलेख सं. *'),
    ('rnr', 'docket.deed_reg_date_label', 'en', 'Deed Registration Date (Optional)'),
    ('rnr', 'docket.deed_reg_date_label', 'hi', 'विलेख पंजीकरण तिथि (वैकल्पिक)'),
    ('rnr', 'docket.justification_label', 'en', 'Statutory Justification (min 20 characters) *'),
    ('rnr', 'docket.justification_label', 'hi', 'वैधानिक औचित्य (न्यूनतम 20 अक्षर) *'),
    ('rnr', 'docket.justification_placeholder', 'en', 'Enter verification findings, statutory checks, or reason for return/cancellation (minimum 20 characters)...'),
    ('rnr', 'docket.justification_placeholder', 'hi', 'सत्यापन निष्कर्ष, वैधानिक जाँच, या वापसी/रद्दीकरण का कारण दर्ज करें (न्यूनतम 20 अक्षर)...'),
    ('rnr', 'docket.transition_success', 'en', 'Allotment docket updated'),
    ('rnr', 'docket.transition_success', 'hi', 'आवंटन डॉकेट अपडेट किया गया'),
    ('rnr', 'docket.transition_failed', 'en', 'Docket transition blocked'),
    ('rnr', 'docket.transition_failed', 'hi', 'डॉकेट संक्रमण अवरुद्ध'),
    ('rnr', 'docket.history_title', 'en', 'Docket Workflow Audit History'),
    ('rnr', 'docket.history_title', 'hi', 'डॉकेट कार्यप्रवाह ऑडिट इतिहास'),
    ('rnr', 'docket.history_empty', 'en', 'No workflow transitions recorded yet.'),
    ('rnr', 'docket.history_empty', 'hi', 'अभी तक कोई कार्यप्रवाह संक्रमण दर्ज नहीं किया गया है।'),
    ('rnr', 'validation.required', 'en', 'This field is required'),
    ('rnr', 'validation.required', 'hi', 'यह फ़ील्ड आवश्यक है'),
    ('rnr', 'validation.min_20_chars', 'en', 'Justification must be at least 20 characters'),
    ('rnr', 'validation.min_20_chars', 'hi', 'औचित्य कम से कम 20 अक्षरों का होना चाहिए'),
    ('rnr', 'validation.justification_min_20_chars', 'en', 'Justification must be at least 20 characters'),
    ('rnr', 'validation.justification_min_20_chars', 'hi', 'औचित्य कम से कम 20 अक्षरों का होना चाहिए'),
    ('rnr', 'validation.deed_reg_no_required', 'en', 'Registered deed number is required to close allotment'),
    ('rnr', 'validation.deed_reg_no_required', 'hi', 'आवंटन बंद करने के लिए पंजीकृत विलेख संख्या आवश्यक है')
) AS v(module, key, lang_code, value)
JOIN public.language l ON l.code = v.lang_code
ON CONFLICT (module, key, language_id) DO UPDATE SET
  value = EXCLUDED.value,
  updt_by = EXCLUDED.updt_by,
  updt_ts = NOW();

-- -----------------------------------------------------------------------------------------
-- 3. FAIL-VISIBLE VERIFICATION
-- -----------------------------------------------------------------------------------------
DO $$
DECLARE
  v_mod_count   INTEGER;
  v_mile_count  INTEGER;
  v_trans_count INTEGER;
BEGIN
  SELECT COUNT(*) INTO v_mod_count
  FROM master.app_modules
  WHERE module_code = 'RNR_COLONY' AND is_active = TRUE;

  IF v_mod_count <> 1 THEN
    RAISE EXCEPTION 'M109 verification failed: expected 1 active RNR_COLONY row in master.app_modules, got %', v_mod_count;
  END IF;

  SELECT COUNT(*) INTO v_mile_count
  FROM public.milestone_definition
  WHERE module_code = 'RNR_COLONY'
    AND milestone_code IN ('RNR_CMD_SANCTION', 'RNR_BOARD_APPROVAL')
    AND is_active = TRUE;

  IF v_mile_count <> 2 THEN
    RAISE EXCEPTION 'M109 verification failed: expected 2 active RNR_COLONY milestone_definition rows, got %', v_mile_count;
  END IF;

  SELECT COUNT(*) INTO v_trans_count
  FROM public.translation t
  JOIN public.language l ON l.language_id = t.language_id
  WHERE t.module = 'rnr'
    AND l.code IN ('en', 'hi');

  IF v_trans_count < 222 THEN
    RAISE EXCEPTION 'M109 verification failed: expected >= 222 rnr (en/hi) rows in public.translation, got %', v_trans_count;
  END IF;

  RAISE NOTICE 'M109 verification passed: RNR_COLONY module=%, milestones=%, rnr translations=%',
    v_mod_count, v_mile_count, v_trans_count;
END $$;

COMMIT;
