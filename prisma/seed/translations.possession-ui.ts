/**
 * Possession module UI strings keyed exactly as the possession workspace tabs
 * call them: `t('ui.overview.*')` with `useAppTranslation('possession')` resolves to
 * module `possession` + key `ui.overview.*` (see TranslationService nesting).
 *
 * The live rows for this module were imported with the module name repeated in
 * the key (e.g. module `possession.overview`, key `possession.overview.x`), which
 * next-intl can never resolve from the components. These entries add the correct
 * shape for English, Hindi and Bengali without touching the existing rows.
 *
 * Template placeholders ({count}, {percent}, {name}, {code}, {status}) are kept
 * verbatim by next-intl.
 */
export const possessionUiTranslations: Record<string, { en: string; hi: string; bn: string }> = {
  'ui.documents.form_iii_ref_label': {
    en: 'Publication Traceability Reference',
    hi: 'प्रकाशन अनुरेखण संदर्भ',
    bn: 'প্রকাশনার অনুসরণ সূত্র',
  },
  'ui.documents.form_iv_instance_label': {
    en: 'Form-IV Document Instance',
    hi: 'फॉर्म-IV दस्तावेज़ इंस्टेंस',
    bn: 'ফর্ম-IV নথি আইডি',
  },
  'ui.list.kpi_possessed': {
    en: 'Plots Fully Possessed (TAKEN)',
    hi: 'पूर्णतः कब्ज़े वाले भूखंड (टेकन)',
    bn: 'সম্পূর্ণ দখলকৃত ভূমিখণ্ড (গ্রহণ)',
  },
  'ui.overview.badge_pending': {
    en: 'Pending',
    hi: 'लंबित',
    bn: 'বাকি',
  },
  'ui.overview.col_area': {
    en: 'Area (Acres)',
    hi: 'क्षेत्र (एकड़)',
    bn: 'ক্ষেত্র (একর)',
  },
  'ui.overview.col_mouza': {
    en: 'Mouza & J.L. No',
    hi: 'मौज़ा एवं जे.एल. संख्या',
    bn: 'মৌজা ও জে.এল. নং',
  },
  'ui.overview.col_plot_no': {
    en: 'Plot No',
    hi: 'भूखंड संख्या',
    bn: 'ভূমিখণ্ড নং',
  },
  'ui.overview.col_status': {
    en: 'Possession Status',
    hi: 'कब्ज़ा स्थिति',
    bn: 'দখল অবস্থা',
  },
  'ui.overview.gate_card_title': {
    en: 'Statutory Field Dispatch Gate Evaluation (SOP §5.1)',
    hi: 'वैधानिक फील्ड रवानगी गेट मूल्यांकन (एसओपी §5.1)',
    bn: 'বৈধানিক মাঠ রওনা গেট মূল্যায়ন (এসওপি §৫.১)',
  },
  'ui.overview.gate_grievance_desc': {
    en: 'Claims dispute & objection count',
    hi: 'दावा विवाद एवं आपत्ति गणना',
    bn: 'দাবি বিরোধ ও আপত্তি গণনা',
  },
  'ui.overview.gate_window_desc': {
    en: 'Form-III website & notice board',
    hi: 'फॉर्म-III वेबसाइट एवं सूचना पट्ट',
    bn: 'ফর্ম-III ওয়েবসাইট ও সূচনা পট্ট',
  },
  'ui.overview.kpi_gate': {
    en: 'Field Unlock Gate',
    hi: 'फील्ड अनलॉक गेट',
    bn: 'মাঠ আনলক গেট',
  },
  'ui.overview.kpi_pending': {
    en: 'Plots Pending',
    hi: 'लंबित भूखंड',
    bn: 'বাকি ভূমিখণ্ড',
  },
  'ui.overview.kpi_pending_desc': {
    en: 'Awaiting physical survey / vacation',
    hi: 'भौतिक सर्वेक्षण / अधिग्रहण प्रतीक्षित',
    bn: 'ভৌত জরিপ / খালিকরণের অপেক্ষায়',
  },
  'ui.overview.kpi_possessed': {
    en: 'Plots Possessed',
    hi: 'कब्ज़े वाले भूखंड',
    bn: 'দখলকৃত ভূমিখণ্ড',
  },
  'ui.overview.plots_title': {
    en: 'Scheduled Plot Possession Status',
    hi: 'निर्धारित भूखंड कब्ज़ा स्थिति',
    bn: 'নির্ধারিত ভূমিখণ্ড দখল অবস্থা',
  },
  'ui.workspace.badge_blocked': {
    en: 'Blocked',
    hi: 'अवरुद्ध',
    bn: 'অবরুদ্ধ',
  },
  'ui.workspace.badge_unlocked': {
    en: 'Unlocked',
    hi: 'अनलॉक',
    bn: 'আনলক',
  },
  'ui.workspace.tab_evidence': {
    en: 'GPS & Evidence',
    hi: 'जीपीएस एवं साक्ष्य',
    bn: 'ভূ-অবস্থান ও প্রমাণ',
  },
  'ui.workspace.tab_structures': {
    en: 'Structures (PAF)',
    hi: 'संरचनाएं (पीएएफ)',
    bn: 'কাঠামো (পিএএফ)',
  },
  'ui.documents.collector_signature': {
    en: 'District Collector Physical Signature',
    hi: 'जिला कलेक्टर भौतिक हस्ताक्षर',
    bn: 'জেলা কালেক্টরের মূল স্বাক্ষর',
  },
  'ui.documents.external_offline': {
    en: 'External Offline',
    hi: 'बाहरी ऑफ़लाइन',
    bn: 'বাহ্যিক অফলাইন',
  },
  'ui.documents.form_ii_desc': {
    en: 'Generated and certified during M3 Title Scrutiny upon legal clearance. Verified by M5 as a statutory dispatch prerequisite.',
    hi: 'कानूनी मंजूरी पर एम3 शीर्षक जांच के दौरान उत्पन्न और प्रमाणित। एम5 द्वारा वैधानिक प्रेषण पूर्व-शर्त के रूप में सत्यापित।',
    bn: 'আইনি ছাড়পত্রে এম৩ শিরোনাম যাচাইয়ের সময় তৈরি ও প্রত্যয়িত। বৈধানিক প্রেরণের পূর্বশর্ত হিসেবে এম৫ কর্তৃক যাচাইকৃত।',
  },
  'ui.documents.form_ii_title': {
    en: 'FORM-II: 13-Point Land Use Certificate (M3 — Citizen Claims)',
    hi: 'फॉर्म-II: 13-बिंदु भूमि उपयोग प्रमाणपत्र (एम3 — नागरिक दावे)',
    bn: 'ফর্ম-II: ১৩-দফা ভূমি ব্যবহার প্রশংসাপত্র (এম৩ — নাগরিক দাবি)',
  },
  'ui.documents.form_iii_desc': {
    en: 'Published on the ECL website and local colliery notice boards after AGM approval. Mandates a 21-day objection window with zero active disputes.',
    hi: 'एजीएम अनुमोदन के बाद ईसीएल वेबसाइट और स्थानीय कोलियरी सूचना पट्टों पर प्रकाशित। शून्य सक्रिय विवादों के साथ 21-दिवसीय आपत्ति अवधि अनिवार्य।',
    bn: 'এজিএম অনুমোদনের পর ইসিএল ওয়েবসাইট ও স্থানীয় কোলিয়ারি সূচনা পট্টে প্রকাশিত। শূন্য সক্রিয় বিরোধসহ ২১ দিনের আপত্তি সময়সীমা বাধ্যতামূলক।',
  },
  'ui.documents.form_iii_title': {
    en: 'FORM-III: 21-Day Public Notice & Transparency Clearance (M3 — Citizen Claims)',
    hi: 'फॉर्म-III: 21-दिवसीय सार्वजनिक सूचना एवं पारदर्शिता स्वीकृति (एम3 — नागरिक दावे)',
    bn: 'ফর্ম-III: ২১ দিনের সরকারি বিজ্ঞপ্তি ও স্বচ্ছতা ছাড়পত্র (এম৩ — নাগরিক দাবি)',
  },
  'ui.documents.form_iv_desc': {
    en: 'M5-generated possession certificate executed on ₹10 stamp paper and signed by the Mine Manager and District Collector.',
    hi: '₹10 स्टांप पेपर पर निष्पादित एम5 जनित कब्ज़ा प्रमाणपत्र, खान प्रबंधक और जिला कलेक्टर द्वारा हस्ताक्षरित।',
    bn: '₹১০ স্ট্যাম্প কাগজে সম্পাদিত এম৫ প্রস্তুত দখল প্রশংসাপত্র, খনি ব্যবস্থাপক ও জেলা কালেক্টর কর্তৃক স্বাক্ষরিত।',
  },
  'ui.documents.form_iv_title': {
    en: 'FORM-IV: Handing cum Taking Physical Possession Certificate (M5 Deliverable)',
    hi: 'फॉर्म-IV: भौतिक कब्ज़ा सौंपने एवं लेने का प्रमाणपत्र (एम5 डिलीवरेबल)',
    bn: 'ফর্ম-IV: শারীরিক দখল হস্তান্তর ও গ্রহণ প্রশংসাপত্র (এম৫ সরবরাহযোগ্য)',
  },
  'ui.documents.manager_signature': {
    en: 'Mine Manager Digital Signature',
    hi: 'खान प्रबंधक डिजिटल हस्ताक्षर',
    bn: 'খনি ব্যবস্থাপকের ডিজিটাল স্বাক্ষর',
  },
  'ui.documents.proof_attached': {
    en: 'Scanned Paper Execution Proof Attached',
    hi: 'स्कैन किया गया कागज़ी निष्पादन प्रमाण संलग्न',
    bn: 'স্ক্যান করা কাগজি সম্পাদন প্রমাণ সংযুক্ত',
  },
  'ui.documents.recorded_from_paper': {
    en: 'Recorded from Paper',
    hi: 'कागज़ से दर्ज',
    bn: 'কাগজ থেকে নথিভুক্ত',
  },
  'ui.documents.view_form_iv': {
    en: 'View Form-IV',
    hi: 'फॉर्म-IV देखें',
    bn: 'ফর্ম-IV দেখুন',
  },
  'ui.overview.gate_award': {
    en: 'Compensation Award',
    hi: 'मुआवजा पंचाट',
    bn: 'ক্ষতিপূরণ রায়',
  },
  'ui.overview.gate_card_desc': {
    en: 'Physical possession field teams cannot be deployed until statutory publication, public transparency, and dispute clearances pass.',
    hi: 'जब तक वैधानिक प्रकाशन, सार्वजनिक पारदर्शिता और विवाद स्वीकृतियां पूरी न हों, भौतिक कब्ज़ा फील्ड टीमें तैनात नहीं की जा सकतीं।',
    bn: 'বৈধানিক প্রকাশ, সরকারি স্বচ্ছতা ও বিরোধ নিষ্পত্তি সম্পন্ন না হলে শারীরিক দখল মাঠ দল মোতায়েন করা যায় না।',
  },
  'ui.overview.gate_grievances': {
    en: 'Active Grievances',
    hi: 'सक्रिय शिकायतें',
    bn: 'সক্রিয় অভিযোগ',
  },
  'ui.overview.gate_title': {
    en: 'Field Unlock Gate',
    hi: 'फील्ड अनलॉक गेट',
    bn: 'মাঠ আনলক গেট',
  },
  'ui.overview.gate_window': {
    en: '21-Day Window',
    hi: '21-दिवसीय अवधि',
    bn: '২১ দিনের সময়সীমা',
  },
  'ui.overview.kpi_gate_desc': {
    en: 'Evaluating acquisition mode',
    hi: 'अधिग्रहण मोड का मूल्यांकन',
    bn: 'অধিগ্রহণ পদ্ধতির মূল্যায়ন',
  },
  'ui.overview.kpi_total_plots': {
    en: 'Total Scheduled Plots',
    hi: 'कुल निर्धारित भूखंड',
    bn: 'মোট নির্ধারিত ভূমিখণ্ড',
  },
  'ui.overview.kpi_total_plots_desc': {
    en: 'Plots in acquisition proposal',
    hi: 'अधिग्रहण प्रस्ताव में भूखंड',
    bn: 'অধিগ্রহণ প্রস্তাবে ভূমিখণ্ড',
  },
  'ui.overview.plots_desc': {
    en: 'Individual plot handover progress, statutory possession statuses, and un-vacated family blockers.',
    hi: 'व्यक्तिगत भूखंड हस्तांतरण प्रगति, वैधानिक कब्ज़ा स्थितियां और खाली न किए गए परिवार अवरोधक।',
    bn: 'প্রতিটি ভূমিখণ্ডের হস্তান্তর অগ্রগতি, বৈধানিক দখল অবস্থা এবং খালি না হওয়া পরিবার বাধা।',
  },
  'ui.overview.plots_empty': {
    en: "No plot records on this proposal's land schedule yet. Add plots in M2 to schedule possession.",
    hi: 'इस प्रस्ताव की भूमि अनुसूची पर अभी कोई भूखंड रिकॉर्ड नहीं है। कब्ज़ा निर्धारित करने के लिए एम2 में भूखंड जोड़ें।',
    bn: 'এই প্রস্তাবের ভূমি তালিকায় এখনো কোনো ভূমিখণ্ড নথি নেই। দখল নির্ধারণ করতে এম২-এ ভূমিখণ্ড যোগ করুন।',
  },
  'ui.overview.plots_loading': {
    en: 'Loading plot records…',
    hi: 'भूखंड रिकॉर्ड लोड हो रहे हैं…',
    bn: 'ভূমিখণ্ড নথি লোড হচ্ছে…',
  },
  'ui.workspace.kpi_possessed': {
    en: '{count} photos attached',
    hi: '{count} फ़ोटो संलग्न',
    bn: '{count}টি ছবি সংযুক্ত',
  },
  'ui.workspace.no_coords_title': {
    en: 'No boundary coordinates recorded',
    hi: 'कोई सीमा निर्देशांक दर्ज नहीं किया गया',
    bn: 'কোনো সীমানা স্থানাঙ্ক নথিভুক্ত হয়নি',
  },
  'ui.workspace.no_photos_title': {
    en: 'No boundary photos attached',
    hi: 'कोई सीमा फ़ोटो संलग्न नहीं है',
    bn: 'কোনো সীমানা ছবি সংযুক্ত নেই',
  },
  'ui.workspace.evidence_desc': {
    en: 'Every GPS waypoint captured offline by the mobile application is checked against the authoritative project boundary polygon.',
    hi: 'मोबाइल ऐप द्वारा ऑफ़लाइन कैप्चर किया गया प्रत्येक जीपीएस वेपॉइंट परियोजना की आधिकारिक सीमा बहुभुज के विरुद्ध जांचा जाता है।',
    bn: 'মোবাইল অ্যাপ কর্তৃক অফলাইনে ধারণ করা প্রতিটি জিপিএস পয়েন্ট প্রকল্পের কর্তৃত্বপূর্ণ সীমানা বহুভুজের বিপরীতে যাচাই করা হয়।',
  },
  'ui.workspace.photo_card_title': {
    en: 'Site Boundary & Demolition Photos',
    hi: 'स्थल सीमा एवं विध्वंस फ़ोटो',
    bn: 'স্থল সীমানা ও ভাঙন ছবি',
  },
  'ui.workspace.photo_card_desc': {
    en: 'Watermarked photographs showing cleared boundary pillars, vacated dwellings, and site condition.',
    hi: 'हटाए गए सीमा स्तंभों, खाली किए गए आवासों और स्थल स्थिति को दर्शाने वाली वॉटरमार्क वाली तस्वीरें।',
    bn: 'সরিয়ে ফেলা সীমানা স্তম্ভ, খালি করা আবাস এবং স্থলের অবস্থা দেখানো ওয়াটারমার্কযুক্ত ছবি।',
  },
  'ui.workspace.manage_photos': {
    en: 'Manage Possession Photos',
    hi: 'कब्ज़ा फ़ोटो प्रबंधित करें',
    bn: 'দখল ছবি পরিচালনা করুন',
  },
  'ui.workspace.files_count': {
    en: '{count} files',
    hi: '{count} फ़ाइलें',
    bn: '{count}টি নথি',
  },
  'ui.workspace.waypoints_count': {
    en: '{count} waypoints',
    hi: '{count} वेपॉइंट',
    bn: '{count}টি ওয়েপয়েন্ট',
  },
  'ui.workspace.col_lat': { en: 'Latitude', hi: 'अक्षांश', bn: 'অক্ষাংশ' },
  'ui.workspace.col_lon': { en: 'Longitude', hi: 'देशांतर', bn: 'দ্রাঘিমাংশ' },
  'ui.workspace.col_accuracy': { en: 'Accuracy (m)', hi: 'सटीकता (मीटर)', bn: 'নির্ভুলতা (মিটার)' },
  'ui.workspace.col_timestamp': { en: 'Timestamp', hi: 'समय-चिह्न', bn: 'সময়চিহ্ন' },
  'ui.workspace.value_na': { en: 'N/A', hi: 'लागू नहीं', bn: 'প্রযোজ্য নয়' },
  'ui.workspace.photo_section_label': {
    en: 'Attached Photos',
    hi: 'संलग्न फ़ोटो',
    bn: 'সংযুক্ত ছবি',
  },
  'ui.structures.desc': {
    en: 'Cross-referenced with the Project Affected Families (PAF) baseline census. All standing structures must be vacated or demolished before the final Form-IV sign & lock.',
    hi: 'परियोजना प्रभावित परिवारों (पीएएफ) आधारभूत जनगणना के साथ मिलान किया गया। अंतिम फॉर्म-IV हस्ताक्षर एवं लॉक से पहले सभी खड़ी संरचनाएं खाली या विध्वस्त की जानी चाहिए।',
    bn: 'প্রকল্প প্রভাবিত পরিবার (পিএএফ) ভিত্তিভূমি জনগণনার সঙ্গে মিলিয়ে দেখা হয়েছে। চূড়ান্ত ফর্ম-IV স্বাক্ষর ও লকের আগে সমস্ত দাঁড়িয়ে থাকা কাঠামো খালি বা ভাঙা আবশ্যক।',
  },
  'ui.structures.badge_standing': {
    en: '{count} standing structure(s) block the lock',
    hi: '{count} खड़ी संरचना लॉक रोकती है',
    bn: '{count}টি দাঁড়িয়ে থাকা কাঠামো লক আটকায়',
  },
  'ui.structures.badge_all_vacated': {
    en: 'All Structures Vacated',
    hi: 'सभी संरचनाएं खाली',
    bn: 'সমস্ত কাঠামো খালি',
  },
  'ui.structures.badge_none_recorded': {
    en: 'No Structures Recorded',
    hi: 'कोई संरचना दर्ज नहीं',
    bn: 'কোনো কাঠামো নথিভুক্ত নয়',
  },
  'ui.structures.empty': {
    en: 'No structures recorded for this possession package. The land is unencumbered.',
    hi: 'इस कब्ज़ा पैकेज के लिए कोई संरचना दर्ज नहीं है। भूमि पर कोई अतिक्रमण नहीं है।',
    bn: 'এই দখল প্যাকেজের জন্য কোনো কাঠামো নথিভুক্ত নেই। জমিটি মুক্ত।',
  },
  'ui.structures.col_structure': { en: 'Structure / Asset', hi: 'संरचना / परिसंपत्ति', bn: 'কাঠামো / সম্পদ' },
  'ui.structures.col_paf_head': { en: 'PAF Family Head', hi: 'पीएएफ परिवार मुखिया', bn: 'পিএএফ পরিবার প্রধান' },
  'ui.structures.col_status': { en: 'Status', hi: 'स्थिति', bn: 'অবস্থা' },
  'ui.structures.col_remarks': { en: 'Field Remarks', hi: 'क्षेत्र टिप्पणी', bn: 'মাঠ মন্তব্য' },
  'ui.structures.status_demolished': { en: 'Demolished', hi: 'विध्वस्त', bn: 'ভাঙা হয়েছে' },
  'ui.structures.status_vacated': { en: 'Vacated', hi: 'खाली किया गया', bn: 'খালি করা হয়েছে' },
  'ui.structures.status_standing': {
    en: 'Standing (Blocks Lock)',
    hi: 'खड़ी (लॉक अवरुद्ध)',
    bn: 'দাঁড়িয়ে আছে (লক আটক)',
  },
  'ui.structures.status_not_found': { en: 'Not Found', hi: 'नहीं मिला', bn: 'পাওয়া যায়নি' },
  'ui.structures.remarks_default': {
    en: 'Verified during physical walk',
    hi: 'भौतिक भ्रमण के दौरान सत्यापित',
    bn: 'মাঠ পরিদর্শনের সময় যাচাইকৃত',
  },
  'ui.structures.freeze_title': {
    en: 'Satellite Imagery Baseline & Freeze-Diff Summary',
    hi: 'उपग्रह इमेजरी आधार रेखा एवं फ्रीज़-अंतर सारांश',
    bn: 'উপগ্রহ চিত্র ভিত্তিরেখা ও হিম-পার্থক্য সারসংক্ষেপ',
  },
  'ui.structures.freeze_baseline_label': {
    en: 'Satellite Freeze Baseline',
    hi: 'उपग्रह फ्रीज़ आधार रेखा',
    bn: 'উপগ্রহ হিম ভিত্তিরেখা',
  },
  'ui.structures.freeze_baseline_value': {
    en: '15 Jan 2026 (S-9 date)',
    hi: '15 जनवरी 2026 (एस-9 तिथि)',
    bn: '১৫ জানুয়ারি ২০২৬ (এস-৯ তারিখ)',
  },
  'ui.structures.freeze_matched_label': {
    en: 'Structures Matched',
    hi: 'मिलान की गई संरचनाएं',
    bn: 'মিলে যাওয়া কাঠামো',
  },
  'ui.structures.freeze_matched_value': { en: '{count} verified', hi: '{count} सत्यापित', bn: '{count}টি যাচাইকৃত' },
  'ui.structures.freeze_flagged_label': {
    en: 'New / Flagged Post-Freeze',
    hi: 'फ्रीज़ के बाद नई / चिह्नित',
    bn: 'হিমের পরে নতুন / চিহ্নিত',
  },
  'ui.structures.freeze_flagged_value': { en: '{count} flagged', hi: '{count} चिह्नित', bn: '{count}টি চিহ্নিত' },
  'ui.structures.freeze_desc': {
    en: 'Server comparison validates ground structures against the ortho-rectified satellite baseline captured at acquisition notification. No speculative structures were detected after the freeze date.',
    hi: 'सर्वर तुलना अधिग्रहण अधिसूचना पर कैप्चर की गई ऑर्थो-रेक्टिफाइड उपग्रह आधार रेखा के विरुद्ध ज़मीनी संरचनाओं का सत्यापन करती है। फ्रीज़ तिथि के बाद कोई अनुमानित संरचना नहीं मिली।',
    bn: 'সার্ভার তুলনা অধিগ্রহণ বিজ্ঞপ্তিতে ধারণ করা অর্থো-সংশোধিত উপগ্রহ ভিত্তিরেখার বিপরীতে ভূমি কাঠামো যাচাই করে। হিম তারিখের পরে কোনো অনুমিত কাঠামো পাওয়া যায়নি।',
  },
  'ui.cba.error_load': {
    en: 'Failed to load the CBA checklist',
    hi: 'सीबीए चेकलिस्ट लोड नहीं हो सकी',
    bn: 'সিবিএ তালিকা লোড করা যায়নি',
  },
  'ui.cba.toast_success_title': {
    en: 'Checklist Item Verified',
    hi: 'चेकलिस्ट आइटम सत्यापित',
    bn: 'তালিকা আইটেম যাচাই হয়েছে',
  },
  'ui.cba.toast_success_desc': {
    en: 'Rule {code} is now recorded as {status}.',
    hi: 'नियम {code} अब {status} के रूप में दर्ज है।',
    bn: 'নিয়ম {code} এখন {status} হিসেবে নথিভুক্ত।',
  },
  'ui.cba.toast_error_title': {
    en: 'Verification Error',
    hi: 'सत्यापन त्रुटि',
    bn: 'যাচাই ত্রুটি',
  },
  'ui.cba.loading': {
    en: 'Loading statutory CBA checklist…',
    hi: 'वैधानिक सीबीए चेकलिस्ट लोड हो रही है…',
    bn: 'বৈধানিক সিবিএ তালিকা লোড হচ্ছে…',
  },
  'ui.cba.title': {
    en: 'Statutory CBA Act Verification Checklist',
    hi: 'वैधानिक सीबीए अधिनियम सत्यापन चेकलिस्ट',
    bn: 'বৈধানিক সিবিএ আইন যাচাই তালিকা',
  },
  'ui.cba.scope': {
    en: 'CBA Act 1957 (Sections 9, 10, 11, 12)',
    hi: 'सीबीए अधिनियम 1957 (धाराएं 9, 10, 11, 12)',
    bn: 'সিবিএ আইন ১৯৫৭ (ধারা ৯, ১০, ১১, ১২)',
  },
  'ui.cba.desc': {
    en: 'Statutory prerequisites mandated prior to physical possession of coal-bearing land.',
    hi: 'कोयला-वाहक भूमि के भौतिक कब्ज़े से पहले अनिवार्य वैधानिक पूर्व-शर्तें।',
    bn: 'কয়লা-বহনকারী ভূমির শারীরিক দখলের পূর্বে বাধ্যতামূলক বৈধানিক পূর্বশর্তসমূহ।',
  },
  'ui.cba.progress': {
    en: '{verified} of {total} verified',
    hi: '{verified} / {total} सत्यापित',
    bn: '{verified} / {total} যাচাইকৃত',
  },
  'ui.cba.all_clear': {
    en: 'All mandatory statutory clearances are satisfied. This CBA possession proposal is fully verified for field handover.',
    hi: 'सभी अनिवार्य वैधानिक स्वीकृतियां पूर्ण। यह सीबीए कब्ज़ा प्रस्ताव फील्ड हैंडओवर के लिए पूर्णतः सत्यापित है।',
    bn: 'সকল বাধ্যতামূলক বৈধানিক ছাড়পত্র সম্পন্ন। এই সিবিএ দখল প্রস্তাব মাঠ হস্তান্তরের জন্য সম্পূর্ণ যাচাইকৃত।',
  },
  'ui.cba.pending_block': {
    en: 'Mandatory statutory clearances are pending. Complete checklist verifications before signing the Form-IV handover.',
    hi: 'अनिवार्य वैधानिक स्वीकृतियां लंबित। फॉर्म-IV हैंडओवर पर हस्ताक्षर से पहले चेकलिस्ट सत्यापन पूरा करें।',
    bn: 'বাধ্যতামূলক বৈধানিক ছাড়পত্র বাকি। ফর্ম-IV হস্তান্তরে স্বাক্ষরের আগে তালিকা যাচাই সম্পন্ন করুন।',
  },
  'ui.cba.items_title': {
    en: 'Statutory Verification Items (9 Rules)',
    hi: 'वैधानिक सत्यापन आइटम (9 नियम)',
    bn: 'বৈধানিক যাচাই আইটেম (৯ নিয়ম)',
  },
  'ui.cba.proposal': {
    en: 'Proposal: {code}',
    hi: 'प्रस्ताव: {code}',
    bn: 'প্রস্তাব: {code}',
  },
  'ui.cba.ref': { en: 'Ref: {ref}', hi: 'संदर्भ: {ref}', bn: 'সূত্র: {ref}' },
  'ui.cba.date': { en: 'Date: {date}', hi: 'दिनांक: {date}', bn: 'তারিখ: {date}' },
  'ui.cba.verified_by': {
    en: 'Verified by: {name}',
    hi: 'सत्यापनकर्ता: {name}',
    bn: 'যাচাইকারী: {name}',
  },
  'ui.cba.badge_verified': { en: 'Verified', hi: 'सत्यापित', bn: 'যাচাইকৃত' },
  'ui.cba.badge_pending': { en: 'Pending', hi: 'लंबित', bn: 'বাকি' },
  'ui.cba.badge_na': { en: 'N/A', hi: 'लागू नहीं', bn: 'প্রযোজ্য নয়' },
  'ui.cba.btn_verify': { en: 'Verify', hi: 'सत्यापित करें', bn: 'যাচাই করুন' },
  'ui.cba.dialog_title': {
    en: 'Verify Statutory Requirement',
    hi: 'वैधानिक आवश्यकता सत्यापित करें',
    bn: 'বৈধানিক শর্ত যাচাই করুন',
  },
  'ui.cba.status_label': {
    en: 'Verification Compliance Status *',
    hi: 'सत्यापन अनुपालन स्थिति *',
    bn: 'যাচাই সম্মতি অবস্থা *',
  },
  'ui.cba.badge_mandatory': { en: 'Mandatory', hi: 'अनिवार्य', bn: 'বাধ্যতামূলক' },
  'ui.cba.badge_conditional': { en: 'Conditional', hi: 'सशर्त', bn: 'শর্তসাপেক্ষ' },
  'ui.cba.ref_label': {
    en: 'Gazette / Order / Reference Number',
    hi: 'राजपत्र / आदेश / संदर्भ संख्या',
    bn: 'গেজেট / আদেশ / সূত্র নম্বর',
  },
  'ui.cba.ref_placeholder': {
    en: 'e.g. S.O. 1284(E) / Gazette No. 41',
    hi: 'जैसे: एस.ओ. 1284(ई) / राजपत्र संख्या 41',
    bn: 'যেমন: এস.ও. 1284(ই) / গেজেট নং ৪১',
  },
  'ui.cba.date_label': {
    en: 'Notification / Endorsement Date',
    hi: 'अधिसूचना / अनुमोदन दिनांक',
    bn: 'বিজ্ঞপ্তি / অনুমোদন তারিখ',
  },
  'ui.cba.officer_label': {
    en: 'Verifying Officer Name',
    hi: 'सत्यापन अधिकारी का नाम',
    bn: 'যাচাইকারী কর্মকর্তার নাম',
  },
  'ui.cba.remarks_label': {
    en: 'Compliance Remarks',
    hi: 'अनुपालन टिप्पणी',
    bn: 'সম্মতি মন্তব্য',
  },
  'ui.cba.remarks_placeholder': {
    en: 'Record verification notes, gazette citations, or boundary checks.',
    hi: 'सत्यापन नोट्स, राजपत्र उद्धरण या सीमा जांच दर्ज करें।',
    bn: 'যাচাই নোট, গেজেট উদ্ধৃতি বা সীমানা পরীক্ষা নথিভুক্ত করুন।',
  },
  'ui.cba.btn_cancel': { en: 'Cancel', hi: 'रद्द करें', bn: 'বাতিল' },
  'ui.cba.btn_saving': { en: 'Saving…', hi: 'सहेजा जा रहा है…', bn: 'সংরক্ষণ হচ্ছে…' },
  'ui.cba.btn_save': {
    en: 'Save Verification',
    hi: 'सत्यापन सहेजें',
    bn: 'যাচাই সংরক্ষণ করুন',
  },
  'ui.cba.status_verified': { en: 'Verified', hi: 'सत्यापित', bn: 'যাচাইকৃত' },
  'ui.cba.status_not_applicable': { en: 'Not Applicable', hi: 'लागू नहीं', bn: 'প্রযোজ্য নয়' },
  'ui.cba.status_rejected': { en: 'Rejected', hi: 'अस्वीकृत', bn: 'প্রত্যাখ্যাত' },
  'ui.overview.badge_published': { en: 'Published', hi: 'प्रकाशित', bn: 'প্রকাশিত' },
  'ui.overview.badge_window_cleared': { en: 'Cleared', hi: 'स्वीकृत', bn: 'সম্পন্ন' },
  'ui.overview.badge_window_active': {
    en: 'Active Window',
    hi: 'सक्रिय अवधि',
    bn: 'সক্রিয় সময়সীমা',
  },
  'ui.overview.badge_grievances_none': { en: '0 Disputes', hi: '0 विवाद', bn: '০ বিরোধ' },
  'ui.overview.badge_grievances_open': {
    en: '{count} Open Disputes',
    hi: '{count} खुले विवाद',
    bn: '{count} খোলা বিরোধ',
  },
  'ui.documents.badge_verified_m3': {
    en: 'Verified in M3 (Signed)',
    hi: 'एम3 में सत्यापित (हस्ताक्षरित)',
    bn: 'এম৩-এ যাচাইকৃত (স্বাক্ষরিত)',
  },
  'ui.documents.badge_pending_m3': {
    en: 'Pending in M3',
    hi: 'एम3 में लंबित',
    bn: 'এম৩-এ বাকি',
  },
  'ui.documents.btn_preview_form_ii': {
    en: 'Preview Form-II',
    hi: 'फॉर्म-II पूर्वावलोकन',
    bn: 'ফর্ম-II প্রাকদর্শন',
  },
  'ui.documents.badge_objection_expired': {
    en: 'Public Objection Period Expired',
    hi: 'सार्वजनिक आपत्ति अवधि समाप्त',
    bn: 'সরকারি আপত্তি সময়সীমা শেষ',
  },
  'ui.documents.badge_signed_locked': {
    en: 'Signed & Locked (Immutable)',
    hi: 'हस्ताक्षरित एवं लॉक (अपरिवर्तनीय)',
    bn: 'স্বাক্ষরিত ও লক (অপরিবর্তনীয়)',
  },
  'ui.documents.badge_m5_generated': {
    en: 'M5 Generated Document',
    hi: 'एम5 जनित दस्तावेज़',
    bn: 'এম৫ প্রস্তুত নথি',
  },
  'ui.documents.badge_signed': { en: 'Signed', hi: 'हस्ताक्षरित', bn: 'স্বাক্ষরিত' },
  'ui.documents.badge_pending': { en: 'Pending', hi: 'लंबित', bn: 'বাকি' },
  'ui.documents.instance_id_label': {
    en: 'M3 Upstream Instance ID',
    hi: 'एम3 अपस्ट्रीम इंस्टेंस आईडी',
    bn: 'এম৩ উর্ধ্বধারার নথি আইডি',
  },
  'ui.documents.instance_id_fallback': {
    en: 'Referenced from the M3 Title Scrutiny dossier',
    hi: 'एम3 शीर्षक जांच फ़ाइल से संदर्भित',
    bn: 'এম৩ শিরোনাম যাচাই নথি থেকে উদ্ধৃত',
  },
  'ui.documents.boundary_title': {
    en: 'Statutory Boundary:',
    hi: 'वैधानिक सीमा:',
    bn: 'বৈধানিক সীমানা:',
  },
  'ui.documents.boundary_desc': {
    en: 'M5 does not generate Form-II. It verifies certified completion by the Land Clerk, Surveyor, Mine Manager, and Project Officer prior to field dispatch.',
    hi: 'एम5 फॉर्म-II उत्पन्न नहीं करता। यह फील्ड प्रेषण से पहले भूमि क्लर्क, सर्वेयर, खान प्रबंधक और परियोजना अधिकारी द्वारा प्रमाणित पूर्णता का सत्यापन करता है।',
    bn: 'এম৫ ফর্ম-II তৈরি করে না। এটি মাঠ প্রেরণের আগে ভূমি কেরানি, সমীক্ষক, খনি ব্যবস্থাপক ও প্রকল্প কর্মকর্তার প্রত্যয়িত সম্পন্নতা যাচাই করে।',
  },
  'ui.documents.manager_signatory': {
    en: 'Signatory: {name}',
    hi: 'हस्ताक्षरकर्ता: {name}',
    bn: 'স্বাক্ষরকারী: {name}',
  },
  'ui.documents.manager_signatory_fallback': {
    en: 'Awaiting Mine Manager sign-off',
    hi: 'खान प्रबंधक हस्ताक्षर प्रतीक्षित',
    bn: 'খনি ব্যবস্থাপকের স্বাক্ষরের অপেক্ষায়',
  },
  'ui.documents.collector_name': {
    en: 'Collector Name: {name}',
    hi: 'कलेक्टर का नाम: {name}',
    bn: 'কালেক্টরের নাম: {name}',
  },
  'ui.documents.collector_name_fallback': {
    en: 'Recorded upon physical return',
    hi: 'भौतिक वापसी पर दर्ज',
    bn: 'মূল ফেরতের সময় নথিভুক্ত',
  },
}
