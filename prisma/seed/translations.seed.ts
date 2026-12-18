import type { PrismaClient } from '@/lib/generated/prisma/client'
import { randomUUID } from 'crypto'
import { bengaliTranslations } from './translations.bn'
import { possessionUiTranslations } from './translations.possession-ui'

export async function seedTranslations(db: PrismaClient) {
  console.log('Seeding translations (simplified)...')

  // Ensure English language exists
  let enLang = await db.language.findUnique({ where: { code: 'en' } })
  if (!enLang) {
    enLang = await db.language.create({
      data: { language_id: randomUUID(), code: 'en', name: 'English', native_name: 'English', is_default: true, updt_ts: new Date() }
    })
  }
  
  let hiLang = await db.language.findUnique({ where: { code: 'hi' } })
  if (!hiLang) {
    hiLang = await db.language.create({
      data: { language_id: randomUUID(), code: 'hi', name: 'Hindi', native_name: 'हिन्दी', is_default: false, updt_ts: new Date() }
    })
  }

  // Bengali is part of the supported language set; sort_order 3 keeps the
  // switcher order as English (1) -> Hindi (2) -> Bengali (3).
  let bnLang = await db.language.findUnique({ where: { code: 'bn' } })
  if (!bnLang) {
    bnLang = await db.language.create({
      data: { language_id: 'BN', code: 'bn', name: 'Bengali', native_name: 'বাংলা', direction: 'LTR', is_default: false, is_active: true, sort_order: 3, updt_ts: new Date() }
    })
  }

  // Translation seed structure per module (complies with translations.md):
  const translations = {
    common: {
      nav: {
        dashboard: { label: { en: "Dashboard", hi: "डैशबोर्ड" }, desc: { en: "Cross-section KPIs, SLA countdowns, and pending approvals", hi: "सभी अनुभागों के प्रमुख संकेतक, समय-सीमा गणना और लंबित अनुमोदन" } },
        "project-master": { label: { en: "Project Master & GIS", hi: "परियोजना मास्टर एवं GIS" }, desc: { en: "Locked baseline, statutory clearances, GIS boundary", hi: "लॉक आधार रेखा, वैधानिक स्वीकृतियां, भौगोलिक सीमा" } },
        acquisition: { label: { en: "Land Acquisition", hi: "भूमि अर्जन" }, desc: { en: "Plot acquisition proposals, CL-1 checklists, area/HQ vetting", hi: "भूखंड अर्जन प्रस्ताव, CL-1 जांच सूची, क्षेत्र एवं मुख्यालय समीक्षा" } },
        "form-i-wizard": { label: { en: "Form-I Claim Filing", hi: "Form-I दावा दाखिल" }, desc: { en: "Public portal multi-step claim submission (21-day timer)", hi: "सार्वजनिक पोर्टल पर चरणबद्ध दावा प्रस्तुति (21-दिवसीय समय-सीमा)" } },
        "payroll-builder": { label: { en: 'Compensation Payroll', hi: 'मुआवज़ा पेरोल' }, desc: { en: "Live Statutory Calculation preview, batch award calculation", hi: "सजीव वैधानिक गणना पूर्वावलोकन, बैच अधिनिर्णय गणना" } },
        "paf-census": { label: { en: "PAF Census Register", hi: "PAF जनगणना रजिस्टर" }, desc: { en: "Project Affected Families census, photo ID cards, satellite baseline snapshot", hi: "परियोजना प्रभावित परिवार जनगणना, फोटो पहचान पत्र, उपग्रह आधार स्थिति" } },
        "rnr-asset": { label: { en: "R&R Asset Proposal", hi: "R&R संपत्ति प्रस्ताव" }, desc: { en: "Homestead, shifting, cattle shed, subsistence grant payrolls", hi: "आवास, विस्थापन, पशुशाला एवं निर्वाह अनुदान भुगतान सूची" } },
        "payment-ledger": { label: { en: "Form-D Payment Ledger", hi: "Form-D भुगतान बही" }, desc: { en: "Tamper-evident sequential payment register", hi: "अपरिवर्तनीय क्रमिक भुगतान रजिस्टर" } },
        nomination: { label: { en: "Nominee Package Deal", hi: "नामित पैकेज विकल्प" }, desc: { en: "Form-A nomination, nominee pooling toward 2.00-acre threshold", hi: "Form-A नामांकन, 2.00-एकड़ सीमा हेतु नामित पूलिंग" } },
        employment: { label: { en: "Employment Verification", hi: "रोज़गार सत्यापन" }, desc: { en: "2.00-acre nominee pooling gate, Form-IX/X quota, CL-4 checklist", hi: "2.00-एकड़ नामित पूलिंग शर्त, Form-IX/X कोटा, CL-4 जांच सूची" } },
        "employment-wizard": { label: { en: "Employment Application", hi: "रोज़गार आवेदन" }, desc: { en: "Form-V/VI bio-data entry, document upload, status tracker", hi: "Form-V/VI जीवनवृत्त प्रविष्टि, दस्तावेज़ अपलोड और स्थिति ट्रैकर" } },
        "workflow-inbox": { label: { en: "Approval Flow Inbox", hi: "अनुमोदन प्रक्रिया इनबॉक्स" }, desc: { en: "Pending approvals across all sections", hi: "सभी अनुभागों में लंबित अनुमोदन" } },
        "admin-settings": { label: { en: "System Settings", hi: "प्रणाली सेटिंग्स" }, desc: { en: "Configure core platform parameters and preferences", hi: "मुख्य प्रणाली मानदंड और प्राथमिकताएं निर्धारित करें" } },
        "admin-audit": { label: { en: "Audit Logs", hi: "लेखापरीक्षा अभिलेख" }, desc: { en: "Immutable record of system-wide changes", hi: "प्रणाली-व्यापी परिवर्तनों का अपरिवर्तनीय अभिलेख" } },
        "admin-users": { label: { en: "User Management", hi: "उपयोगकर्ता प्रबंधन" }, desc: { en: "Manage system users, passwords, and assignments", hi: "प्रणाली उपयोगकर्ता, पासवर्ड और कार्यभार प्रबंधित करें" } },
        "admin-roles": { label: { en: "Roles & Profiles", hi: "भूमिकाएं एवं प्रोफ़ाइल" }, desc: { en: "Define access roles and operational profiles", hi: "पहुंच भूमिकाएं और कार्यप्रोफ़ाइल निर्धारित करें" } },
        "admin-permissions": { label: { en: "Permissions", hi: "अनुमतियां" }, desc: { en: "Granular access control policies", hi: "सूक्ष्म पहुंच नियंत्रण नीतियां" } },
        "admin-master": { label: { en: "Master Data", hi: "मास्टर डेटा" }, desc: { en: "Manage lookup tables, dictionaries, and constants", hi: "संदर्भ तालिकाएं, शब्दकोश और मानक निर्देशिका प्रबंधित करें" } },
      },
      shell: {
        loading: { en: 'Loading COALRR…', hi: 'लोड हो रहा है…' },
        logout: { en: "Logout", hi: "लॉगआउट" },
        menu: { en: "Menu", hi: "मेनू" },
        version: { en: 'Version', hi: 'संस्करण' },
      },
      // Global 404 page (src/app/not-found.tsx) — flat keys resolved via common namespace
      not_found_title: { en: 'Page not found', hi: 'पृष्ठ नहीं मिला' },
      not_found_desc: { en: 'The page you are looking for does not exist or has been moved.', hi: 'आपके द्वारा खोजा गया पृष्ठ मौजूद नहीं है या हटा दिया गया है।' },
      not_found_back_home: { en: 'Back to home', hi: 'होम पर वापस जाएं' },
      // Theme toggle (EnterpriseShell topbar)
      'theme.toggle': { en: 'Toggle dark mode', hi: 'डार्क मोड टॉगल करें' },
      // EnterpriseShell chrome (topbar + menubar + sidebar headings)
      'shell.toggle_sidebar': { en: 'Toggle sidebar', hi: 'साइडबार टॉगल करें' },
      'shell.account_menu': { en: 'Account menu', hi: 'खाता मेनू' },
      'shell.profile': { en: 'Profile', hi: 'प्रोफ़ाइल' },
      'shell.sign_out': { en: 'Sign out', hi: 'साइन आउट' },
      'nav.overview': { en: 'Overview', hi: 'अवलोकन' },
      'nav.modules': { en: "Processing Stages", hi: "प्रक्रिया के चरण" },
      'nav.lifecycle': { en: "Processing Stages", hi: "प्रक्रिया के चरण" },
      'nav.admin': { en: 'Administration', hi: 'प्रशासन' },
      'nav.administration': { en: 'Administration', hi: 'प्रशासन' },
      // Horizontal menubar domain groups (sidebar hidden)
      'nav.land-acquisition': { en: 'Land Acquisition', hi: 'भूमि अधिग्रहण' },
      'nav.citizen-census': { en: 'Citizen & Census', hi: 'नागरिक एवं जनगणना' },
      'nav.possession-payment': { en: 'Possession & Payment', hi: 'कब्ज़ा एवं भुगतान' },
      'nav.compensation-rr': { en: 'Compensation & RR Payroll', hi: 'मुआवज़ा एवं आरआर वेतन' },
      'nav.employment': { en: 'Employment', hi: 'रोज़गार' },
      sidebar: {
        workspace: { en: "Workspace", hi: "कार्यक्षेत्र" },
      },
      common: {
        cancel: { en: "Cancel", hi: "रद्द करें" },
        locking: { en: "Locking…", hi: "लॉक किया जा रहा है…" },
        upload_success: { en: "Uploaded: {name}", hi: "अपलोड किया गया: {name}" },
        upload_failed: { en: "Failed to upload file", hi: "फ़ाइल अपलोड करने में विफल" },
        save_changes: { en: "Save Changes", hi: "परिवर्तन सहेजें" },
        loading_approvals: { en: "Loading approvals…", hi: "अनुमोदन लोड हो रहे हैं…" },
        uploaded: { en: "Uploaded", hi: "अपलोड किया गया" },
        view_proposal: { en: "View Proposal →", hi: "प्रस्ताव देखें →" },
        edit: { en: "Edit", hi: "संपादित करें" },
        delete: { en: "Delete", hi: "हटाएं" },
        cleared: { en: "cleared", hi: "स्वीकृत" },
        issued_on: { en: "issued", hi: "जारी" },
      },
      captcha: {
        security_check: { en: 'Security Check', hi: 'सुरक्षा जाँच' },
        solve_to_continue: { en: 'Solve to continue', hi: 'जारी रखने के लिए हल करें' },
        auto_fill: { en: 'Auto Fill', hi: 'स्वतः भरें' },
        auto_fill_title: { en: 'Auto calculate and fill CAPTCHA', hi: 'कैप्चा की स्वतः गणना करें और भरें' },
        new_challenge: { en: 'Get a new challenge', hi: 'नई चुनौती प्राप्त करें' },
        passed: { en: 'Security Check Passed', hi: 'सुरक्षा जाँच सफल' },
        unsolvable: { en: 'Could not auto-calculate CAPTCHA', hi: 'कैप्चा की स्वतः गणना नहीं की जा सकी' },
      },
      share_register: {
        title: { en: "Proposal Share Register (Citizen Claims Title Register)", hi: "प्रस्ताव अंश रजिस्टर (नागरिक दावा स्वत्व रजिस्टर)" },
        description: { en: 'Connects Land Acquisition plot schedules to Citizen Form-I claims, Compensation Payroll, and Nominee Pooling.', hi: 'भूमि अधिग्रहण प्लॉट अनुसूचियों को नागरिक फॉर्म-I दावों, मुआवज़ा पेरोल और नामांकित पूलिंग से जोड़ता है।' },
        tab_share_register: { en: 'Share Register & RoR', hi: 'शेयर रजिस्टर एवं आरओआर' },
        proposal_not_statutorily_notified: {
          en: 'Proposal is not statutorily notified. Share register cannot be populated.',
          hi: 'प्रस्ताव वैधानिक रूप से अधिसूचित नहीं है। शेयर रजिस्टर पॉप्युलेट नहीं किया जा सकता।',
        },
        share_register_not_locked: {
          en: 'Share register is not locked for this proposal. Citizen claim submission window is not open.',
          hi: 'इस प्रस्ताव के लिए शेयर रजिस्टर लॉक नहीं है। नागरिक दावा प्रस्तुत करने की विंडो खुली नहीं है।',
        },
      },
      rnr_payroll: {
        paf_census_not_locked: {
          en: 'PAF family census is not locked. R&R payroll line cannot be created.',
          hi: 'पीएएफ परिवार जनगणना लॉक नहीं है। आरएंडआर पेरोल लाइन नहीं बनाई जा सकती।',
        },
        paf_pan_not_verified: {
          en: 'PAF family PAN is not verified. R&R payroll line cannot be created.',
          hi: 'पीएएफ परिवार पैन सत्यापित नहीं है। आरएंडआर पेरोल लाइन नहीं बनाई जा सकती।',
        },
      },
      compensation_payroll: {
        claim_not_payment_eligible: { en: "Claim is not yet cleared for payment. Compensation entry cannot be created.", hi: "दावा अभी भुगतान के लिए स्वीकृत नहीं है। मुआवज़ा प्रविष्टि नहीं बनाई जा सकती।" },
      },
      // Shared checklist workspace UI (src/core/checklist/components/*)
      checklist_ui: {
        docx_engine_form: { en: "Official Printable Form", hi: "आधिकारिक मुद्रण योग्य प्रपत्र" },
        required: { en: 'Required', hi: 'अनिवार्य' },
        current_stage_signatures: { en: 'Current-stage signatures', hi: 'वर्तमान चरण के हस्ताक्षर' },
        signature_progress: { en: '{completed} of {total} signatures', hi: '{total} में से {completed} हस्ताक्षर' },
        awaiting_permission: { en: 'Awaiting: {permission}', hi: 'प्रतीक्षा में: {permission}' },
        actionable_by_you: { en: 'Actionable by You ({count})', hi: 'आपके द्वारा की जाने वाली कार्रवाई ({count})' },
        pending_other_roles: { en: 'Pending Other Roles ({count})', hi: 'अन्य भूमिकाओं के लिए लंबित ({count})' },
        downstream_slots: { en: "Subsequent Stage Requirements ({count})", hi: "आगामी चरण की आवश्यकताएं ({count})" },
        step_generate: { en: 'Generate', hi: 'जनरेट करें' },
        step_additional_info: { en: 'Additional Info', hi: 'अतिरिक्त जानकारी' },
        step_review: { en: 'Review', hi: 'समीक्षा' },
        step_sign: { en: 'Sign', hi: 'हस्ताक्षर' },
        finalized_complete: { en: 'Finalized & Complete', hi: 'अंतिम रूप से पूर्ण' },
        generating: { en: 'Generating...', hi: 'तैयार हो रहा है...' },
        generation_failed: { en: 'Generation Failed', hi: 'निर्माण विफल' },
        signed_by_you_in_progress: { en: 'Signed by You (In Progress)', hi: 'आपके द्वारा हस्ताक्षरित (प्रगति में)' },
        in_progress: { en: 'In Progress', hi: 'प्रगति में' },
        not_started: { en: 'Not Started', hi: 'शुरू नहीं हुआ' },
        document_compiled_reviewed_signed: { en: 'Document compiled, reviewed & signed', hi: 'दस्तावेज़ संकलित, समीक्षित एवं हस्ताक्षरित' },
        next_action_required: { en: 'Next Action Required: {action}', hi: 'अगली आवश्यक कार्रवाई: {action}' },
        awaiting_action: { en: 'Awaiting: {action} ({permission})', hi: 'प्रतीक्षा में: {action} ({permission})' },
        next_signatory: { en: 'Next Signatory', hi: 'अगला हस्ताक्षरकर्ता' },
        auto_populates_template: { en: 'Auto-populates domain fields into official .docx template', hi: 'आधिकारिक .docx टेम्पलेट में डोमेन फ़ील्ड स्वतः भरता है' },
        view_file: { en: 'View File', hi: 'फ़ाइल देखें' },
        locked: { en: 'Locked', hi: 'लॉक किया गया' },
        start: { en: 'Start', hi: 'शुरू करें' },
        continue_action: { en: 'Continue: {action}', hi: 'जारी रखें: {action}' },
        open_workspace: { en: 'Open Workspace', hi: 'कार्यक्षेत्र खोलें' },
        status_title: { en: 'Compliance & Clearances Status', hi: 'अनुपालन एवं क्लियरेंस स्थिति' },
        all_mandatory_met: { en: 'All Mandatory Met', hi: 'सभी अनिवार्य पूर्ण' },
        mandatory_pending: { en: 'Mandatory Requirements Pending', hi: 'अनिवार्य आवश्यकताएँ लंबित' },
        mandatory_progress: { en: '{satisfied} of {mandatory} mandatory items satisfied ({total_satisfied} of {total} total rules completed)', hi: '{satisfied}/{mandatory} अनिवार्य आइटम पूर्ण ({total_satisfied}/{total} कुल नियम पूर्ण)' },
        generated_forms: { en: '{count} Generated Forms', hi: '{count} जनरेटेड फ़ॉर्म' },
        operational_items: { en: '{count} Operational Items', hi: '{count} परिचालन आइटम' },
        overall_completion: { en: 'Overall Compliance Completion', hi: 'समग्र अनुपालन पूर्णता' },
        stage_context: { en: 'Workflow Stage Context', hi: 'वर्कफ़्लो चरण संदर्भ' },
        stage_completed: { en: 'Completed', hi: 'पूर्ण' },
        stage_current: { en: 'Current', hi: 'वर्तमान' },
        loading: { en: 'Loading dynamic checklist & resolving compliance rules…', hi: 'डायनामिक चेकलिस्ट लोड हो रही है और अनुपालन नियम हल हो रहे हैं…' },
        load_error_title: { en: 'Error loading checklist', hi: 'चेकलिस्ट लोड करने में त्रुटि' },
        load_error_unknown: { en: 'Unknown error occurred while resolving checklist context', hi: 'चेकलिस्ट संदर्भ हल करते समय अज्ञात त्रुटि हुई' },
        no_rules: { en: 'No checklist rules configured for module: {module}', hi: 'मॉड्यूल के लिए कोई चेकलिस्ट नियम कॉन्फ़िगर नहीं किए गए: {module}' },
        tab_generated: { en: 'Docx Generated Forms ({count})', hi: 'Docx जनरेटेड फ़ॉर्म ({count})' },
        tab_operational: { en: 'Operational Clearances & Uploads ({count})', hi: 'परिचालन क्लियरेंस एवं अपलोड ({count})' },
      },
      // Shared milestone panel UI (src/shared/components/coalrr/ManualMilestonePanel.tsx)
      milestones_ui: {
        add_btn: { en: 'Add Milestone', hi: 'माइलस्टोन जोड़ें' },
        empty: { en: 'No milestones recorded yet.', hi: 'अभी तक कोई माइलस्टोन दर्ज नहीं किया गया।' },
        edit_aria: { en: 'Edit milestone', hi: 'माइलस्टोन संपादित करें' },
        delete_aria: { en: 'Delete milestone', hi: 'माइलस्टोन हटाएँ' },
        authority: { en: 'Authority', hi: 'प्राधिकरण' },
        ref_no: { en: 'Ref No', hi: 'संदर्भ सं.' },
        view_attachment: { en: 'View Attachment', hi: 'अनुलग्नक देखें' },
        add_title: { en: 'Add Land Milestone', hi: 'भूमि माइलस्टोन जोड़ें' },
        add_desc: { en: 'Record a milestone event for this proposal.', hi: 'इस प्रस्ताव के लिए एक माइलस्टोन घटना दर्ज करें।' },
        edit_title: { en: 'Edit Land Milestone', hi: 'भूमि माइलस्टोन संपादित करें' },
        edit_desc: { en: 'Update details for this milestone.', hi: 'इस माइलस्टोन के विवरण अपडेट करें।' },
        type_label: { en: 'Milestone Type', hi: 'माइलस्टोन प्रकार' },
        prereq_note: { en: 'Some options are hidden until prerequisites are met.', hi: 'पूर्वापेक्षाएँ पूरी होने तक कुछ विकल्प छिपे रहते हैं।' },
        custom_label: { en: 'Custom Milestone Name', hi: 'कस्टम माइलस्टोन नाम' },
        custom_ph: { en: 'e.g. Forest Clearance Stage 1', hi: 'जैसे वन क्लियरेंस चरण 1' },
        authority_label: { en: 'Authority Name', hi: 'प्राधिकरण का नाम' },
        authority_ph: { en: 'e.g. District Magistrate & Collector', hi: 'जैसे जिला अधिकारी एवं कलेक्टर' },
        ref_label: { en: 'Reference / Letter No.', hi: 'संदर्भ / पत्र सं.' },
        ref_ph: { en: 'e.g. REG/2026/0481', hi: 'जैसे REG/2026/0481' },
        outcome_label: { en: 'Status / Outcome', hi: 'स्थिति / परिणाम' },
        doc_label: { en: 'Supporting Document (Optional)', hi: 'सहायक दस्तावेज़ (वैकल्पिक)' },
        remarks_label: { en: 'Remarks / Summary', hi: 'टिप्पणी / सारांश' },
        remarks_ph: { en: 'Enter details or comments regarding this milestone…', hi: 'इस माइलस्टोन के बारे में विवरण या टिप्पणी दर्ज करें…' },
        saving: { en: 'Saving…', hi: 'सहेजा जा रहा है…' },
        save_btn: { en: 'Save Milestone', hi: 'माइलस्टोन सहेजें' },
        delete_title: { en: 'Delete Milestone', hi: 'माइलस्टोन हटाएँ' },
        delete_desc: { en: 'Are you sure you want to delete this milestone? This action cannot be undone.', hi: 'क्या आप वाकई इस माइलस्टोन को हटाना चाहते हैं? यह कार्रवाई पूर्ववत नहीं की जा सकती।' },
        deleting: { en: 'Deleting…', hi: 'हटाया जा रहा है…' },
      },
      config: {
        CATEGORY_AUTHENTICATION: { en: 'Authentication', hi: 'प्रमाणीकरण' },
        CATEGORY_NOTIFICATIONS: { en: 'Notifications', hi: 'सूचनाएं' },
        CATEGORY_SYSTEM: { en: 'System Settings', hi: 'सिस्टम सेटिंग्स' },
        TYPE_NUMBER: { en: 'Number', hi: 'संख्या' },
        TYPE_STRING: { en: 'Text', hi: 'पाठ' },
        TYPE_BOOLEAN: { en: 'Toggle (Yes/No)', hi: 'टॉगल (हां/नहीं)' },
      },
      // Common keys used by citizen portal components via t('common.xxx')
      close: { en: 'Close', hi: 'बंद करें' },
      cleared: { en: 'Cleared', hi: 'स्वीकृत' },
      in_progress: { en: 'In Progress', hi: 'प्रगति पर' },
      pdf: { en: 'PDF', hi: 'पीडीएफ' },
      recent: { en: 'Recent', hi: 'हाल ही में' },
      submitted: { en: 'Submitted', hi: 'प्रस्तुत' },
    },
    // M3 Form-I claims: intake / adjudication / rejection errors and reason labels.
    // Stored as module 'claims' + dotted key, matching the strings emitted by
    // SubmitClaimUseCase, ApproveClaimUseCase, RejectClaimUseCase and
    // AdjudicateUnverifiedClaimUseCase (see src/core/config/claims.config.ts).
    claims: {
      no_register_match_choose_track: {
        en: 'No share-register slice matches this claimant on this plot. Correct the plot/khatian details, or file the claim as an unverified claimant with title proof for officer adjudication.',
        hi: 'इस भूखंड पर इस दावेदार से मेल खाता कोई अंश-रजिस्टर रिकॉर्ड नहीं है। भूखंड/खतियान विवरण सुधारें, या अधिकारी अधिनिर्णय हेतु स्वत्व-प्रमाण के साथ अप्रमाणित दावेदार के रूप में दावा दाखिल करें।',
      },
      title_proof_required_for_unregistered_claim: {
        en: 'An unverified claim requires a title deed, a first-class magistrate affidavit and the signed false-claim declaration.',
        hi: 'अप्रमाणित दावे के लिए स्वत्व-विलेख, प्रथम श्रेणी मजिस्ट्रेट शपथ-पत्र तथा हस्ताक्षरित मिथ्या-दावा घोषणा आवश्यक है।',
      },
      unverified_claim_quota_exceeded: {
        en: 'A maximum of 3 open unverified claims is allowed per PAN per proposal. Rejected claims do not count towards this limit.',
        hi: 'प्रति पैन प्रति प्रस्ताव अधिकतम 3 खुले अप्रमाणित दावे ही अनुमत हैं। अस्वीकृत दावे इस सीमा में नहीं गिने जाते।',
      },
      active_claim_exists_for_plot: {
        en: 'An active Form-I claim already exists for this citizen on this plot. A fresh claim may only be filed after the earlier claim is Rejected, Withdrawn or CANCELLED.',
        hi: 'इस नागरिक का इस भूखंड पर एक सक्रिय फॉर्म-I दावा पहले से मौजूद है। नया दावा केवल तब दाखिल किया जा सकता है जब पूर्व दावा अस्वीकृत, वापस या रद्द हो चुका हो।',
      },
      invalid_supersedes_claim: {
        en: 'The superseded claim does not belong to this citizen and plot, or is still active. Only a Rejected, Withdrawn or CANCELLED claim can be superseded.',
        hi: 'प्रतिस्थापित दावा इस नागरिक और भूखंड का नहीं है, या अभी सक्रिय है। केवल अस्वीकृत, वापस या रद्द दावे का ही प्रतिस्थापन हो सकता है।',
      },
      adjudication_required: {
        en: 'This claim is UNVERIFIED (claimant not found in the share register). An authorised officer must adjudicate and link a register slice before title clearance.',
        hi: 'यह दावा अप्रमाणित है (दावेदार अंश-रजिस्टर में नहीं मिला)। स्वत्व निर्मुक्ति से पहले अधिकृत अधिकारी द्वारा अधिनिर्णय एवं अंश-रजिस्टर रिकॉर्ड लिंक करना आवश्यक है।',
      },
      adjudication_not_required: {
        en: 'This claim is not UNVERIFIED; it has already been adjudicated or was filed against the share register.',
        hi: 'यह दावा अप्रमाणित नहीं है; इसका अधिनिर्णय हो चुका है या यह अंश-रजिस्टर के विरुद्ध दाखिल किया गया था।',
      },
      adjudication_engine_unavailable: { en: "Title clearance verification rules are not configured; adjudication cannot be finalized.", hi: "स्वत्व निर्मुक्ति सत्यापन नियम विन्यासित नहीं हैं; अधिनिर्णय अंतिम रूप से दर्ज नहीं किया जा सकता।" },
      share_register_amendment_required: {
        en: 'No share-register slice is available for this claim. Process a surveyor/register amendment and re-link the claim; a citizen declaration never fabricates a register row.',
        hi: 'इस दावे के लिए कोई अंश-रजिस्टर रिकॉर्ड उपलब्ध नहीं है। सर्वेयर/रजिस्टर संशोधन की प्रक्रिया पूरी करें और दावे को पुनः लिंक करें; नागरिक घोषणा से रजिस्टर रिकॉर्ड नहीं बनाया जाता।',
      },
      share_register_slice_not_found: {
        en: 'The selected share-register slice does not exist.',
        hi: 'चयनित अंश-रजिस्टर रिकॉर्ड मौजूद नहीं है।',
      },
      share_register_slice_not_available: {
        en: 'The selected share-register slice is not UNCLAIMED.',
        hi: 'चयनित अंश-रजिस्टर रिकॉर्ड अनदावाकृत (UNCLAIMED) नहीं है।',
      },
      share_register_slice_plot_mismatch: {
        en: 'The selected register slice belongs to a different plot schedule than the claim.',
        hi: 'चयनित रजिस्टर रिकॉर्ड दावे के किसी अन्य भूखंड अनुसूची का है।',
      },
      share_register_slice_owner_mismatch: {
        en: 'The selected register slice is recorded against a different PAN than the claimant.',
        hi: 'चयनित रजिस्टर रिकॉर्ड दावेदार के अतिरिक्त किसी अन्य पैन पर दर्ज है।',
      },
      share_register_lookup_unavailable: {
        en: 'Claim repository cannot resolve share-register slices.',
        hi: 'दावा रिपॉज़िटरी अंश-रजिस्टर रिकॉर्ड नहीं खोज सकती।',
      },
      adjudication_area_exceeds_slice: {
        en: 'The declared share exceeds the register slice acreage.',
        hi: 'घोषित अंश रजिस्टर रिकॉर्ड के रकबे से अधिक है।',
      },
      invalid_rejection_reason: {
        en: 'Unknown rejection reason code.',
        hi: 'अज्ञात अस्वीकृति कारण कोड।',
      },
      rejection_remarks_required: {
        en: 'Rejection remarks are mandatory.',
        hi: 'अस्वीकृति के लिए टिप्पणी अनिवार्य है।',
      },
      claim_already_finalised: {
        en: 'This claim is already Rejected, Withdrawn or CANCELLED.',
        hi: 'यह दावा पहले ही अस्वीकृत, वापस या रद्द हो चुका है।',
      },
      rejection_blocked_after_payment_eligibility: {
        en: 'A claim that has reached payment eligibility, or has a compensation payroll line, cannot be rejected. Reverse the payroll or award instead.',
        hi: 'भुगतान-पात्रता प्राप्त दावे, या जिसकी मुआवज़ा पेरोल लाइन बन चुकी हो, को अस्वीकृत नहीं किया जा सकता। इसके बजाय पेरोल या अधिनिर्णय को प्रतिवर्तित करें।',
      },
      rejection_reason_title_defect: {
        en: 'Title defect — ownership not established',
        hi: 'स्वत्व दोष — स्वामित्व सिद्ध नहीं',
      },
      rejection_reason_not_register_holder: {
        en: 'Claimant is not the recorded register holder',
        hi: 'दावेदार रजिस्टर में दर्ज धारक नहीं है',
      },
      rejection_reason_duplicate_claim: {
        en: 'Duplicate claim for the same share',
        hi: 'उसी अंश के लिए दोहरा दावा',
      },
      rejection_reason_slice_already_claimed: {
        en: 'Register slice already claimed by another claimant',
        hi: 'रजिस्टर रिकॉर्ड पर किसी अन्य दावेदार का दावा पहले से है',
      },
      rejection_reason_insufficient_title_proof: {
        en: 'Insufficient title proof for an unregistered claimant',
        hi: 'अपंजीकृत दावेदार के लिए अपर्याप्त स्वत्व-प्रमाण',
      },
    },
    project_master: {
      lock_error: { en: 'Failed to lock baseline', hi: 'बेसलाइन लॉक करने में विफल' },
      lock_success: { en: 'Baseline LOCKED for "{name}".', hi: 'बेसलाइन "{name}" के लिए लॉक हो गई।' },
      lock_baseline_title: { en: 'Lock Baseline', hi: 'बेसलाइन लॉक करें' },
      lock_baseline_desc: { en: "This action is irreversible. Once locked, the project baseline (land limit, budget ceiling, employment quota) becomes immutable and subsequent stages link to it.", hi: "यह कार्यवाही अपरिवर्तनीय है। एक बार लॉक होने के बाद परियोजना आधार रेखा (भूमि सीमा, बजट सीमा, रोज़गार कोटा) अपरिवर्तनीय हो जाती है और आगामी चरण इससे जुड़ जाते हैं।" },
      irreversible_op: { en: 'Irreversible operation', hi: 'अपरिवर्तनीय संक्रिया' },
      lock_confirm_prompt: { en: 'You are about to lock the baseline for ', hi: 'आप बेसलाइन लॉक करने वाले हैं ' },
      lock_type_confirm: { en: 'Type the project name exactly as shown below to confirm.', hi: 'पुष्टि करने के लिए नीचे दिखाए गए अनुसार परियोजना का नाम टाइप करें।' },
      type_name_to_confirm: { en: "Type the project name to confirm", hi: "पुष्टि करने के लिए परियोजना का नाम लिखें" },
      name_matches: { en: 'Name matches — ready to lock.', hi: 'नाम मेल खाता है — लॉक करने के लिए तैयार।' },
      expected: { en: "Expected:", hi: "अपेक्षित:" },
      lock_baseline_btn: { en: 'Lock Baseline', hi: 'बेसलाइन लॉक करें' },
      area_compliance: { en: "Area Compliance", hi: "क्षेत्रीय अनुपालन" },
      save_error: { en: 'Failed to save project', hi: 'परियोजना सहेजने में विफल' },
      update_success: { en: 'Project updated.', hi: 'परियोजना अपडेट हो गई।' },
      create_success: { en: 'Project "{name}" created as draft.', hi: 'परियोजना "{name}" ड्राफ्ट के रूप में बनाई गई।' },
      edit_baseline: { en: "Edit Project Baseline", hi: "परियोजना आधार रेखा संपादित करें" },
      edit_baseline_desc: { en: "Update draft baseline details. Once locked, these fields become immutable.", hi: "प्रारूप आधार रेखा विवरण अद्यतन करें। एक बार लॉक होने के बाद ये विवरण अपरिवर्तनीय हो जाते हैं।" },
      new_project_desc: { en: "Create a new draft project baseline. The baseline can be edited until it is locked.", hi: "नया प्रारूप परियोजना आधार विवरण बनाएं। लॉक किए जाने तक इसे संपादित किया जा सकता है।" },
      fields: {
        name: { en: "Project name", hi: "परियोजना का नाम" },
        name_ph: { en: "e.g. Bhubaneswari OCP Phase-III", hi: "उदा. भुवनेश्वरी OCP चरण-III" },
        state: { en: "State", hi: "राज्य" },
        state_ph: { en: "Select State...", hi: "राज्य चुनें..." },
        area: { en: "Area", hi: "क्षेत्र" },
        area_ph: { en: "Select Area...", hi: "क्षेत्र चुनें..." },
        mine: { en: "Mine / Colliery", hi: "खदान / कोलियरी" },
        mine_ph: { en: "Select Mine...", hi: "खदान चुनें..." },
        mouzas: { en: "Mapped Mouzas", hi: "मानचित्रित मौज़ा" },
        mouzas_ph: { en: "Select Mouzas...", hi: "मौज़ा चुनें..." },
        land_limit: { en: "Land limit (acres)", hi: "भूमि सीमा (एकड़)" },
        employment_quota: { en: "Employment quota", hi: "रोज़गार कोटा" },
        budget_ceiling: { en: "Total budget ceiling (₹)", hi: "कुल बजट सीमा (₹)" },
        pr_doc: { en: "Approved PR Document", hi: "स्वीकृत PR दस्तावेज़" },
        pr_doc_upload: { en: "Upload document", hi: "दस्तावेज़ अपलोड करें" },
      },
      form: {
        projectName: { en: "Project Name *", hi: "परियोजना का नाम *" },
        projectNamePlaceholder: { en: "e.g. Bhubaneswari OCP Phase-III", hi: "उदा. भुवनेश्वरी OCP चरण-III" },
        state: { en: "State", hi: "राज्य" },
        statePlaceholder: { en: "Select State...", hi: "राज्य चुनें..." },
        area: { en: "Area", hi: "क्षेत्र" },
        areaPlaceholder: { en: 'Select Area...', hi: 'क्षेत्र चुनें...' },
        mine: { en: "Mine / Colliery", hi: "खदान / कोलियरी" },
        minePlaceholder: { en: 'Select Mine...', hi: 'खदान चुनें...' },
        landLimitAcres: { en: "Land limit (acres)", hi: "भूमि सीमा (एकड़)" },
        landLimitPlaceholder: { en: "450.0000", hi: "450.0000" },
        employmentQuota: { en: "Employment quota", hi: "रोज़गार कोटा" },
        employmentQuotaPlaceholder: { en: "0", hi: "0" },
        landBudget: { en: "Land Budget (INR)", hi: "भूमि बजट (INR)" },
        landBudgetPlaceholder: { en: "0", hi: "0" },
        rrBudget: { en: "R&R Budget (INR)", hi: "R&R बजट (INR)" },
        rrBudgetPlaceholder: { en: "0", hi: "0" },
        approvalDate: { en: 'Approval Date *', hi: 'अनुमोदन तिथि *' },
        approvalDatePlaceholder: { en: 'Select approval date', hi: 'अनुमोदन तिथि चुनें' },
        boardRef: { en: 'Board Ref / File No *', hi: 'बोर्ड संदर्भ / फ़ाइल संख्या *' },
        boardRefPlaceholder: { en: 'e.g. CIL/BOARD/2026/01', hi: 'उदा. सीआईएल/बोर्ड/2026/01' },
        initialBaselineDoc: { en: "Initial Baseline Approval Document (Form-I / Board Resolution) *", hi: "प्रारंभिक आधार रेखा स्वीकृति दस्तावेज़ (Form-I / बोर्ड प्रस्ताव) *" },
        proposedArea: { en: 'Proposed Additional Area (Acres)', hi: 'प्रस्तावित अतिरिक्त क्षेत्रफल (एकड़)' },
        proposedAreaPlaceholder: { en: 'e.g. 50', hi: 'उदा. 50' },
        proposedJobs: { en: 'Proposed Additional Jobs', hi: 'प्रस्तावित अतिरिक्त नौकरियां' },
        proposedJobsPlaceholder: { en: 'e.g. 10', hi: 'उदा. 10' },
        boardApprovalDate: { en: 'Board Approval Date *', hi: 'बोर्ड अनुमोदन तिथि *' },
        dgmsStatus: { en: 'DGMS Clearance Status', hi: 'डीजीएमएस मंजूरी स्थिति' },
        envStatus: { en: 'Environment Clearance Status', hi: 'पर्यावरण मंजूरी स्थिति' },
        forestStatus: { en: 'Forest Clearance Status', hi: 'वन मंजूरी स्थिति' },
        selectStatus: { en: 'Select status...', hi: 'स्थिति चुनें...' },
        formXXIIDoc: { en: 'Form-XXII Approved Document *', hi: 'फॉर्म-XXII अनुमोदित दस्तावेज़ *' },
      },
      form_xxii_error: { en: 'Failed to load Form-XXII approvals', hi: 'फॉर्म-XXII अनुमोदन लोड करने में विफल' },
      form_xxii_title: { en: 'Board Deviation Approvals (Form-XXII)', hi: 'बोर्ड विचलन अनुमोदन (फॉर्म-XXII)' },
      form_xxii_desc: { en: 'Proposals that exceeded project limits and received formal Board approval', hi: 'वे प्रस्ताव जो परियोजना सीमाओं से आगे बढ़ गए और उन्हें औपचारिक बोर्ड अनुमोदन प्राप्त हुआ' },
      simulate_form_xxii: { en: "Simulate Form-XXII", hi: "Form-XXII का पूर्वावलोकन परीक्षण" },
      title: { en: 'Project Master', hi: 'परियोजना मास्टर' },
      no_projects_desc: { en: 'No projects yet — create one to get started.', hi: 'अभी कोई परियोजना नहीं है — शुरू करने के लिए एक बनाएं।' },
      new_project: { en: 'New Project', hi: 'नई परियोजना' },
      baseline_locked: { en: 'Baseline Locked', hi: 'बेसलाइन लॉक' },
      draft_status: { en: 'Draft — not locked', hi: 'ड्राफ्ट — लॉक नहीं' },
      colliery_code: { en: 'Colliery code', hi: 'कोलियरी कोड' },
      switch_project: { en: 'Switch project:', hi: 'परियोजना बदलें:' },
      baseline_not_locked_title: { en: 'Baseline not locked', hi: 'बेसलाइन लॉक नहीं' },
      baseline_not_locked_desc: { en: "This project is still in draft. Subsequent stages (Form-I claims, compensation payrolls, Form-D ledger) cannot link to an unlocked baseline. Lock it to enable acquisition processing flows.", hi: "यह परियोजना अभी प्रारूप अवस्था में है। आगामी चरण (Form-I दावे, मुआवज़ा भुगतान सूची, Form-D बही) अस्थायी आधार रेखा से जुड़ नहीं सकते। अर्जन प्रक्रिया शुरू करने के लिए इसे लॉक करें।" },
      stats: {
        land_limit: { en: 'Land Limit', hi: 'भूमि सीमा' },
        budget_ceiling: { en: 'Budget Ceiling', hi: 'बजट छत' },
        utilized_pct: { en: 'utilized {pct}%', hi: '{pct}% उपयोगित' },
        statutory_jobs: { en: 'statutory jobs', hi: 'वैधानिक रोजगार' },
        employment_quota: { en: 'Employment Quota', hi: 'रोजगार कोटा' },
        plots_registered: { en: 'Plots Registered', hi: 'पंजीकृत भूखंड' },
      },
      map: {
        title: { en: 'Project Boundary & Plots', hi: 'परियोजना सीमा एवं भूखंड' },
        desc: { en: 'PostGIS-style geometry viewer with statutory land-type color coding', hi: 'वैधानिक भूमि-प्रकार रंग कोडिंग के साथ पोस्टजीआईएस शैली ज्यामिति दर्शक' },
      },
      clearances: {
        title: { en: "Statutory Clearances", hi: "वैधानिक स्वीकृतियां" },
        desc: { en: "DGMS, Environment, Forest Dept.", hi: "DGMS, पर्यावरण एवं वन विभाग" },
      },
      plot_schedule: {
        title: { en: "Plot Schedule", hi: "भूखंड अनुसूची" },
        desc: { en: "Master Land Registry showing plot-wise area exhausted against employment entitlement", hi: "मुख्य भूमि पंजी जिसमें रोज़गार पात्रता के विरुद्ध प्रयुक्त भूखंड क्षेत्र दर्शाया गया है" },
        cols: {
          plot: { en: "Plot", hi: "भूखंड" },
          mouza: { en: "Mouza", hi: "मौज़ा" },
          type: { en: "Type", hi: "प्रकार" },
          area: { en: "Area (ac)", hi: "क्षेत्रफल (एकड़)" },
          exhausted: { en: "Exhausted (jobs)", hi: "प्रयुक्त क्षेत्र (रोज़गार)" },
          job_quota: { en: "Job Quota", hi: "रोज़गार कोटा" },
        }
      },
      budget_compliance: {
        title: { en: 'Budget Compliance', hi: 'बजट अनुपालन' },
        desc: { en: 'WithinProjectBaseline guard — payslips cannot exceed ceiling', hi: 'WithinProjectBaseline गार्ड — पर्ची छत से अधिक नहीं हो सकतीं' },
        disbursed: { en: 'Disbursed vs. ceiling', hi: 'वितरित बनाम छत' },
        within_baseline: { en: 'Within baseline — {pct}% utilized, headroom for {count} active payroll(s).', hi: 'बेसलाइन के भीतर — {pct}% उपयोगित, {count} सक्रिय पेरोल(ों) के लिए स्थान है।' },
        breach_warning: { en: 'Approaching ceiling — baseline breach will route payrolls to Board Escalation.', hi: 'छत के करीब — बेसलाइन उल्लंघन पेरोलों को बोर्ड एस्केलेशन पर भेजेगा।' },
      },
      employment_compliance: {
        title: { en: 'Employment Compliance', hi: 'रोजगार अनुपालन' },
        desc: { en: 'WithinProjectBaseline guard — appointments cannot exceed quota', hi: 'परियोजना बेसलाइन सीमा — नियुक्तियां कोटे से अधिक नहीं हो सकतीं' },
        appointed: { en: 'Appointed vs. quota', hi: 'नियुक्त बनाम कोटा' },
        within_baseline: { en: 'Within baseline — {pct}% utilized, headroom for {count} appointment(s).', hi: 'बेसलाइन के भीतर — {pct}% उपयोग, {count} नियुक्ति(यों) के लिए गुंजाइश।' },
        breach_warning: { en: 'Approaching quota — baseline breach will route appointments to Board Escalation.', hi: 'कोटे के करीब — बेसलाइन उल्लंघन नियुक्तियों को बोर्ड एस्केलेशन पर भेजेगा।' },
        pipeline: { en: 'Active Applications in Pipeline', hi: 'पाइपलाइन में सक्रिय आवेदन' },
        in_progress: { en: 'in progress', hi: 'प्रगति पर' },
      },
      aprv_type: {
        initial_pr: { en: "Initial PR Baseline", hi: "प्रारंभिक PR आधार रेखा" },
        form_xxii_deviation: { en: "Form-XXII Deviation", hi: "Form-XXII विचलन" },
      },
      aprv_level: {
        cmd: { en: "CMD Approval", hi: "CMD अनुमोदन" },
        board_of_directors: { en: "Board of Directors", hi: "निदेशक मंडल" },
      }
    },
    land_acquisition: {
      // ── Proposal details page: header, KPI strip, stage stepper, focus banner ──
      detail: {
        breadcrumb: { en: 'Proposal breadcrumb', hi: 'प्रस्ताव ब्रेडक्रंब' },
        crumb_acquisition: { en: 'Land Acquisition', hi: 'भूमि अधिग्रहण' },
        file_trigger: { en: 'Proposal Document Files & Tags', hi: 'प्रस्ताव दस्तावेज़ फ़ाइलें एवं टैग' },
        download_dossier: { en: 'Download Dossier Docket', hi: 'दस्तावेज़ डॉकेट डाउनलोड करें' },
        dossier_download_started: { en: 'Dossier docket download started', hi: 'दस्तावेज़ डॉकेट डाउनलोड प्रारंभ' },
        dossier_download_fail: { en: 'Failed to download dossier docket', hi: 'दस्तावेज़ डॉकेट डाउनलोड विफल' },
        uploaded_at: { en: 'Uploaded {date}', hi: 'अपलोड: {date}' },
        download_pdf: { en: 'Download Signed PDF', hi: 'हस्ताक्षरित PDF डाउनलोड करें' },
        board_deviation_title: { en: 'Board Deviation Approved (Form-XXII Legal Clearances)', hi: 'बोर्ड विचलन स्वीकृत (फ़ॉर्म-XXII वैधानिक मंज़ूरियाँ)' },
        board_deviation_desc: { en: 'Revised Land Limit, Budget Ceiling, & Employment Quota', hi: 'संशोधित भूमि सीमा, बजट सीमा एवं रोज़गार कोटा' },
        revised_land_limit: { en: 'Revised Land Limit', hi: 'संशोधित भूमि सीमा' },
        revised_budget_ceiling: { en: 'Revised Budget Ceiling', hi: 'संशोधित बजट सीमा' },
        revised_employment_quota: { en: 'Revised Employment Quota', hi: 'संशोधित रोज़गार कोटा' },
        approved: { en: 'Approved', hi: 'स्वीकृत' },
        persons: { en: '{count} persons', hi: '{count} व्यक्ति' },
        limit_breached_title: { en: 'Project Baseline Limits Breached', hi: 'परियोजना बेसलाइन सीमाएँ पार' },
        limit_breached_desc: { en: 'This proposal exceeds pre-authorized Project Limits (Land Area, Budget, or Employment Quota). A Form-XXII (Deviation Justification) legal document must be generated and escalated for Board approval before standard acquisition can resume.', hi: 'यह प्रस्ताव पूर्व-अधिकृत परियोजना सीमाओं (भूमि क्षेत्र, बजट अथवा रोज़गार कोटा) से अधिक है। मानक अधिग्रहण पुनः आरंभ होने से पहले फ़ॉर्म-XXII (विचलन औचित्य) वैधानिक दस्तावेज़ तैयार कर बोर्ड अनुमोदन हेतु भेजा जाना आवश्यक है।' },
        generate_xxii: { en: 'Generate Form-XXII', hi: 'फ़ॉर्म-XXII तैयार करें' },
        view_xxii: { en: 'View / Update Form-XXII Workspace', hi: 'फ़ॉर्म-XXII कार्यक्षेत्र देखें / अपडेट करें' },
      },
      kpi: {
        gross_ror: { en: 'Gross RoR Area', hi: 'सकल आरओआर क्षेत्रफल' },
        net_acquisition: { en: 'Net Acquisition (Annexure C)', hi: 'शुद्ध अधिग्रहण (अनुलग्नक सी)' },
        plot_count: { en: 'Scheduled Plots', hi: 'निर्धारित भूखंड' },
        estimated_cost: { en: 'Estimated Cost', hi: 'अनुमानित लागत' },
        employment_quota: { en: 'Employment Quota', hi: 'रोज़गार कोटा' },
        acres: { en: 'Acres', hi: 'एकड़' },
        invariant_ok: { en: 'B + C = Gross RoR verified', hi: 'बी + सी = सकल आरओआर सत्यापित' },
        invariant_err: { en: 'Δ {delta} Ac discrepancy', hi: 'Δ {delta} एकड़ विसंगति' },
        quota_sub: { en: 'Project baseline quota', hi: 'परियोजना बेसलाइन कोटा' },
        plots_sub: { en: 'A {a} · B {b} · C {c}', hi: 'A {a} · B {b} · C {c}' },
        cost_pending: { en: 'Awaiting calculation sheet', hi: 'गणना शीट प्रतीक्षित' },
      },
      stepper: {
        title: { en: 'Stage Progress', hi: 'चरण प्रगति' },
        status_done: { en: 'Completed', hi: 'पूर्ण' },
        status_current: { en: 'Current stage', hi: 'वर्तमान चरण' },
        status_pending: { en: 'Upcoming', hi: 'आगामी' },
        stage_of: { en: 'Stage {current} of {total}', hi: 'चरण {current} / {total}' },
      },
      focus: {
        title: { en: 'Up next — work needed in this stage', hi: 'अगला कार्य — इस चरण में आवश्यक' },
        open_plots: { en: 'Add plots to schedule', hi: 'अनुसूची में भूखंड जोड़ें' },
        open_cost_sheet: { en: 'Submit calculation sheet', hi: 'गणना शीट जमा करें' },
        open_checklist: { en: 'Complete compliance checklist', hi: 'अनुपालन चेकलिस्ट पूरी करें' },
        open_sign: { en: 'Sign pending documents', hi: 'लंबित दस्तावेज़ों पर हस्ताक्षर करें' },
        open_milestone: { en: 'Record statutory milestone', hi: 'वैधानिक मील का पत्थर दर्ज करें' },
        mine_badge: { en: 'Action required by you', hi: 'आपको कार्रवाई करनी है' },
        waiting_badge: { en: 'Awaiting assignee', hi: 'संबंधित अधिकारी की प्रतीक्षा' },
        all_done_title: { en: 'Stage tasks complete', hi: 'चरण के कार्य पूर्ण' },
        all_done_desc: { en: 'Prerequisites met. Review the pending workflow actions in the sidebar to advance the proposal.', hi: 'पूर्व-आवश्यकताएँ पूरी हुईं। प्रस्ताव आगे बढ़ाने हेतु साइडबार की लंबित वर्कफ़्लो कार्रवाइयाँ देखें।' },
        go_to_actions: { en: 'View pending actions', hi: 'लंबित कार्रवाइयाँ देखें' },
        none_desc: { en: 'No pending tasks recorded for this stage.', hi: 'इस चरण हेतु कोई लंबित कार्य दर्ज नहीं है।' },
        mobile_pending: { en: '{count} pending actions', hi: '{count} लंबित कार्रवाइयाँ' },
        mobile_ready: { en: 'Ready to advance', hi: 'आगे बढ़ने हेतु तैयार' },
      },
      tabs: {
        checklist: { en: 'Compliance Checklist', hi: 'अनुपालन चेकलिस्ट' },
        plots: { en: 'Plots & Annexures', hi: 'भूखंड एवं अनुलग्नक' },
        milestones: { en: 'Statutory Milestones', hi: 'वैधानिक मील के पत्थर' },
        checklist_desc: { en: "Mode-specific compliance items for {mode}. Completeness status is automatically verified in the processing flow.", hi: "{mode} हेतु मोड-विशिष्ट अनुपालन मदें। पूर्णता स्थिति प्रक्रिया प्रवाह द्वारा स्वतः सत्यापित की जाती है।" },
      },
      mode: {
        cba: { en: 'CBA (A&D) Act, 1957', hi: 'सीबीए (एवं डी) अधिनियम, 1957' },
        dp: { en: 'Direct Purchase / Tenancy', hi: 'प्रत्यक्ष क्रय / किरायादारी' },
        rfctlarr: { en: 'RFCTLARR Act, 2013', hi: 'आरएफसीटीएलएआरआर अधिनियम, 2013' },
        draft: { en: 'Draft Project Expansion', hi: 'प्रारूप परियोजना विस्तार' },
      },
      pending_actions: {
        title: { en: 'My Pending Actions', hi: 'मेरी लंबित कार्रवाइयाँ' },
        description: { en: 'State transition actions for your active role', hi: 'आपकी सक्रिय भूमिका हेतु स्थिति संक्रमण कार्रवाइयाँ' },
        all_done_title: { en: 'All Stage Tasks Completed (100%)', hi: 'सभी चरण कार्य पूर्ण (100%)' },
        all_done_desc: { en: 'Prerequisites met. Select a transition action below to advance or return the proposal.', hi: 'पूर्व-आवश्यकताएँ पूरी हुईं। प्रस्ताव आगे बढ़ाने या वापस भेजने हेतु नीचे से कोई संक्रमण कार्रवाई चुनें।' },
        tasks_complete_sections_blocked_title: {
          en: 'Stage Tasks Completed (100%) — Action Blocked: Mandatory Sections Incomplete',
          hi: 'चरण कार्य पूर्ण (100%) — कार्रवाई अवरुद्ध: अनिवार्य अनुभाग अपूर्ण'
        },
        tasks_complete_sections_blocked_desc: {
          en: 'Desk checklist tasks are signed off, but substantive statutory sections must be finalized before forwarding. Complete the required sections below to enable forward transition:',
          hi: 'डेस्क चेकलिस्ट कार्य हस्ताक्षरित हैं, लेकिन आगे भेजने से पहले महत्वपूर्ण वैधानिक अनुभागों को अंतिम रूप दिया जाना चाहिए। आगे की कार्रवाई सक्षम करने हेतु नीचे दिए गए आवश्यक अनुभाग पूर्ण करें:'
        },
        forward_blocked_by_sections_tooltip: {
          en: 'Cannot forward: Complete mandatory section(s) first: {sections}',
          hi: 'आगे नहीं भेज सकते: पहले अनिवार्य अनुभाग पूर्ण करें: {sections}'
        },
        forward_blocked_by_tasks_tooltip: {
          en: 'Cannot forward: Complete all pending stage tasks first.',
          hi: 'आगे नहीं भेज सकते: पहले सभी लंबित चरण कार्य पूर्ण करें।'
        },
        return_blocked_by_tasks_tooltip: {
          en: 'Cannot return: Complete or clear pending tasks first.',
          hi: 'वापस नहीं भेज सकते: पहले लंबित कार्य पूर्ण या स्पष्ट करें।'
        },
        my_done_title: { en: 'Your Stage Actions Completed', hi: 'आपकी चरण कार्रवाइयाँ पूर्ण' },
        my_done_desc: { en: 'Your signatures & prerequisites are complete. Proposal is awaiting {role}.', hi: 'आपके हस्ताक्षर एवं पूर्व-आवश्यकताएँ पूरी हुईं। प्रस्ताव {role} की प्रतीक्षा में है।' },
        incomplete_title: { en: 'Pending Tasks Incomplete ({count} Remaining)', hi: 'लंबित कार्य अपूर्ण ({count} शेष)' },
        incomplete_desc: { en: 'You must complete all mandatory checklist rules and plot schedule locks before state transition actions become available.', hi: 'स्थिति संक्रमण कार्रवाइयाँ उपलब्ध होने से पहले आपको सभी अनिवार्य चेकलिस्ट नियम एवं भूखंड अनुसूची लॉक पूरे करने होंगे।' },
        transitions_heading: { en: 'Available Workflow Transitions', hi: 'उपलब्ध वर्कफ़्लो संक्रमण' },
        no_transitions: { en: 'No transitions available from this state.', hi: 'इस स्थिति से कोई संक्रमण उपलब्ध नहीं है।' },
        lock_title: { en: 'Complete all stage tasks first', hi: 'पहले सभी चरण कार्य पूरे करें' },
        lock_desc: { en: 'All {count} current-stage tasks and prerequisites must be completed before advancing to the next workflow state.', hi: 'अगली वर्कफ़्लो स्थिति में जाने से पहले वर्तमान चरण के सभी {count} कार्य एवं पूर्व-आवश्यकताएँ पूरी करनी होंगी।' },
        next_signatory: { en: 'the next signatory', hi: 'अगले हस्ताक्षरकर्ता' },
        next_state: { en: 'next state', hi: 'अगली स्थिति' },
        transitioned: { en: 'Transitioned to {state}', hi: '{state} में संक्रमित' },
        transition_blocked: { en: 'Transition blocked', hi: 'संक्रमण अवरुद्ध' },
        default_comment: { en: 'Transitioned via UI', hi: 'UI के माध्यम से संक्रमित' },
      },
      meta_card: {
        title: { en: 'Proposal Metadata & Land Breakdown', hi: 'प्रस्ताव मेटाडेटा एवं भूमि विभाजन' },
        project_master: { en: 'Project Master', hi: 'परियोजना मास्टर' },
        area_office_mine: { en: 'Area Office / Mine', hi: 'क्षेत्रीय कार्यालय / खदान' },
        adjacent_mines: { en: 'Adjacent Mines (Cross-Colliery)', hi: 'सीमावर्ती खदानें (अंतर-कोलियरी)' },
        none_selected: { en: 'None Selected', hi: 'कोई चयनित नहीं' },
        edit: { en: 'Edit', hi: 'संपादित करें' },
        distribution: { en: 'Land Category Distribution', hi: 'भूमि श्रेणी वितरण' },
        categories_count: { en: '({count} Categories)', hi: '({count} श्रेणियाँ)' },
        no_items: { en: 'No plot items yet — the land category distribution appears once plots are added.', hi: 'अभी कोई भूखंड आइटम नहीं — भूखंड जोड़ने पर भूमि श्रेणी वितरण दिखाई देगा।' },
        valuation_title: { en: 'Per-Acre Land Valuation & Compensation Rates', hi: 'प्रति एकड़ भूमि मूल्यांकन एवं मुआवज़ा दरें' },
        ac_total: { en: '{acres} Ac Total', hi: '{acres} एकड़ कुल' },
      },
      rates: {
        tenancy_with_emp: { en: 'Tenancy (with Employment):', hi: 'किरायादारी (रोज़गार सहित):' },
        tenancy_no_emp: { en: 'Tenancy (no Employment):', hi: 'किरायादारी (बिना रोज़गार):' },
        govt: { en: 'Govt Land Transfer Rate:', hi: 'सरकारी भूमि हस्तांतरण दर:' },
        forest: { en: 'Forest Land NPV / CA:', hi: 'वन भूमि NPV / CA:' },
        per_acre: { en: '/ Acre', hi: '/ एकड़' },
        not_set: { en: 'Not set', hi: 'सेट नहीं' },
      },
      milestones: {
        std_title: { en: 'Government Notifications & Statutory Milestones', hi: 'सरकारी अधिसूचनाएँ एवं वैधानिक मील के पत्थर' },
        dp_title: { en: 'Purchase Milestones & Registrations', hi: 'क्रय मील के पत्थर एवं पंजीकरण' },
        std_desc: { en: 'Track Section 4, 7, 9, 11 gazette notifications and statutory legal clearances.', hi: 'धारा 4, 7, 9, 11 गजट अधिसूचनाएँ एवं वैधानिक वैधानिक मंज़ूरियाँ ट्रैक करें।' },
        dp_desc: { en: 'Track Sale Deed Registration, Stamp Duty Clearance, Valuation Approvals, and Land Handover milestones.', hi: 'विक्रय डीड पंजीकरण, स्टाम्प ड्यूटी मंज़ूरी, मूल्यांकन स्वीकृतियाँ एवं भूमि हस्तांतरण मील के पत्थर ट्रैक करें।' },
        added_toast: { en: 'Milestone recorded successfully', hi: 'मील का पत्थर सफलतापूर्वक दर्ज हुआ' },
        updated_toast: { en: 'Milestone updated successfully', hi: 'मील का पत्थर सफलतापूर्वक अपडेट हुआ' },
        deleted_toast: { en: 'Milestone deleted successfully', hi: 'मील का पत्थर सफलतापूर्वक हटाया गया' },
        add_fail: { en: 'Failed to add milestone', hi: 'मील का पत्थर जोड़ने में विफल' },
        update_fail: { en: 'Failed to update milestone', hi: 'मील का पत्थर अपडेट करने में विफल' },
        delete_fail: { en: 'Failed to delete milestone', hi: 'मील का पत्थर हटाने में विफल' },
      },
      plots: {
        section_title: { en: 'Schedule Items (Plots)', hi: 'अनुसूची आइटम (भूखंड)' },
        subtitle_editable: { en: '{count} plot(s) · gross {gross} ac · operative net {net} ac', hi: '{count} भूखंड · सकल {gross} एकड़ · प्रभावी शुद्ध {net} एकड़' },
        subtitle_locked: { en: 'Schedule locked — {count} plot(s) · net {net} ac', hi: 'अनुसूची लॉक — {count} भूखंड · शुद्ध {net} एकड़' },
        subtitle_readonly: { en: 'Schedule in {state} — plots cannot be added or removed', hi: '{state} स्थिति में — भूखंड जोड़े या हटाए नहीं जा सकते' },
        lock_title: { en: 'Plot Schedule Locked', hi: 'भूखंड अनुसूची लॉक' },
        lock_desc: { en: '{count} plot(s) · {net} net acquisition acres. This step is marked complete in the workflow timeline.', hi: '{count} भूखंड · {net} एकड़ शुद्ध अधिग्रहण। यह चरण वर्कफ़्लो टाइमलाइन में पूर्ण चिह्नित है।' },
        filter_all: { en: 'All Plots', hi: 'सभी भूखंड' },
        show_all: { en: 'Show all plots', hi: 'सभी भूखंड दिखाएँ' },
        card_a_head: { en: 'Fresh / Unencumbered', hi: 'नवीन / भारमुक्त' },
        card_b_head: { en: 'Prior Purchases Excluded', hi: 'पूर्व क्रय अपवर्जित' },
        card_c_head: { en: 'Operative Net Schedule', hi: 'प्रभावी शुद्ध अनुसूची' },
        card_a_foot: { en: 'Scheduled Gross Area:', hi: 'निर्धारित सकल क्षेत्रफल:' },
        card_b_foot: { en: 'Excluded Prior Area:', hi: 'अपवर्जित पूर्व क्षेत्रफल:' },
        card_c_foot: { en: 'Net Acquisition Target:', hi: 'शुद्ध अधिग्रहण लक्ष्य:' },
        col_plot: { en: 'Plot & Mouza Specs', hi: 'भूखंड एवं मौज़ा विवरण' },
        col_gross: { en: 'Gross RoR (T)', hi: 'सकल आरओआर (T)' },
        col_prior: { en: 'Prior Purchased (P)', hi: 'पूर्व क्रय (P)' },
        col_net: { en: 'Available Net (T - P)', hi: 'उपलब्ध शुद्ध (T - P)' },
        col_land: { en: 'Land Category & Purpose', hi: 'भूमि श्रेणी एवं उद्देश्य' },
        col_state: { en: 'Classification State', hi: 'वर्गीकरण स्थिति' },
        col_actions: { en: 'Actions', hi: 'कार्रवाइयाँ' },
        sub_total_ror: { en: 'Total RoR', hi: 'कुल आरओआर' },
        sub_excluded: { en: 'Excluded', hi: 'अपवर्जित' },
        sub_annexure_c: { en: 'Annexure C Area', hi: 'अनुलग्नक सी क्षेत्रफल' },
        purpose: { en: 'Purpose', hi: 'उद्देश्य' },
        prev_plot: { en: 'Prev: {no}', hi: 'पूर्व: {no}' },
        state_a: { en: 'ANX A (Clear)', hi: 'ANX A (स्पष्ट)' },
        state_b: { en: 'ANX B (Vested)', hi: 'ANX B (निहित)' },
        state_c: { en: 'ANX C (Partial)', hi: 'ANX C (आंशिक)' },
        state_c_note: { en: '{excluded} ac Excl / {acq} ac Acq', hi: '{excluded} ac अपवर्जित / {acq} ac अधिग्रहण' },
        invariant_label: { en: 'Statutory Area Invariant:', hi: 'वैधानिक क्षेत्रफल अपरिवर्तनीयता:' },
        invariant_ok: { en: 'GOLDEN INVARIANT VERIFIED (0.0000 Δ)', hi: 'गोल्डन इनवेरिएंट सत्यापित (0.0000 Δ)' },
        invariant_err: { en: 'DISCREPANCY DETECTED (Δ {delta} Ac)', hi: 'विसंगति मिली (Δ {delta} एकड़)' },
        tag_p: { en: 'Tag P', hi: 'P टैग करें' },
        tag_title: { en: 'Attest Adjacent Colliery Prior Purchase', hi: 'सीमावर्ती कोलियरी का पूर्व क्रय प्रमाणित करें' },
        edit_title: { en: 'Edit Plot Parameters', hi: 'भूखंड पैरामीटर संपादित करें' },
        remove_title: { en: 'Remove Plot', hi: 'भूखंड हटाएँ' },
        remove_confirm_title: { en: 'Remove Plot {plot}?', hi: 'भूखंड {plot} हटाएँ?' },
        remove_confirm_desc: { en: 'This action removes plot {plot} from proposal schedule {code}.', hi: 'यह कार्रवाई भूखंड {plot} को प्रस्ताव अनुसूची {code} से हटाती है।' },
        remove_confirm_btn: { en: 'Confirm Delete', hi: 'हटाने की पुष्टि करें' },
        locked_tooltip: { en: 'Plot schedule is locked after forward from Drafting.', hi: 'प्रारूप से आगे भेजने के बाद भूखंड अनुसूची लॉक हो जाती है।' },
        empty: { en: 'No plots found in the selected view.', hi: 'चयनित दृश्य में कोई भूखंड नहीं मिला।' },
        no_mapped_mouza: {
          en: 'This project has no mouzas mapped or baseline-approved. Add mouzas to the project master (Form-XXII) before scheduling plots.',
          hi: 'इस परियोजना में कोई मौज़ा मैप या बेसलाइन-स्वीकृत नहीं है। भूखंड निर्धारित करने से पहले परियोजना मास्टर (फ़ॉर्म-XXII) में मौज़ा जोड़ें।',
        },
        tag_desc: { en: 'SOP Phase 3 Verification: Attest previously purchased/exhausted acreage for plot {plot} ({mouza}).', hi: 'एसओपी चरण 3 सत्यापन: भूखंड {plot} ({mouza}) हेतु पूर्व क्रय/समाप्त क्षेत्रफल प्रमाणित करें।' },
        plot_number: { en: 'Plot Number:', hi: 'भूखंड संख्या:' },
        gross_ror_label: { en: 'Gross RoR Area (T):', hi: 'सकल आरओआर क्षेत्रफल (T):' },
        p_label: { en: 'Attested Exhausted / Purchased Area (P) *', hi: 'प्रमाणित समाप्त / क्रय क्षेत्रफल (P) *' },
        max_acres: { en: 'Max: {max} Ac', hi: 'अधिकतम: {max} एकड़' },
        range_error: { en: 'Exhausted acreage must be between 0.0000 and {max} acres.', hi: 'समाप्त क्षेत्रफल 0.0000 और {max} एकड़ के बीच होना चाहिए।' },
        derived_net: { en: 'Derived Net Acquisition:', hi: 'व्युत्पन्न शुद्ध अधिग्रहण:' },
        resulting_class: { en: 'Resulting Classification:', hi: 'परिणामी वर्गीकरण:' },
        note_a: { en: 'Plot is completely clear (P = 0). Full area goes to Annexure A & C.', hi: 'भूखंड पूर्णतः स्पष्ट है (P = 0)। पूरा क्षेत्रफल अनुलग्नक A एवं C में जाता है।' },
        note_b: { en: 'Plot is 100% exhausted (P = T). Entire plot is excluded (Annexure B only).', hi: 'भूखंड 100% समाप्त है (P = T)। संपूर्ण भूखंड अपवर्जित है (केवल अनुलग्नक B)।' },
        note_c: { en: 'Partial purchase: {p} ac excluded (B), {net} ac acquired (C).', hi: 'आंशिक क्रय: {p} एकड़ अपवर्जित (B), {net} एकड़ अधिग्रहण (C)।' },
        source_mine: { en: 'Adjacent Colliery / Holding Mine (Optional)', hi: 'सीमावर्ती कोलियरी / धारक खदान (वैकल्पिक)' },
        source_ph: { en: 'e.g. Nimcha Colliery / Satgram Area', hi: 'जैसे — निमचा कोलियरी / सतग्राम क्षेत्र' },
        remarks: { en: 'Deed Reference / Attestation Remarks', hi: 'डीड संदर्भ / प्रमाणीकरण टिप्पणियाँ' },
        remarks_ph: { en: 'Enter verified deed volume/page, memo number, or surveyor remarks...', hi: 'सत्यापित डीड खंड/पृष्ठ, मेमो संख्या अथवा सर्वेक्षक टिप्पणियाँ दर्ज करें...' },
        cancel: { en: 'Cancel', hi: 'रद्द करें' },
        attest_btn: { en: 'Attest & Reclassify', hi: 'प्रमाणित करें एवं पुनर्वर्गीकृत करें' },
        attest_pending: { en: 'Saving Attestation...', hi: 'प्रमाणीकरण सहेजा जा रहा है...' },
        range_toast: { en: 'Exhausted acreage must be between 0 and {max} acres', hi: 'समाप्त क्षेत्रफल 0 और {max} एकड़ के बीच होना चाहिए' },
        tag_success: { en: 'Prior purchase attested successfully', hi: 'पूर्व क्रय सफलतापूर्वक प्रमाणित हुआ' },
        tag_success_desc: { en: 'Annexure state updated to: ANX {state}. Net area: {net} Ac.', hi: 'अनुलग्नक स्थिति अपडेट: ANX {state}। शुद्ध क्षेत्रफल: {net} एकड़।' },
        tag_fail: { en: 'Attestation Failed', hi: 'प्रमाणीकरण विफल' },
        removed_toast: { en: 'Plot removed from schedule', hi: 'भूखंड अनुसूची से हटाया गया' },
      },
      annexures: {
        statement_a_title: { en: 'Annexure A — Fresh / Unencumbered', hi: 'अनुलग्नक ए — नवीन / भारमुक्त' },
        statement_a_desc: { en: 'Fully clear plots available for 100% acquisition (P = 0)', hi: '100% अधिग्रहण हेतु पूर्णतः स्पष्ट भूखंड (P = 0)' },
        statement_b_title: { en: 'Annexure B — Prior Purchases Excluded', hi: 'अनुलग्नक बी — पूर्व क्रय अपवर्जित' },
        statement_b_desc: { en: 'ECL vested/purchased holdings excluded from acquisition (P > 0)', hi: 'अधिग्रहण से अपवर्जित ईसीएल निहित/क्रय जोत (P > 0)' },
        statement_c_title: { en: 'Annexure C — Operative Net Acquisition Schedule', hi: 'अनुलग्नक सी — प्रभावी शुद्ध अधिग्रहण अनुसूची' },
        statement_c_desc: { en: 'Net acquisition area after excluding prior purchases (T - P)', hi: 'पूर्व क्रय घटाने के बाद शुद्ध अधिग्रहण क्षेत्रफल (T - P)' },
        invariant_valid: { en: 'Invariant Verified: Total B + Total C = Gross RoR Area', hi: 'अपरिवर्तनीयता सत्यापित: कुल बी + कुल सी = सकल आरओआर क्षेत्रफल' },
        invariant_error: { en: 'Invariant Discrepancy Detected: B + C does not match Gross RoR Area', hi: 'विसंगति पाई गई: बी + सी सकल आरओआर क्षेत्रफल से मेल नहीं खाता' },
        tag_prior_purchase: { en: 'Tag Prior Purchase', hi: 'पूर्व क्रय टैग करें' },
        attested_acres: { en: 'Attested Prior Purchased Area (Acres)', hi: 'सत्यापित पूर्व क्रय क्षेत्रफल (एकड़)' },
        tag_dialog_desc: { en: 'Enter exhausted acreage verified from adjacent colliery records (0 < P ≤ T).', hi: 'समीपवर्ती कोलियरी रिकॉर्ड से सत्यापित समाप्त क्षेत्रफल दर्ज करें (0 < P ≤ T)।' },
      }
    },
    Dashboard: {
      errors: {
        failedToLoad: { en: 'Failed to load dashboard', hi: 'डैशबोर्ड लोड करने में विफल' },
      },
      title: { en: 'Dashboard', hi: 'डैशबोर्ड' },
      description: { en: 'System-wide metrics and KPIs', hi: 'सिस्टम-वाइड मेट्रिक्स और केपीआई' },
      kpi: {
        projects: { en: 'Projects', hi: 'परियोजनाएं' },
        projectsSub: { en: 'Active Projects', hi: 'सक्रिय परियोजनाएं' },
        plots: { en: 'Plots', hi: 'भूखंड' },
        claims: { en: 'Claims', hi: 'दावे' },
        payrolls: { en: 'Payrolls', hi: 'पेरोल' },
        ledger: { en: 'Ledger', hi: 'बहीखाता' },
        ledgerSub: { en: 'Total Disbursed', hi: 'कुल वितरित' },
        employment: { en: 'Employment', hi: 'रोजगार' },
      },
      common: {
        acres: { en: 'Acres', hi: 'एकड़' },
      },
    },
    documentUploader: {
          title: { en: 'Upload Documents', hi: 'दस्तावेज़ अपलोड करें' },
          description: { en: "Drag and drop files here, or click to browse.", hi: "फ़ाइलें यहाँ खींचें और छोड़ें, या चुनने के लिए क्लिक करें।" },
          btn_browse: { en: 'Browse Files', hi: 'फ़ाइलें ब्राउज़ करें' },
          btn_done: { en: 'Done', hi: 'समाप्त' },
          btn_upload: { en: "Upload", hi: "अपलोड करें" },
          btn_cancel: { en: "Cancel", hi: "रद्द करें" },
          constraints: { en: "Supported formats: PDF, DOCX, JPG, PNG (up to 10MB)", hi: "समर्थित प्रारूप: PDF, DOCX, JPG, PNG (10MB तक)" },
          uploading: { en: "Uploading...", hi: "अपलोड हो रहा है..." },
          success: { en: 'Upload successful', hi: 'अपलोड सफल' },
          scanning: { en: "Scanning for viruses...", hi: "वायरस की जांच की जा रही है..." },
          clean: { en: "Clean", hi: "सुरक्षित" },
          desc: { en: 'Upload a new file or search from your previously uploaded documents.', hi: 'एक नई फ़ाइल अपलोड करें या पहले से अपलोड की गई फ़ाइलों में से खोजें।' },
          drag_drop: { en: 'Drag & drop files here, or click to select files', hi: 'यहां फ़ाइलें खींचें और छोड़ें, या फ़ाइलें चुनने के लिए क्लिक करें' },
          error_size: { en: 'File size exceeds the allowed limit.', hi: 'फ़ाइल आकार अनुमत सीमा से अधिक है।' }
          },
        document_engine: {
          document: {
            generated: { en: 'Document generated successfully', hi: 'दस्तावेज़ सफलतापूर्वक तैयार हुआ' },
            generation_queued: { en: 'Document generation queued in background...', hi: 'दस्तावेज़ तैयार करना पृष्ठभूमि में कतारबद्ध...' },
            generate_failed: { en: 'Failed to generate document', hi: 'दस्तावेज़ तैयार करने में विफल' },
            signed: { en: 'Document signed successfully!', hi: 'दस्तावेज़ सफलतापूर्वक हस्ताक्षरित!' },
            sign_failed: { en: 'Failed to sign document', hi: 'दस्तावेज़ हस्ताक्षर करने में विफल' },
            docx_downloaded: { en: 'Word document (.docx) download started', hi: 'वर्ड दस्तावेज़ (.docx) डाउनलोड प्रारंभ' },
            pdf_downloaded: { en: 'PDF downloaded successfully', hi: 'PDF सफलतापूर्वक डाउनलोड हुआ' },
            pdf_download_failed: { en: 'Failed to download PDF.', hi: 'PDF डाउनलोड करने में विफल।' },
            regenerate: { en: 'Regenerate Document', hi: 'दस्तावेज़ पुनः तैयार करें' },
            download_docx: { en: 'Download Word (.docx)', hi: 'वर्ड (.docx) डाउनलोड करें' },
            download_pdf: { en: 'Download PDF', hi: 'PDF डाउनलोड करें' },
            generate: { en: 'Generate Document', hi: 'दस्तावेज़ तैयार करें' },
            no_document: { en: 'No Document Generated Yet', hi: 'अभी तक कोई दस्तावेज़ तैयार नहीं' },
            fill_form_first: { en: 'Please fill out the required information in the sidebar and click Generate when ready.', hi: 'कृपया साइडबार में आवश्यक जानकारी भरें और तैयार होने पर जनरेट पर क्लिक करें।' },
            click_generate: { en: 'Click the generate button below to create your document.', hi: 'अपना दस्तावेज़ बनाने के लिए नीचे दिए गए जनरेट बटन पर क्लिक करें।' },
            additional_info: { en: 'Additional Information', hi: 'अतिरिक्त जानकारी' },
            submitted: { en: 'Submitted', hi: 'जमा किया गया' },
            expand_to_modify: { en: 'Click to expand and modify form fields', hi: 'फॉर्म फ़ील्ड संशोधित करने के लिए विस्तार करने हेतु क्लिक करें' },
            required_inputs: { en: 'Required inputs for generating document placeholders', hi: 'दस्तावेज़ प्लेसहोल्डर जनरेट करने के लिए आवश्यक इनपुट' },
            form_saved: { en: 'Form saved successfully. Auto-collapsing section…', hi: 'फॉर्म सफलतापूर्वक सहेजा गया। अनुभाग स्वतः संक्षिप्त हो रहा है...' },
            workflow_signatures: { en: 'Workflow Signatures', hi: 'वर्कफ़्लो हस्ताक्षर' },
            signed_badge: { en: 'Signed', hi: 'हस्ताक्षरित' },
            sequential_approval: { en: 'Sequential approval workflow ({templateCode}). Previous signatures must be completed before next role can sign.', hi: 'अनुक्रमिक अनुमोदन वर्कफ़्लो ({templateCode})। अगली भूमिका हस्ताक्षर करने से पहले पिछले हस्ताक्षर पूरे होने चाहिए।' },
            action_required: { en: 'Action Required', hi: 'कार्रवाई आवश्यक' },
            awaiting_signee: { en: 'Awaiting Signee', hi: 'हस्ताक्षरकर्ता की प्रतीक्षा' },
            step_pending: { en: 'Step {index} Pending', hi: 'चरण {index} लंबित' },
            unlocks_after: { en: '🔒 Unlocks after Step {index} signature completion.', hi: '🔒 चरण {index} हस्ताक्षर पूरा होने के बाद अनलॉक होगा।' },
            authenticated_signee: { en: 'Authenticated Signee:', hi: 'प्रमाणित हस्ताक्षरकर्ता:' },
            sign_as: { en: 'Sign Document as {labelText}', hi: '{labelText} के रूप में दस्तावेज़ पर हस्ताक्षर करें' },
            requires_permission: { en: 'Requires permission {permName} to sign this step.', hi: 'इस चरण पर हस्ताक्षर करने के लिए {permName} अनुमति आवश्यक।' },
            to_sign: { en: 'to sign this step.', hi: 'इस चरण पर हस्ताक्षर करने के लिए।' },
            signed_by: { en: 'Signed By:', hi: 'हस्ताक्षरकर्ता:' },
            timestamp: { en: 'Timestamp:', hi: 'समयांक:' },
            workspace_error: { en: 'Workspace Error', hi: 'कार्यक्षेत्र त्रुटि' },
            editing: { en: 'Editing', hi: 'संपादन' },
            collapse_sidebar: { en: 'Collapse Sidebar', hi: 'साइडबार संक्षिप्त करें' },
            expand_sidebar: { en: 'Expand Sidebar', hi: 'साइडबार विस्तारित करें' },
            close: { en: 'Close', hi: 'बंद करें' },
          },
        },
        roles: {
      LAND_CLERK: { en: 'Land Clerk / Revenue Inspector', hi: 'भूमि लिपिक / राजस्व निरीक्षक' },
      UNIT_SURVEYOR: { en: 'Unit Surveyor', hi: 'इकाई सर्वेक्षक' },
      COLLIERY_MANAGER: { en: 'Colliery / Project Manager', hi: 'कोलियरी / परियोजना प्रबंधक' },
      PROJECT_AGENT: { en: 'Project / Colliery Agent', hi: 'परियोजना / कोलियरी एजेंट' },
      UNIT_DEO: { en: 'Data Entry Operator (DEO)', hi: 'डेटा एंट्री ऑपरेटर (DEO)' },
      AREA_LAND_OFFICER: { en: 'Area Land Dealing Officer (ALDO)', hi: 'क्षेत्रीय भूमि अधिकारी' },
      AREA_LAND_CELL_MEMBER: { en: 'Area Land Cell Committee Member', hi: 'क्षेत्रीय भूमि सेल सदस्य' },
      AREA_FINANCE_MANAGER: { en: 'Area Finance Manager (AFM)', hi: 'क्षेत्रीय वित्त प्रबंधक (AFM)' },
      AREA_GENERAL_MANAGER: { en: 'Area General Manager (AGM)', hi: 'क्षेत्रीय महाप्रबंधक' },
      LAND_OFFICER_LRE: { en: 'Land Officer (L&RE HQ)', hi: 'भूमि अधिकारी (मुख्यालय)' },
      GM_LRE: { en: 'General Manager (Land & Revenue HQ)', hi: 'महाप्रबंधक (भूमि एवं राजस्व)' },
      SUPER_ADMINISTRATOR: { en: 'System Super Administrator', hi: 'सिस्टम सुपर प्रशासक' },
      CITIZEN: { en: 'Citizen / Landowner Nominee', hi: 'नागरिक / भू-स्वामी नामिती' },
    },
    forms: {
      form_iv: {
        title: { en: 'Form-IV: Handing cum Taking Physical Possession Certificate', hi: 'प्रपत्र-IV: भौतिक कब्जा सौंपने एवं लेने का प्रमाण पत्र' },
        description: { en: 'Statutory physical possession certificate executed by Mine Manager and District Collector.', hi: 'खान प्रबंधक एवं जिला समाहर्ता द्वारा निष्पादित वैधानिक भौतिक कब्जा प्रमाण पत्र।' },
      },
      form_v: {
        title: { en: 'Form-V: Statutory Nominee Employment Application', hi: 'प्रपत्र-V: वैधानिक नामांकित रोजगार आवेदन' },
        description: { en: 'Statutory Nominee Employment Application for Land Losers.', hi: 'भूमि गंवाने वालों के लिए वैधानिक नामांकित रोजगार आवेदन।' },
      },
      form_vii: {
        title: { en: 'Form-VII: Joint Reconciliation Certificate', hi: 'प्रपत्र-VII: संयुक्त समाधान एवं सीमांकन प्रमाण पत्र' },
        description: { en: '12-Signature inter-colliery and inter-area land boundary reconciliation certificate.', hi: '12-हस्ताक्षर अंतर-कोलियरी एवं अंतर-क्षेत्रीय भूमि सीमा समाधान प्रमाण पत्र।' },
      },
      form_xvi: {
        title: { en: 'Form-XVI: Five-Point Land Certificate', hi: 'प्रपत्र-XVI: पंच-सूत्रीय भूमि प्रमाण पत्र' },
        description: { en: 'Five critical statutory land acquisition conditions certification.', hi: 'पांच महत्वपूर्ण वैधानिक भूमि अधिग्रहण शर्तों का प्रमाण पत्र।' },
      },
      form_xxii: {
        title: { en: 'Form-XXII: Area Land Cell Clearance', hi: 'प्रपत्र-XXII: क्षेत्रीय भूमि सेल अनापत्ति प्रमाण पत्र' },
        description: { en: 'Area land clearance and statutory vetting certificate.', hi: 'क्षेत्रीय भूमि अनापत्ति एवं वैधानिक जांच प्रमाण पत्र।' },
      },
      actions: {
              generate: { en: 'Generate Document', hi: 'दस्तावेज़ तैयार करें' },
              save_draft: { en: 'Save Draft Inputs', hi: 'प्रारूप सहेजें' },
              request_review: { en: 'Request Review', hi: 'समीक्षा का अनुरोध करें' },
              apply_signature: { en: 'Sign & Authorize', hi: 'हस्ताक्षर एवं अधिकृत करें' },
              download_docx: { en: 'Download DOCX', hi: 'DOCX डाउनलोड करें' },
            }
          },
          tabs: {
            checklist: { en: 'Compliance Checklist', hi: 'अनुपालन चेकलिस्ट' },
            plots: { en: 'Plots & Annexures', hi: 'भूखंड एवं अनुलग्नक' },
            milestones: { en: 'Statutory Milestones', hi: 'वैधानिक मील के पत्थर' },
            required_forms: { en: 'Required Forms', hi: 'आवश्यक प्रपत्र' },
            checklist_desc: { en: "Mode-specific compliance items for {mode}. Completeness status is automatically verified in the processing flow.", hi: "{mode} हेतु मोड-विशिष्ट अनुपालन मदें। पूर्णता स्थिति प्रक्रिया प्रवाह द्वारा स्वतः सत्यापित की जाती है।" },
          },
          required_forms: {
            loading: { en: 'Loading required forms...', hi: 'आवश्यक प्रपत्र लोड हो रहे हैं...' },
            error: { en: 'Failed to load forms', hi: 'प्रपत्र लोड करने में विफल' },
            retry: { en: 'Retry', hi: 'पुनः प्रयास करें' },
            no_forms_state: { en: 'No forms required for current workflow stage', hi: 'वर्तमान वर्कफ़्लो चरण के लिए कोई प्रपत्र आवश्यक नहीं' },
            state_label: { en: 'State:', hi: 'स्थिति:' },
            required_forms_title: { en: 'Required Forms', hi: 'आवश्यक प्रपत्र' },
            workflow_context: { en: 'Workflow:', hi: 'वर्कफ़्लो:' },
            module_context: { en: 'Module:', hi: 'मॉड्यूल:' },
            refresh: { en: 'Refresh', hi: 'रीफ़्रेश' },
            generate_section: { en: 'Generate Forms', hi: 'प्रपत्र तैयार करें' },
            generate_subtitle: { en: 'Forms available to generate for current stage', hi: 'वर्तमान चरण के लिए तैयार करने हेतु उपलब्ध प्रपत्र' },
            sign_section: { en: 'Sign Documents', hi: 'दस्तावेज़ हस्ताक्षर करें' },
            sign_subtitle: { en: 'Documents requiring your signature to proceed', hi: 'आगे बढ़ने हेतु आपके हस्ताक्षर की आवश्यकता वाले दस्तावेज़' },
            waiting_section: { en: 'Waiting for Others', hi: 'दूसरों की प्रतीक्षा में' },
            waiting_subtitle: { en: 'Documents pending signatures from other roles', hi: 'अन्य भूमिकाओं के हस्ताक्षर हेतु लंबित दस्तावेज़' },
            completed_section: { en: 'Completed', hi: 'पूर्ण' },
            completed_subtitle: { en: 'Fully signed and sealed documents', hi: 'पूर्णतः हस्ताक्षरित एवं सीलबंद दस्तावेज़' },
            generate: { en: 'Generate', hi: 'तैयार करें' },
            generating: { en: 'Generating...', hi: 'तैयार किया जा रहा है...' },
            generated: { en: 'Form generated successfully', hi: 'प्रपत्र सफलतापूर्वक तैयार हुआ' },
            generate_failed: { en: 'Failed to generate form', hi: 'प्रपत्र तैयार करने में विफल' },
            sign: { en: 'Sign', hi: 'हस्ताक्षर करें' },
            view: { en: 'View', hi: 'देखें' },
            download: { en: 'Download', hi: 'डाउनलोड करें' },
            action_required: { en: 'Action Required', hi: 'कार्रवाई आवश्यक' },
            waiting: { en: 'Waiting', hi: 'प्रतीक्षा' },
            completed: { en: 'Completed', hi: 'पूर्ण' },
            status: { en: 'Status:', hi: 'स्थिति:' },
            progress: { en: 'Progress:', hi: 'प्रगति:' },
            next_signature: { en: 'Next signature:', hi: 'अगला हस्ताक्षर:' },
            also_waiting: { en: 'Also waiting for:', hi: 'इसके अलावा प्रतीक्षा में:' },
            template_code: { en: 'Code:', hi: 'कोड:' },
            all_current_stage_satisfied: { en: 'All required signatures for {stage} complete. Ready to forward.', hi: '{stage} के लिए सभी आवश्यक हस्ताक्षर पूर्ण। आगे भेजने के लिए तैयार।' },
            my_pending: { en: 'Action required: You must sign {form} ({label})', hi: 'कार्रवाई आवश्यक: आपको {form} ({label}) पर हस्ताक्षर करना है' },
            others_pending: { en: 'Waiting for: {roles} to sign {form}', hi: 'प्रतीक्षा में: {form} हेतु {roles} के हस्ताक्षर' },
            downstream_pending: { en: 'Next stage ({stage}) requires: {roles}', hi: 'अगला चरण ({stage}) आवश्यक: {roles}' },
            fully_completed: { en: 'All forms complete. Proposal ready for publication.', hi: 'सभी प्रपत्र पूर्ण। प्रस्ताव प्रकाशन के लिए तैयार।' },
            no_forms: { en: 'No forms required for current workflow stage.', hi: 'वर्तमान वर्कफ़्लो चरण के लिए कोई प्रपत्र आवश्यक नहीं।' },
          },
          flags: {
            debottar: { en: 'Debottar Land', hi: 'देवोत्तर भूमि' },
            tribal: { en: 'Tribal Land', hi: 'आदिवासी भूमि' },
            forest: { en: 'Forest Land', hi: 'वन भूमि' },
            disputed: { en: 'Disputed Land', hi: 'विवादित भूमि' },
            formal_negotiation: { en: 'Formal Negotiation', hi: 'औपचारिक वार्ता' },
            debottar_help: { en: 'Land dedicated to religious/charitable purposes', hi: 'धार्मिक/धर्मार्थ उद्देश्यों हेतु समर्पित भूमि' },
            tribal_help: { en: 'Land under tribal protection (Scheduled Areas)', hi: 'आदिवासी संरक्षण में भूमि (अनुसूचित क्षेत्र)' },
            forest_help: { en: 'Forest land requiring forest clearance (NPV/CA)', hi: 'वन मंज़ूरी (NPV/CA) की आवश्यकता वाली वन भूमि' },
            disputed_help: { en: 'Land under litigation or boundary dispute', hi: 'मुकदमेबाज़ी या सीमा विवाद में भूमि' },
            negotiation_help: { en: 'Formal negotiation with landowners initiated', hi: 'भूमि मालिकों के साथ औपचारिक वार्ता आरंभ' },
            auto_detect_note: { en: "Automatically identified from plot land categories upon addition. Update manually if any category was missed.", hi: "भूखंड जोड़ते समय भूमि प्रकारों से स्वतः चिह्नित। यदि कोई श्रेणी छूट गई हो तो मैनुअल रूप से अद्यतन करें।" },
            updated: { en: 'Special land flag updated', hi: 'विशेष भूमि फ़्लैग अपडेट किया गया' },
            update_failed: { en: 'Failed to update special land flag', hi: 'विशेष भूमि फ़्लैग अपडेट करने में विफल' },
          },
          special_land: {
            title: { en: 'Special Land Classification', hi: 'विशेष भूमि वर्गीकरण' },
            desc: { en: "Indicators for special land categories affecting Form-XXII deviation approval. Automatically identified from plot land types; update manually if any category was missed.", hi: "Form-XXII विचलन अनुमोदन को प्रभावित करने वाली विशेष भूमि श्रेणियों के संकेतक। भूखंड भूमि प्रकारों से स्वतः पहचाने गए; यदि कोई श्रेणी छूट गई हो तो मैनुअल रूप से अद्यतन करें।" },
          },
          adjacent: {
            title: { en: 'Adjacent Collieries (Multi-select)', hi: 'सीमावर्ती कोलियरियाँ (बहु-चयन)' },
            none: { en: 'No other projects available', hi: 'कोई अन्य परियोजना उपलब्ध नहीं' },
          },
          validation: {
            rate_required: { en: 'At least one compensation rate must be greater than 0 for Standard LAP proposals', hi: 'मानक LAP प्रस्तावों के लिए कम से कम एक मुआवज़ा दर 0 से अधिक होनी चाहिए' },
          },
      payroll_builder: {
      'transitioned_to': { en: 'Transitioned to {state}', hi: '{state} में स्थानांतरित किया गया' },
      'spawned_tasks': { en: '{count} workflow task(s) spawned', hi: '{count} कार्य उत्पन्न किए गए' },
      'transition_blocked_title': { en: 'Workflow Transition Blocked', hi: 'कार्यप्रवाह संक्रमण अवरुद्ध' },
      'award_published': { en: 'Award Published Successfully', hi: 'अधिनिर्णय सफलतापूर्वक प्रकाशित' },
      'award_published_desc': { en: 'Permanent Award No: {award_no}', hi: 'स्थायी अधिनिर्णय संख्या: {award_no}' },
      'publication_failed': { en: 'Publication Failed', hi: 'प्रकाशन विफल रहा' },
      'view_title': { en: 'Land Compensation Payrolls', hi: 'Land मुआवज़ा पेरोल' },
      'view_subtitle': { en: 'Statutory batch compensation management under RFCTLARR 2013 & CBA Act 1957.', hi: 'Statutory batch compensation management under RFCTLARR 2013 & CBA Act 1957.' },
      'view_init_batch': { en: 'Initialize Payroll Batch', hi: 'पेरोल बैच प्रारंभ करें' },
      'view_loading': { en: 'Loading compensation payroll batches...', hi: 'Loading मुआवज़ा पेरोल batches...' },
      'view_registered_payees': { en: 'Registered Payees', hi: 'पंजीकृत आदाता' },
      'view_back_to_batches': { en: 'Back to Batches', hi: 'बैच सूची पर वापस जाएं' },
      'view_award': { en: 'Award No.', hi: 'अधिनिर्णय संख्या' },
      'view_new_batch': { en: 'New Batch', hi: 'नया बैच' },
      'view_entity_type': { en: 'Compensation Payroll', hi: 'मुआवज़ा पेरोल' },
      'tab_overview': { en: 'Overview', hi: 'अवलोकन' },
      'tab_payees': { en: 'Payee Lines', hi: 'आदाता विवरण' },
      'tab_compliance': { en: 'Compliance', hi: 'अनुपालन' },
      'tab_valuations': { en: 'Valuations', hi: 'मूल्यांकन' },
      'tab_antidup': { en: 'Anti-Dup (CL-1.1)', hi: 'दोहराव-रोधी (CL-1.1)' },
      'actor_perspective': { en: 'Active Actor Perspective', hi: 'Active Actor Perspective' },
      'role_opt_unit_office': { en: 'Unit Office / Surveyor', hi: 'इकाई कार्यालय / सर्वेक्षक' },
      'role_opt_area_office': { en: 'Area Land Officer / AGM', hi: 'क्षेत्रीय भूमि अधिकारी / एजीएम' },
      'role_opt_area_finance_manager': { en: 'Area Finance Manager (AFM)', hi: 'क्षेत्रीय वित्त प्रबंधक (AFM)' },
      'role_opt_land_officer_lre': { en: 'Land Officer (L&RE HQ)', hi: 'भूमि अधिकारी (L&RE मुख्यालय)' },
      'role_opt_gm_lre': { en: 'GM (L&RE HQ)', hi: 'महाप्रबंधक (L&RE मुख्यालय)' },
      'cmd_sanction_granted': { en: 'CMD Sanction Granted', hi: 'CMD Sanction Granted' },
      'cmd_sanction_desc': { en: 'Issue official Gazette award number and launch 60-day public objection / payout window.', hi: 'Issue official Gazette award number and launch 60-day public objection / payout window.' },
      'publishing_award': { en: 'Publishing Award...', hi: 'Publishing Award...' },
      'issue_award': { en: 'Issue Award & Open Claim Window', hi: 'Issue Award & Open Claim Window' },
      'limits_checking': { en: 'Checking live project limits (area, budget ceiling, employment quota)...', hi: 'Checking live project limits (area, budget ceiling, employment quota)...' },
      'limits_unavailable': { en: 'Limit check unavailable', hi: 'Limit check unavailable' },
      'limits_unavailable_desc': { en: 'Live project limits could not be loaded. Verify the project reference and proposal linkage — do not proceed on assumed limits.', hi: 'Live project limits could not be loaded. Verify the project reference and proposal linkage — do not proceed on assumed limits.' },
      'wizard_fix_fields': { en: 'Please fix the highlighted fields before continuing', hi: 'Please fix the highlighted fields before continuing' },
      'wizard_config_invalid': { en: 'Statutory configuration invalid — fix the highlighted fields', hi: 'Statutory configuration invalid — fix the highlighted fields' },
      'wizard_create_failed': { en: 'Failed to create payroll batch', hi: 'विफल रहा पेरोल बैच बनाएं' },
      'wizard_created': { en: 'Compensation Payroll Batch Created', hi: 'मुआवज़ा पेरोल Batch Created' },
      'wizard_created_desc': { en: 'Payroll batch {batch_no} initialized', hi: 'वेतन बैच {batch_no} प्रारंभ किया गया' },
      'wizard_failed': { en: 'Batch Creation Failed', hi: 'Batch Creation Failed' },
      'wizard_title': { en: 'Initialize Compensation Payroll Batch', hi: 'Initialize मुआवज़ा पेरोल Batch' },
      'wizard_subtitle': { en: '3-Step statutory batch setup with automated rate parameters and double-award verification.', hi: '3-Step statutory batch setup with automated rate parameters and double-award verification.' },
      'wizard_step1': { en: '1. Scope', hi: '1. Scope' },
      'wizard_step2': { en: '2. Payees', hi: '2. Payees' },
      'wizard_step3': { en: '3. Review', hi: '3. Review' },
      'wizard_field_project': { en: 'Select Project Master', hi: 'Select Project Master' },
      'select_project_ph': { en: 'Select a project...', hi: 'Select a project...' },
      'wizard_err_project': { en: 'Please select a project', hi: 'Please select a project' },
      'wizard_field_proposal': { en: 'Acquisition Proposal Reference (Optional)', hi: 'Acquisition Proposal Reference (Optional)' },
      'wizard_proposal_ph': { en: "Paste proposal Reference Number or leave empty for standalone batch", hi: "प्रस्ताव संदर्भ संख्या पेस्ट करें या स्वतंत्र बैच के लिए रिक्त छोड़ें" },
      'wizard_err_proposal': { en: "Proposal reference must be a valid Reference Number", hi: "प्रस्ताव संदर्भ एक मान्य संदर्भ संख्या होनी चाहिए" },
      'wizard_field_mode': { en: 'Statutory Acquisition Mode', hi: 'Statutory Acquisition Mode' },
      'mode_rfctlarr': { en: 'RFCTLARR 2013 (First Schedule)', hi: 'RFCTLARR 2013 (First Schedule)' },
      'mode_cba': { en: 'Coal Bearing Areas (CBA) Act 1957', hi: 'Coal Bearing Areas (CBA) Act 1957' },
      'mode_direct': { en: 'Direct Purchase / Consent', hi: 'Direct Purchase / Consent' },
      'wizard_mode_hint_rfctlarr': { en: '100% Solatium on (Land + Assets), 12% statutory escalation on Land. MF 1.0–2.0 applies.', hi: '100% Solatium on (Land + Assets), 12% statutory escalation on Land. MF 1.0–2.0 applies.' },
      'wizard_mode_hint_cba': { en: '30% Solatium on (Land + Assets), 12% escalation from S.9 notification. No statutory MF.', hi: '30% Solatium on (Land + Assets), 12% escalation from S.9 notification. No statutory MF.' },
      'wizard_mode_hint_direct': { en: 'Consensual transfer, 0% statutory solatium/escalation.', hi: 'Consensual transfer, 0% statutory solatium/escalation.' },
      'wizard_field_mf': { en: 'Multiplication Factor (MF)', hi: 'गुणन कारक (MF)' },
      'wizard_err_mf': { en: 'Invalid multiplication factor', hi: 'अमान्य गुणन कारक' },
      'wizard_mf_hint': { en: 'Per RFCTLARR First Sched: 1.0 (Urban) to 2.0 (Rural distance factor).', hi: 'Per RFCTLARR First Sched: 1.0 (Urban) to 2.0 (Rural distance factor).' },
      'wizard_s14_label': { en: 'Section 14(1) Agreed Price Consent', hi: 'Section 14(1) Agreed Price Consent' },
      'wizard_s14_hint': { en: 'Check if compensation was determined by formal agreement without statutory multiplier escalation.', hi: 'Check if compensation was determined by formal agreement without statutory multiplier escalation.' },
      'wizard_share_reg_title': { en: "Eligible Verified Share Register", hi: "पात्र सत्यापित अंश रजिस्टर" },
      'wizard_share_reg_desc': { en: 'Authenticated landowners ready for compensation payout.', hi: 'Authenticated भूमि स्वामीs ready for compensation payout.' },
      'wizard_selected': { en: '{count} plots selected', hi: '{count} भूखंड चयनित' },
      'wizard_shares_loading': { en: 'Querying Land Share Register...', hi: 'Querying Land Share Register...' },
      'wizard_already_in_batch': { en: 'Already in Batch', hi: 'Already in Batch' },
      'wizard_eligible': { en: 'Eligible', hi: 'Eligible' },
      'wizard_no_shares': { en: 'No pre-registered shares found for this proposal reference.', hi: 'No pre-registered shares found for this proposal reference.' },
      'wizard_no_shares_hint': { en: 'You can proceed to initialize the batch and add payees individually in the workspace.', hi: 'You can proceed to initialize the batch and add payees individually in the workspace.' },
      'wizard_summary_title': { en: 'Statutory Batch Configuration Summary', hi: 'Statutory Batch Configuration Summary' },
      'wizard_summary_subtitle': { en: 'Verify acquisition parameters before creating draft payroll', hi: 'Verify acquisition parameters before creating draft payroll' },
      'wizard_project_code': { en: 'Project Code:', hi: 'Project Code:' },
      'wizard_statutory_mode': { en: 'Statutory Mode:', hi: 'Statutory Mode:' },
      'mode_rfctlarr_short': { en: 'RFCTLARR 2013', hi: 'RFCTLARR 2013' },
      'mode_cba_short': { en: 'CBA Act 1957', hi: 'CBA Act 1957' },
      'mode_direct_short': { en: 'Direct Purchase', hi: 'Direct Purchase' },
      'wizard_multiplier': { en: 'Multiplier:', hi: 'Multiplier:' },
      'limits_unavailable_desc_wizard': { en: 'Live project limits could not be loaded. Verify the project reference and proposal linkage before creating the batch — do not proceed on assumed limits.', hi: 'Live project limits could not be loaded. Verify the project reference and proposal linkage before creating the batch — do not proceed on assumed limits.' },
      'back': { en: 'Back', hi: 'Back' },
      'cancel': { en: 'Cancel', hi: 'रद्द करें' },
      'continue': { en: 'Continue', hi: 'Continue' },
      'wizard_initializing': { en: 'Initializing Batch...', hi: 'Initializing Batch...' },
      'wizard_create': { en: 'Create Compensation Batch', hi: 'Create Compensation Batch' },
      'compliance_title': { en: 'Compensation Payroll Statutory Compliance', hi: 'मुआवज़ा पेरोल Statutory अनुपालन' },
      'compliance_desc': { en: "Statutory compliance checklist validating Anti-Duplication CL-1.1(3), valuation certificates, and multi-department clearances.", hi: "दोहराव-रोधी CL-1.1(3), मूल्यांकन प्रमाणपत्र और बहु-विभागीय स्वीकृतियों का सत्यापन करने वाली वैधानिक जांच सूची।" },
      'val_uploaded': { en: 'Valuation file uploaded', hi: 'मूल्यांकन फ़ाइल अपलोड की गई' },
      'val_reconciled_title': { en: '₹0.00-Tolerance Valuation Reconciled', hi: '₹0.00-Tolerance मूल्यांकन Reconciled' },
      'val_pending_title': { en: 'Valuation Reconciliation Pending or Incomplete', hi: 'मूल्यांकन Reconciliation लंबित or Incomplete' },
      'val_reconciled_desc': { en: 'Sum of all individual payee awards strictly matches batch award header amount.', hi: 'Sum of all individual payee awards strictly matches batch award header amount.' },
      'val_pending_desc': { en: 'Header and line items difference must be zero before GM / Director vetting.', hi: 'Header and line items difference must be zero before GM / Director vetting.' },
      'val_delta': { en: 'Reconciliation Delta:', hi: 'Reconciliation Delta:' },
      'val_header_total': { en: 'Batch Header Total:', hi: 'Batch Header Total:' },
      'val_sum_lines': { en: 'Sum of Payee Lines:', hi: 'Sum of आदाता प्रविष्टियाँ:' },
      'val_line_count': { en: 'Line Items Count:', hi: 'Line Items Count:' },
      'val_certs_title': { en: 'Departmental Valuation Certificates', hi: 'Departmental मूल्यांकन Certificates' },
      'val_certs_subtitle': { en: 'Mandatory baseline certificates required to validate rates and asset compensation', hi: 'Mandatory baseline certificates required to validate rates and asset compensation' },
      'val_upload_btn': { en: 'Upload / View Certificates', hi: 'Upload / View Certificates' },
      'val_cert_gazette': { en: 'Competent Authority Circle Rate Gazette', hi: 'Competent Authority Circle Rate Gazette' },
      'val_cert_gazette_desc': { en: 'Official Circle / Stamp Valuation notification issued by the District Collector.', hi: 'Official Circle / Stamp मूल्यांकन notification issued by the District Collector.' },
      'val_not_uploaded_gazette': { en: 'Not uploaded — tag as circle-rate-gazette', hi: 'Not uploaded — tag as circle-rate-gazette' },
      'val_cert_structure': { en: 'PWD / State Structure Valuation Report', hi: 'PWD / State Structure मूल्यांकन Report' },
      'val_cert_structure_desc': { en: 'Itemized assessment of houses, wells, tube-wells, borewells, and masonry.', hi: 'Itemized assessment of houses, wells, tube-wells, borewells, and masonry.' },
      'val_not_uploaded_structure': { en: 'Not uploaded — tag as structure-valuation', hi: 'Not uploaded — tag as structure-मूल्यांकन' },
      'val_cert_crop': { en: 'Forest & Horticulture Crop Valuation', hi: 'Forest & Horticulture Crop मूल्यांकन' },
      'val_cert_crop_desc': { en: 'Valuation certificate for timber, fruit-bearing trees, and standing crops.', hi: 'मूल्यांकन certificate for timber, fruit-bearing trees, and standing crops.' },
      'val_not_uploaded_crop': { en: 'Not uploaded — tag as crop-valuation', hi: 'Not uploaded — tag as crop-मूल्यांकन' },
      'val_cert_joint': { en: 'Surveyor & Land Officer Joint Statement', hi: 'Surveyor & Land Officer Joint Statement' },
      'val_cert_joint_desc': { en: 'Joint ground inspection statement confirming boundaries, possession, and tree count.', hi: 'Joint ground निरीक्षण करेंion statement पुष्टि करेंing boundaries, possession, and tree count.' },
      'val_not_uploaded_joint': { en: 'Not uploaded — tag as joint-inspection', hi: 'Not uploaded — tag as joint-निरीक्षण करेंion' },
      'payees_shares_error': { en: 'Failed to load eligible shares', hi: 'विफल रहा load eligible shares' },
      'payees_add_error': { en: 'Failed to add payee line', hi: 'विफल रहा add payee line' },
      'payees_added': { en: 'Payee line added successfully', hi: 'Payee line added सफलतापूर्वक' },
      'payees_added_desc': { en: 'Payee line added to payroll', hi: 'आदाता विवरण पेरोल में जोड़ा गया' },
      'payees_add_error_title': { en: 'Could not add payee line', hi: 'Could not add payee line' },
      'payees_delete_error': { en: 'Failed to delete payee line', hi: 'विफल रहा हटाएं payee line' },
      'payees_removed': { en: 'Payee line removed from batch', hi: 'Payee line removed from batch' },
      'payees_delete_error_title': { en: 'Could not delete payee line', hi: 'Could not हटाएं payee line' },
      'col_payee': { en: 'Payee / Landowner', hi: 'Payee / भूमि स्वामी' },
      'unnamed_payee': { en: 'Unnamed Payee', hi: 'Unnamed Payee' },
      'pan_badge': { en: 'PAN: {pan}', hi: 'पैन: {pan}' },
      'plot_kh_ref': { en: 'Plot: {plot_no}', hi: 'भूखंड: {plot_no}' },
      'no_plot_ref': { en: 'No plot ref', hi: 'No plot ref' },
      'col_acres': { en: 'Acres', hi: 'एकड़' },
      'col_land_value': { en: 'Land Value', hi: 'Land Value' },
      'col_asset_value': { en: 'Asset Value', hi: 'Asset Value' },
      'col_solatium': { en: 'Solatium', hi: 'Solatium' },
      'col_escalation': { en: 'Escalation', hi: 'Escalation' },
      'col_total_award': { en: 'Total Award', hi: 'कुल अधिनिर्णय' },
      'col_actions': { en: 'Actions', hi: 'कार्रवाई' },
      'inspect_title_attr': { en: 'Inspect statutory formula & rate breakdown', hi: 'निरीक्षण करें वैधानिक सूत्र & rate breakdown' },
      'remove_line_title': { en: 'Remove payee line', hi: 'आदाता पंक्ति हटाएं' },
      'locked_title': { en: 'Locked after drafting stage', hi: 'Locked after drafting stage' },
      'payees_schedule_title': { en: 'Compensation Payee Schedule', hi: 'Compensation आदाता अनुसूची' },
      'payees_schedule_desc': { en: '{count} payees totaling {total}', hi: '{count} आदाता कुल {total}' },
      'payees_add_claim': { en: 'Add Payee Claim', hi: 'Add आदाता दावा' },
      'payees_batch_locked': { en: 'Batch locked ({state})', hi: 'बैच लॉक किया गया ({state})' },
      'payees_empty': { en: 'No payees added to this compensation payroll yet.', hi: 'No payees added to this मुआवज़ा पेरोल yet.' },
      'payees_grand_total': { en: 'Audited Batch Grand Total', hi: 'लेखापरीक्षित बैच कुल योग' },
      'payees_grand_total_desc': { en: "Guaranteed zero double-compensation verified via Verified Share Register", hi: "सत्यापित अंश रजिस्टर के माध्यम से शून्य दोहरे मुआवज़े की सुनिश्चित पुष्टि" },
      'inspect_title': { en: 'Statutory Calculation Audit', hi: 'Statutory Calculation Audit' },
      'inspect_desc': { en: 'Authoritative mathematical trace and rate snapshot locked for this payee line.', hi: 'Authoritative mathematical trace and rate snapshot locked for this payee line.' },
      'inspect_payee_name': { en: 'Payee Name:', hi: 'Payee Name:' },
      'inspect_plot_ref': { en: 'Plot Reference:', hi: 'भूखंड संदर्भ:' },
      'inspect_total_award': { en: 'Total Award:', hi: 'कुल अधिनिर्णय:' },
      'inspect_formula': { en: 'Statutory Formula Applied', hi: 'लागू वैधानिक सूत्र' },
      'inspect_formula_default': { en: 'Standard statutory formula: (Land × MF) + Assets + Solatium + Escalation', hi: 'Standard वैधानिक सूत्र: (Land × MF) + Assets + Solatium + Escalation' },
      'inspect_snapshot': { en: 'Statutory Rate Configuration', hi: 'वैधानिक दर विन्यास' },
      'close': { en: 'Close', hi: 'बंद करें' },
      'delete_title': { en: 'Remove payee line from batch?', hi: 'आदाता पंक्ति हटाएं from batch?' },
      'delete_desc_1': { en: 'This permanently removes', hi: 'This permanently removes' },
      'delete_desc_2': { en: 'and its award of', hi: 'and its award of' },
      'delete_desc_3': { en: 'from the batch totals. This action cannot be undone.', hi: 'from the batch totals. This action cannot be undone.' },
      'delete_keep': { en: 'Keep Line', hi: 'Keep Line' },
      'delete_removing': { en: 'Removing...', hi: 'Removing...' },
      'delete_remove': { en: 'Remove Line', hi: 'Remove Line' },
      'picker_title': { en: 'Add Payee Claim to Batch', hi: 'Add आदाता दावा to Batch' },
      'picker_desc': { en: "Pick an eligible share from the Verified Land Share Register or enter statutory valuation.", hi: "सत्यापित भूमि अंश रजिस्टर से पात्र अंश चुनें अथवा वैधानिक मूल्यांकन दर्ज करें।" },
      'picker_register_label': { en: 'Select from Eligible Share Register:', hi: 'Select from Eligible Share Register:' },
      'picker_already_added': { en: 'Already Added', hi: 'Already Added' },
      'f_landowner': { en: 'Landowner Name', hi: 'भूमि स्वामी Name' },
      'f_landowner_ph': { en: 'e.g. Ramesh Kumar Sahoo', hi: 'e.g. Ramesh Kumar Sahoo' },
      'f_plot_ref': { en: 'Plot Reference', hi: 'भूखंड संदर्भ' },
      'f_plot_kh_ph': { en: 'e.g. Plot 142/3, Kh 12', hi: 'e.g. Plot 142/3, Kh 12' },
      'f_owner_ref': { en: 'Owner Reference', hi: 'Owner Reference' },
      'f_owner_ref_ph': { en: "Register Reference / citizen code / owner code (max 64)", hi: "रजिस्टर संदर्भ / नागरिक कोड / स्वामी कोड (अधिकतम 64)" },
      'err_owner_ref': { en: 'Owner reference is required (register ID or owner code)', hi: 'Owner reference is required (register ID or owner code)' },
      'from_share_register': { en: 'From Share Register', hi: 'From Share Register' },
      'owner_ref_hint_prefill': { en: 'Pre-filled from the Share Register when a share is selected', hi: 'Pre-filled from the Share Register when a share is selected' },
      'owner_ref_hint_standalone': { en: 'Standalone batch: enter the landowner', hi: 'Standalone batch: enter the भूमि स्वामी' },
      'f_pan': { en: 'PAN Last-4 (masked identity)', hi: 'PAN Last-4 (masked identity)' },
      'f_pan_ph': { en: 'e.g. 1234', hi: 'e.g. 1234' },
      'err_pan': { en: 'Invalid PAN format', hi: 'अमान्य पैन प्रारूप' },
      'pan_hint': { en: 'Optional — auto-filled from the Share Register when a share is selected', hi: 'Optional — auto-filled from the Share Register when a share is selected' },
      'f_base_land_value': { en: 'Base Land Value (₹)', hi: 'Base Land Value (₹)' },
      'f_base_land_ph': { en: 'Circle rate valuation', hi: 'Circle rate मूल्यांकन' },
      'err_base_land': { en: 'Base land value must be a non-negative number', hi: 'Base land value must be a non-negative number' },
      'f_immovable_asset': { en: 'Immovable Asset Value (₹)', hi: 'Immovable Asset Value (₹)' },
      'f_immovable_ph': { en: 'Structures, trees, crops', hi: 'Structures, trees, crops' },
      'err_asset': { en: 'Asset value must be a non-negative number', hi: 'Asset value must be a non-negative number' },
      'f_share_acres': { en: 'Share Acres (own share)', hi: 'Share एकड़ (own share)' },
      'f_share_acres_ph': { en: 'e.g. 0.35', hi: 'e.g. 0.35' },
      'err_share_acres': { en: 'Share acres must be a positive number', hi: 'Share एकड़ must be a positive number' },
      'f_years_s4_s9': { en: 'Years Since S.4 / S.9 Notification', hi: 'Years Since S.4 / S.9 Notification' },
      'err_years': { en: 'Years must be a whole number (0 or more)', hi: 'Years must be a whole number (0 or more)' },
      'years_hint': { en: 'Whole statutory years — escalation is 12% p.a. on the land base', hi: 'Whole statutory years — escalation is 12% p.a. on the land base' },
      'fix_fields': { en: 'Please fix the highlighted fields', hi: 'Please fix the highlighted fields' },
      'payees_adding': { en: 'Verifying & Adding...', hi: 'Verifying & Adding...' },
      'payees_add_btn': { en: 'Add to Payroll Batch', hi: 'Add to Payroll Batch' },
      'ov_mode_rfctlarr': { en: 'RFCTLARR 2013 (First Sched)', hi: 'RFCTLARR 2013 (First Sched)' },
      'ov_mode_statutory': { en: 'Statutory Acquisition', hi: 'Statutory Acquisition' },
      'ov_total_award': { en: 'Total Award', hi: 'कुल अधिनिर्णय' },
      'ov_total_award_desc': { en: 'Sum of all approved payee claims', hi: 'Sum of all स्वीकृत आदाता दावाs' },
      'ov_landowners': { en: 'Landowners / Payees', hi: 'भूमि स्वामीs / Payees' },
      'ov_landowners_desc': { en: 'Registered eligible share claims', hi: 'Registered eligible share claims' },
      'ov_acq_mode': { en: 'Acquisition Mode', hi: 'Acquisition Mode' },
      'ov_mf_value': { en: 'Factor: {factor}×', hi: 'कारक: {factor}×' },
      'ov_award_status': { en: 'Award Status', hi: 'Award स्थिति' },
      'ov_published': { en: 'Published & Active', hi: 'Published & Active' },
      'ov_unallocated': { en: 'Unallocated', hi: 'Unallocated' },
      'ov_unallocated_desc': { en: 'Issued at CMD Sanction', hi: 'Issued at CMD Sanction' },
      'ov_engine_title': { en: "Statutory Rate Calculator & Mode Parameters", hi: "वैधानिक दर गणना एवं मोड मानदंड" },
      'ov_engine_subtitle': { en: 'Mandatory rule-based parameters applied across all payee lines', hi: 'Mandatory rule-based parameters applied across all आदाता प्रविष्टियाँ' },
      'ov_solatium_100': { en: '100% Solatium', hi: '100% Solatium' },
      'ov_solatium_30': { en: '30% Solatium', hi: '30% Solatium' },
      'ov_solatium_0': { en: '0% Solatium', hi: '0% Solatium' },
      'field_factor': { en: 'Multiplication Factor', hi: 'गुणन कारक' },
      'ov_mf_desc': { en: 'Applies to Base Circle Rate', hi: 'Applies to Base Circle Rate' },
      'ov_solatium_rate': { en: 'Solatium Rate', hi: 'सोलैटियम दर' },
      'ov_solatium_sec100': { en: '100% (Sec 30(1))', hi: '100% (Sec 30(1))' },
      'ov_solatium_sec30': { en: '30% (Sec 13(2))', hi: '30% (Sec 13(2))' },
      'ov_solatium_sec0': { en: '0% (Direct)', hi: '0% (Direct)' },
      'ov_solatium_on100': { en: '100% on (Land + Assets)', hi: '100% on (Land + Assets)' },
      'ov_solatium_on30': { en: '30% on (Land + Assets)', hi: '30% on (Land + Assets)' },
      'ov_solatium_on0': { en: 'Consensual transfer', hi: 'Consensual transfer' },
      'ov_escalation': { en: 'Statutory Escalation', hi: 'Statutory Escalation' },
      'ov_esc_0': { en: '0%', hi: '0%' },
      'ov_esc_12': { en: '12.00% p.a.', hi: '12.00% p.a.' },
      'ov_esc_desc_cba': { en: 'Calculated from S.9 date', hi: 'Calculated from S.9 date' },
      'ov_esc_desc': { en: 'Sec 30(3) simple interest', hi: 'Sec 30(3) simple interest' },
      'ov_s14': { en: 'Section 14(1) Consent', hi: 'Section 14(1) Consent' },
      'ov_s14_agreed': { en: 'Agreed Price', hi: 'Agreed Price' },
      'ov_s14_standard': { en: 'Standard Formula', hi: 'Standard Formula' },
      'ov_s14_agreed_desc': { en: 'Multiplier bypassed per CBA', hi: 'Multiplier bypassed per CBA' },
      'ov_s14_standard_desc': { en: 'Standard multipliers enforced', hi: 'Standard multipliers enforced' },
      'ov_comp_totals': { en: 'Batch Compensation Component Totals', hi: 'Batch Compensation Component Totals' },
      'ov_net_land': { en: 'Net Land Value:', hi: 'Net Land Value:' },
      'ov_net_asset': { en: 'Net Asset Value:', hi: 'Net Asset Value:' },
      'ov_total_solatium': { en: 'Total Solatium:', hi: 'Total Solatium:' },
      'ov_total_escalation': { en: 'Total Escalation:', hi: 'Total Escalation:' },
      'ov_simulator_title': { en: 'Statutory Math Simulator', hi: 'Statutory Math Simulator' },
      'ov_simulator_subtitle': { en: 'Test individual land & asset scenarios using this batch', hi: 'Test individual land & asset scenarios using this batch' },
      'ov_sim_land': { en: 'Simulated Base Land Value (₹)', hi: 'Simulated Base Land Value (₹)' },
      'ov_sim_asset': { en: 'Simulated Asset Value (₹)', hi: 'Simulated Asset Value (₹)' },
      'f_years': { en: 'Years Since Notification', hi: 'Years Since Notification' },
      'antidup_sign_error': { en: 'Failed to sign anti-duplication certificate', hi: 'विफल रहा sign दोहराव-रोधी certificate' },
      'antidup_signed': { en: 'Anti-duplication certificate signed', hi: 'दोहराव-रोधी प्रमाणपत्र हस्ताक्षरित' },
      'antidup_sign_failed_title': { en: 'Signature failed', hi: 'Signature failed' },
      'antidup_title': { en: 'Anti-Duplication Certificate (Checklist CL-1.1(3))', hi: 'दोहराव-रोधी Certificate (चेकलिस्ट CL-1.1(3))' },
      'antidup_desc': { en: 'Statutory 4-point sequential certification guaranteeing no duplicate compensation or employment claim exists.', hi: 'Statutory 4-point sequential certification guaranteeing no duplicate compensation or employment claim exists.' },
      'antidup_count': { en: '{count} checks completed', hi: '{count} जांचें पूर्ण' },
      'antidup_doc': { en: 'Certificate Document', hi: 'Certificate Document' },
      'antidup_signed_by': { en: 'Signed by {name}', hi: '{name} द्वारा हस्ताक्षरित' },
      'antidup_certified': { en: 'Certified', hi: 'Certified' },
      'antidup_signing': { en: 'Signing...', hi: 'Signing...' },
      'antidup_sign': { en: 'Sign & Certify', hi: 'Sign & Certify' },
      'metadata.payrolls': { en: 'Compensation Payroll | COALRR', hi: 'मुआवज़ा पेरोल | COALRR' },
      'terminal_card.award_published': { en: 'Award Published', hi: 'अधिनिर्णय प्रकाशित' },
      'terminal_card.permanent_award': { en: 'Permanent Award', hi: 'स्थायी अधिनिर्णय' },
      'terminal_card.statutory_award_finalized': { en: 'Statutory Award Finalized', hi: 'वैधानिक अधिनिर्णय अंतिम रूप दिया गया' },
      'terminal_card.gazette_published_desc': { en: 'Gazette notification published. Public claim & objection period active under Coal Bearing Areas Act / RFCTLARR.', hi: 'राजपत्र अधिसूचना प्रकाशित। कोल बियरिंग एरियाज एक्ट / RFCTLARR के तहत सार्वजनिक दावा एवं आपत्ति अवधि सक्रिय है।' },
      'terminal_card.claim_window_title': { en: '60-Day Statutory Claim Window', hi: '60-दिवसीय वैधानिक दावा अवधि' },
      'terminal_card.claim_window_closed': { en: 'Claim Window Closed (Tribunal Deposit Pending)', hi: 'दावा अवधि समाप्त (न्यायाधिकरण जमा लंबित)' },
      'terminal_card.days_remaining': { en: '{days} Days Remaining', hi: '{days} दिन शेष' },
      'terminal_card.unbanked_warning': { en: '{count} payee(s) have unverified PAN/bank accounts. Claims must be submitted before window expiry to prevent automatic tribunal deposit.', hi: '{count} आदाता के पास असत्यापित पैन/बैंक खाते हैं। स्वचालित न्यायाधिकरण जमा को रोकने के लिए समय सीमा से पहले दावे प्रस्तुत किए जाने चाहिए।' },
      'terminal_card.export_award_schedule': { en: 'Export Award Schedule (PDF)', hi: 'अधिनिर्णय अनुसूची निर्यात करें (PDF)' },
      'terminal_card.print_form_xi': { en: 'Print Form-XI Public Notice', hi: 'फॉर्म-XI सार्वजनिक नोटिस प्रिंट करें' },
      'loading.overview': { en: 'Loading overview...', hi: 'अवलोकन लोड हो रहा है...' },
      'loading.payee_lines': { en: 'Loading payee lines...', hi: 'आदाता प्रविष्टियाँ लोड हो रही हैं...' },
      'loading.compliance': { en: 'Loading compliance...', hi: 'अनुपालन लोड हो रहा है...' },
      'loading.valuations': { en: 'Loading valuations...', hi: 'मूल्यांकन लोड हो रहे हैं...' },
      'loading.anti_dup': { en: 'Loading anti-duplication...', hi: 'दोहराव-रोधी जांच लोड हो रही है...' },
      'loading.wizard': { en: "Loading calculation form...", hi: "गणना प्रपत्र लोड हो रहा है..." },
      'bank.modal_title': { en: 'Payee Bank Account & Proof', hi: 'आदाता बैंक खाता एवं प्रमाण' },
      'bank.modal_desc': { en: 'Manage bank details and scanned passbook/cheque proof for statutory disbursement.', hi: 'वैधानिक संवितरण के लिए बैंक विवरण और स्कैन की गई पासबुक/चेक प्रमाण प्रबंधित करें।' },
      'bank.account_number': { en: 'Account Number', hi: 'खाता संख्या' },
      'bank.account_holder': { en: 'Account Holder Name', hi: 'खाता धारक का नाम' },
      'bank.ifsc_code': { en: 'IFSC Code', hi: 'आईएफएससी कोड' },
      'bank.bank_name': { en: 'Bank Name', hi: 'बैंक का नाम' },
      'bank.branch_name': { en: 'Branch Name', hi: 'शाखा का नाम' },
      'bank.account_type': { en: 'Account Type', hi: 'खाता प्रकार' },
      'bank.upload_proof': { en: 'Attach Passbook / Cancelled Cheque (PDF/Image)', hi: 'पासबुक / रद्द चेक संलग्न करें (PDF/छवि)' },
      'bank.save_btn': { en: 'Save Bank Details', hi: 'बैंक विवरण सहेजें' },
      'bank.saved_success': { en: 'Bank details saved successfully', hi: 'बैंक विवरण सफलतापूर्वक सहेजे गए' },
      'bank.unbanked_badge': { en: 'Unbanked / No Proof', hi: 'खाता रहित / कोई प्रमाण नहीं' },
      'bank.linked_badge': { en: 'Bank Linked', hi: 'बैंक लिंक्ड' },
      'bank.col_bank_status': { en: 'Bank Account & Proof', hi: 'बैंक खाता एवं प्रमाण' },
    },
    paf_census: {
      pages: {
        wizard_title: { en: "PAF Census Registration", hi: "PAF जनगणना पंजीकरण" },
        wizard_desc: { en: 'Project Affected Family (PAF) enumeration and asset registration.', hi: 'परियोजना प्रभावित परिवार (पीएएफ) गणना और संपत्ति पंजीकरण।' },
        back_to_list: { en: 'Back to Register', hi: 'रजिस्टर पर वापस जाएं' },
        families_title: { en: 'PAF Families', hi: 'पीएएफ परिवार' },
        placeholder_summary: { en: 'PAF Census Summary (Drafting Phase)', hi: 'पीएएफ जनगणना सारांश (प्रारूपण चरण)' },
        placeholder_table: { en: 'PAF Families Table (Drafting Phase)', hi: 'पीएएफ परिवार तालिका (प्रारूपण चरण)' },
        loading_family: { en: 'Loading PAF family record...', hi: 'पीएएफ परिवार रिकॉर्ड लोड हो रहा है...' },
        back_to_register: { en: 'Back to Registry', hi: 'रजिस्टर पर वापस जाएं' },
        error_loading: { en: 'Failed to load record', hi: 'रिकॉर्ड लोड करने में विफल' },
        paf_id_label: { en: 'PAF ID:', hi: 'पीएएफ आईडी:' },
        project: { en: 'Project:', hi: 'परियोजना:' },
        registered: { en: 'Registered:', hi: 'पंजीकृत:' },
      },
      messages: {
        locked_success: { en: 'Census register locked and final FULL card generated!', hi: 'जनगणना रजिस्टर लॉक कर दिया गया और अंतिम पूर्ण कार्ड जनरेट हो गया!' },
        justification_saved: { en: 'Officer justification saved.', hi: 'अधिकारी औचित्य सहेजा गया।' },
        submit_success: { en: 'Census submitted successfully', hi: 'जनगणना सफलतापूर्वक जमा की गई' },
        import_success: { en: 'Agency census import initiated successfully', hi: 'एजेंसी जनगणना आयात सफलतापूर्वक प्रारंभ किया गया' },
      },
      guards: {
        pan_unverified: { en: 'PAN must be verified by officer', hi: 'पैन अधिकारी द्वारा सत्यापित होना चाहिए' },
        flagged_unjustified: { en: "Flagged post-notification structures require officer justification", hi: "अधिसूचना के बाद चिह्नित उपग्रह संरचनाओं के लिए अधिकारी का औचित्य आवश्यक है" },
      },
      card: {
        title_active: { en: 'Project Affected Family (PAF) Card', hi: 'परियोजना प्रभावित परिवार (पीएएफ) कार्ड' },
        title_pending: { en: 'PAF Identity Card (Pending Verification)', hi: 'पीएएफ पहचान पत्र (सत्यापन लंबित)' },
        version: { en: 'Version:', hi: 'संस्करण:' },
        head_name: { en: 'Family Head:', hi: 'परिवार का मुखिया:' },
        verified_members: { en: 'Members:', hi: 'सदस्य:' },
        assets_verified: { en: 'Assets:', hi: 'संपत्तियां:' },
        not_issued_desc: { en: 'Official Identity Card is generated automatically upon field survey submission and PAN verification. Final FULL card is locked at census completion.', hi: 'आधिकारिक पहचान पत्र फील्ड सर्वेक्षण जमा करने और पैन सत्यापन पर स्वचालित रूप से जनरेट होता है। जनगणना पूरी होने पर अंतिम पूर्ण कार्ड लॉक हो जाता है।' },
      },
      errors: {
        submit_failed: { en: 'Failed to submit census', hi: 'जनगणना जमा करने में विफल' },
        import_failed: { en: 'Failed to dispatch agency import', hi: 'एजेंसी आयात भेजने में विफल' },
      },
      submitting: { en: 'Submitting — please do not close or refresh…', hi: 'जमा किया जा रहा है — कृपया बंद या रीफ्रेश न करें…' },
      warnings: {
        flagged_assets_block_lock: { en: "One or more structures are flagged in the satellite baseline comparison. An Area Officer must record formal justification notes before this census record can be finalized.", hi: "उपग्रह आधार स्थिति तुलना में एक या अधिक संरचनाएं चिह्नित हैं। इस जनगणना अभिलेख को अंतिम रूप देने से पहले क्षेत्र अधिकारी को औपचारिक औचित्य नोट दर्ज करना होगा।" },
      },
      modals: {
        justification_title: { en: 'Officer Asset Justification', hi: 'अधिकारी संपत्ति औचित्य' },
        justification_desc: { en: 'Record formal officer justification for this flagged asset. Required to clear statutory lock blockers.', hi: 'इस चिह्नित संपत्ति के लिए औपचारिक अधिकारी औचित्य दर्ज करें। वैधानिक लॉक अवरोधकों को हटाने के लिए आवश्यक है।' },
      },
      pan: {
        verified: { en: 'PAN Verified', hi: 'पैन सत्यापित' },
        unverified: { en: 'PAN Unverified', hi: 'पैन असत्यापित' },
        checking: { en: 'Checking PAN...', hi: 'पैन जांचा जा रहा है...' },
        available: { en: 'PAN is valid & available', hi: 'पैन वैध और उपलब्ध है' },
        duplicate: { en: 'PAN is already registered in another PAF family', hi: 'पैन पहले से ही किसी अन्य पीएएफ परिवार में पंजीकृत है' },
        cross_project_warning: { en: 'PAN already exists in another project', hi: 'पैन पहले से ही किसी अन्य परियोजना में मौजूद है' },
      },
      stepper: {
        identification: { en: 'Identification', hi: 'पहचान' },
        members: { en: 'Members', hi: 'सदस्य' },
        assets: { en: 'Assets', hi: 'संपत्ति' },
        socioeconomic: { en: 'Socio-Economic', hi: 'सामाजिक-आर्थिक' },
      }
    },
    possession: {
      title: { en: 'Physical Possession', hi: 'भौतिक कब्ज़ा' },
      workspace_title: { en: 'Physical Possession Workspace', hi: 'भौतिक कब्ज़ा कार्यक्षेत्र' },
      list_title: { en: 'Possession Proposals', hi: 'कब्ज़ा प्रस्ताव' },
      dispatch: {
        title: { en: "Dispatch Field Team (Form-II Verification)", hi: "क्षेत्रीय दल रवाना करें (Form-II सत्यापन)" },
        button: { en: 'Dispatch Team', hi: 'टीम रवाना करें' },
        select_plots: { en: 'Select Plots for Possession', hi: 'कब्ज़े के लिए भूखंड चुनें' },
        officer: { en: 'Assigned Officer / Surveyor', hi: 'नामित अधिकारी / सर्वेक्षक' },
        success: { en: 'Field team successfully dispatched', hi: 'फील्ड टीम सफलतापूर्वक रवाना की गई' },
      },
      capture: {
        title: { en: 'Field Inspection & Boundary Capture', hi: 'फील्ड निरीक्षण एवं सीमांकन' },
        coordinates: { en: 'Boundary Coordinates', hi: 'सीमा निर्देशांक' },
        manual_entry: { en: 'Manual Coordinate Entry', hi: 'मैन्युअल निर्देशांक प्रविष्टि' },
        file_upload: { en: 'Upload Survey File (KML/GeoJSON/CSV)', hi: 'सर्वेक्षण फ़ाइल अपलोड करें' },
        use_location: { en: 'Fetch Current Location', hi: 'वर्तमान स्थान प्राप्त करें' },
        photos: { en: 'Evidence Photos', hi: 'साक्ष्य तस्वीरें' },
        structures: { en: 'PAF Census Structure Checklist', hi: 'पीएएफ जनगणना संरचना चेकलिस्ट' },
        submit: { en: 'Submit Field Inspection', hi: 'फील्ड निरीक्षण जमा करें' },
        success: { en: 'Field inspection recorded successfully', hi: 'फील्ड निरीक्षण सफलतापूर्वक दर्ज किया गया' },
      },
      collector: {
        title: { en: 'Record District Collector Sign-off', hi: 'जिला कलेक्टर हस्ताक्षर दर्ज करें' },
        name: { en: 'Collector Name', hi: 'कलेक्टर का नाम' },
        designation: { en: 'Designation', hi: 'पदनाम' },
        date: { en: 'Signed Date', hi: 'हस्ताक्षर तिथि' },
        memo_no: { en: 'Collector Memo No.', hi: 'कलेक्टर ज्ञापन संख्या' },
        proof: { en: 'Scanned Form-IV Stamp Document', hi: 'स्कैन किया गया फॉर्म-IV दस्तावेज़' },
        submit: { en: 'Record Collector Return', hi: 'कलेक्टर वापसी दर्ज करें' },
        success: { en: 'Collector sign-off recorded successfully', hi: 'कलेक्टर हस्ताक्षर सफलतापूर्वक दर्ज किए गए' },
      },
      lock: {
        title: { en: 'Sign & Lock Possession (Execute Form-IV)', hi: 'कब्ज़ा हस्ताक्षर एवं लॉक (फॉर्म-IV निष्पादन)' },
        manager_sign: { en: 'Mine Manager Signature / Text', hi: 'खान प्रबंधक हस्ताक्षर / विवरण' },
        submit: { en: 'Execute Form-IV & Lock Possession', hi: 'फॉर्म-IV निष्पादित करें एवं कब्ज़ा लॉक करें' },
        success: { en: 'Possession locked and Form-IV executed successfully', hi: 'कब्ज़ा लॉक किया गया और फॉर्म-IV सफलतापूर्वक निष्पादित किया गया' },
      },
      stages: {
        awaiting_dispatch: { en: 'Awaiting Dispatch', hi: 'रवानगी प्रतीक्षित' },
        dispatched: { en: 'Dispatched', hi: 'रवाना किया गया' },
        captured: { en: 'Captured', hi: 'निरीक्षित' },
        geotag_verified: { en: 'Geotag Verified', hi: 'जियोटैग सत्यापित' },
        signed_locked: { en: 'Signed & Locked', hi: 'हस्ताक्षरित एवं बंद' },
        incomplete: { en: 'Incomplete', hi: 'अपूर्ण' },
        rejected: { en: 'Rejected', hi: 'अस्वीकृत' },
      },
      status: {
        awaiting_dispatch: { en: 'Awaiting Dispatch', hi: 'रवानगी प्रतीक्षित' },
        dispatched: { en: 'Dispatched', hi: 'रवाना किया गया' },
        captured: { en: 'Captured', hi: 'निरीक्षित' },
        geotag_verified: { en: 'Geotag Verified', hi: 'जियोटैग सत्यापित' },
        signed_locked: { en: 'Signed & Locked', hi: 'हस्ताक्षरित एवं बंद' },
        incomplete: { en: 'Incomplete', hi: 'अपूर्ण' },
        rejected: { en: 'Rejected', hi: 'अस्वीकृत' },
      },
      gate: {
        title: { en: 'Unlock Gate Card', hi: 'अनलॉक गेट कार्ड' },
        unlocked: { en: 'Unlocked', hi: 'अनलॉक' },
        blocked: { en: 'Blocked', hi: 'अवरुद्ध' },
        award_published: { en: "Compensation Payroll Stage Award Published", hi: "मुआवज़ा भुगतान चरण अधिनिर्णय प्रकाशित" },
        award_pending: { en: "Compensation Payroll Stage Award Pending", hi: "मुआवज़ा भुगतान चरण अधिनिर्णय लंबित" },
        window_cleared: { en: '21-Day Objection Window Expired', hi: '21-दिवसीय आपत्ति अवधि समाप्त' },
        window_active: { en: '21-Day Objection Window Active', hi: '21-दिवसीय आपत्ति अवधि सक्रिय' },
        grievances: { en: 'Active Citizen Grievances', hi: 'सक्रिय नागरिक शिकायतें' },
        can_dispatch: { en: 'Ready for Field Dispatch', hi: 'फील्ड रवानगी के लिए तैयार' },
      },
      actions: {
        dispatch_field_team: { en: "Dispatch Field Team (Form-II Verification)", hi: "क्षेत्रीय दल रवाना करें (Form-II सत्यापन)" },
        web_field_capture: { en: 'Record Web Field Inspection', hi: 'वेब फील्ड निरीक्षण दर्ज करें' },
        verify_geotag: { en: "Verify Plot Boundary Coordinates", hi: "भूखंड सीमा निर्देशांक सत्यापित करें" },
        collector_sign: { en: 'Record Collector Sign-off', hi: 'कलेक्टर हस्ताक्षर दर्ज करें' },
        lock_possession: { en: 'Sign & Lock (Execute Form-IV)', hi: 'हस्ताक्षर एवं लॉक करें (फॉर्म-IV)' },
        supersede: { en: 'Supersede / Create Amendment', hi: 'अतिक्रमण / संशोधन बनाएं' },
        re_dispatch: { en: 'Re-dispatch Field Team', hi: 'फील्ड टीम पुनः रवाना करें' },
      },
      dialog: {
        collector_title: { en: 'Record District Collector Sign-Off (EXTERNAL_OFFLINE)', hi: 'जिला कलेक्टर हस्ताक्षर दर्ज करें (बाहरी ऑफलाइन)' },
        inspection_title: { en: 'Web Field Inspection & Boundary Demarcation', hi: 'वेब फील्ड निरीक्षण एवं सीमांकन' },
        supersede_title: { en: 'Supersede Possession Record', hi: 'कब्ज़ा रिकॉर्ड निरस्त / संशोधित करें' },
        dispatch_title: { en: 'Dispatch Field Demarcation Team', hi: 'सीमांकन टीम रवाना करें' },
      },
      table: {
        pillar_name: { en: 'Pillar / Mark', hi: 'स्तंभ / निशान' },
        lat: { en: 'Latitude (°N)', hi: 'अक्षांश (°उ)' },
        lon: { en: 'Longitude (°E)', hi: 'देशांतर (°पू)' },
        accuracy: { en: 'Accuracy (m)', hi: 'सटीकता (मीटर)' },
        remarks: { en: 'Remarks', hi: 'टिप्पणी' },
        actions: { en: 'Actions', hi: 'कार्रवाई' },
        structure_ref: { en: 'Structure Ref', hi: 'संरचना संदर्भ' },
        paf_family: { en: 'PAF Family Head', hi: 'पीएएफ परिवार मुखिया' },
        ground_status: { en: 'Ground Status', hi: 'ज़मीनी स्थिति' },
      },
      validation: {
        coords_required: { en: 'At least one coordinate point is required', hi: 'कम से कम एक निर्देशांक बिंदु आवश्यक है' },
        collector_proof_required: { en: 'Scanned Form-IV stamp copy is required', hi: 'स्कैन की गई फॉर्म-IV प्रति आवश्यक है' },
        collector_name_required: { en: 'Collector name is required', hi: 'कलेक्टर का नाम आवश्यक है' },
        reason_too_short: { en: 'Supersession reason must be at least 5 characters', hi: 'कारण कम से कम 5 अक्षरों का होना चाहिए' },
      },
      toasts: {
        geotag_verified_success: { en: 'Boundary geotag verified successfully', hi: 'सीमा जियोटैग सफलतापूर्वक सत्यापित किया गया' },
        collector_signed_success: { en: 'Collector sign-off recorded successfully', hi: 'कलेक्टर हस्ताक्षर सफलतापूर्वक दर्ज किए गए' },
        inspection_saved_success: { en: 'Field inspection recorded successfully', hi: 'फील्ड निरीक्षण सफलतापूर्वक दर्ज किया गया' },
        superseded_success: { en: 'Record superseded with new amendment', hi: 'नया संशोधन रिकॉर्ड सफलतापूर्वक बनाया गया' },
      },
    },
    ui: {
      list: {
        title: { en: 'Physical Possession Module', hi: 'भौतिक कब्ज़ा मॉड्यूल' },
        description: { en: 'Streamlined land possession: Direct step-by-step handover for DP & RFCTLARR, and statutory checklist verification for CBA Act parcels.', hi: 'सुव्यवस्थित भूमि कब्ज़ा: डीपी एवं आरएफसीटीएलएआरआर के लिए प्रत्यक्ष चरण-दर-चरण हस्तांतरण, और सीबीए अधिनियम भूखंडों के लिए वैधानिक चेकलिस्ट सत्यापन।' },
        action_direct: { en: 'Direct Possession (DP / RFCTLARR)', hi: 'प्रत्यक्ष कब्ज़ा (डीपी / आरएफसीटीएलएआरआर)' },
        action_create_cba: { en: 'Create CBA Possession Proposal', hi: 'सीबीए कब्ज़ा प्रस्ताव बनाएं' },
        kpi_total: { en: 'Total Acquisition & Possession Proposals', hi: 'कुल अधिग्रहण एवं कब्ज़ा प्रस्ताव' },
        kpi_total_desc: { en: 'Covering {area} acres across all project mines', hi: 'सभी परियोजना खानों में {area} एकड़ क्षेत्र शामिल' },
        kpi_possessed: { en: "Plots Fully Possessed", hi: "पूर्णतः कब्ज़े वाले भूखंड" },
        kpi_completion: { en: '{percent}% overall completion', hi: '{percent}% समग्र प्रगति' },
        kpi_zero: { en: '0%', hi: '0%' },
        kpi_pending: { en: 'Pending Plot Handover', hi: 'लंबित भूखंड हस्तांतरण' },
        kpi_pending_desc: { en: 'Awaiting physical boundary handover', hi: 'भौतिक सीमा हस्तांतरण प्रतीक्षित' },
        filter_search_placeholder: { en: 'Search by proposal code or mine title...', hi: 'प्रस्ताव कोड या खान शीर्षक से खोजें...' },
        filter_mode_aria: { en: 'Filter by statutory mode', hi: 'वैधानिक मोड के अनुसार फ़िल्टर करें' },
        filter_all_modes: { en: 'All Statutory Modes', hi: 'सभी वैधानिक मोड' },
        filter_mode_cba: { en: 'CBA Act 1957 (Mode 1)', hi: 'सीबीए अधिनियम 1957 (मोड 1)' },
        filter_mode_dp: { en: 'Direct Purchase (Mode 6)', hi: 'प्रत्यक्ष क्रय (मोड 6)' },
        filter_mode_rfctlarr: { en: 'RFCTLARR 2013 (Mode 2)', hi: 'आरएफसीटीएलएआरआर 2013 (मोड 2)' },
        filter_mode_other: { en: 'Other Modes (Govt/Forest)', hi: 'अन्य मोड (सरकारी/वन)' },
        filter_status_aria: { en: "Filter by processing status", hi: "प्रक्रिया स्थिति के अनुसार फ़िल्टर करें" },
        filter_all_statuses: { en: "All Processing Statuses", hi: "सभी प्रक्रिया स्थितियां" },
        empty: { en: 'No physical possession proposals found matching the filters.', hi: 'फ़िल्टर से मेल खाता कोई भौतिक कब्ज़ा प्रस्ताव नहीं मिला।' },
        error_load_list: { en: 'Failed to load possession list', hi: 'कब्ज़ा सूची लोड करने में विफल' },
        col_proposal: { en: 'Proposal', hi: 'प्रस्ताव' },
        col_mode: { en: 'Mode', hi: 'मोड' },
        col_plots: { en: 'Plots', hi: 'भूखंड' },
        col_possession_progress: { en: 'Possession Progress', hi: 'कब्ज़ा प्रगति' },
        col_area: { en: 'Area (Acres)', hi: 'क्षेत्र (एकड़)' },
        col_status: { en: 'Status', hi: 'स्थिति' },
        col_last_updated: { en: 'Last Updated', hi: 'अंतिम अद्यतन' },
        col_actions: { en: 'Actions', hi: 'कार्रवाई' },
        badge_cba_possession: { en: 'CBA Possession', hi: 'सीबीए कब्ज़ा' },
        mode_cba: { en: 'CBA (Mode 1)', hi: 'सीबीए (मोड 1)' },
        mode_dp: { en: 'Direct Purchase (Mode 6)', hi: 'प्रत्यक्ष क्रय (मोड 6)' },
        mode_rfctlarr: { en: 'RFCTLARR (Mode 2)', hi: 'आरएफसीटीएलएआरआर (मोड 2)' },
        mode_other: { en: 'Mode {mode}', hi: 'मोड {mode}' },
        pending_handover: { en: 'Pending handover', hi: 'हस्तांतरण लंबित' },
        action_direct_possess: { en: 'Direct Possess', hi: 'प्रत्यक्ष कब्ज़ा' },
        tooltip_direct_possess: { en: 'Direct physical possession without extra proposal', hi: 'अतिरिक्त प्रस्ताव के बिना प्रत्यक्ष भौतिक कब्ज़ा' },
        action_dispatch: { en: 'Dispatch', hi: 'रवाना करें' },
        tooltip_dispatch: { en: 'Dispatch field team for this CBA proposal', hi: 'इस सीबीए प्रस्ताव के लिए फील्ड टीम रवाना करें' },
        action_open: { en: 'Open', hi: 'खोलें' },
      },
      dispatch: {
        error_load_gate: { en: 'Failed to load unlock gate status', hi: 'अनलॉक गेट स्थिति लोड करने में विफल' },
        error_load_plots: { en: 'Failed to load plots', hi: 'भूखंड लोड करने में विफल' },
        validation_select_plot: { en: 'Select at least one plot to dispatch a field team', hi: 'फील्ड टीम रवाना करने के लिए कम से कम एक भूखंड चुनें' },
        validation_assign_officer: { en: 'Assign an officer / surveyor before dispatching', hi: 'रवाना करने से पहले अधिकारी / सर्वेक्षक नामित करें' },
        error_default: { en: 'Failed to dispatch field team', hi: 'फील्ड टीम रवाना करने में विफल' },
        success_title: { en: 'Field Team Dispatched Successfully', hi: 'फील्ड टीम सफलतापूर्वक रवाना की गई' },
        success_desc: { en: 'Possession record set to DISPATCHED. Field survey task assigned to mobile officer.', hi: 'कब्ज़ा रिकॉर्ड DISPATCHED पर सेट। मोबाइल अधिकारी को फील्ड सर्वेक्षण कार्य सौंपा गया।' },
        error_title: { en: 'Dispatch Blocked', hi: 'रवानगी अवरुद्ध' },
        title: { en: 'Dispatch Physical Possession Team', hi: 'भौतिक कब्ज़ा टीम रवाना करें' },
        description: { en: "Follow the 3-step statutory dispatch process per SOP §5.1 to deploy surveyor teams.", hi: "सर्वेक्षक दलों को तैनात करने के लिए SOP §5.1 के अनुसार 3-चरणीय वैधानिक रवानगी प्रक्रिया का पालन करें।" },
        step_gate: { en: 'Gate Check', hi: 'गेट जांच' },
        step_plots: { en: 'Select Plots & Form-II', hi: 'भूखंड चुनें एवं फॉर्म-II' },
        step_confirm: { en: 'Confirm', hi: 'पुष्टि करें' },
        gate_section_title: { en: 'Statutory Field Unlock Gate Status', hi: 'वैधानिक फील्ड अनलॉक गेट स्थिति' },
        gate_award_label: { en: "Compensation Payroll Stage Award", hi: "मुआवज़ा भुगतान चरण अधिनिर्णय" },
        gate_award_desc: { en: 'Award published by CMD', hi: 'सीएमडी द्वारा प्रकाशित पंचाट' },
        badge_published: { en: 'Published', hi: 'प्रकाशित' },
        badge_pending: { en: 'Pending', hi: 'लंबित' },
        gate_window_label: { en: '21-Day Public Window', hi: '21-दिवसीय सार्वजनिक अवधि' },
        gate_window_desc: { en: 'Form-III notice board & website hoisting', hi: 'फॉर्म-III सूचना पट्ट और वेबसाइट प्रदर्शन' },
        gate_window_cleared: { en: 'Cleared (0 Objections)', hi: 'स्वीकृत (0 आपत्तियां)' },
        gate_window_active: { en: 'Window Active', hi: 'अवधि सक्रिय' },
        gate_grievance_label: { en: 'Active Grievances & Objections', hi: 'सक्रिय शिकायतें एवं आपत्तियां' },
        gate_grievance_desc: { en: 'claims.grievance dispute check', hi: 'दावा शिकायत विवाद जांच' },
        gate_grievance_none: { en: '0 Open Disputes', hi: '0 खुले विवाद' },
        gate_grievance_open: { en: '{count} Open Disputes', hi: '{count} खुले विवाद' },
        gate_unlocked_title: { en: 'Possession Unlocked:', hi: 'कब्ज़ा अनलॉक:' },
        gate_unlocked_desc: { en: 'Statutory readiness criteria verified. Ready to select plots and dispatch field officers.', hi: 'वैधानिक तैयारी मानदंड सत्यापित। भूखंड चुनने और फील्ड अधिकारी रवाना करने के लिए तैयार।' },
        gate_locked_title: { en: 'Possession Locked — {count} Blockers Active', hi: 'कब्ज़ा लॉक — {count} अवरोधक सक्रिय' },
        plots_label: { en: 'Plots Ready for Physical Possession:', hi: 'भौतिक कब्ज़े के लिए तैयार भूखंड:' },
        plots_selected: { en: 'Selected: {count} plots ({area} acres)', hi: 'चयनित: {count} भूखंड ({area} एकड़)' },
        plots_empty: { en: 'No plot schedules found for this proposal. Defaulting to all scheduled plots.', hi: 'इस प्रस्ताव के लिए कोई भूखंड अनुसूची नहीं मिली। सभी निर्धारित भूखंडों को डिफ़ॉल्ट बनाया जा रहा है।' },
        col_plot_no: { en: 'Plot No', hi: 'भूखंड संख्या' },
        col_mouza: { en: 'Mouza', hi: 'मौज़ा' },
        col_area: { en: 'Area (ac)', hi: 'क्षेत्र (एकड़)' },
        col_status: { en: 'Status', hi: 'स्थिति' },
        prerequisites_title: { en: "Statutory Prerequisites Verified from Citizen Claims Stage:", hi: "नागरिक दावा चरण से सत्यापित वैधानिक पूर्व-शर्तें:" },
        form_ii_title: { en: "Form-II: 13-Point Land Use Certificate (Citizen Claims Stage)", hi: "Form-II: 13-बिंदु भूमि उपयोग प्रमाणपत्र (नागरिक दावा चरण)" },
        form_ii_desc: { en: "Issued in Citizen Claims Stage Title Scrutiny upon legal title clearance. Physical Possession Stage verifies completion before dispatch.", hi: "विधिक स्वत्व स्वीकृति पर नागरिक दावा चरण की स्वत्व जांच में जारी। भौतिक कब्ज़ा चरण रवानगी से पहले पूर्णता का सत्यापन करता है।" },
        form_ii_verified: { en: 'Verified & Signed', hi: 'सत्यापित एवं हस्ताक्षरित' },
        form_ii_signatories: { en: 'Signatories: Land Clerk · Surveyor · Mine Manager · Project Officer', hi: 'हस्ताक्षरकर्ता: भूमि क्लर्क · सर्वेक्षक · खान प्रबंधक · परियोजना अधिकारी' },
        form_iii_title: { en: "Form-III: 21-Day Public Notice & Objection Window (Citizen Claims Stage)", hi: "Form-III: 21-दिवसीय सार्वजनिक सूचना एवं आपत्ति अवधि (नागरिक दावा चरण)" },
        form_iii_desc: { en: 'Hoisted on ECL website & notice boards. 21-day window elapsed with zero active grievances.', hi: 'ईसीएल वेबसाइट और सूचना पट्टों पर प्रदर्शित। 21-दिवसीय अवधि बिना किसी सक्रिय शिकायत के पूरी हुई।' },
        form_iii_cleared: { en: 'Window Cleared (0 Disputes)', hi: 'अवधि स्वीकृत (0 विवाद)' },
        officer_label: { en: 'Assign to Field Surveyor / Officer:', hi: 'फील्ड सर्वेक्षक / अधिकारी नामित करें:' },
        officer_placeholder: { en: 'Select Field Surveyor / Officer...', hi: 'फील्ड सर्वेक्षक / अधिकारी चुनें...' },
        officer_mobile_hint: { en: 'The dispatched surveyor captures evidence from their own registered device (possession.mobile_device) when it reconnects.', hi: 'रवाया गया सर्वेक्षक पुनः कनेक्ट होने पर अपने पंजीकृत उपकरण (possession.mobile_device) से साक्ष्य एकत्र करता है।' },
        summary_title: { en: 'Dispatch Summary:', hi: 'रवानगी सारांश:' },
        summary_plots: { en: 'Target Plots:', hi: 'लक्षित भूखंड:' },
        summary_target_plots: { en: '{count} plots ({area} acres)', hi: '{count} भूखंड ({area} एकड़)' },
        summary_form_ii: { en: 'FORM-II Land Use Certificate:', hi: 'फॉर्म-II भूमि उपयोग प्रमाणपत्र:' },
        summary_form_ii_value: { en: "Verified (Issued by Citizen Claims Stage Title Scrutiny)", hi: "सत्यापित (नागरिक दावा चरण स्वत्व जांच द्वारा जारी)" },
        summary_form_iii: { en: 'FORM-III Public Notice:', hi: 'फॉर्म-III सार्वजनिक सूचना:' },
        summary_form_iii_value: { en: 'Cleared (21d Window · 0 Grievances)', hi: 'स्वीकृत (21 दिवसीय अवधि · 0 शिकायतें)' },
        summary_officer: { en: 'Assigned Field Officer:', hi: 'नामित फील्ड अधिकारी:' },
        summary_not_selected: { en: 'Not selected', hi: 'चयनित नहीं' },
        summary_mode: { en: 'Statutory Mode:', hi: 'वैधानिक मोड:' },
        summary_mode_default: { en: 'Coal Bearing Areas (CBA) Act, 1957', hi: 'कोल बेयरिंग एरियाज़ (सीबीए) अधिनियम, 1957' },
        summary_post_capture: { en: 'Post-Capture Requirement:', hi: 'कब्ज़े के बाद की आवश्यकता:' },
        summary_post_capture_value: { en: 'Form-IV Collector Signature (Paper/₹10 Stamp)', hi: 'फॉर्म-IV कलेक्टर हस्ताक्षर (कागज़/₹10 स्टांप)' },
        offline_warning: { en: "Field officer will receive an offline survey package containing boundary maps and PAF census structure profiles.", hi: "क्षेत्रीय अधिकारी को सीमा मानचित्र और PAF जनगणना संरचना विवरण सहित एक ऑफ़लाइन सर्वेक्षण पैकेज प्राप्त होगा।" },
        btn_back: { en: 'Back', hi: 'वापस' },
        btn_cancel: { en: 'Cancel', hi: 'रद्द करें' },
        btn_next: { en: 'Next', hi: 'आगे' },
        btn_dispatch: { en: 'Dispatch Team →', hi: 'टीम रवाना करें →' },
        all_plots: { en: 'All', hi: 'सभी' },
      },
      collector_sign: {
        file_attached: { en: 'Attached signed Form-IV copy: {name}', hi: 'हस्ताक्षरित फॉर्म-IV प्रति संलग्न: {name}' },
        error_proof_required: { en: 'Please attach the scanned copy of the signed Form-IV', hi: 'कृपया हस्ताक्षरित फॉर्म-IV की स्कैन की गई प्रति संलग्न करें' },
        error_name_required: { en: 'Collector name is required', hi: 'कलेक्टर का नाम आवश्यक है' },
        error_default: { en: 'Failed to record Collector signature', hi: 'कलेक्टर हस्ताक्षर दर्ज करने में विफल' },
        error_toast: { en: 'Error recording Collector signature', hi: 'कलेक्टर हस्ताक्षर दर्ज करने में त्रुटि' },
        success: { en: 'Collector sign-off recorded successfully', hi: 'कलेक्टर हस्ताक्षर सफलतापूर्वक दर्ज किए गए' },
        title: { en: 'Record District Collector Sign-Off (EXTERNAL_OFFLINE)', hi: 'जिला कलेक्टर हस्ताक्षर दर्ज करें (बाहरी ऑफ़लाइन)' },
        description: { en: 'Enter endorsement details from the physical Form-IV executed on ₹10 stamp paper and attach the scanned return copy.', hi: '₹10 स्टांप पेपर पर निष्पादित भौतिक फॉर्म-IV के पृष्ठांकन विवरण दर्ज करें और स्कैन की गई वापसी प्रति संलग्न करें।' },
        label_memo_no: { en: 'Collector Endorsement Memo No.', hi: 'कलेक्टर पृष्ठांकन ज्ञापन संख्या' },
        placeholder_memo_no: { en: 'e.g. DM/LA/2026/894', hi: 'उदा. DM/LA/2026/894' },
        label_date: { en: 'Endorsement Date', hi: 'पृष्ठांकन तिथि' },
        label_name: { en: 'Signatory Officer Name', hi: 'हस्ताक्षरकर्ता अधिकारी का नाम' },
        placeholder_name: { en: 'Full name of District Collector / ADM (LA)', hi: 'जिला कलेक्टर / एडीएम (एलए) का पूरा नाम' },
        label_designation: { en: 'Official Designation', hi: 'आधिकारिक पदनाम' },
        placeholder_designation: { en: 'Designation & District Jurisdiction', hi: 'पदनाम एवं जिला क्षेत्राधिकार' },
        label_proof: { en: 'Scanned Form-IV Stamp Copy (PDF / Scan Image)', hi: 'स्कैन की गई फॉर्म-IV स्टांप प्रति (पीडीएफ / स्कैन छवि)' },
        btn_replace_file: { en: 'Replace File', hi: 'फ़ाइल बदलें' },
        btn_upload: { en: 'Upload Scanned Copy', hi: 'स्कैन की गई प्रति अपलोड करें' },
        label_remarks: { en: 'Additional Remarks / Endorsement Notes', hi: 'अतिरिक्त टिप्पणियां / पृष्ठांकन नोट्स' },
        placeholder_remarks: { en: 'Any conditions or remarks recorded on the physical deed...', hi: 'भौतिक विलेख पर दर्ज कोई शर्त या टिप्पणी...' },
        btn_cancel: { en: 'Cancel', hi: 'रद्द करें' },
        btn_submitting: { en: 'Recording Sign-off...', hi: 'हस्ताक्षर दर्ज हो रहे हैं...' },
        btn_submit: { en: 'Record Collector Sign-off', hi: 'कलेक्टर हस्ताक्षर दर्ज करें' },
      },
      documents: {
        form_ii_title: { en: "Form-II: 13-Point Land Use Certificate (Citizen Claims Stage)", hi: "Form-II: 13-बिंदु भूमि उपयोग प्रमाणपत्र (नागरिक दावा चरण)" },
        form_ii_description: { en: "Generated and certified during Citizen Claims Stage Title Scrutiny upon legal clearance. Verified at Physical Possession Stage as a statutory dispatch prerequisite.", hi: "विधिक स्वीकृति पर नागरिक दावा चरण की स्वत्व जांच के दौरान तैयार एवं प्रमाणित। भौतिक कब्ज़ा चरण में वैधानिक रवानगी पूर्व-शर्त के रूप में सत्यापित।" },
        badge_verified_m3: { en: "Verified in Citizen Claims Stage (Signed)", hi: "नागरिक दावा चरण में सत्यापित (हस्ताक्षरित)" },
        badge_pending_m3: { en: "Pending in Citizen Claims Stage", hi: "नागरिक दावा चरण में लंबित" },
        form_ii_instance_label: { en: "Citizen Claims Stage Reference Number", hi: "नागरिक दावा चरण संदर्भ संख्या" },
        form_ii_instance_fallback: { en: "Referenced from Citizen Claims Stage Title Scrutiny file", hi: "नागरिक दावा चरण की स्वत्व जांच फ़ाइल से संदर्भित" },
        btn_preview_form_ii: { en: 'Preview Form-II', hi: 'फॉर्म-II पूर्वावलोकन' },
        form_ii_boundary_label: { en: 'Statutory Boundary:', hi: 'वैधानिक सीमा:' },
        form_ii_boundary_desc: { en: "Physical Possession Stage does not generate Form-II. It verifies certified completion by Land Clerk, Surveyor, Mine Manager, and Project Officer prior to field dispatch.", hi: "भौतिक कब्ज़ा चरण Form-II तैयार नहीं करता। यह क्षेत्रीय रवानगी से पहले भूमि लिपिक, सर्वेक्षक, खान प्रबंधक और परियोजना अधिकारी द्वारा प्रमाणित पूर्णता का सत्यापन करता है।" },
        form_iii_title: { en: "Form-III: 21-Day Public Notice & Transparency Clearance (Citizen Claims Stage)", hi: "Form-III: 21-दिवसीय सार्वजनिक सूचना एवं पारदर्शिता स्वीकृति (नागरिक दावा चरण)" },
        form_iii_description: { en: 'Published on ECL website and local colliery notice boards post-AGM approval. Mandates 21-day objection window with zero active disputes.', hi: 'एजीएम अनुमोदन के बाद ईसीएल वेबसाइट और स्थानीय कोलियरी सूचना पट्टों पर प्रकाशित। 21-दिवसीय आपत्ति अवधि अनिवार्य, बिना किसी सक्रिय विवाद के।' },
        badge_window_cleared: { en: '21d Window Cleared', hi: '21 दिवसीय अवधि स्वीकृत' },
        badge_window_active: { en: '21d Window Active', hi: '21 दिवसीय अवधि सक्रिय' },
        badge_grievances_none: { en: '0 Active Grievances', hi: '0 सक्रिय शिकायतें' },
        badge_grievances_count: { en: '{count} Active Grievances', hi: '{count} सक्रिय शिकायतें' },
        form_iii_ref_label: { en: 'Publication Traceability Reference', hi: 'प्रकाशन अनुरेखण संदर्भ' },
        badge_objection_expired: { en: 'Public Objection Period Expired', hi: 'सार्वजनिक आपत्ति अवधि समाप्त' },
        form_iv_title: { en: "Form-IV: Handing cum Taking Physical Possession Certificate (Physical Possession Stage)", hi: "Form-IV: भौतिक कब्ज़ा सौंपने एवं लेने का प्रमाणपत्र (भौतिक कब्ज़ा चरण)" },
        form_iv_description: { en: "Primary statutory certificate of the Physical Possession Stage. Executed on ₹10 non-judicial stamp paper with Mine Manager digital signature and District Collector physical return.", hi: "भौतिक कब्ज़ा चरण का मुख्य वैधानिक प्रमाणपत्र। ₹10 गैर-न्यायिक स्टांप पेपर पर खान प्रबंधक के डिजिटल हस्ताक्षर और जिला कलेक्टर की भौतिक वापसी के साथ निष्पादित।" },
        badge_signed_locked: { en: 'Signed & Locked (Immutable)', hi: 'हस्ताक्षरित एवं लॉक (अपरिवर्तनीय)' },
        badge_m5_generated: { en: "Physical Possession Stage Generated Document", hi: "भौतिक कब्ज़ा चरण में तैयार दस्तावेज़" },
        manager_sig_label: { en: 'Mine Manager Digital Signature', hi: 'खान प्रबंधक डिजिटल हस्ताक्षर' },
        badge_signed: { en: 'Signed', hi: 'हस्ताक्षरित' },
        badge_pending: { en: 'Pending', hi: 'लंबित' },
        manager_signatory: { en: 'Signatory: {name}', hi: 'हस्ताक्षरकर्ता: {name}' },
        manager_signatory_fallback: { en: 'Awaiting Mine Manager sign-off', hi: 'खान प्रबंधक हस्ताक्षर प्रतीक्षित' },
        collector_sig_label: { en: 'District Collector Physical Signature', hi: 'जिला कलेक्टर भौतिक हस्ताक्षर' },
        badge_recorded_paper: { en: 'Recorded from Paper', hi: 'कागज़ से दर्ज' },
        badge_external_offline: { en: 'External Offline', hi: 'बाहरी ऑफ़लाइन' },
        collector_name: { en: 'Collector Name: {name}', hi: 'कलेक्टर का नाम: {name}' },
        collector_name_fallback: { en: 'Recorded upon physical return', hi: 'भौतिक वापसी पर दर्ज' },
        collector_proof_attached: { en: 'Scanned Paper Execution Proof Attached', hi: 'स्कैन किया गया कागज़ी निष्पादन प्रमाण संलग्न' },
        form_iv_instance_label: { en: "Form-IV Document Reference", hi: "Form-IV दस्तावेज़ संदर्भ" },
        btn_view_form_iv: { en: 'View Form-IV', hi: 'फॉर्म-IV देखें' },
      },
      overview: {
        kpi_total: { en: 'Total Scheduled Plots', hi: 'कुल निर्धारित भूखंड' },
        kpi_total_desc: { en: 'Plots in acquisition proposal', hi: 'अधिग्रहण प्रस्ताव में भूखंड' },
        kpi_possessed: { en: 'Plots Possessed', hi: 'कब्ज़े वाले भूखंड' },
        kpi_completion: { en: '{percent}% complete', hi: '{percent}% पूर्ण' },
        kpi_pending: { en: 'Plots Pending', hi: 'लंबित भूखंड' },
        kpi_pending_desc: { en: 'Awaiting physical survey / vacation', hi: 'भौतिक सर्वेक्षण / अधिग्रहण प्रतीक्षित' },
        kpi_gate: { en: 'Field Unlock Gate', hi: 'फील्ड अनलॉक गेट' },
        gate_unlocked: { en: 'Unlocked', hi: 'अनलॉक' },
        gate_blocked: { en: 'Blocked', hi: 'अवरुद्ध' },
        gate_mode_fallback: { en: 'Evaluating acquisition mode', hi: 'अधिग्रहण मोड का मूल्यांकन' },
        gate_card_title: { en: 'Statutory Field Dispatch Gate Evaluation (SOP §5.1)', hi: 'वैधानिक फील्ड रवानगी गेट मूल्यांकन (एसओपी §5.1)' },
        gate_card_desc: { en: 'Physical possession field teams cannot be deployed until statutory publication, public transparency, and dispute clearances pass.', hi: 'जब तक वैधानिक प्रकाशन, सार्वजनिक पारदर्शिता और विवाद स्वीकृतियां पूरी न हों, भौतिक कब्ज़ा फील्ड टीमें तैनात नहीं की जा सकतीं।' },
        gate_award_label: { en: 'Compensation Award', hi: 'मुआवजा पंचाट' },
        gate_award_desc: { en: "Compensation Payroll Stage Award published by CMD", hi: "CMD द्वारा प्रकाशित मुआवज़ा भुगतान चरण अधिनिर्णय" },
        badge_published: { en: 'Published', hi: 'प्रकाशित' },
        badge_pending: { en: 'Pending', hi: 'लंबित' },
        gate_window_label: { en: '21-Day Window', hi: '21-दिवसीय अवधि' },
        gate_window_desc: { en: 'Form-III website & notice board', hi: 'फॉर्म-III वेबसाइट एवं सूचना पट्ट' },
        badge_window_cleared: { en: 'Cleared', hi: 'स्वीकृत' },
        badge_window_active: { en: 'Active Window', hi: 'सक्रिय अवधि' },
        gate_grievance_label: { en: 'Active Grievances', hi: 'सक्रिय शिकायतें' },
        gate_grievance_desc: { en: 'Claims dispute & objection count', hi: 'दावा विवाद एवं आपत्ति गणना' },
        badge_grievances_none: { en: '0 Disputes', hi: '0 विवाद' },
        badge_grievances_open: { en: '{count} Open', hi: '{count} खुले' },
        blockers_title: { en: 'Dispatch Blockers Detected:', hi: 'रवानगी अवरोधक पाए गए:' },
        plots_title: { en: 'Scheduled Plot Possession Status', hi: 'निर्धारित भूखंड कब्ज़ा स्थिति' },
        plots_desc: { en: 'Individual plot handover progress, statutory possession statuses, and un-vacated family blockers.', hi: 'व्यक्तिगत भूखंड हस्तांतरण प्रगति, वैधानिक कब्ज़ा स्थितियां और खाली न किए गए परिवार अवरोधक।' },
        col_plot_no: { en: 'Plot No', hi: 'भूखंड संख्या' },
        col_mouza: { en: 'Mouza & J.L. No', hi: 'मौज़ा एवं जे.एल. संख्या' },
        col_area: { en: 'Area (Acres)', hi: 'क्षेत्र (एकड़)' },
        col_status: { en: 'Possession Status', hi: 'कब्ज़ा स्थिति' },
        empty_loading: { en: 'Loading plot records…', hi: 'भूखंड रिकॉर्ड लोड हो रहे हैं…' },
        empty_none: { en: "No plot records on this proposal's land schedule yet. Add plots in Land Acquisition Stage to schedule possession.", hi: "इस प्रस्ताव की भूमि अनुसूची में अभी कोई भूखंड अभिलेख नहीं है। कब्ज़ा निर्धारित करने के लिए भूमि अर्जन चरण में भूखंड जोड़ें।" },
      },
      workspace: {
        toast_geotag_verified: { en: 'Boundary geotag verified successfully. Advanced to GEOTAG_VERIFIED.', hi: 'सीमा जियोटैग सफलतापूर्वक सत्यापित। GEOTAG_VERIFIED पर अग्रसर।' },
        error_no_record: { en: 'No active possession record to verify', hi: 'सत्यापित करने के लिए कोई सक्रिय कब्ज़ा रिकॉर्ड नहीं' },
        error_geotag_default: { en: 'Failed to verify boundary geotag', hi: 'सीमा जियोटैग सत्यापित करने में विफल' },
        plots_possessed: { en: '{possessed} / {total} plots possessed', hi: '{possessed} / {total} भूखंड कब्ज़े में' },
        ref: { en: 'Ref: {id}', hi: 'संदर्भ: {id}' },
        btn_direct_possession: { en: 'Direct Physical Possession', hi: 'प्रत्यक्ष भौतिक कब्ज़ा' },
        terminal_title: { en: "Possession Signed & Finalized", hi: "कब्ज़ा हस्ताक्षरित एवं अंतिम" },
        terminal_badge: { en: 'Record Locked', hi: 'रिकॉर्ड लॉक' },
        terminal_desc_before: { en: 'Statutory possession certificate Form-IV executed on ₹10 stamp paper by Mine Manager and District Collector. Plot schedules are locked with status', hi: 'खान प्रबंधक और जिला कलेक्टर द्वारा ₹10 स्टांप पेपर पर निष्पादित वैधानिक कब्ज़ा प्रमाणपत्र फॉर्म-IV। भूखंड अनुसूचियां स्थिति के साथ लॉक हैं' },
        locked_status: { en: "Possession Taken", hi: "कब्ज़ा लिया गया" },
        terminal_desc_after: { en: '. Any future boundary corrections require a new legal record referencing this record via', hi: '। भविष्य में कोई भी सीमा सुधार इस रिकॉर्ड को संदर्भित करते हुए नया कानूनी रिकॉर्ड आवश्यक करेगा:' },
        field_superseded_by: { en: 'superseded_by', hi: 'superseded_by' },
        terminal_m8: { en: "Disbursement Stage Payment Clearance Unlocked", hi: "संवितरण चरण भुगतान स्वीकृति सक्रिय" },
        terminal_m2: { en: "Land Acquisition Stage CBA Act 1957 Section 11 Vesting Cleared", hi: "भूमि अर्जन चरण CBA Act 1957 धारा 11 निहित शर्त स्वीकृत" },
        terminal_m9: { en: "Employment Stage & R&R Stage Ready", hi: "रोज़गार चरण एवं R&R चरण तैयार" },
        tab_overview: { en: 'Overview & Gates', hi: 'अवलोकन एवं गेट' },
        tab_cba_checklist: { en: 'CBA Checklist', hi: 'सीबीए चेकलिस्ट' },
        tab_evidence: { en: 'GPS & Evidence', hi: 'जीपीएस एवं साक्ष्य' },
        tab_structures: { en: 'Structures (PAF)', hi: 'संरचनाएं (पीएएफ)' },
        tab_documents: { en: 'Documents (II & IV)', hi: 'दस्तावेज़ (II एवं IV)' },
        gate_card_title: { en: 'Unlock Gate Card', hi: 'अनलॉक गेट कार्ड' },
        badge_unlocked: { en: 'Unlocked', hi: 'अनलॉक' },
        badge_blocked: { en: 'Blocked', hi: 'अवरुद्ध' },
        gate_award: { en: "Compensation Award:", hi: "मुआवज़ा अधिनिर्णय:" },
        gate_window: { en: '21-Day Window:', hi: '21-दिवसीय अवधि:' },
        gate_window_expired: { en: 'Expired (0 Obj)', hi: 'समाप्त (0 आपत्ति)' },
        gate_window_active: { en: 'Active Window', hi: 'सक्रिय अवधि' },
        gate_grievances: { en: 'Grievances:', hi: 'शिकायतें:' },
        grievances_none: { en: '0 Open', hi: '0 खुले' },
        grievances_open: { en: '{count} Open', hi: '{count} खुले' },
        btn_open_dispatch_wizard: { en: "Open Field Team Dispatch", hi: "क्षेत्रीय दल रवानगी प्रपत्र खोलें" },
        desk_actions_title: { en: 'Possession Desk Actions', hi: 'कब्ज़ा डेस्क कार्रवाइयां' },
        btn_direct_step: { en: 'Direct Physical Possession (Step-by-Step)', hi: 'प्रत्यक्ष भौतिक कब्ज़ा (चरण-दर-चरण)' },
        btn_record_inspection: { en: 'Record Field Inspection', hi: 'फील्ड निरीक्षण दर्ज करें' },
        btn_verify_geotag: { en: 'Verify Boundary Geotag', hi: 'सीमा जियोटैग सत्यापित करें' },
        btn_collector_sign: { en: 'Record Collector Sign-off', hi: 'कलेक्टर हस्ताक्षर दर्ज करें' },
        btn_sign_lock: { en: 'Sign & Lock (Execute Form-IV)', hi: 'हस्ताक्षर एवं लॉक (फॉर्म-IV निष्पादित करें)' },
        mode_fallback: { en: 'Land Acquisition', hi: 'भूमि अधिग्रहण' },
      },
    },
    pages: {
      metadata: {
        paf_census: { en: 'PAF Census Register | COALRR', hi: 'पीएएफ जनगणना रजिस्टर | COALRR' },
        payrolls: { en: 'Compensation Payroll | COALRR', hi: 'मुआवज़ा पेरोल | COALRR' },
      },
      placeholder_summary: { en: 'PAF Census Summary (Drafting Phase)', hi: 'पीएएफ जनगणना सारांश (प्रारूपण चरण)' },
      placeholder_table: { en: 'PAF Families Table (Drafting Phase)', hi: 'पीएएफ परिवार तालिका (प्रारूपण चरण)' },
    },
    auth: {
      portal_ecl: { en: 'ECL Official Portal', hi: 'ईसीएल आधिकारिक पोर्टल' },
      portal_public: { en: 'Public Citizen', hi: 'सार्वजनिक नागरिक' },
      citizen_login: { en: 'Citizen Login', hi: 'नागरिक लॉगिन' },
      citizen_register: { en: 'New Registration', hi: 'नया पंजीकरण' },
      official_email: { en: 'Official Email', hi: 'आधिकारिक ईमेल' },
      password: { en: 'Password', hi: 'पासवर्ड' },
      forgot_password: { en: 'Forgot password?', hi: 'पासवर्ड भूल गए?' },
      demo_credentials_hint: { en: "Demo credentials: password demo1234 for all registered officers.", hi: "डेमो प्रवेश विवरण: सभी पंजीकृत अधिकारियों के लिए पासवर्ड demo1234 है।" },
      demo_accounts: { en: 'Demo accounts:', hi: 'डेमो खाते:' },
      sign_in_ecl: { en: 'Sign in to ECL Portal', hi: 'ईसीएल पोर्टल में साइन इन करें' },
      step_mobile: { en: 'Mobile', hi: 'मोबाइल' },
      step_pan_dob: { en: 'PAN & DOB', hi: 'पैन एवं जन्मतिथि' },
      step_confirm: { en: 'Confirm', hi: 'पुष्टि करें' },
      mobile_verification: { en: 'Mobile Verification', hi: 'मोबाइल सत्यापन' },
      mobile_desc: { en: 'Enter your active 10-digit mobile number to receive an instant authentication OTP.', hi: 'त्वरित प्रमाणीकरण ओटीपी प्राप्त करने के लिए अपना 10 अंकों का सक्रिय मोबाइल नंबर दर्ज करें।' },
      mobile_number: { en: 'Mobile Number', hi: 'मोबाइल नंबर' },
      digits_required: { en: '10 digits required', hi: '10 अंक आवश्यक' },
      enter_received_otp: { en: 'Enter Received OTP', hi: 'प्राप्त ओटीपी दर्ज करें' },
      sent_to_mobile: { en: 'Sent to +91 {mobile}', hi: '+91 {mobile} पर भेजा गया' },
      send_otp_btn: { en: 'Send Verification OTP', hi: 'सत्यापन ओटीपी भेजें' },
      verify_otp_continue: { en: 'Verify OTP & Continue', hi: 'ओटीपी सत्यापित करें एवं आगे बढ़ें' },
      verified_mobile: { en: 'Verified Mobile:', hi: 'सत्यापित मोबाइल:' },
      edit: { en: 'Edit', hi: 'संपादित करें' },
      itd_pan: { en: 'Income Tax Department PAN', hi: 'आयकर विभाग पैन' },
      govt_of_india: { en: 'GOVT OF INDIA', hi: 'भारत सरकार' },
      pan_label: { en: 'Permanent Account Number (PAN)', hi: 'स्थायी खाता संख्या (पैन)' },
      pan_format_hint: { en: 'Format: 5 letters, 4 numbers, 1 letter (e.g. ABCDE1234F)', hi: 'प्रारूप: 5 अक्षर, 4 अंक, 1 अक्षर (उदा. ABCDE1234F)' },
      dob_label: { en: 'Date of Birth (DOB as per PAN)', hi: 'जन्मतिथि (पैन के अनुसार)' },
      btn_back: { en: 'Back', hi: 'वापस' },
      fetch_kyc_btn: { en: 'Fetch Official KYC Record', hi: 'आधिकारिक केवाईसी विवरण प्राप्त करें' },
      kyc_verified_title: { en: 'KYC Verified Successfully', hi: 'केवाईसी सफलतापूर्वक सत्यापित' },
      kyc_verified_desc: { en: 'Official Land Records & ITD database match found.', hi: 'आधिकारिक भूमि अभिलेख एवं आईटीडी डेटाबेस से मिलान प्राप्त हुआ।' },
      legal_full_name: { en: 'Legal Full Name', hi: 'कानूनी पूरा नाम' },
      verified_via_pan: { en: 'Verified via PAN', hi: 'पैन द्वारा सत्यापित' },
      enter_legal_name: { en: 'Enter your full legal name', hi: 'अपना पूरा कानूनी नाम दर्ज करें' },
      father_husband_name: { en: 'Father / Husband Name', hi: 'पिता / पति का नाम' },
      enter_father_husband: { en: 'Enter father or husband name', hi: 'पिता या पति का नाम दर्ज करें' },
      gender: { en: 'Gender', hi: 'लिंग' },
      gender_male: { en: 'Male', hi: 'पुरुष' },
      gender_female: { en: 'Female', hi: 'महिला' },
      gender_other: { en: 'Other', hi: 'अन्य' },
      pan_summary: { en: 'Permanent Account Number (PAN):', hi: 'स्थायी खाता संख्या (पैन):' },
      dob_summary: { en: 'Date of Birth:', hi: 'जन्मतिथि:' },
      dpdp_declaration: { en: 'I declare under DPDP Act that the PAN, Date of Birth, and mobile number provided are true, correct, and belong to me.', hi: 'मैं डीपीडीपी अधिनियम के तहत घोषणा करता/करती हूँ कि प्रदान किया गया पैन, जन्मतिथि और मोबाइल नंबर सत्य, सही और मेरे हैं।' },
      confirm_register_btn: { en: 'Confirm & Register', hi: 'पुष्टि करें एवं पंजीकरण करें' },
      already_have_account: { en: 'Already have an account?', hi: 'क्या आपके पास पहले से खाता है?' },
      sign_in_mobile_otp: { en: 'Sign In with Mobile OTP', hi: 'मोबाइल ओटीपी से साइन इन करें' },
      public_citizen_login: { en: 'Public Citizen Login', hi: 'सार्वजनिक नागरिक लॉगिन' },
      citizen_login_desc: { en: 'Enter your registered 10-digit mobile number to log in via one-time password (OTP).', hi: 'वन-टाइम पासवर्ड (ओटीपी) के माध्यम से लॉगिन करने के लिए अपना पंजीकृत 10 अंकों का मोबाइल नंबर दर्ज करें।' },
      registered_mobile_number: { en: 'Registered Mobile Number', hi: 'पंजीकृत मोबाइल नंबर' },
      direct_otp_auth: { en: 'Direct OTP authentication', hi: 'प्रत्यक्ष ओटीपी प्रमाणीकरण' },
      continue_to_otp: { en: 'Continue to OTP', hi: 'ओटीपी के लिए आगे बढ़ें' },
      new_citizen_prompt: { en: 'New land owner / citizen?', hi: 'नए भूमि स्वामी / नागरिक?' },
      register_3_steps: { en: 'Register in 3 easy steps', hi: '3 आसान चरणों में पंजीकरण करें' },
      reset_password_title: { en: 'Reset Password', hi: 'पासवर्ड रीसेट करें' },
      reset_password_desc: { en: 'Enter your email to receive a password reset link.', hi: 'पासवर्ड रीसेट लिंक प्राप्त करने के लिए अपना ईमेल दर्ज करें।' },
      send_reset_link_btn: { en: 'Send Reset Link', hi: 'रीसेट लिंक भेजें' },
      back_to_login: { en: 'Back to Login', hi: 'लॉगिन पर वापस जाएं' },
      verification_required_title: { en: 'Verification Required', hi: 'सत्यापन आवश्यक' },
      otp_verification_desc: { en: 'Please enter the 6-digit OTP sent to your contact.', hi: 'कृपया अपने संपर्क पर भेजा गया 6 अंकों का ओटीपी दर्ज करें।' },
      code_expires_in: { en: 'Code expires in {time}', hi: 'कोड की वैधता {time} में समाप्त होगी' },
      code_expired: { en: 'Code expired. Please request a new one.', hi: 'कोड की वैधता समाप्त हो गई है। कृपया नया कोड अनुरोध करें।' },
      verify_sign_in_btn: { en: 'Verify & Sign In', hi: 'सत्यापित करें एवं साइन इन करें' },
      resend_otp: { en: 'Resend OTP', hi: 'ओटीपी पुनः भेजें' },
      resend_cooldown: { en: 'Resend available in {seconds}s', hi: '{seconds}s में पुनः भेजना उपलब्ध' },
      back_to_login_link: { en: 'Back to login', hi: 'लॉगिन पर वापस जाएं' },
      portal_spec_footnote: { en: 'Two portals per spec §1: ECL Internal (Unit/Area/HQ officers) & Public Citizen (landowners/nominees).', hi: 'विनिर्देश §1 के अनुसार दो पोर्टल: ईसीएल आंतरिक (यूनिट/क्षेत्र/मुख्यालय अधिकारी) एवं सार्वजनिक नागरिक (भूमि स्वामी/नामित व्यक्ति)।' },
    }
  }

  // Additional 498 application translation keys synchronized across all 20 modules
  const additionalTranslations: Record<string, Record<string, { en: string; hi: string }>> = {
  "audit": {
    "metadata_title": {
      "en": "Audit Logs | COALRR",
      "hi": "ऑडिट लॉग्स | COALRR"
    },
    "metadata_desc": {
      "en": "Immutable audit trail of system activities",
      "hi": "सिस्टम गतिविधियों का अपरिवर्तनीय ऑडिट ट्रेल"
    },
    "title": {
      "en": "Audit Logs",
      "hi": "ऑडिट लॉग्स"
    },
    "desc": {
      "en": "Immutable system audit logs and activity trail",
      "hi": "अपरिवर्तनीय सिस्टम ऑडिट लॉग्स और गतिविधि ट्रेल"
    },
    "loading": {
      "en": "Loading audit logs…",
      "hi": "ऑडिट लॉग्स लोड हो रहे हैं…"
    }
  },
  "localization": {
    "metadata_title": {
      "en": "Localization & Languages | COALRR",
      "hi": "स्थानीयकरण एवं भाषाएं | COALRR"
    },
    "title": {
      "en": "Localization & Languages",
      "hi": "स्थानीयकरण एवं भाषाएं"
    },
    "desc": {
      "en": "Manage UI translations, locales, and linguistic keys",
      "hi": "यूआई अनुवाद, भाषाएं और भाषाई कुंजियां प्रबंधित करें"
    },
    "tab_translations": {
      "en": "Translations",
      "hi": "अनुवाद"
    },
    "tab_languages": {
      "en": "Languages",
      "hi": "भाषाएं"
    }
  },
  "master_data": {
    "title": {
      "en": "Master Data Management",
      "hi": "मास्टर डेटा प्रबंधन"
    },
    "desc": {
      "en": "Manage lookup tables, dictionaries, and statutory parameters",
      "hi": "लुकअप तालिकाएं, शब्दकोश और वैधानिक पैरामीटर प्रबंधित करें"
    }
  },
  "errors": {
    "load_master_table": {
      "en": "Failed to load master table:",
      "hi": "मास्टर तालिका लोड करने में विफल:"
    },
    "load_roles": {
      "en": "Failed to load roles and permission profiles",
      "hi": "भूमिकाएं और अनुमति प्रोफ़ाइल लोड करने में विफल"
    },
    "load_settings": {
      "en": "Failed to load system settings",
      "hi": "सिस्टम सेटिंग्स लोड करने में विफल"
    },
    "load_users": {
      "en": "Failed to load user accounts",
      "hi": "उपयोगकर्ता खाते लोड करने में विफल"
    }
  },
  "dashboard": {
    "title": {
      "en": "Admin Overview",
      "hi": "प्रशासन अवलोकन"
    },
    "desc": {
      "en": "System health, tenant activity, and platform metrics",
      "hi": "सिस्टम स्थिति, टेनेंट गतिविधि और प्लेटफ़ॉर्म मेट्रिक्स"
    },
    "total_users": {
      "en": "Total Users",
      "hi": "कुल उपयोगकर्ता"
    },
    "total_users_delta": {
      "en": "Active registered enterprise accounts",
      "hi": "सक्रिय पंजीकृत एंटरप्राइज़ खाते"
    },
    "active_roles": {
      "en": "Active Roles",
      "hi": "सक्रिय भूमिकाएं"
    },
    "active_roles_desc": {
      "en": "Configured role-based access control profiles",
      "hi": "कॉन्फ़िगर की गई भूमिका-आधारित पहुँच नियंत्रण प्रोफ़ाइल"
    }
  },
  "roles": {
    "permissions_btn": {
      "en": "Permissions",
      "hi": "अनुमतियाँ"
    },
    "manage_permissions": {
      "en": "Manage Permissions",
      "hi": "अनुमतियाँ प्रबंधित करें"
    },
    "manage_permissions_desc": {
      "en": "Select permissions for this role. Changes take effect immediately upon save.",
      "hi": "इस भूमिका के लिए अनुमतियाँ चुनें। परिवर्तन सहेजने पर तुरंत प्रभावी होंगे।"
    },
    "permissions_selected": {
      "en": "permission(s) selected",
      "hi": "अनुमति(यां) चयनित"
    },
    "save_permissions": {
      "en": "Save Permissions",
      "hi": "अनुमतियाँ सहेजें"
    }
  },
  "metadata": {
    "employment": {
      "en": "Employment Verification | COALRR",
      "hi": "रोज़गार सत्यापन | COALRR"
    },
    "employment_wizard": { en: "Employment Application Filing | COALRR", hi: "रोज़गार आवेदन प्रक्रिया | COALRR" },
    "nomination": {
      "en": "Nominee Package Deal | COALRR",
      "hi": "नामिती पैकेज डील | COALRR"
    },
    "paf_census": {
      "en": "PAF Census Register | COALRR",
      "hi": "पीएएफ जनगणना रजिस्टर | COALRR"
    },
    "title": {
      "en": "COALRR Platform",
      "hi": "COALRR प्लेटफ़ॉर्म"
    },
    "payment_ledger": {
      "en": "Form-D Payment Ledger | COALRR",
      "hi": "फॉर्म-D भुगतान लेज़र | COALRR"
    },
    "payrolls": {
      "en": "Compensation Payrolls | COALRR",
      "hi": "मुआवज़ा पेरोल | COALRR"
    },
    "project_master": {
      "en": "Project Master & GIS | COALRR",
      "hi": "परियोजना मास्टर एवं जीआईएस | COALRR"
    },
    "proposals": {
      "en": "Land Acquisition Proposals | COALRR",
      "hi": "भूमि अधिग्रहण प्रस्ताव | COALRR"
    },
    "rnr_asset": {
      "en": "R&R Asset Register | COALRR",
      "hi": "आरएंडआर परिसंपत्ति रजिस्टर | COALRR"
    },
    "workflows": {
      "en": "Workflow Approvals | COALRR",
      "hi": "कार्यप्रवाह अनुमोदन | COALRR"
    }
  },
  "pages": {
    "wizard_title": {
      "en": "PAF Census Registration",
      "hi": "पीएएफ जनगणना पंजीकरण"
    },
    "wizard_desc": {
      "en": "Capture project-affected family demographics, land parcels, and physical assets",
      "hi": "परियोजना प्रभावित परिवार जनसांख्यिकी, भूमि पार्सल और भौतिक परिसंपत्तियों को दर्ज करें"
    },
    "back_to_list": {
      "en": "Back to Census Register",
      "hi": "जनगणना रजिस्टर पर वापस जाएं"
    },
    "loading_family": {
      "en": "Loading family details…",
      "hi": "परिवार विवरण लोड हो रहा है…"
    },
    "back_to_register": {
      "en": "Back to Register",
      "hi": "रजिस्टर पर वापस जाएं"
    },
    "error_loading": {
      "en": "Error loading census record",
      "hi": "जनगणना रिकॉर्ड लोड करने में त्रुटि"
    },
    "paf_id_label": {
      "en": "PAF ID",
      "hi": "पीएएफ आईडी"
    },
    "project": {
      "en": "Project",
      "hi": "परियोजना"
    },
    "registered": {
      "en": "Registered Date",
      "hi": "पंजीकरण तिथि"
    },
    "metadata.nominee_pool_detail": { "en": "Nominee Pool Detail", "hi": "नामिती पूल विवरण" },
    "wizard_edit_title": { "en": "Edit PAF Census Record", "hi": "पीएएफ जनगणना रिकॉर्ड संपादित करें" },
    "metadata.employment": { en: "Employment Applications | COALRR", hi: "नियोजन आवेदन | COALRR" },
    "metadata.nomination": { en: "Nomination & Pooling | COALRR", hi: "नामांकन एवं भूमि समूहन | COALRR" },
    "metadata.payment_ledger": { en: "Compensation Payment Ledger | COALRR", hi: "मुआवज़ा भुगतान बहीखाता | COALRR" },
    "metadata.project_master": { en: "Projects Master | COALRR", hi: "परियोजना मास्टर | COALRR" },
    "metadata.proposals": { en: "Land Acquisition Proposals | COALRR", hi: "भूमि अधिग्रहण प्रस्ताव | COALRR" },
    "metadata.rnr_asset": { en: "R&R Assets & Colonies | COALRR", hi: "पुनर्वास एवं पुनर्व्यवस्थापन परिसंपत्तियाँ | COALRR" },
    "metadata.workflows": { en: "Approval Routing & Processing | COALRR", hi: "अनुमोदन प्रक्रिया एवं अग्रेषण | COALRR" },
  },
  "common": {
    "metadata_title": {
      "en": "User Profile | COALRR",
      "hi": "उपयोगकर्ता प्रोफ़ाइल | COALRR"
    },
    "checklist_ui.status_completed": {
      "en": "Stage Completed",
      "hi": "चरण पूर्ण"
    },
    "checklist_ui.status_current": {
      "en": "Stage In Progress",
      "hi": "चरण प्रगति पर"
    },
    "checklist_ui.no_stage_items": {
      "en": "No checklist items configured for this stage",
      "hi": "इस चरण के लिए कोई चेकलिस्ट मद कॉन्फ़िगर नहीं की गई है"
    },
    "title": {
      "en": "COALRR Land Revenue Management",
      "hi": "COALRR भूमि राजस्व प्रबंधन"
    },
    "key": {
      "en": "Key",
      "hi": "कुंजी"
    },
    "captcha.unsolvable": {
      "en": "Could not auto-calculate CAPTCHA",
      "hi": "कैप्चा की स्वतः गणना नहीं की जा सकी"
    },
    "captcha.passed": {
      "en": "Security Check Passed",
      "hi": "सुरक्षा जाँच सफल"
    },
    "captcha.security_check": {
      "en": "Security Check",
      "hi": "सुरक्षा जाँच"
    },
    "captcha.solve_to_continue": {
      "en": "Solve to continue",
      "hi": "जारी रखने के लिए हल करें"
    },
    "captcha.auto_fill_title": {
      "en": "Auto calculate and fill CAPTCHA",
      "hi": "कैप्चा की स्वतः गणना करें और भरें"
    },
    "captcha.auto_fill": {
      "en": "Auto Fill",
      "hi": "स्वतः भरें"
    },
    "captcha.new_challenge": {
      "en": "Get a new challenge",
      "hi": "नई चुनौती प्राप्त करें"
    },
    "cancel": { "en": "Cancel", "hi": "रद्द करें" },
    "close": { "en": "Close", "hi": "बंद करें" },
    "delete": { "en": "Delete", "hi": "हटाएं" },
    "edit": { "en": "Edit", "hi": "संपादित करें" },
    "loading_approvals": { "en": "Loading approvals…", "hi": "अनुमोदन लोड हो रहे हैं…" },
    "saving": { "en": "Saving…", "hi": "सहेजा जा रहा है…" },
    "shell.navigation": { "en": "Navigation", "hi": "नेविगेशन" },
    "uploaded": { "en": "Uploaded", "hi": "अपलोड किया गया" },
    "view_proposal": { "en": "View Proposal →", "hi": "प्रस्ताव देखें →" },
    "yes": { "en": "Yes", "hi": "हां" },
    "no": { "en": "No", "hi": "नहीं" },
    "pending": { "en": "Pending", "hi": "लंबित" },
    "pdf": { "en": "PDF", "hi": "पीडीएफ" },
    "candidate": { en: "Nominee Candidate", hi: "नामित अभ्यर्थी" },
    "checklist_ui.completed_stage_notice": { en: "This statutory stage is completed. All checklist submissions are archived in read-only mode.", hi: "यह वैधानिक चरण पूर्ण हो चुका है। सभी जांच-सूची प्रविष्टियाँ केवल-पठनीय (रीड-ओनली) रूप में अभिलेखित हैं।" },
    "cleared": { en: "Cleared", hi: "स्वीकृत / पूर्ण" },
    "in_progress": { en: "In Progress", hi: "प्रगति पर" },
    "issued_on": { en: "Issued", hi: "जारी" },
    "locking": { en: "Locking…", hi: "लॉक किया जा रहा है…" },
    "milestones_ui.deleted": { en: "Milestone removed", hi: "मील का पत्थर हटाया गया" },
    "milestones_ui.dispatch_date_label": { en: "Dispatch Date", hi: "प्रेषण तिथि" },
    "milestones_ui.dispatch_in_progress": { en: "Milestone dispatch recorded as in-progress.", hi: "मील के पत्थर का प्रेषण प्रगति-पर के रूप में दर्ज किया गया।" },
    "milestones_ui.dispatch_memo_label": { en: "Dispatch Memo Reference No.", hi: "प्रेषण ज्ञापन संदर्भ संख्या" },
    "milestones_ui.dispatch_memo_tracking": { en: "Dispatch In Progress", hi: "प्रेषण प्रगति पर है" },
    "milestones_ui.dispatch_ref": { en: "Dispatch Memo No.", hi: "प्रेषण ज्ञापन सं." },
    "milestones_ui.dispatched_on": { en: "Dispatched on", hi: "प्रेषण तिथि" },
    "milestones_ui.dossier_btn": { en: "Dossier Docket", hi: "दस्तावेज़ संपुट (डॉसियर)" },
    "milestones_ui.download_dossier_btn": { en: "Download Sealed Dossier Docket", hi: "मुहरबंद दस्तावेज़ संपुट (डॉसियर) डाउनलोड करें" },
    "milestones_ui.effective_date_label": { en: "Effective / Gazette Date", hi: "प्रभावी / राजपत्र तिथि" },
    "milestones_ui.empty_hint": { en: "Record milestone dispatches and publications to unlock next approval stages.", hi: "अगले अनुमोदन चरणों को खोलने के लिए मील के पत्थर प्रेषण और प्रकाशन दर्ज करें।" },
    "milestones_ui.milestone_completed_auto_advancing": { en: "Milestone completed! Approval stage automatically advanced.", hi: "मील का पत्थर पूर्ण हुआ! अनुमोदन चरण स्वतः आगे बढ़ाया गया।" },
    "milestones_ui.opt_completed": { en: "Completed — Approved / Gazette Published", hi: "पूर्ण — अनुमोदित / राजपत्र प्रकाशित" },
    "milestones_ui.opt_in_progress": { en: "In Progress — Dispatched to External Authority", hi: "प्रगति पर — बाह्य प्राधिकारी को प्रेषित" },
    "milestones_ui.opt_pending": { en: "Pending — Initiation Pending", hi: "लंबित — प्रारंभ लंबित" },
    "milestones_ui.opt_rejected": { en: "Rejected — Returned / Objections Raised", hi: "अस्वीकृत — वापस भेजा गया / आपत्तियां उठाई गईं" },
    "milestones_ui.other_claimant_lock": { en: "This approval process is claimed by another officer. Only the assigned officer or administrator can add, edit, or delete milestones.", hi: "इस अनुमोदन प्रक्रिया का कार्यभार किसी अन्य अधिकारी द्वारा ग्रहण किया गया है। केवल नामित अधिकारी या प्रशासक ही मील के पत्थर जोड़, संपादित या हटा सकते हैं।" },
    "milestones_ui.other_milestone": { en: "Other Statutory Milestone", hi: "अन्य वैधानिक मील का पत्थर" },
    "milestones_ui.status_completed": { en: "Completed", hi: "पूर्ण" },
    "milestones_ui.status_in_progress": { en: "In Progress", hi: "प्रगति पर" },
    "milestones_ui.status_lifecycle": { en: "Milestone Progress Status", hi: "मील का पत्थर प्रगति स्थिति" },
    "milestones_ui.status_pending": { en: "Pending", hi: "लंबित" },
    "milestones_ui.status_rejected": { en: "Rejected", hi: "अस्वीकृत" },
    "milestones_ui.terminal_lock": { en: "This approval record is in a final closed stage. Milestones cannot be added, edited, or deleted.", hi: "यह अनुमोदन अभिलेख अंतिम बंद चरण में है। मील के पत्थर जोड़े, संपादित या हटाए नहीं जा सकते।" },
    "milestones_ui.unclaimed_lock": { en: "Approval process is not claimed. You must claim the task to your desk before adding, editing, or deleting milestones.", hi: "अनुमोदन प्रक्रिया का कार्यभार ग्रहण नहीं किया गया है। मील के पत्थर जोड़ने, संपादित करने या हटाने से पहले आपको अपने कार्यपट्ट (डेस्क) पर कार्यभार ग्रहण करना होगा।" },
    "milestones_ui.upload_dispatch_copy": { en: "Physical Dispatch Memo / Courier Receipt", hi: "भौतिक प्रेषण ज्ञापन / कूरियर रसीद" },
    "milestones_ui.upload_gazette_copy": { en: "Published Gazette Notification / Signed Approval Copy", hi: "प्रकाशित राजपत्र अधिसूचना / हस्ताक्षरित अनुमोदन प्रति" },
    "na": { en: "N/A", hi: "लागू नहीं" },
    "nav.admin-localization.desc": { en: "Manage languages and section-wise translations", hi: "भाषाएँ और अनुभाग-वार अनुवाद प्रबंधित करें" },
    "nav.admin-localization.label": { en: "Localization", hi: "स्थानीयकरण" },
    "nav.possession.desc": { en: "Land handover, boundary survey, perimeter security, and Form-IV", hi: "भूमि हस्तांतरण, सीमा सर्वेक्षण, परिधि सुरक्षा और फॉर्म-IV" },
    "nav.possession.label": { en: "Physical Possession", hi: "भौतिक कब्ज़ा" },
    "not_specified": { en: "Not Specified", hi: "निर्दिष्ट नहीं" },
    "recent": { en: "Recent", hi: "हाल ही में" },
    "rejected": { en: "Rejected", hi: "अस्वीकृत" },
    "save_changes": { en: "Save Changes", hi: "परिवर्तन सहेजें" },
    "submitted": { en: "Submitted", hi: "प्रस्तुत" },
    "upload_failed": { en: "Failed to upload file", hi: "फ़ाइल अपलोड करने में विफल" },
    "upload_success": { en: "Uploaded: {name}", hi: "अपलोड किया गया: {name}" },
    "referer": { en: "Referrer", hi: "संदर्भ स्रोत" },
    "document_center.form_v_card_title": { en: "Form-V Card", hi: "फॉर्म-V कार्ड" },
    "document_center.form_v_card_desc": { en: "Candidate attestation form for identity and police verification.", hi: "पहचान और पुलिस सत्यापन के लिए उम्मीदवार सत्यापन फॉर्म।" },
    "document_center.form_vi_card_title": { en: "Form-VI Card", hi: "फॉर्म-VI कार्ड" },
    "document_center.form_vi_card_desc": { en: "Employment bio-data form with photo and nominee details.", hi: "फोटो और नामिती विवरण के साथ रोजगार जैव-विवरण फॉर्म।" }
  },
  "citizen": {
    "actions.back_to_overview": {
      "en": "Back to Citizen Overview",
      "hi": "वापस"
    },
    "titles.claim_wizard": { en: "Form-I Claim Filing Process", hi: "Form-I दावा दाखिल प्रक्रिया" },
    "titles.ecl_view": { en: "View Form-I Claim", hi: "Form-I दावा देखें" },
    "titles.claim_details": { en: "Form-I Claim Details", hi: "Form-I दावा विवरण" },
    "actions.logout": {
      "en": "Logout",
      "hi": "Logout"
    },
    "status.kyc_pending": {
      "en": "KYC Pending",
      "hi": "स्थिति केवाईसी लंबित"
    },
    "status.kyc": {
      "en": "KYC",
      "hi": "स्थिति केवाईसी"
    },
    "status.share_register_entries": {
      "en": "Share register entries",
      "hi": "स्थिति अंश"
    },
    "status.land_record_linked": {
      "en": "Land record linked",
      "hi": "स्थिति भूमि"
    },
    "status.employment_active": {
      "en": "Employment: Active",
      "hi": "स्थिति रोज़गार सक्रिय"
    },
    "claims.my_claims": {
      "en": "My Form-I Claims",
      "hi": "दावे"
    },
    "claims.filed": {
      "en": "Filed",
      "hi": "दावे"
    },
    "claims.subtitle": {
      "en": "Claims Subtitle",
      "hi": "दावे"
    },
    "actions.file_new_claim": {
      "en": "File New Claim",
      "hi": "दावा"
    },
    "stats.total_claims": {
      "en": "Statistics Total Claims",
      "hi": "कुल दावे"
    },
    "stats.approved": {
      "en": "Statistics Approved",
      "hi": "स्वीकृत"
    },
    "stats.under_review": {
      "en": "Statistics Under Review",
      "hi": "समीक्षा"
    },
    "stats.pending_upload": {
      "en": "Statistics Pending Upload",
      "hi": "लंबित अपलोड"
    },
    "search_placeholder": {
      "en": "Search Claim Code, Land Loser, EPIC...",
      "hi": "खोजें"
    },
    "filter.all": {
      "en": "All Statuses",
      "hi": "फ़िल्टर"
    },
    "filter.pending_upload": {
      "en": "Pending Signed Upload",
      "hi": "फ़िल्टर लंबित अपलोड"
    },
    "filter.submitted": {
      "en": "Submitted Form 1",
      "hi": "फ़िल्टर प्रस्तुत"
    },
    "filter.approved": {
      "en": "Form 1 Approved",
      "hi": "फ़िल्टर स्वीकृत"
    },
    "filter.rejected": {
      "en": "Rejected",
      "hi": "फ़िल्टर अस्वीकृत"
    },
    "filter.draft": {
      "en": "Draft",
      "hi": "फ़िल्टर प्रारूप"
    },
    "filter.reset": {
      "en": "Reset",
      "hi": "फ़िल्टर रीसेट करें"
    },
    "table.code": {
      "en": "Code",
      "hi": "तालिका"
    },
    "table.land_loser": {
      "en": "Land Loser",
      "hi": "तालिका भूमि"
    },
    "table.plots": {
      "en": "Plots",
      "hi": "तालिका प्लॉट"
    },
    "table.plots_suffix": {
      "en": "plot(s)",
      "hi": "तालिका प्लॉट"
    },
    "table.share": {
      "en": "Share (ac)",
      "hi": "तालिका अंश"
    },
    "table.status": {
      "en": "Status",
      "hi": "तालिका स्थिति"
    },
    "table.sla": {
      "en": "21-day SLA",
      "hi": "तालिका एसएलए"
    },
    "table.actions": {
      "en": "Action",
      "hi": "तालिका"
    },
    "actions.edit_claim": {
      "en": "Edit Claim",
      "hi": "संपादित करें दावा"
    },
    "actions.edit": {
      "en": "Edit",
      "hi": "संपादित करें"
    },
    "actions.upload_signed": {
      "en": "Upload Signed Form 1",
      "hi": "अपलोड हस्ताक्षरित"
    },
    "actions.upload": {
      "en": "Upload",
      "hi": "अपलोड"
    },
    "actions.normal_view": {
      "en": "Normal View (Review & Certify Summary)",
      "hi": "देखें"
    },
    "actions.view": {
      "en": "View",
      "hi": "देखें"
    },
    "actions.form_1_workspace": { en: "Form-I Official Document Workspace", hi: "Form-I आधिकारिक दस्तावेज़ कार्यक्षेत्र" },
    "actions.form_1": {
      "en": "Form 1",
      "hi": "Form 1"
    },
    "footer.line1": {
      "en": "Footer Line1",
      "hi": "Footer Line1"
    },
    "footer.line2": {
      "en": "Footer Line2",
      "hi": "Footer Line2"
    },
    "actions.ack_slip": { "en": "Acknowledgment Slip", "hi": "स्वीकारोक्ति पर्ची" },
    "actions.download_ack": { "en": "Download Acknowledgment", "hi": "स्वीकारोक्ति डाउनलोड करें" },
    "actions.logging_out": { "en": "Logging out…", "hi": "लॉगआउट हो रहा है…" },
    "actions.payment_progress": { "en": "Payment Progress", "hi": "भुगतान प्रगति" },
    "actions.track_payment": { "en": "Track Payment", "hi": "भुगतान ट्रैक करें" },
    "actions.view_signed": { "en": "View Signed", "hi": "हस्ताक्षरित देखें" },
    "actions.view_signed_copy": { "en": "View Signed Copy", "hi": "हस्ताक्षरित प्रति देखें" },
    "filter.paid": { "en": "Paid", "hi": "भुगतान किया गया" },
    "footer.aria_label": { "en": "Statutory Citizen Portal Footer", "hi": "वैधानिक नागरिक पोर्टल फ़ुटर" },
    "footer.citizen_charter": { "en": "Citizen Charter", "hi": "नागरिक चार्टर" },
    "footer.col1_desc": { "en": "COALRR provides an immutable digital registry for Coal Bearing Areas (A&D) Act 1957 land acquisition, rehabilitation, census verification, and compensation management.", "hi": "COALRR कोयला बियरिंग क्षेत्र (अधिग्रहण एवं विकास) अधिनियम 1957 भूमि अधिग्रहण, पुनर्वास, जनगणना सत्यापन और मुआवज़ा प्रबंधन के लिए एक अपरिवर्तनीय डिजिटल रजिस्ट्री प्रदान करता है।" },
    "footer.col1_title": { "en": "Statutory Land Mandate", "hi": "वैधानिक भूमि आदेश" },
    "footer.col2_title": { "en": "Quick Links", "hi": "त्वरित लिंक" },
    "footer.col3_title": { "en": "Resources", "hi": "संसाधन" },
    "footer.col4_title": { "en": "Support", "hi": "सहायता" },
    "footer.helpline_title": { "en": "Helpline", "hi": "हेल्पलाइन" },
    "footer.link_cpgrams": { "en": "CPGRAMS", "hi": "सीपीग्राम्स" },
    "footer.link_dashboard": { "en": "Dashboard", "hi": "डैशबोर्ड" },
    "footer.link_family": { "en": "Family", "hi": "परिवार" },
    "footer.link_rnr": { "en": "R&R", "hi": "आरएंडआर" },
    "footer.privacy_policy": { "en": "Privacy Policy", "hi": "गोपनीयता नीति" },
    "footer.terms_of_service": { "en": "Terms of Service", "hi": "सेवा की शर्तें" },
    "payment.account_and_ifsc": { "en": "Account & IFSC", "hi": "खाता और आईएफएससी" },
    "payment.bank_name": { "en": "Beneficiary Bank", "hi": "लाभार्थी बैंक" },
    "payment.beneficiary": { "en": "Beneficiary", "hi": "लाभार्थी" },
    "payment.current_status": { "en": "Disbursement Status", "hi": "वितरण स्थिति" },
    "payment.lifecycle_timeline": { en: "Processing Timeline", hi: "प्रक्रिया समय-सीमा विवरण" },
    "payment.modal_subtitle": { "en": "Track your payment status and disbursement details", "hi": "अपने भुगतान की स्थिति और वितरण विवरण ट्रैक करें" },
    "payment.modal_title": { "en": "Payment Progress", "hi": "भुगतान प्रगति" },
    "payment.net_award": { "en": "Net Award", "hi": "शुद्ध पुरस्कार" },
    "payment.order_ref": { "en": "Order Reference", "hi": "ऑर्डर संदर्भ" },
    "payment.pending_gen": { "en": "Pending Generation", "hi": "जनरेशन लंबित" },
    "payment.refresh": { "en": "Refresh", "hi": "रिफ्रेश करें" },
    "payment.refreshing": { "en": "Refreshing…", "hi": "रिफ्रेश हो रहा है…" },
    "payment.release_date": { "en": "Release Date", "hi": "रिलीज़ तिथि" },
    "payment.rtgs_urn": { "en": "RTGS URN", "hi": "आरटीजीएस यूआरएन" },
    "payment.select_claim": { "en": "Select Claim", "hi": "दावा चुनें" },
    "payment.settlement_date": { "en": "Settlement Date", "hi": "निपटान तिथि" },
    "payment.statutory_notice": { "en": "Statutory Notice", "hi": "वैधानिक नोटिस" },
    "payment.transaction_details": { "en": "Transaction Details", "hi": "लेन-देन विवरण" },
    "stats.paid": { "en": "Paid", "hi": "भुगतान किया गया" },
    "table.payment_progress": { "en": "Payment Progress", "hi": "भुगतान प्रगति" },
    "locker.title": { "en": "Statutory Document Locker", "hi": "वैधानिक दस्तावेज़ लॉकर" },
    "locker.desc": { "en": "Download digitally signed and certified statutory copies for your verified land claims", "hi": "अपने सत्यापित भूमि दावों के लिए डिजिटली हस्ताक्षरित और प्रमाणित वैधानिक प्रतियां डाउनलोड करें" },
    "locker.claim_singular": { "en": "Claim", "hi": "दावा" },
    "locker.claim_plural": { "en": "Claims", "hi": "दावे" },
    "locker.claim_label": { "en": "Claim #{code}", "hi": "दावा #{code}" },
    "locker.form_i.title": { "en": "Form-I Claim Copy", "hi": "फॉर्म-I दावा प्रति" },
    "locker.form_i.subtitle": { "en": "Original filing", "hi": "मूल दाखिल" },
    "locker.form_ii.title": { "en": "Form-II Scrutiny", "hi": "फॉर्म-II जांच" },
    "locker.form_ii.subtitle": { "en": "Title report", "hi": "शीर्षक रिपोर्ट" },
    "locker.form_iii.title": { "en": "Form-III Notice", "hi": "फॉर्म-III नोटिस" },
    "locker.form_iii.subtitle": { "en": "21-day statutory notice", "hi": "21-दिन वैधानिक नोटिस" },
    "locker.form_iv.title": { "en": "Form-IV Certificate", "hi": "फॉर्म-IV प्रमाणपत्र" },
    "locker.form_iv.subtitle": { "en": "Demarcation & handover", "hi": "सीमांकन और हस्तांतरण" },
    "locker.award.title": { "en": "Award Calculation", "hi": "पुरस्कार गणना" },
    "locker.award.subtitle": { "en": "Solatium & compensation", "hi": "सांत्वना एवं मुआवजा" },
    "locker.payment.title": { "en": "Payment Advice Slip", "hi": "भुगतान सलाह पर्ची" },
    "locker.payment.subtitle": { "en": "Bank UTR acknowledgment", "hi": "बैंक यूटीआर स्वीकारोक्ति" },
    "paf.modal.title": { "en": "PAF Census & Family Roster — {name}", "hi": "पीएएफ जनगणना एवं परिवार रोस्टर — {name}" },
    "paf.modal.desc": { "en": "Project Affected Family (PAF) census, statutory member roster, verified assets & digital identification card.", "hi": "परियोजना प्रभावित परिवार (पीएएफ) जनगणना, वैधानिक सदस्य रोस्टर, सत्यापित संपत्तियां एवं डिजिटल पहचान पत्र।" },
    "paf.print_pdf": { "en": "Print / Save PDF", "hi": "प्रिंट / पीडीएफ सहेजें" },
    "paf.locked": { "en": "LOCKED", "hi": "लॉक" },
    "paf.paf_id": { "en": "PAF Identification", "hi": "पीएएफ पहचान" },
    "paf.category": { "en": "Census Category", "hi": "जनगणना श्रेणी" },
    "paf.family_head": { "en": "Family Head", "hi": "परिवार मुखिया" },
    "paf.colliery": { "en": "Colliery / Mine", "hi": "कोलियरी / खदान" },
    "paf.tab_roster": { "en": "Family Roster ({count})", "hi": "परिवार रोस्टर ({count})" },
    "paf.tab_card": { "en": "Digital PAF Card", "hi": "डिजिटल पीएएफ कार्ड" },
    "paf.tab_print": { "en": "A4 Docket", "hi": "ए4 डॉकेट" },
    "paf.roster_title": { "en": "Statutory Family Members & Nominees ({count})", "hi": "वैधानिक परिवार सदस्य एवं नामिती ({count})" },
    "paf.roster_verified": { "en": "Verified under CL-3 R&R Census", "hi": "सीएल-3 आरएंडआर जनगणना के तहत सत्यापित" },
    "paf.table.member_name": { "en": "Member Name", "hi": "सदस्य नाम" },
    "paf.table.relationship": { "en": "Relationship", "hi": "संबंध" },
    "paf.table.age": { "en": "Age", "hi": "आयु" },
    "paf.table.gender": { "en": "Gender", "hi": "लिंग" },
    "paf.table.aadhaar": { "en": "Aadhaar (Last 4)", "hi": "आधार (अंतिम 4)" },
    "paf.table.dependency": { "en": "Dependency", "hi": "निर्भरता" },
    "paf.table.nominee_role": { "en": "Nominee Role", "hi": "नामिती भूमिका" },
    "paf.years": { "en": "yrs", "hi": "वर्ष" },
    "paf.male": { "en": "Male", "hi": "पुरुष" },
    "paf.female": { "en": "Female", "hi": "महिला" },
    "paf.dependent": { "en": "Dependent", "hi": "आश्रित" },
    "paf.independent": { "en": "Independent", "hi": "स्वतंत्र" },
    "paf.assets_title": { "en": "Field-Surveyed & Verified Assets ({count})", "hi": "क्षेत्र-रिपोर्ट और सत्यापित संपत्तियां ({count})" },
    "paf.assets_locked": { "en": "Locked for R&R award determination", "hi": "आरएंडआर पुरस्कार निर्धारण के लिए लॉक" },
    "paf.quantity": { "en": "Quantity", "hi": "मात्रा" },
    "paf.card_credential": { "en": "Official CR-80 PVC credential issued under ECL Land & R&R Policy.", "hi": "ईसीएल भूमि और आरएंडआर नीति के तहत जारी आधिकारिक सीआर-80 पीवीसी क्रेडेंशियल।" },
    "paf.print_card": { "en": "Print / Save Card", "hi": "कार्ड प्रिंट / सहेजें" },
    "possession.title": { "en": "Cadastral Plot Possession Status", "hi": "कadastral भूखंड कब्ज़ा स्थिति" },
    "possession.desc": { "en": "Physical demarcation & Section 11/14 statutory mutation readiness", "hi": "भौतिक सीमांकन एवं धारा 11/14 वैधानिक परिवर्तन तत्परता" },
    "possession.survey": { "en": "Cadastral Survey", "hi": "कadastral सर्वेक्षण" },
    "possession.pillars": { "en": "Demarcation Pillars", "hi": "सीमांकन स्तंभ" },
    "possession.encroachment": { "en": "Encroachment Gate", "hi": "अतिक्रमण गेट" },
    "possession.mutation": { "en": "S-11 Mutation Ready", "hi": "एस-11 उत्परिवर्तन तैयार" },
    "possession.ready": { "en": "READY", "hi": "तैयार" },
    "possession.pending": { "en": "PENDING", "hi": "लंबित" },
    "possession.form_iv_date": { "en": "Form-IV Handover Date:", "hi": "फॉर्म-IV हस्तांतरण तिथि:" },
    "nominee.acres_remaining": { en: "{value} acres remaining", hi: "{value} एकड़ शेष" },
    "nominee.action_required": { en: "Action Required", hi: "कार्रवाई आवश्यक" },
    "nominee.all_pools_desc": { en: "You still have {count} pending land pool(s) without a signed Form-A. Please upload the signed Form-A for all pending pools before starting your employment application.", hi: "आपके {count} भूमि पूल में हस्ताक्षरित प्रपत्र-A अपलोड होना शेष है। कृपया रोज़गार आवेदन शुरू करने से पहले सभी लंबित भूमि पूलों के लिए हस्ताक्षरित प्रपत्र-A अपलोड करें।" },
    "nominee.all_pools_require_form_a": { en: "Signed Form-A Required for All Land Pools", hi: "सभी भूमि पूलों के लिए हस्ताक्षरित प्रपत्र-A आवश्यक है" },
    "nominee.application_code": { en: "Application Reference Code", hi: "आवेदन संदर्भ संख्या" },
    "nominee.application_submitted": { en: "Employment Application Submitted ({code})", hi: "रोज़गार आवेदन जमा हो गया ({code})" },
    "nominee.appointment_cleared": { en: "Appointment Approved & Cleared", hi: "नियुक्ति स्वीकृत एवं पूर्ण" },
    "nominee.awaiting_physical_upload": { en: "Awaiting Signed Copy Upload", hi: "हस्ताक्षरित प्रति अपलोड की प्रतीक्षा" },
    "nominee.back_to_dashboard": { en: "Back to Dashboard", hi: "डैशबोर्ड पर वापस जाएं" },
    "nominee.candidate_login_required": { en: "Nominee Login Required", hi: "नामित उम्मीदवार लॉगिन आवश्यक" },
    "nominee.colliery_project": { en: "Colliery / Project", hi: "कोलियरी / परियोजना" },
    "nominee.docx_engine": { en: "Official Pre-filled Form", hi: "आधिकारिक पूर्व-भरा प्रपत्र" },
    "nominee.employment_candidate": { en: "Employment Nominee Candidate", hi: "रोज़गार नामित उम्मीदवार" },
    "nominee.employment_wizard": { en: "Guided Employment Application", hi: "क्रमबद्ध रोज़गार आवेदन" },
    "nominee.file_form_i_claim": { en: "File Form-I Land Claim", hi: "प्रपत्र-I भूमि दावा दर्ज करें" },
    "nominee.form_a_attached": { en: "Signed Form-A uploaded and attached successfully.", hi: "हस्ताक्षरित प्रपत्र-A सफलतापूर्वक अपलोड और संलग्न हो गया।" },
    "nominee.form_a_first_desc": { en: "Before starting your Form-V and Form-VI employment application, please download, physically sign with witnesses, and upload your signed Form-A nomination consent.", hi: "अपना प्रपत्र-V और प्रपत्र-VI रोज़गार आवेदन शुरू करने से पहले, कृपया अपना प्रपत्र-A नामांकन सहमति पत्र डाउनलोड करें, गवाहों के साथ हस्ताक्षर करें और स्कैन की गई प्रति अपलोड करें।" },
    "nominee.form_a_pending": { en: "Signed Form-A Upload Pending", hi: "हस्ताक्षरित प्रपत्र-A अपलोड लंबित" },
    "nominee.form_a_physical_execution": { en: "1. Form-A Physical Signature & Upload", hi: "1. प्रपत्र-A भौतिक हस्ताक्षर एवं अपलोड" },
    "nominee.form_a_prefilled_desc": { en: "Pre-filled statutory nomination consent under Coal India R&R Policy", hi: "कोल इंडिया आर एंड आर नीति के अंतर्गत पूर्व-भरी वैधानिक नामांकन सहमति" },
    "nominee.form_a_required": { en: "Signed Form-A is mandatory for every nominated land pool before employment scrutiny can proceed.", hi: "रोज़गार जांच आगे बढ़ने से पहले प्रत्येक नामित भूमि पूल के लिए हस्ताक्षरित प्रपत्र-A अनिवार्य है।" },
    "nominee.form_a_required_title": { en: "Signed Form-A Consent Required First", hi: "पहले हस्ताक्षरित प्रपत्र-A सहमति आवश्यक है" },
    "nominee.in_scrutiny": { en: "Under Scrutiny", hi: "जांच के अधीन" },
    "nominee.job_serial": { en: "Permanent Job Serial", hi: "स्थायी नौकरी क्रमांक" },
    "nominee.land_ownership_desc": { en: "If you are also a recorded landowner or co-sharer in the acquired land schedule, you may submit your Form-I compensation claim separately.", hi: "यदि आप अधिग्रहीत भूमि अनुसूची में दर्ज भूमि स्वामी या सह-हिस्सेदार भी हैं, तो आप अपना प्रपत्र-I मुआवज़ा दावा अलग से दर्ज कर सकते हैं।" },
    "nominee.land_ownership_question": { en: "Are you also a landowner claiming monetary compensation?", hi: "क्या आप भी मुआवज़ा दावा करने वाले भूमि स्वामी हैं?" },
    "nominee.link_failed": { en: "Failed to link uploaded Form-A to your nomination pool.", hi: "अपलोड किए गए प्रपत्र-A को आपके नामांकन पूल से जोड़ने में विफल रहा।" },
    "nominee.no_active_pool": { en: "No active nomination land pool selected.", hi: "कोई सक्रिय नामांकन भूमि पूल चयनित नहीं है।" },
    "nominee.pending": { en: "Pending", hi: "लंबित" },
    "nominee.pending_sanction": { en: "Awaiting Final Sanction", hi: "अंतिम स्वीकृति की प्रतीक्षा" },
    "nominee.persona_action_desc": { en: "The minimum 2.0000 acre threshold has been met. Please sign in using the Aadhaar/PAN account of the nominated candidate ({name}) to upload signed Form-A and submit the employment application.", hi: "न्यूनतम 2.0000 एकड़ सीमा पूरी हो गई है। कृपया हस्ताक्षरित प्रपत्र-A अपलोड करने और रोज़गार आवेदन जमा करने के लिए नामित उम्मीदवार ({name}) के आधार/PAN खाते से लॉगिन करें।" },
    "nominee.persona_action_required": { en: "Nominee Candidate Sign-In Required to Proceed", hi: "आगे बढ़ने के लिए नामित उम्मीदवार का लॉगिन आवश्यक है" },
    "nominee.pooled_land": { en: "Pooled Land Area", hi: "संकलित भूमि क्षेत्रफल" },
    "nominee.pooling_in_progress": { en: "Land Pooling in Progress ({pooled} / {required} Acres)", hi: "भूमि संकलन (पूलिंग) प्रगति पर ({pooled} / {required} एकड़)" },
    "nominee.pooling_stage": { en: "Land Pooling Stage", hi: "भूमि संकलन चरण" },
    "nominee.progress_tracker_desc": { en: "Track your employment application from land nomination through medical examination to final appointment", hi: "भूमि नामांकन से लेकर चिकित्सा जांच और अंतिम नियुक्ति तक अपने रोज़गार आवेदन की स्थिति देखें" },
    "nominee.ready_to_apply": { en: "Ready to Apply", hi: "आवेदन के लिए तैयार" },
    "nominee.required_acres": { en: "Minimum Required: {value} Acres", hi: "न्यूनतम आवश्यक: {value} एकड़" },
    "nominee.requirement_met": { en: "Minimum Acreage Met", hi: "न्यूनतम सीमा पूर्ण" },
    "nominee.sections_unlocked": { en: "Document & Clearance Sections Unlock After Submission", hi: "आवेदन जमा करने के बाद दस्तावेज़ एवं जांच अनुभाग खुलेंगे" },
    "nominee.sections_unlocked_desc": { en: "Once you submit your Form-V and Form-VI employment application, your statutory checklist, medical board schedule, and appointment tracker will appear here.", hi: "अपना प्रपत्र-V और प्रपत्र-VI रोज़गार आवेदन जमा करने के बाद, आपकी वैधानिक जांच सूची, चिकित्सा बोर्ड कार्यक्रम और नियुक्ति स्थिति यहां दिखाई देगी।" },
    "nominee.select_form_a": { en: "Please select a signed Form-A file to upload.", hi: "कृपया अपलोड करने के लिए हस्ताक्षरित प्रपत्र-A फ़ाइल चुनें।" },
    "nominee.select_nomination": { en: "Select Nomination Pool:", hi: "नामांकन पूल चुनें:" },
    "nominee.signed_copy_attached": { en: "Signed Copy Attached", hi: "हस्ताक्षरित प्रति संलग्न" },
    "nominee.start_application": { en: "Start {forms} Application", hi: "{forms} आवेदन शुरू करें" },
    "nominee.statutory_acreage": { en: "Minimum 2.0000 Acre Land Pooling", hi: "न्यूनतम 2.0000 एकड़ भूमि संकलन (पूलिंग)" },
    "nominee.statutory_progress_tracker": { en: "Statutory Employment Progress Tracker", hi: "वैधानिक रोज़गार प्रगति ट्रैकर" },
    "nominee.step1_desc": { en: "2.0000 acre land pooled & nominated", hi: "2.0000 एकड़ भूमि संकलित एवं नामित" },
    "nominee.step1_subtitle": { en: "Form-A Pool", hi: "प्रपत्र-A पूल" },
    "nominee.step1_title": { en: "Nominated", hi: "नामित" },
    "nominee.step2_desc": { en: "Documents & family eligibility verified", hi: "दस्तावेज़ एवं पारिवारिक पात्रता सत्यापित" },
    "nominee.step2_subtitle": { en: "Unit & Area Review", hi: "यूनिट एवं क्षेत्र समीक्षा" },
    "nominee.step2_title": { en: "Scrutiny Passed", hi: "जांच पूर्ण" },
    "nominee.step3_desc": { en: "Initial medical fitness examination", hi: "प्रारंभिक चिकित्सा फिटनेस जांच" },
    "nominee.step3_subtitle": { en: "Form-O Standard A-1", hi: "प्रपत्र-O मानक A-1" },
    "nominee.step3_title": { en: "Medical Board", hi: "चिकित्सा बोर्ड" },
    "nominee.step4_desc": { en: "Public notice & final authority sanction", hi: "सार्वजनिक सूचना एवं अंतिम स्वीकृति" },
    "nominee.step4_subtitle": { en: "Form-C Approval", hi: "प्रपत्र-C स्वीकृति" },
    "nominee.step4_title": { en: "21-Day Notice & Sanction", hi: "21-दिवसीय सूचना एवं स्वीकृति" },
    "nominee.step5_desc": { en: "Permanent job serial & appointment letter", hi: "स्थायी नौकरी क्रमांक एवं नियुक्ति पत्र" },
    "nominee.step5_subtitle": { en: "Job Order Issued", hi: "नियुक्ति आदेश जारी" },
    "nominee.step5_title": { en: "Appointed", hi: "नियुक्त" },
    "nominee.submission_failed": { en: "Failed to submit signed Form-A. Please try again.", hi: "हस्ताक्षरित प्रपत्र-A जमा करने में विफल। कृपया पुनः प्रयास करें।" },
    "nominee.submitted_on": { en: "Submitted on {date}", hi: "{date} को जमा किया गया" },
    "nominee.threshold_cleared": { en: "2.0000 Acre Threshold Cleared ({pooled} / {required} Acres)", hi: "न्यूनतम 2.0000 एकड़ सीमा पूर्ण ({pooled} / {required} एकड़)" },
    "nominee.threshold_met": { en: "Minimum Land Threshold Met", hi: "न्यूनतम भूमि सीमा पूर्ण हो गई" },
    "nominee.upload_failed": { en: "Document upload failed. Please try again.", hi: "दस्तावेज़ अपलोड विफल रहा। कृपया पुनः प्रयास करें।" },
    "nominee.upload_now": { en: "Upload Now", hi: "अभी अपलोड करें" },
    "nominee.upload_signed_form_a": { en: "Upload Signed Form-A", hi: "हस्ताक्षरित प्रपत्र-A अपलोड करें" },
    "nominee.verification_underway": { en: "Your application is currently under official verification.", hi: "आपका आवेदन वर्तमान में आधिकारिक सत्यापन के अधीन है।" },
    "nominee.signed_copies_pending": { en: "Signed Copies Pending", hi: "हस्ताक्षरित प्रतियां लंबित" },
    "nominee.form_a_locked_after_acceptance": { en: "Signed Form-A Locked (Application Accepted)", hi: "हस्ताक्षरित प्रपत्र-A लॉक (आवेदन स्वीकृत)" },
    "nominee.replace_signed_copy": { en: "Replace Signed Copy", hi: "हस्ताक्षरित प्रति बदलें" },
    "nominee.upload_signed_copy": { en: "Upload Signed Copy", hi: "हस्ताक्षरित प्रति अपलोड करें" },
    "nominee.per_contribution_form_a": { en: "Per-Contribution Signed Form-A Status", hi: "प्रति-योगदान हस्ताक्षरित प्रपत्र-A स्थिति" },
    "nominee.contribution_pending": { en: "Form-A Pending", hi: "प्रपत्र-A लंबित" },
    "nominee.upload_for_contribution": { en: "Upload Form-A", hi: "प्रपत्र-A अपलोड करें" },
    "nominee.contribution_attached": { en: "Form-A Attached", hi: "प्रपत्र-A संलग्न" },
    "nominee.all_contributions_signed": { en: "All Landowner Contributions Signed", hi: "सभी भूमिस्वामी योगदान हस्ताक्षरित" },
    // Already employed banner keys
    "nominee.already_appointed_title": { en: "Already Appointed", hi: "पहले से नियुक्त" },
    "nominee.already_employed": { en: "Already Employed", hi: "पहले से नियोजित" },
    "nominee.already_appointed_desc": { en: "You have already been appointed through another nomination pool. You cannot submit another employment application.", hi: "आप पहले से ही किसी अन्य नामांकन पूल के माध्यम से नियुक्त हो चुके हैं। आप दूसरा रोज़गार आवेदन जमा नहीं कर सकते।" },
    // Citizen portal keys — added to resolve missing translation values
    "actions.complete_kyc_to_apply": { en: "Complete KYC to Apply", hi: "अवेदन हेतु केवाईसी पूर्ण करें" },
    "dual_entitlement": { en: "Dual Entitlement", hi: "द्वैत पात्रता" },
    "active_nominee_profile": { en: "Active Nominee Profile · Own Land Acquired by ECL?", hi: "सक्रिय नामिती प्रोफ़ाइल · ईसीएल द्वारा अधिग्रहीत भूमि?" },
    "employment_nominee": { en: "Employment Nominee Candidate", hi: "रोज़गार नामित उम्मीदवार" },
    "file_new_claim_desc": { en: "Click \"File New Claim\" to start filing your Form-I land acquisition compensation claim.", hi: "अपना प्रपत्र-I भूमि अधिग्रहण मुआवज़ा दावा दाखिल शुरू करने के लिए \"दावा दाखिल करें\" पर क्लिक करें।" },
    "kyc_required_to_file": { en: "Complete your KYC verification first to become eligible to file Form-I land compensation claims.", hi: "प्रपत्र-I भूमि मुआवज़ा दावा दाखिल करने के पात्र होने के लिए पहले अपना केवाईसी सत्यापन पूरा करें।" },
    "no_claims_filed": { en: "No Form-I Claims Filed Yet", hi: "अभी तक कोई फॉर्म-I दावा दाखिल नहीं किया गया" },
    "own_land_desc": { en: "If you own land in an ECL acquisition project, you can submit Form-I without needing a pre-registered share.", hi: "यदि आप किसी ईसीएल अधिग्रहण परियोजना में भूमि के मालिक हैं, तो आप पूर्व-पंजीकृत हिस्से की आवश्यकता के बिना प्रपत्र-I दावा दाखिल कर सकते हैं।" },
    "paf_family_member": { en: "PAF Family Member", hi: "पीएएफ परिवार सदस्य" },
    "project_affected_family_member": { en: "Project Affected Family (PAF) Member", hi: "परियोजना प्रभावित परिवार (पीएएफ) सदस्य" },
    "registered_landowner": { en: "Registered Landowner", hi: "पंजीकृत भूमि स्वामी" },
    // Document center keys
    "document_center.title": { en: "Document Center", hi: "दस्तावेज़ केंद्र" },
    "document_center.description": { en: "Download and manage statutory documents for your verified land claims", hi: "अपने सत्यापित भूमि दावों के लिए वैधानिक दस्तावेज़ डाउनलोड और प्रबंधित करें" },
    "document_center.section1_title": { en: "Statutory Documents", hi: "वैधानिक दस्तावेज़" },
    "document_center.section1_desc": { en: "Form-I, Form-V, Form-VI and other statutory form copies", hi: "प्रपत्र-I, प्रपत्र-V, प्रपत्र-VI और अन्य वैधानिक फॉर्मों की प्रतियां" },
    "document_center.section2_title": { en: "Upload & Verification", hi: "अपलोड और सत्यापन" },
    "document_center.section2_desc": { en: "Upload signed documents and track verification status", hi: "हस्ताक्षरित दस्तावेज़ अपलोड करें और सत्यापन स्थिति ट्रैक करें" },
    "document_center.form_a_title": { en: "Form-I Nomination Consent", hi: "प्रपत्र-I नामांकन सहमति" },
    "document_center.form_a_subtitle": { en: "Signed Form-A for land nomination", hi: "भूमि नामांकन के लिए हस्ताक्षरित प्रपत्र-A" },
    "document_center.form_a_sop": { en: "Download Form-A, sign with witnesses, and upload", hi: "प्रपत्र-A डाउनलोड करें, गवाहों के साथ हस्ताक्षर करें, और अपलोड करें" },
    "document_center.form_v_title": { en: "Form-V Employment Application", hi: "प्रपत्र-V रोज़गार आवेदन" },
    "document_center.form_v_subtitle": { en: "Form-V for employment nomination", hi: "रोज़गार नामांकन के लिए प्रपत्र-V" },
    "document_center.form_v_sop": { en: "Download Form-V, fill, and upload", hi: "प्रपत्र-V डाउनलोड करें, भरें, और अपलोड करें" },
    "document_center.form_vi_title": { en: "Form-VI Employment Application", hi: "प्रपत्र-VI रोज़गार आवेदन" },
    "document_center.form_vi_subtitle": { en: "Form-VI for employment nomination", hi: "रोज़गार नामांकन के लिए प्रपत्र-VI" },
    "document_center.form_vi_sop": { en: "Download Form-VI, fill, and upload", hi: "प्रपत्र-VI डाउनलोड करें, भरें, और अपलोड करें" },
    "document_center.age_proof_title": { en: "Age Proof", hi: "आयु प्रमाण" },
    "document_center.age_proof_subtitle": { en: "Documents for age verification", hi: "आयु सत्यापन के लिए दस्तावेज़" },
    "document_center.age_proof_sop": { en: "Upload age proof documents", hi: "आयु प्रमाण दस्तावेज़ अपलोड करें" },
    "document_center.affidavit_title": { en: "Affidavit", hi: "शपथपत्र" },
    "document_center.affidavit_subtitle": { en: "Legal affidavit document", hi: "कानूनी शपथपत्र दस्तावेज़" },
    "document_center.affidavit_sop": { en: "Download affidavit, notarize, and upload", hi: "शपथपत्र डाउनलोड करें, नोटरी कराएं, और अपलोड करें" },
    "document_center.badge_docxengine": { en: "Docx Engine", hi: "डॉक्स इंजन" },
    "document_center.close": { en: "Close", hi: "बंद करें" },
    "document_center.complete_desc": { en: "All documents uploaded and verified", hi: "सभी दस्तावेज़ अपलोड और सत्यापित हो गए हैं" },
    "document_center.complete_title": { en: "Document Completion", hi: "दस्तावेज़ पूर्णता" },
    "document_center.completeness": { en: "Document Completeness", hi: "दस्तावेज़ पूर्णता" },
    "document_center.download_form_a_docx": { en: "Download Form-I DOCX", hi: "प्रपत्र-I DOCX डाउनलोड करें" },
    "document_center.download_form_a_pdf": { en: "Download Form-I PDF", hi: "प्रपत्र-I PDF डाउनलोड करें" },
    "document_center.download_form_v_pdf": { en: "Download Form-V PDF", hi: "प्रपत्र-V PDF डाउनलोड करें" },
    "document_center.download_form_vi_pdf": { en: "Download Form-VI PDF", hi: "प्रपत्र-VI PDF डाउनलोड करें" },
    "document_center.form_a_card_title": { en: "Form-I Card", hi: "प्रपत्र-I कार्ड" },
    "document_center.form_a_card_desc": { en: "Nomination consent card details", hi: "नामांकन सहमति कार्ड विवरण" },
    "document_center.or_upload_witness": { en: "Or upload witness document", hi: "या गवाह दस्तावेज़ अपलोड करें" },
    "document_center.pending": { en: "Pending", hi: "लंबित" },
    "document_center.signed_copy_attached": { en: "Signed copy attached", hi: "हस्ताक्षरित प्रति संलग्न है" },
    "document_center.sop_1": { en: "Step 1: Download document", hi: "चरण 1: दस्तावेज़ डाउनलोड करें" },
    "document_center.sop_2": { en: "Step 2: Sign with witnesses", hi: "चरण 2: गवाहों के साथ हस्ताक्षर करें" },
    "document_center.sop_3": { en: "Step 3: Upload scanned copy", hi: "चरण 3: स्कैन की गई प्रति अपलोड करें" },
    "document_center.sop_4": { en: "Step 4: Submit for verification", hi: "चरण 4: सत्यापन के लिए जमा करें" },
    "document_center.sop_instructions": { en: "Follow instructions for signing and uploading", hi: "हस्ताक्षर और अपलोड के लिए निर्देशों का पालन करें" },
    "document_center.stage1_title": { en: "Stage 1: Document Preparation", hi: "चरण 1: दस्तावेज़ तैयारी" },
    "document_center.stage1_desc": { en: "Download and prepare all required statutory documents", hi: "आवश्यक सभी वैधानिक दस्तावेज़ डाउनलोड और तैयार करें" },
    "document_center.stage2_title": { en: "Stage 2: Sign & Upload", hi: "चरण 2: हस्ताक्षर और अपलोड" },
    "document_center.stage2_desc": { en: "Sign documents with witnesses and upload scanned copy", hi: "गवाहों के साथ दस्तावेज़ पर हस्ताक्षर करें और स्कैन की गई प्रति अपलोड करें" },
    "document_center.stage3_title": { en: "Stage 3: Verification", hi: "चरण 3: सत्यापन" },
    "document_center.stage3_desc": { en: "Officer verification of uploaded documents", hi: "अपलोड किए गए दस्तावेज़ों का अधिकारी द्वारा सत्यापन" },
    "document_center.upload_removed": { en: "Document removed", hi: "दस्तावेज़ हटा दिया गया" },
    "document_center.upload_success": { en: "Document uploaded successfully", hi: "दस्तावेज़ सफलतापूर्वक अपलोड हो गया" },
    "document_center.uploaded": { en: "Uploaded", hi: "अपलोड किया गया" },
    "document_center.uploaded_count": { en: "{count} / {total} documents uploaded", hi: "{count} / {total} दस्तावेज़ अपलोड किए गए" },
    "document_center.locked": { en: "Locked", hi: "लॉक" },
    "document_center.form_v_submitted_locked_title": { en: "Signed Form-V & Form-VI Submitted & Locked", hi: "हस्ताक्षरित प्रपत्र-V और प्रपत्र-VI जमा एवं लॉक" },
    "document_center.form_v_submitted_locked_desc": { en: "Your signed Form-V and Form-VI copies are verified and locked. Supporting documents (Age Proof and Affidavit) lock once uploaded or upon application acceptance.", hi: "आपकी हस्ताक्षरित प्रपत्र-V और प्रपत्र-VI प्रतियां सत्यापित एवं लॉक हो चुकी हैं। सहायक दस्तावेज़ (आयु प्रमाण और शपथपत्र) अपलोड होने या आवेदन स्वीकृति के बाद लॉक हो जाएंगे।" },
    "document_center.all_slots_locked_desc": { en: "Your application has entered official verification and all statutory document slots are locked in read-only mode.", hi: "आपका आवेदन आधिकारिक सत्यापन में प्रवेश कर चुका है और सभी वैधानिक दस्तावेज़ स्लॉट केवल-पठन मोड में लॉक हैं।" },
    "document_center.signed_copies_submitted_locked": { en: "Signed copies verified & application submitted (locked)", hi: "हस्ताक्षरित प्रतियां सत्यापित और आवेदन जमा (लॉक)" },
    "document_center.slot_locked_error": { en: "This document slot is locked and cannot be modified.", hi: "यह दस्तावेज़ स्लॉट लॉक है और इसे बदला नहीं जा सकता।" },
    "document_center.slot_locked_no_file": { en: "Submission locked — no document uploaded", hi: "जमा लॉक — कोई दस्तावेज़ अपलोड नहीं किया गया" },
    "document_center.loading_docs": { en: "Loading uploaded documents...", hi: "अपलोड किए गए दस्तावेज़ लोड हो रहे हैं..." },
    "document_center.upload_error": { en: "Failed to sync signed document", hi: "हस्ताक्षरित दस्तावेज़ सिंक करने में विफल" },
    "document_center.remove_error": { en: "Failed to remove signed document", hi: "हस्ताक्षरित दस्तावेज़ हटाने में विफल" },
    // PAF card keys
    "paf_card.id": { en: "PAF ID", hi: "पीएएफ आईडी" },
    // PAF family keys
    "paf_family.asset_types": { en: "Houses, Trees & Wells", hi: "घर, पेड़ और कुएं" },
    "paf_family.assets_recorded": { en: "Assets Recorded", hi: "दर्ज संपत्तियां" },
    "paf_family.census": { en: "Digital PAF Census", hi: "डिजिटल पीएएफ जनगणना" },
    "paf_family.members": { en: "Members", hi: "सदस्य" },
    "paf_family.registered_members": { en: "Registered Family Members", hi: "पंजीकृत परिवार सदस्य" },
    "paf_family.verified_assets": { en: "Verified Assets", hi: "सत्यापित संपत्तियां" },
    // Header & Notification Center keys
    "theme.toggle": { en: "Toggle dark mode", hi: "डार्क मोड टॉगल करें" },
    "actions.citizen_login": { en: "Citizen Login", hi: "नागरिक लॉगिन" },
    "notifications.breadcrumb_home": { en: "Home", hi: "होम" },
    "notifications.badge": { en: "Citizen Alerts", hi: "नागरिक सूचनाएं" },
    "notifications.title": { en: "Notification Center", hi: "सूचना केंद्र" },
    "notifications.subtitle": { en: "Statutory notice publications, title verification updates, and RTGS payment alerts", hi: "वैधानिक नोटिस प्रकाशन, स्वामित्व सत्यापन अपडेट और आरटीजीएस भुगतान अलर्ट" },
    "notifications.new_count": { en: "new", hi: "नई" },
    "notifications.new_badge": { en: "NEW", hi: "नया" },
    "notifications.mark_all_read": { en: "Mark All Read", hi: "सभी को पढ़ा हुआ चिह्नित करें" },
    "notifications.mark_read": { en: "Mark Read", hi: "पढ़ा हुआ चिह्नित करें" },
    "notifications.loading": { en: "Loading notifications…", hi: "सूचनाएं लोड हो रही हैं…" },
    "notifications.empty_title": { en: "No Notifications", hi: "कोई सूचना नहीं" },
    "notifications.empty_desc": { en: "You are all caught up! New statutory updates regarding your claims and nominations will appear here.", hi: "आप पूरी तरह से अपडेट हैं! आपके दावों और नामांकन से संबंधित नए वैधानिक अपडेट यहां दिखाई देंगे।" },
    "notifications.update_error": { en: "Error updating notification", hi: "सूचना अपडेट करने में त्रुटि" },
  },
  "land_acquisition": {
    "kpi.proposed_employment": {
      "en": "Proposed Employment Quota",
      "hi": "प्रस्तावित रोज़गार कोटा"
    },
    "detail.dossier_download_started": {
      "en": "Proposal dossier download started…",
      "hi": "प्रस्ताव फ़ाइल डाउनलोड प्रारंभ हुई…"
    },
    "detail.dossier_download_fail": {
      "en": "Failed to download proposal dossier",
      "hi": "प्रस्ताव फ़ाइल डाउनलोड करने में विफल"
    },
    "detail.download_dossier": {
      "en": "Download Proposal Dossier (ZIP)",
      "hi": "प्रस्ताव फ़ाइल डाउनलोड करें (ZIP)"
    },
    "action_forward_proposal": { "en": "Forward Proposal", "hi": "प्रस्ताव आगे भेजें" },
    "cancel": { "en": "Cancel", "hi": "रद्द करें" },
    "title": { "en": "Land Acquisition", "hi": "भूमि अधिग्रहण" },
    "annexure_b_plots": { en: "Annexure B (Prior)", hi: "अनुबंध B (पूर्व)" },
    "confirm_m3_cta": { en: "Confirm & Open Landowner Claims Intake", hi: "पुष्टि करें एवं भूमिस्वामी दावा पंजीकरण खोलें" },
    "cost_sheet.across_acreage": { en: "Across total scheduled acreage", hi: "कुल अनुसूचित रकबे के आधार पर" },
    "cost_sheet.auto_calc_no_data": { en: "No acreage data found in mouza abstract. Please ensure plot schedule is populated first.", hi: "मौज़ा सार में रकबे का कोई डेटा नहीं मिला। कृपया पहले भूखंड अनुसूची भरें।" },
    "cost_sheet.avg_cost_per_acre": { en: "Average Cost / Acre", hi: "औसत लागत / एकड़" },
    "cost_sheet.btn_auto_normative": { en: "Auto-Calculate Normative", hi: "मानक अनुसार स्वतः गणना करें" },
    "cost_sheet.btn_calculate_now": { en: "Open Calculation Sheet", hi: "गणना पत्रक खोलें" },
    "cost_sheet.btn_edit_parameters": { en: "Edit Calculation Parameters", hi: "गणना मापदंड संपादित करें" },
    "cost_sheet.btn_open_calc": { en: "Open Calculation Dialog", hi: "गणना विवरण खोलें" },
    "cost_sheet.btn_save_submit": { en: "Save & Submit Cost Sheet", hi: "लागत पत्रक सहेजें एवं प्रस्तुत करें" },
    "cost_sheet.btn_view_breakdown": { en: "View Full Calculation Breakdown", hi: "संपूर्ण गणना विवरण देखें" },
    "cost_sheet.cost_distribution": { en: "Financial Allocation Distribution", hi: "वित्तीय आवंटन वितरण" },
    "cost_sheet.dialog_desc": { en: "Normative financial sheet for land valuation, stamp duty, mutation, PAF rehabilitation, and statutory allowances.", hi: "भूमि मूल्यांकन, स्टांप शुल्क, नामांतरण, पीएएफ पुनर्वास और वैधानिक भत्तों के लिए मानक वित्तीय पत्रक।" },
    "cost_sheet.dialog_title": { en: "Land Acquisition Financial Cost Calculation Sheet", hi: "भूमि अधिग्रहण वित्तीय लागत गणना पत्रक" },
    "cost_sheet.error_desc": { en: "Unable to fetch cost calculation data for this proposal.", hi: "इस प्रस्ताव के लिए लागत गणना विवरण प्राप्त करने में असमर्थ।" },
    "cost_sheet.error_title": { en: "Error loading cost sheet", hi: "लागत पत्रक लोड करने में त्रुटि" },
    "cost_sheet.loading": { en: "Loading Land Acquisition Financial Cost Calculation Sheet...", hi: "भूमि अधिग्रहण वित्तीय लागत गणना पत्रक लोड हो रहा है..." },
    "cost_sheet.locked": { en: "Calculation sheet locked", hi: "गणना पत्रक लॉक है" },
    "cost_sheet.normative_computed": { en: "Normative cost estimate generated based on plot acreages & baseline rates", hi: "भूखंड रकबे एवं आधारभूत दरों के आधार पर मानक लागत अनुमान तैयार किया गया" },
    "cost_sheet.saved_success": { en: "Cost calculation sheet saved successfully", hi: "लागत गणना पत्रक सफलतापूर्वक सहेजा गया" },
    "cost_sheet.schedule_scope": { en: "Schedule Scope", hi: "अनुसूची दायरा" },
    "cost_sheet.status_draft": { en: "Draft / Calculation Pending", hi: "प्रारूप / गणना लंबित" },
    "cost_sheet.status_submitted": { en: "Cost Calculation Submitted", hi: "लागत गणना प्रस्तुत" },
    "cost_sheet.summary_desc": { en: "Normative financial estimation and statutory budget ceiling for land valuation, registration, R&R, and levies.", hi: "भूमि मूल्यांकन, पंजीकरण, पुनर्वास एवं पुनर्स्थापन (R&R) तथा वैधानिक शुल्कों के लिए मानक वित्तीय अनुमान और बजट सीमा।" },
    "cost_sheet.summary_title": { en: "Land Acquisition Financial Cost Summary", hi: "भूमि अधिग्रहण वित्तीय लागत सारांश" },
    "cost_sheet.total_commitment_label": { en: "Total Acquisition Financial Commitment", hi: "कुल अधिग्रहण वित्तीय प्रतिबद्धता" },
    "cost_sheet.total_commitment_sub": { en: "Consolidated budget commitment covering land acquisition, solatium, PAF rehabilitation, and statutory charges.", hi: "भूमि अधिग्रहण, सोलेशियम, पीएएफ पुनर्वास और वैधानिक शुल्कों को शामिल करते हुए समेकित बजट प्रतिबद्धता।" },
    "cost_sheet.unsubmitted_desc": { en: "Open the calculation dialog to compute normative figures based on schedule acreages or edit line items.", hi: "अनुसूची रकबे के आधार पर मानक आंकड़ों की गणना करने या मदों को संपादित करने के लिए गणना संवाद खोलें।" },
    "cost_sheet.unsubmitted_title": { en: "Financial Cost Calculation Sheet Pending Submission", hi: "वित्तीय लागत गणना पत्रक प्रस्तुति हेतु लंबित" },
    "detail.form_vii_desc": { en: "Statutory certificate and plot-wise reconciliation with adjacent colliery or Area.", hi: "निकटवर्ती कोलियरी या क्षेत्र के साथ वैधानिक प्रमाणपत्र और भूखंड-वार मिलान।" },
    "detail.form_vii_title": { en: "Form-VII — Cross-Colliery Boundary Reconciliation", hi: "Form-VII — अंतर-कोलियरी सीमा मिलान" },
    "detail.open_form_vii": { en: "Generate & Sign Form-VII", hi: "Form-VII तैयार करें एवं हस्ताक्षर करें" },
    "detail.open_m3_claims": { en: "Open Landowner Claims", hi: "भूमिस्वामी दावे खोलें" },
    "dropped_plots": { en: "Dropped (Excluded)", hi: "छोड़े गए (अपवर्जित)" },
    "eligible_net_area": { en: "Eligible Net Acquisition Area:", hi: "पात्र शुद्ध अधिग्रहण क्षेत्रफल:" },
    "eligible_plots": { en: "Eligible for Claims", hi: "दावों के लिए पात्र" },
    "flags.auto_detect_note": { en: "Auto-detected from plot land types when plots are added. Update manually if any classification was missed.", hi: "भूखंड जोड़ते समय भूमि प्रकार से स्वतः चिह्नित। यदि कोई श्रेणी छूट गई हो तो मैन्युअल रूप से अद्यतन करें।" },
    "flags.debottar": { en: "Debottar Land", hi: "देवोत्तर भूमि" },
    "flags.debottar_help": { en: "Land dedicated to religious/charitable purposes", hi: "धार्मिक / धर्मार्थ उद्देश्यों के लिए समर्पित भूमि" },
    "flags.disputed": { en: "Disputed Land", hi: "विवादित भूमि" },
    "flags.disputed_help": { en: "Land under litigation or boundary dispute", hi: "मुकदमेबाजी या सीमा विवाद के अधीन भूमि" },
    "flags.forest": { en: "Forest Land", hi: "वन भूमि" },
    "flags.forest_help": { en: "Forest land requiring forest clearance (NPV/CA)", hi: "वन स्वीकृति (NPV/CA) की आवश्यकता वाली वन भूमि" },
    "flags.formal_negotiation": { en: "Formal Negotiation", hi: "औपचारिक वार्ता" },
    "flags.negotiation_help": { en: "Formal negotiation with landowners initiated", hi: "भूमिस्वामियों के साथ औपचारिक वार्ता प्रारंभ" },
    "flags.tribal": { en: "Tribal Land", hi: "जनजातीय भूमि" },
    "flags.tribal_help": { en: "Land under tribal protection (Scheduled Areas)", hi: "जनजातीय संरक्षण (अनुसूचित क्षेत्रों) के अधीन भूमि" },
    "flags.update_failed": { en: "Failed to update special land flag", hi: "विशेष भूमि चिह्न अद्यतन करने में विफल" },
    "flags.updated": { en: "Special land flag updated", hi: "विशेष भूमि चिह्न अद्यतन किया गया" },
    "forms.dossier_desc": { en: "Download the complete certified statutory docket archive (.zip) containing all verified schedules, abstracts, and affidavits.", hi: "सभी सत्यापित अनुसूचियों, सार और शपथपत्रों वाला संपूर्ण प्रमाणित वैधानिक डॉकेट संग्रह (.zip) डाउनलोड करें।" },
    "forms.dossier_package_name": { en: "Sealed Land Acquisition Dossier Docket", hi: "मुहरबंद भूमि अधिग्रहण डोजियर डॉकेट" },
    "forms.dossier_package_sub": { en: "Certified archive (.zip) containing Annexures A/B/C, Form-XVI, and gazette references.", hi: "अनुबंध A/B/C, Form-XVI और राजपत्र संदर्भों वाला प्रमाणित संग्रह (.zip)।" },
    "forms.dossier_title": { en: "Statutory Dossier Package", hi: "वैधानिक डोजियर पैकेज" },
    "forms.form_vii_workspace_desc": { en: "Generate, review, and e-sign the joint boundary reconciliation docket for adjacent colliery concurrence.", hi: "निकटवर्ती कोलियरी की सहमति के लिए संयुक्त सीमा मिलान डॉकेट तैयार करें, समीक्षा करें और ई-हस्ताक्षर करें।" },
    "forms.form_vii_workspace_title": { en: "Form-VII Interactive Document Workspace", hi: "Form-VII संवादात्मक दस्तावेज़ कार्यक्षेत्र" },
    "forms.form_xxii_breached_desc": { en: "Limits breached. Open workspace to generate and sign Form-XXII deviation docket.", hi: "सीमा पार हो गई है। Form-XXII विचलन डॉकेट तैयार करने और हस्ताक्षर करने के लिए कार्यक्षेत्र खोलें।" },
    "forms.form_xxii_normal_desc": { en: "Open the Form-XXII interactive document workspace for review or advance draft.", hi: "समीक्षा या अग्रिम प्रारूप के लिए Form-XXII संवादात्मक दस्तावेज़ कार्यक्षेत्र खोलें।" },
    "forms.form_xxii_workspace_title": { en: "Form-XXII Board Deviation Workspace", hi: "Form-XXII बोर्ड विचलन कार्यक्षेत्र" },
    "forms.special_land_desc": { en: "Flags for special land categories affecting Form-XXII deviation approval. Auto-detected from plot land types; update manually if detection missed any.", hi: "Form-XXII विचलन अनुमोदन को प्रभावित करने वाली विशेष भूमि श्रेणियों के चिह्न। भूखंड भूमि प्रकार से स्वतः चिह्नित; यदि कोई छूट गया हो तो मैन्युअल रूप से अद्यतन करें।" },
    "forms.special_land_title": { en: "Special Land Classification", hi: "विशेष भूमि वर्गीकरण" },
    "legal_compliance_body": { en: "Opening Landowner Claims intake will mark all eligible plots as published, capture a baseline satellite map for boundary tracking, open the 21-day public notice period, and initiate the parallel PAF census.", hi: "भूमिस्वामी दावा पंजीकरण खोलने से सभी पात्र भूखंड प्रकाशित के रूप में चिह्नित हो जाएंगे, सीमा ट्रैकिंग के लिए आधारभूत उपग्रह मानचित्र सुरक्षित किया जाएगा, 21-दिवसीय सार्वजनिक सूचना अवधि शुरू होगी और समानांतर पीएएफ जनगणना प्रारंभ हो जाएगी।" },
    "legal_compliance_header": { en: "Statutory Mandate & Safeguards", hi: "वैधानिक अधिदेश एवं सुरक्षा उपाय" },
    "loading_eligibility_preview": { en: "Evaluating plot eligibility schedules...", hi: "भूखंड पात्रता अनुसूचियों का मूल्यांकन हो रहा है..." },
    "no_eligible_plots_desc": { en: "All plot schedules under this proposal have been dropped or fully purchased under Annexure B.", hi: "इस प्रस्ताव के अंतर्गत सभी भूखंड अनुसूचियां हटा दी गई हैं या अनुबंध B के तहत पूर्णतः क्रय की जा चुकी हैं।" },
    "no_eligible_plots_title": { en: "No Eligible Plots Found", hi: "कोई पात्र भूखंड नहीं मिला" },
    "no_proposals_desc": { en: "Create your first land acquisition proposal against a locked project baseline to begin the CL-1 checklist and Area/HQ vetting workflow.", hi: "CL-1 चेकलिस्ट और क्षेत्र/मुख्यालय जांच कार्यप्रवाह शुरू करने के लिए लॉक की गई परियोजना आधाररेखा के विरुद्ध अपना पहला भूमि अधिग्रहण प्रस्ताव बनाएं।" },
    "no_proposals_title": { en: "No acquisition proposals yet", hi: "अभी तक कोई अधिग्रहण प्रस्ताव नहीं है" },
    "not_vested_desc": { en: "This proposal has not yet reached the required statutory vesting stage. Claims intake requires the statutory vesting milestone to be completed first.", hi: "यह प्रस्ताव अभी तक आवश्यक वैधानिक निहित चरण तक नहीं पहुंचा है। दावा पंजीकरण के लिए पहले वैधानिक निहित मील का पत्थर पूरा होना आवश्यक है।" },
    "not_vested_title": { en: "Statutory Vesting Incomplete", hi: "वैधानिक निहित प्रक्रिया अपूर्ण" },
    "plots.view_title": { en: "View Plot Details", hi: "भूखंड विवरण देखें" },
    "preview_error_title": { en: "Eligibility Evaluation Failed", hi: "पात्रता मूल्यांकन विफल" },
    "proposal_code": { en: "Proposal Reference", hi: "प्रस्ताव संदर्भ" },
    "proposal_create_error": { en: "Failed to create proposal", hi: "प्रस्ताव बनाने में विफल" },
    "proposal_created_desc": { en: "Proposal created successfully.", hi: "प्रस्ताव सफलतापूर्वक बनाया गया।" },
    "proposal_created_title": { en: "Proposal Created", hi: "प्रस्ताव बनाया गया" },
    "rates.description": { en: "Normative valuation rates used to calculate compensation, solvency limits, and project budget ceilings.", hi: "मुआवजा, शोधन क्षमता सीमा और परियोजना बजट सीमा की गणना के लिए प्रयुक्त मानक मूल्यांकन दरें।" },
    "rates.edit_rates": { en: "Update Valuation Rates", hi: "मूल्यांकन दरें अद्यतन करें" },
    "rates.sub_desc": { en: "Normative rates are configured per colliery and acquisition mode.", hi: "मानक दरें प्रत्येक कोलियरी और अधिग्रहण माध्यम के अनुसार निर्धारित हैं।" },
    "statutory_certification_label": { en: "Statutory Vesting Certification", hi: "वैधानिक निहित प्रमाणन" },
    "statutory_declaration_text": { en: "I hereby certify under statutory mandate that the required statutory notification has been duly published and executed, land has vested in the Central Government / ECL, and the plot schedules above are certified eligible for citizen claims intake.", hi: "मैं वैधानिक अधिदेश के अंतर्गत प्रमाणित करता/करती हूं कि आवश्यक वैधानिक अधिसूचना विधिवत प्रकाशित एवं निष्पादित हो चुकी है, भूमि केंद्र सरकार / ECL में निहित हो गई है, तथा उपरोक्त भूखंड अनुसूचियां नागरिक दावा पंजीकरण के लिए पात्र प्रमाणित हैं।" },
    "statutory_trigger_desc": { en: "Confirm statutory publication, verify plot eligibility, and unlock citizen claims intake.", hi: "वैधानिक प्रकाशन की पुष्टि करें, भूखंड पात्रता सत्यापित करें और नागरिक दावा पंजीकरण खोलें।" },
    "statutory_trigger_title": { en: "Statutory Land Vesting & Claims Opening", hi: "वैधानिक भूमि निहितीकरण एवं दावा प्रारंभ" },
    "tabs.forms": { en: "Forms", hi: "प्रपत्र" },
    "tabs.rates": { en: "Rates", hi: "दरें" },
    "total_plots": { en: "Total Plots", hi: "कुल भूखंड" },
    "trigger_m3_success": { en: "Landowner Claims intake opened! Eligible plots released to Landowner Claims and baseline satellite map captured.", hi: "भूमिस्वामी दावा पंजीकरण खुल गया! पात्र भूखंड भूमिस्वामी दावों के लिए जारी कर दिए गए हैं और आधारभूत उपग्रह मानचित्र सुरक्षित कर लिया गया है।" },
    "triggering": { en: "Opening Landowner Claims...", hi: "भूमिस्वामी दावे खुल रहे हैं..." },
  },
"paf_census": {
    "actions.add_asset": {
      "en": "Add Asset",
      "hi": "संपत्ति जोड़ें"
    },
    "actions.add_justification": {
      "en": "Add Justification",
      "hi": "औचित्य"
    },
    "actions.add_member": {
      "en": "Add Member",
      "hi": "सदस्य जोड़ें"
    },
    "actions.back_to_list": {
      "en": "Return to Census List",
      "hi": "जनगणना सूची पर वापस जाएं"
    },
    "actions.cancel": {
      "en": "Cancel",
      "hi": "रद्द करें"
    },
    "actions.close": {
      "en": "Close",
      "hi": "बंद करें"
    },
    "actions.copied": {
      "en": "Copied",
      "hi": "कॉपी किया गया"
    },
    "actions.copy_id": {
      "en": "Copy ID",
      "hi": "आईडी कॉपी करें"
    },
    "actions.dispatching": {
      "en": "Dispatching…",
      "hi": "प्रेषित किया जा रहा है…"
    },
    "actions.download_pdf": {
      "en": "Download PDF",
      "hi": "पीडीएफ डाउनलोड करें"
    },
    "actions.edit": {
      "en": "Edit Asset",
      "hi": "संपादित करें"
    },
    "actions.edit_bank_details": {
      "en": "Edit Bank Details",
      "hi": "बैंक विवरण संपादित करें"
    },
    "actions.edit_census": {
      "en": "Edit Census",
      "hi": "संपादित करें जनगणना"
    },
    "actions.edit_justification": {
      "en": "Edit Justification",
      "hi": "संपादित करें औचित्य"
    },
    "actions.generating_pdf": {
      "en": "Generating PDF...",
      "hi": "पीडीएफ तैयार किया जा रहा है..."
    },
    "actions.import": {
      "en": "Import",
      "hi": "Import"
    },
    "actions.lock_census": {
      "en": "Lock Census Register (Final)",
      "hi": "जनगणना रजिस्टर लॉक करें (अंतिम)"
    },
    "actions.next": {
      "en": "Next",
      "hi": "आगे"
    },
    "actions.next_assets": {
      "en": "Next: Assets →",
      "hi": "आगे: संपत्तियां →"
    },
    "actions.next_members": {
      "en": "Next: Members →",
      "hi": "आगे: सदस्य →"
    },
    "actions.next_review": {
      "en": "Next: Review →",
      "hi": "आगे: समीक्षा →"
    },
    "actions.next_socioeconomic": {
      "en": "Next: Socio-Economic →",
      "hi": "आगे: सामाजिक-आर्थिक →"
    },
    "actions.previous": {
      "en": "Previous",
      "hi": "पीछे"
    },
    "actions.print_docket": {
      "en": "Print Docket",
      "hi": "डॉकेट प्रिंट करें"
    },
    "actions.remove": {
      "en": "Remove",
      "hi": "हटाएं"
    },
    "actions.replace": {
      "en": "Replace",
      "hi": "बदलें"
    },
    "actions.save_bank_details": {
      "en": "Save Bank Details",
      "hi": "बैंक विवरण सहेजें"
    },
    "actions.save_changes": {
      "en": "Save Changes",
      "hi": "परिवर्तन सहेजें"
    },
    "actions.save_justification": {
      "en": "Save Justification",
      "hi": "सहेजें औचित्य"
    },
    "actions.saving": {
      "en": "Saving...",
      "hi": "सहेजा जा रहा है..."
    },
    "actions.submit_census": {
      "en": "Submit Census",
      "hi": "जनगणना जमा करें"
    },
    "actions.submit_field_survey": {
      "en": "Submit Field Survey",
      "hi": "सबमिट करें सर्वेक्षण"
    },
    "actions.unlock_amendment": {
      "en": "Unlock for Amendment",
      "hi": "संशोधन हेतु अनलॉक करें"
    },
    "actions.verify_pan": {
      "en": "Verify PAN & Authenticate",
      "hi": "पैन सत्यापित करें और प्रमाणीकृत करें"
    },
    "actions.view": {
      "en": "View",
      "hi": "देखें"
    },
    "actions.view_detail": {
      "en": "View Family Details",
      "hi": "परिवार विवरण देखें"
    },
    "alert.desc": {
      "en": "Once submitted, this census will be moved to FIELDSURVEY state and locked for surveyor edits pending verification.",
      "hi": "एक बार जमा करने के बाद, यह जनगणना फ़ील्ड सर्वे स्थिति में स्थानांतरित हो जाएगी और सत्यापन लंबित रहने तक सर्वेक्षक संपादनों के लिए लॉक हो जाएगी।"
    },
    "alert.title": {
      "en": "Almost Done",
      "hi": "लगभग पूरा"
    },
    "already_submitted": {
      "en": "Already Submitted",
      "hi": "जनगणना रिकॉर्ड पहले ही सत्यापन के लिए जमा किया जा चुका है"
    },
    "asset_classes.CROP": {
      "en": "Crop",
      "hi": "फसल"
    },
    "asset_classes.OTHER": {
      "en": "Other",
      "hi": "अन्य परिसंपत्ति"
    },
    "asset_classes.STRUCTURE": {
      "en": "Structure",
      "hi": "संरचना / मकान"
    },
    "asset_classes.TREE": {
      "en": "Tree",
      "hi": "वृक्ष / पेड़"
    },
    "asset_classes.WATER_SOURCE": {
      "en": "Water",
      "hi": "जल स्रोत / कुआं"
    },
    "asset_not_found": {
      "en": "Asset Not Found",
      "hi": "परिसंपत्ति रिकॉर्ड नहीं मिला"
    },
    "bank.dbt_badge": {
      "en": "DIRECT BENEFIT TRANSFER",
      "hi": "DIRECT BENEFIT TRANSFER"
    },
    "cannot_lock_with_unresolved_flagged_assets": {
      "en": "Cannot Lock With Unresolved Flagged Assets",
      "hi": "फ़्लैग की गई संपत्तियों का औचित्य दिए बिना जनगणना लॉक नहीं की जा सकती"
    },
    "card.action_card": {
      "en": "Card",
      "hi": "Card"
    },
    "card.assets": {
      "en": "Assets:",
      "hi": "Assets:"
    },
    "card.assets_verified": {
      "en": "Card Assets Verified",
      "hi": "परिसंपत्तियां सत्यापित"
    },
    "card.card_number_label": {
      "en": "Card Number",
      "hi": "कार्ड संख्या"
    },
    "card.cil_statutory_register": {
      "en": "CIL Statutory Register",
      "hi": "CIL Statutory Register"
    },
    "card.family_reference_label": {
      "en": "Family Reference",
      "hi": "पारिवारिक संदर्भ"
    },
    "card.head_name": {
      "en": "Card Head Name",
      "hi": "मुखिया"
    },
    "card.issuing_entity_label": {
      "en": "Issuing Entity",
      "hi": "जारीकर्ता निकाय"
    },
    "card.members": {
      "en": "Members:",
      "hi": "Members:"
    },
    "card.modal_desc": {
      "en": "Statutory CR-80 identification card with security verification token and A4 cutting docket.",
      "hi": "सुरक्षा सत्यापन टोकन और ए4 कटिंग डॉकेट के साथ सांविधिक सीआर-80 पहचान पत्र।"
    },
    "card.modal_title": {
      "en": "PAF Identity Card — {holderName}",
      "hi": "पीएएफ पहचान पत्र — {holderName}"
    },
    "card.not_issued_desc": {
      "en": "Card Not Issued Description",
      "hi": "Card Not Issued Description"
    },
    "card.official_docket_title": {
      "en": "Official A4 Statutory Card Docket & Cutting Sheet",
      "hi": "आधिकारिक ए4 सांविधिक कार्ड डॉकेट एवं कटिंग शीट"
    },
    "card.print_card_btn": {
      "en": "Print / Download Card",
      "hi": "Print / Download Card"
    },
    "card.print_download_a4": {
      "en": "Print / Download A4 Page",
      "hi": "ए4 पृष्ठ प्रिंट / डाउनलोड करें"
    },
    "card.print_save_pdf": {
      "en": "Print / Save PDF",
      "hi": "प्रिंट / पीडीएफ सहेजें"
    },
    "card.print_tooltip": {
      "en": "Print / Download PAF Identity Card",
      "hi": "Print / Download PAF Identity Card"
    },
    "card.security_token_label": {
      "en": "Security Token",
      "hi": "सुरक्षा टोकन"
    },
    "card.status": {
      "en": "State:",
      "hi": "State:"
    },
    "card.statutory_act_notice": {
      "en": "Sec 3(c) CBA Act 1957 & RFCTLARR 2013 R&R.",
      "hi": "Sec 3(c) CBA Act 1957 & RFCTLARR 2013 R&R."
    },
    "card.tab_a4": {
      "en": "A4 Printable Docket",
      "hi": "ए4 मुद्रण योग्य डॉकेट"
    },
    "card.tab_interactive": {
      "en": "Interactive Card",
      "hi": "इंटरैक्टिव कार्ड"
    },
    "card.title_active": {
      "en": "Card Title Active",
      "hi": "शीर्षक सक्रिय"
    },
    "card.title_pending": {
      "en": "Card Title Pending",
      "hi": "शीर्षक लंबित"
    },
    "card.verified_members": {
      "en": "Card Verified Members",
      "hi": "सत्यापित सदस्य"
    },
    "card.version": {
      "en": "Version:",
      "hi": "Version:"
    },
    "card.version_full": {
      "en": "FULL",
      "hi": "FULL"
    },
    "card.version_identity": {
      "en": "FIELD",
      "hi": "FIELD"
    },
    "categories.AGRILABOUR": {
      "en": "Agricultural Labourer",
      "hi": "कृषि मजदूर"
    },
    "categories.ARTISAN": {
      "en": "Artisan",
      "hi": "कारीगर"
    },
    "categories.LANDLESS_TRIBAL": {
      "en": "Landless Tribal",
      "hi": "भूमिहीन आदिवासी"
    },
    "categories.LANDOWNER": {
      "en": "Landowner",
      "hi": "भूमिस्वामी"
    },
    "categories.OTHER": {
      "en": "Other",
      "hi": "अन्य"
    },
    "categories.SHARECROPPER": {
      "en": "Sharecropper",
      "hi": "बटाईदार"
    },
    "categories.TENANT": {
      "en": "Tenant",
      "hi": "किराएदार"
    },
    "categories.TRADER": {
      "en": "Trader",
      "hi": "व्यापारी"
    },
    "checklist.workspace_desc": { en: "Statutory verification checklist validating identity proofs, land dependency, and BPL certifications", hi: "पहचान प्रमाण, भूमि निर्भरता और BPL प्रमाणपत्रों का सत्यापन करने वाली वैधानिक जांच सूची" },
    "checklist.workspace_title": {
      "en": "PAF Census Clearances & Verification",
      "hi": "PAF Census Clearances & Verification"
    },
    "comments.final_census_lock_approved": {
      "en": "Final census lock approved by Area Officer",
      "hi": "Final census lock approved by Area Officer"
    },
    "comments.pan_verified_officer": {
      "en": "Officer verified PAN and identity",
      "hi": "Officer verified PAN and identity"
    },
    "comments.reverted_for_amendment": {
      "en": "Authorized recall to Field Survey for census amendment",
      "hi": "Authorized recall to Field Survey for census amendment"
    },
    "comments.submitted_survey": {
      "en": "Submitted for Field Survey",
      "hi": "Submitted for Field Survey"
    },
    "common.actions": {
      "en": "Actions",
      "hi": "कार्रवाई"
    },
    "common.agriculture": {
      "en": "Agriculture / Allied",
      "hi": "Agriculture / Allied"
    },
    "common.assets_count": {
      "en": "assets",
      "hi": "परिसंपत्तियां"
    },
    "common.members_count": {
      "en": "members",
      "hi": "सदस्य"
    },
    "common.no": {
      "en": "No",
      "hi": "No"
    },
    "common.not_provided": {
      "en": "Not Provided",
      "hi": "Not Provided"
    },
    "common.not_specified": {
      "en": "Cultivator / Landowner",
      "hi": "Cultivator / Landowner"
    },
    "common.pending": {
      "en": "Pending",
      "hi": "Pending"
    },
    "common.verifying": {
      "en": "Verifying...",
      "hi": "Verifying..."
    },
    "common.yes": {
      "en": "Yes",
      "hi": "Yes"
    },
    "dialog.paf_id_label": {
      "en": "Allocated PAF ID",
      "hi": "Allocated PAF ID"
    },
    "dialog.success_desc": {
      "en": "The Project Affected Family census has been registered and assigned a unique 16-digit Verhoeff ID.",
      "hi": "The Project Affected Family census has been registered and assigned a unique 16-digit Verhoeff ID."
    },
    "dialog.success_title": {
      "en": "PAF Census Submitted Successfully",
      "hi": "PAF Census Submitted Successfully"
    },
    "dialogs.bank_details_desc": {
      "en": "Update direct benefit transfer (DBT) bank credentials and attach passbook/cancelled cheque.",
      "hi": "प्रत्यक्ष लाभ अंतरण (DBT) बैंक क्रेडेंशियल अपडेट करें और पासबुक/रद्द चेक संलग्न करें।"
    },
    "dialogs.bank_details_title": {
      "en": "Edit Bank Account Details",
      "hi": "बैंक खाता विवरण संपादित करें"
    },
    "duplicate_pan_among_members": {
      "en": "Duplicate Pan Among Members",
      "hi": "परिवार के सदस्यों के बीच डुप्लिकेट पैन पाया गया"
    },
    "duplicate_pan_in_family": {
      "en": "Duplicate Pan In Family",
      "hi": "यह पैन इस परिवार के किसी अन्य सदस्य द्वारा पहले से उपयोग में है"
    },
    "errors.already_submitted": {
      "en": "Already Submitted",
      "hi": "जनगणना रिकॉर्ड पहले ही सत्यापन के लिए जमा किया जा चुका है"
    },
    "errors.asset_not_found": {
      "en": "Asset Not Found",
      "hi": "परिसंपत्ति रिकॉर्ड नहीं मिला"
    },
    "errors.cannot_lock_with_unresolved_flagged_assets": {
      "en": "Cannot Lock With Unresolved Flagged Assets",
      "hi": "फ़्लैग की गई संपत्तियों का औचित्य दिए बिना जनगणना लॉक नहीं की जा सकती"
    },
    "errors.duplicate_pan_among_members": {
      "en": "Duplicate Pan Among Members",
      "hi": "परिवार के सदस्यों के बीच डुप्लिकेट पैन पाया गया"
    },
    "errors.duplicate_pan_in_family": {
      "en": "Duplicate Pan In Family",
      "hi": "यह पैन इस परिवार के किसी अन्य सदस्य द्वारा पहले से उपयोग में है"
    },
    "errors.flagged_asset_requires_justification": {
      "en": "Flagged Asset Requires Justification",
      "hi": "कार्रवाई से पहले फ़्लैग की गई परिसंपत्ति का औचित्य आवश्यक है"
    },
    "errors.flagged_assets_require_justification": {
      "en": "Flagged Assets Require Justification",
      "hi": "सत्यापन से पहले सभी फ़्लैग परिसंपत्तियों का औचित्य दर्ज करें"
    },
    "errors.generate_card_pdf_failed": {
      "en": "Failed to generate PAF Card PDF",
      "hi": "पीएएफ कार्ड पीडीएफ तैयार करने में विफल"
    },
    "errors.import_failed": {
      "en": "Errors Import Failed",
      "hi": "Errors Import Failed"
    },
    "errors.in_verification_no_delete": {
      "en": "In Verification No Delete",
      "hi": "सत्यापन चरण के दौरान परिवार रिकॉर्ड हटाया नहीं जा सकता"
    },
    "errors.invalid_state_for_lock": {
      "en": "Invalid State For Lock",
      "hi": "लॉक करने के लिए अमान्य जनगणना स्थिति"
    },
    "errors.invalid_state_for_merge": {
      "en": "Invalid State For Merge",
      "hi": "एजेंसी डेटा विलय हेतु अमान्य स्थिति"
    },
    "errors.invalid_state_for_verify": {
      "en": "Invalid State For Verify",
      "hi": "सत्यापन के लिए अमान्य जनगणना स्थिति"
    },
    "errors.load_failed": {
      "en": "Failed to load family details",
      "hi": "Failed to load family details"
    },
    "errors.locked_no_edit": {
      "en": "Locked No Edit",
      "hi": "जनगणना रिकॉर्ड लॉक है और इसे संपादित नहीं किया जा सकता"
    },
    "errors.locked_without_active_card": {
      "en": "Locked Without Active Card",
      "hi": "सक्रिय पीएएफ कार्ड के बिना जनगणना लॉक नहीं की जा सकती"
    },
    "errors.member_not_found": {
      "en": "Member Not Found",
      "hi": "परिवार के सदस्य का रिकॉर्ड नहीं मिला"
    },
    "errors.not_found": {
      "en": "Not Found",
      "hi": "पीएएफ परिवार रिकॉर्ड नहीं मिला या अधिक्रमित है"
    },
    "errors.paf_id_allocation_collision_exhausted": {
      "en": "Paf Id Allocation Collision Exhausted",
      "hi": "पीएएफ आईडी आवंटन प्रयास समाप्त हो गए"
    },
    "errors.pan_not_verified": {
      "en": "Pan Not Verified",
      "hi": "आगे बढ़ने से पहले परिवार के मुखिया का पैन सत्यापित करें"
    },
    "errors.pan_required": {
      "en": "Pan Required",
      "hi": "परिवार के मुखिया का पैन सत्यापन अनिवार्य है"
    },
    "errors.pan_verification_required": {
      "en": "Pan Verification Required",
      "hi": "जनगणना लॉक करने से पहले पैन सत्यापन आवश्यक है"
    },
    "errors.save_asset_failed": {
      "en": "Failed to save asset",
      "hi": "Failed to save asset"
    },
    "errors.save_justification_failed": {
      "en": "Failed to save justification",
      "hi": "Failed to save justification"
    },
    "errors.save_member_failed": {
      "en": "Failed to save family member",
      "hi": "Failed to save family member"
    },
    "errors.submit_failed": {
      "en": "Failed to submit census",
      "hi": "Failed to submit census"
    },
    "fields.aadhaar": {
      "en": "Aadhaar (Optional)",
      "hi": "आधार (वैकल्पिक)"
    },
    "fields.aadhaar_optional": {
      "en": "Aadhaar (Optional)",
      "hi": "Aadhaar (Optional)"
    },
    "fields.aadhaar_pan": {
      "en": "Aadhaar / PAN",
      "hi": "Aadhaar / PAN"
    },
    "fields.account_number": {
      "en": "Account Number",
      "hi": "खाता"
    },
    "fields.account_type": {
      "en": "Account Type",
      "hi": "खाता"
    },
    "fields.account_type_current": {
      "en": "Account Type Current",
      "hi": "खाता"
    },
    "fields.account_type_savings": {
      "en": "Account Type Savings",
      "hi": "खाता"
    },
    "fields.actions": {
      "en": "Fields Actions",
      "hi": "Fields Actions"
    },
    "fields.age": {
      "en": "Age",
      "hi": "आयु"
    },
    "fields.age_gender": {
      "en": "Age / Gender",
      "hi": "Age / Gender"
    },
    "fields.annual_income": {
      "en": "Reported Annual Income",
      "hi": "Reported Annual Income"
    },
    "fields.asset_class": {
      "en": "Asset Class",
      "hi": "परिसंपत्ति"
    },
    "fields.asset_photos": {
      "en": "Asset Photo / Document",
      "hi": "Asset Photo / Document"
    },
    "fields.asset_type": {
      "en": "Asset Type",
      "hi": "संपत्ति का प्रकार"
    },
    "fields.bank_name": {
      "en": "Bank Name",
      "hi": "बैंक"
    },
    "fields.bank_passbook": {
      "en": "Passbook / Cheque",
      "hi": "Passbook / Cheque"
    },
    "fields.bpl_cert_document": {
      "en": "BPL Certificate",
      "hi": "BPL Certificate"
    },
    "fields.branch_name": {
      "en": "Branch Name",
      "hi": "शाखा"
    },
    "fields.caste_cert_document": {
      "en": "Attach Caste Certificate (SC/ST/OBC)",
      "hi": "Attach Caste Certificate (SC/ST/OBC)"
    },
    "fields.category": {
      "en": "Category",
      "hi": "श्रेणी"
    },
    "fields.category_description": {
      "en": "Description for OTHER Category",
      "hi": "अन्य श्रेणी विवरण"
    },
    "fields.child_exempt": {
      "en": "Child Exempt",
      "hi": "Child Exempt"
    },
    "fields.class_type": {
      "en": "Asset Class / Type",
      "hi": "Asset Class / Type"
    },
    "fields.cut_off_date": {
      "en": "Cut Off Date",
      "hi": "तिथि"
    },
    "fields.dependency": {
      "en": "Status",
      "hi": "Status"
    },
    "fields.dependency_years": {
      "en": "Years of Dependency",
      "hi": "निर्भरता के वर्ष"
    },
    "fields.dependent": {
      "en": "Dependent",
      "hi": "Dependent"
    },
    "fields.dependent_help": {
      "en": "Eligible for R&R allowance",
      "hi": "Eligible for R&R allowance"
    },
    "fields.description": {
      "en": "Description",
      "hi": "विवरण"
    },
    "fields.disability_cert_document": {
      "en": "Disability Certificate",
      "hi": "Disability Certificate"
    },
    "fields.documents": {
      "en": "Photos & Docs",
      "hi": "Photos & Docs"
    },
    "fields.family_head_name": {
      "en": "Family Head Name",
      "hi": "परिवार के मुखिया का नाम"
    },
    "fields.freeze_status": { en: "Baseline Snapshot Status", hi: "आधार स्थिति (अधिसूचना तिथि)" },
    "fields.gender": {
      "en": "Gender",
      "hi": "लिंग"
    },
    "fields.has_disabled_member": {
      "en": "Disabled Member",
      "hi": "दिव्यांग सदस्य"
    },
    "fields.head_name": {
      "en": "Family Head",
      "hi": "Family Head"
    },
    "fields.house_type": {
      "en": "House Type",
      "hi": "मकान का प्रकार"
    },
    "fields.ifsc_code": {
      "en": "IFSC Code",
      "hi": "आईएफएससी"
    },
    "fields.income_source": {
      "en": "Primary Income Source",
      "hi": "प्राथमिक आय स्रोत"
    },
    "fields.independent": {
      "en": "Independent",
      "hi": "Independent"
    },
    "fields.is_bpl": {
      "en": "Below Poverty Line (BPL)",
      "hi": "गरीबी रेखा से नीचे (बीपीएल)"
    },
    "fields.is_dependent": {
      "en": "Dependent?",
      "hi": "आश्रित?"
    },
    "fields.is_female_headed": {
      "en": "Female-Headed",
      "hi": "महिला प्रमुख"
    },
    "fields.justification_notes": {
      "en": "Justification Notes",
      "hi": "औचित्य"
    },
    "fields.land_elsewhere": {
      "en": "Has Land Elsewhere?",
      "hi": "कहीं और जमीन है?"
    },
    "fields.land_elsewhere_details_placeholder": {
      "en": "Land Elsewhere Details Placeholder",
      "hi": "भूमि विवरण"
    },
    "fields.latitude": {
      "en": "Latitude",
      "hi": "अक्षांश"
    },
    "fields.length_ft": {
      "en": "Length ft",
      "hi": "लंबाई"
    },
    "fields.location": {
      "en": "Location",
      "hi": "Location"
    },
    "fields.longitude": {
      "en": "Longitude",
      "hi": "देशांतर"
    },
    "fields.member_name": {
      "en": "Name",
      "hi": "नाम"
    },
    "fields.monthly_income_band": {
      "en": "Monthly Income Band",
      "hi": "मासिक आय सीमा"
    },
    "fields.name": {
      "en": "Name",
      "hi": "Name"
    },
    "fields.occupation": {
      "en": "Primary Occupation",
      "hi": "प्राथमिक व्यवसाय"
    },
    "fields.pan": {
      "en": "PAN Number",
      "hi": "पैन नंबर"
    },
    "fields.pan_card_document": {
      "en": "PAN Card Document",
      "hi": "पैन दस्तावेज़"
    },
    "fields.pan_exempt_child": {
      "en": "PAN Exempt Child",
      "hi": "पैन"
    },
    "fields.pan_status": {
      "en": "PAN Verification",
      "hi": "PAN Verification"
    },
    "fields.passbook_document": {
      "en": "Bank Passbook",
      "hi": "Bank Passbook"
    },
    "fields.passbook_upload": {
      "en": "Passbook Upload",
      "hi": "पासबुक अपलोड"
    },
    "fields.plinth_area_sqft": {
      "en": "Plinth Area (sqft)",
      "hi": "Plinth Area (sqft)"
    },
    "fields.plot": {
      "en": "Plot / Mouza",
      "hi": "Plot / Mouza"
    },
    "fields.plot_no": {
      "en": "Registered Plot *",
      "hi": "पंजीकृत भूखंड *"
    },
    "fields.primary_income_source": {
      "en": "Primary Income Source",
      "hi": "Primary Income Source"
    },
    "fields.quantity": {
      "en": "Quantity",
      "hi": "मात्रा"
    },
    "fields.registered_plot": {
      "en": "Registered Plot",
      "hi": "प्लॉट"
    },
    "fields.relation": {
      "en": "Relation",
      "hi": "संबंध"
    },
    "fields.residence_proof_document": {
      "en": "Attach Residence / Dependency Proof (Affidavit / Certificate)",
      "hi": "Attach Residence / Dependency Proof (Affidavit / Certificate)"
    },
    "fields.sc_st_obc": {
      "en": "Social Category (SC/ST/OBC)",
      "hi": "सामाजिक श्रेणी (एससी/एसटी/ओबीसी)"
    },
    "fields.structure_dims": {
      "en": "Structure Dims",
      "hi": "संरचना"
    },
    "fields.structure_photos": {
      "en": "Structure Photos",
      "hi": "संरचना तस्वीरें"
    },
    "fields.structure_photos_desc": {
      "en": "Structure Photos Description",
      "hi": "संरचना तस्वीरें"
    },
    "fields.unit": {
      "en": "Unit",
      "hi": "इकाई"
    },
    "fields.upload_structure_photos": {
      "en": "Upload Structure Photos",
      "hi": "अपलोड संरचना तस्वीरें"
    },
    "fields.width_ft": {
      "en": "Width ft",
      "hi": "चौड़ाई"
    },
    "flagged_asset_requires_justification": {
      "en": "Flagged Asset Requires Justification",
      "hi": "कार्रवाई से पहले फ़्लैग की गई परिसंपत्ति का औचित्य आवश्यक है"
    },
    "flagged_assets_require_justification": {
      "en": "Flagged Assets Require Justification",
      "hi": "सत्यापन से पहले सभी फ़्लैग परिसंपत्तियों का औचित्य दर्ज करें"
    },
    "flags.bpl_family": {
      "en": "BPL Family",
      "hi": "BPL Family"
    },
    "flags.disabled_member": {
      "en": "Disabled Member",
      "hi": "Disabled Member"
    },
    "flags.female_headed": {
      "en": "Female-Headed",
      "hi": "Female-Headed"
    },
    "flags.non_bpl": {
      "en": "Non-BPL",
      "hi": "Non-BPL"
    },
    "flags.resettlement_priority": {
      "en": "R&R Colony Priority",
      "hi": "R&R Colony Priority"
    },
    "flags.rnr_baseline": {
      "en": "R&R BASELINE",
      "hi": "R&R BASELINE"
    },
    "flags.vulnerability": {
      "en": "Statutory Markers:",
      "hi": "Statutory Markers:"
    },
    "freeze.exempt": {
      "en": "Exempt Asset",
      "hi": "छूट प्राप्त"
    },
    "freeze.flagged": { en: "Post-Notification Flagged", hi: "अधिसूचना के बाद चिह्नित" },
    "freeze.flagged_action_required_desc": { en: "One or more assets are flagged as constructed after the notification date baseline snapshot. An officer justification note is required before the census register can be finalized.", hi: "एक या अधिक संपत्तियां अधिसूचना तिथि की आधार स्थिति के बाद के निर्माण के रूप में चिह्नित हैं। जनगणना रजिस्टर को अंतिम रूप देने से पहले अधिकारी का औचित्य नोट आवश्यक है।" },
    "freeze.flagged_action_required_title": { en: "Satellite Baseline Snapshot Discrepancies Detected", hi: "उपग्रह आधार स्थिति में विसंगतियां पाई गईं" },
    "freeze.justified": {
      "en": "Justified",
      "hi": "औचित्य स्वीकृत"
    },
    "freeze.match": { en: "Pre-Notification Verified", hi: "अधिसूचना से पूर्व सत्यापित" },
    "freeze.pending": {
      "en": "Pending Verification",
      "hi": "सत्यापन लंबित"
    },
    "gender.f": {
      "en": "Female",
      "hi": "महिला"
    },
    "gender.female": {
      "en": "Female",
      "hi": "Female"
    },
    "gender.m": {
      "en": "Male",
      "hi": "पुरुष"
    },
    "gender.male": {
      "en": "Male",
      "hi": "Male"
    },
    "gender.o": {
      "en": "Other",
      "hi": "अन्य"
    },
    "gender.other": {
      "en": "Other (O)",
      "hi": "Other (O)"
    },
    "guards.flagged_unjustified": { en: "Flagged post-notification structures require officer justification", hi: "अधिसूचना के बाद चिह्नित उपग्रह संरचनाओं के लिए अधिकारी का औचित्य आवश्यक है" },
    "guards.pan_unverified": {
      "en": "Guards PAN Unverified",
      "hi": "पैन असत्यापित"
    },
    "house_types.GOVT_QUARTERS": {
      "en": "Govt Quarters",
      "hi": "Govt Quarters"
    },
    "house_types.HOMELESS": {
      "en": "Homeless / No Structure",
      "hi": "Homeless / No Structure"
    },
    "house_types.OWNED_KUTCHA": {
      "en": "Owned (Kutcha / Kaccha)",
      "hi": "Owned (Kutcha / Kaccha)"
    },
    "house_types.OWNED_PACCA": {
      "en": "Owned (Pucca / Pacca)",
      "hi": "Owned (Pucca / Pacca)"
    },
    "house_types.RENTED": {
      "en": "Rented",
      "hi": "Rented"
    },
    "house_types.SEMI_PUCCA": {
      "en": "Semi-Pucca",
      "hi": "Semi-Pucca"
    },
    "import.file_id_label": {
      "en": "Or Enter File ID Directly",
      "hi": "Or Enter File ID Directly"
    },
    "import.file_id_placeholder": { en: "Enter uploaded file Reference Number (optional)", hi: "अपलोड की गई फ़ाइल की संदर्भ संख्या दर्ज करें (वैकल्पिक)" },
    "import.raw_data_desc": { en: "Accepts standard CSV spreadsheet with columns (Family Head Name, PAN, Category) or structured family records.", hi: "मानक CSV तालिका (परिवार के मुखिया का नाम, PAN, श्रेणी) अथवा संरचित पारिवारिक विवरण स्वीकार करता है।" },
    "import.raw_data_label": { en: "Or Paste CSV / Structured Survey Data", hi: "अथवा CSV / संरचित सर्वेक्षण विवरण पेस्ट करें" },
    "import.upload_file_label": { en: "Upload Agency Survey File (CSV / Structured Data)", hi: "एजेंसी सर्वेक्षण फ़ाइल अपलोड करें (CSV / संरचित विवरण)" },
    "in_verification_no_delete": {
      "en": "In Verification No Delete",
      "hi": "सत्यापन चरण के दौरान परिवार रिकॉर्ड हटाया नहीं जा सकता"
    },
    "income_bands.0_5000": {
      "en": "Less than ₹5,000",
      "hi": "Less than ₹5,000"
    },
    "income_bands.10000_25000": {
      "en": "₹10,000 – ₹25,000",
      "hi": "₹10,000 – ₹25,000"
    },
    "income_bands.25000_50000": {
      "en": "₹25,000 – ₹50,000",
      "hi": "₹25,000 – ₹50,000"
    },
    "income_bands.50000_PLUS": {
      "en": "More than ₹50,000",
      "hi": "More than ₹50,000"
    },
    "income_bands.5000_10000": {
      "en": "₹5,000 – ₹10,000",
      "hi": "₹5,000 – ₹10,000"
    },
    "invalid_state_for_lock": {
      "en": "Invalid State For Lock",
      "hi": "लॉक करने के लिए अमान्य जनगणना स्थिति"
    },
    "invalid_state_for_merge": {
      "en": "Invalid State For Merge",
      "hi": "एजेंसी डेटा विलय हेतु अमान्य स्थिति"
    },
    "invalid_state_for_verify": {
      "en": "Invalid State For Verify",
      "hi": "सत्यापन के लिए अमान्य जनगणना स्थिति"
    },
    "locked_no_edit": {
      "en": "Locked No Edit",
      "hi": "जनगणना रिकॉर्ड लॉक है और इसे संपादित नहीं किया जा सकता"
    },
    "locked_without_active_card": {
      "en": "Locked Without Active Card",
      "hi": "सक्रिय पीएएफ कार्ड के बिना जनगणना लॉक नहीं की जा सकती"
    },
    "member_not_found": {
      "en": "Member Not Found",
      "hi": "परिवार के सदस्य का रिकॉर्ड नहीं मिला"
    },
    "messages.asset_added": {
      "en": "Asset added successfully.",
      "hi": "Asset added successfully."
    },
    "messages.asset_deleted": {
      "en": "Asset removed from census register.",
      "hi": "परिसंपत्ति जनगणना रजिस्टर से हटा दी गई।"
    },
    "messages.asset_updated": {
      "en": "Asset updated successfully.",
      "hi": "Asset updated successfully."
    },
    "messages.bank_details_updated": {
      "en": "Bank account details updated successfully.",
      "hi": "बैंक खाता विवरण सफलतापूर्वक अपडेट किया गया।"
    },
    "messages.card_pdf_downloaded": {
      "en": "PAF Card PDF downloaded successfully",
      "hi": "पीएएफ कार्ड पीडीएफ सफलतापूर्वक डाउनलोड किया गया"
    },
    "messages.file_attached": {
      "en": "Passbook document uploaded and attached.",
      "hi": "पासबुक दस्तावेज़ अपलोड और संलग्न किया गया।"
    },
    "messages.file_uploaded_ready": {
      "en": "File uploaded. Ready for agency import.",
      "hi": "File uploaded. Ready for agency import."
    },
    "messages.id_copied": {
      "en": "PAF ID copied to clipboard",
      "hi": "PAF ID copied to clipboard"
    },
    "messages.import_input_required": { en: "Please enter a File Reference Number or paste survey data.", hi: "कृपया फ़ाइल संदर्भ संख्या दर्ज करें या सर्वेक्षण विवरण पेस्ट करें।" },
    "messages.import_success": {
      "en": "Import Success",
      "hi": "सफल"
    },
    "messages.justification_saved": {
      "en": "Justification Saved",
      "hi": "औचित्य"
    },
    "messages.locked_success": {
      "en": "Locked Success",
      "hi": "लॉक किया गया सफल"
    },
    "messages.member_added": {
      "en": "Family member added successfully.",
      "hi": "Family member added successfully."
    },
    "messages.member_deleted": {
      "en": "Member removed from census record.",
      "hi": "परिवार का सदस्य सफलतापूर्वक हटा दिया गया।"
    },
    "messages.member_updated": {
      "en": "Family member updated successfully.",
      "hi": "Family member updated successfully."
    },
    "messages.pan_verified_success": {
      "en": "PAN Verified Success",
      "hi": "पैन सत्यापित सफल"
    },
    "messages.photo_attached": {
      "en": "Photo attached successfully",
      "hi": "Photo attached successfully"
    },
    "messages.photo_removed": {
      "en": "Photo removed",
      "hi": "Photo removed"
    },
    "messages.submit_success": {
      "en": "Submit Success",
      "hi": "सबमिट करें सफल"
    },
    "messages.submitted_success": {
      "en": "Submitted Success",
      "hi": "प्रस्तुत सफल"
    },
    "messages.unlocked_success": {
      "en": "Census reopened for survey amendments.",
      "hi": "Census reopened for survey amendments."
    },
    "modals.add_asset_desc": {
      "en": "Record immovable structures, trees, water sources, or crops verified during survey.",
      "hi": "Record immovable structures, trees, water sources, or crops verified during survey."
    },
    "modals.add_asset_title": {
      "en": "Add Affected Asset",
      "hi": "Add Affected Asset"
    },
    "modals.add_member_desc": {
      "en": "Add a household member dependent on this affected family for R&R assessment.",
      "hi": "Add a household member dependent on this affected family for R&R assessment."
    },
    "modals.add_member_title": {
      "en": "Add Family Member",
      "hi": "Add Family Member"
    },
    "modals.edit_asset_desc": {
      "en": "Update asset specifications, dimensions, and plot location.",
      "hi": "Update asset specifications, dimensions, and plot location."
    },
    "modals.edit_asset_title": {
      "en": "Edit Asset Record",
      "hi": "Edit Asset Record"
    },
    "modals.edit_member_desc": {
      "en": "Update member identity and relationship details for statutory PAF census register.",
      "hi": "Update member identity and relationship details for statutory PAF census register."
    },
    "modals.edit_member_title": {
      "en": "Edit Family Member",
      "hi": "Edit Family Member"
    },
    "modals.justification_desc": {
      "en": "Modals Justification Description",
      "hi": "औचित्य"
    },
    "modals.justification_title": {
      "en": "Modals Justification Title",
      "hi": "औचित्य शीर्षक"
    },
    "not_found": {
      "en": "Not Found",
      "hi": "पीएएफ परिवार रिकॉर्ड नहीं मिला या अधिक्रमित है"
    },
    "paf.already_submitted": {
      "en": "Already Submitted",
      "hi": "जनगणना रिकॉर्ड पहले ही सत्यापन के लिए जमा किया जा चुका है"
    },
    "paf.asset_not_found": {
      "en": "Asset Not Found",
      "hi": "परिसंपत्ति रिकॉर्ड नहीं मिला"
    },
    "paf.cannot_lock_with_unresolved_flagged_assets": {
      "en": "Cannot Lock With Unresolved Flagged Assets",
      "hi": "फ़्लैग की गई संपत्तियों का औचित्य दिए बिना जनगणना लॉक नहीं की जा सकती"
    },
    "paf.duplicate_pan_among_members": {
      "en": "Duplicate Pan Among Members",
      "hi": "परिवार के सदस्यों के बीच डुप्लिकेट पैन पाया गया"
    },
    "paf.duplicate_pan_in_family": {
      "en": "Duplicate Pan In Family",
      "hi": "यह पैन इस परिवार के किसी अन्य सदस्य द्वारा पहले से उपयोग में है"
    },
    "paf.flagged_asset_requires_justification": {
      "en": "Flagged Asset Requires Justification",
      "hi": "कार्रवाई से पहले फ़्लैग की गई परिसंपत्ति का औचित्य आवश्यक है"
    },
    "paf.flagged_assets_require_justification": {
      "en": "Flagged Assets Require Justification",
      "hi": "सत्यापन से पहले सभी फ़्लैग परिसंपत्तियों का औचित्य दर्ज करें"
    },
    "paf.in_verification_no_delete": {
      "en": "In Verification No Delete",
      "hi": "सत्यापन चरण के दौरान परिवार रिकॉर्ड हटाया नहीं जा सकता"
    },
    "paf.invalid_state_for_lock": {
      "en": "Invalid State For Lock",
      "hi": "लॉक करने के लिए अमान्य जनगणना स्थिति"
    },
    "paf.invalid_state_for_merge": {
      "en": "Invalid State For Merge",
      "hi": "एजेंसी डेटा विलय हेतु अमान्य स्थिति"
    },
    "paf.invalid_state_for_verify": {
      "en": "Invalid State For Verify",
      "hi": "सत्यापन के लिए अमान्य जनगणना स्थिति"
    },
    "paf.locked_no_edit": {
      "en": "Locked No Edit",
      "hi": "जनगणना रिकॉर्ड लॉक है और इसे संपादित नहीं किया जा सकता"
    },
    "paf.locked_without_active_card": {
      "en": "Locked Without Active Card",
      "hi": "सक्रिय पीएएफ कार्ड के बिना जनगणना लॉक नहीं की जा सकती"
    },
    "paf.member_not_found": {
      "en": "Member Not Found",
      "hi": "परिवार के सदस्य का रिकॉर्ड नहीं मिला"
    },
    "paf.not_found": {
      "en": "Not Found",
      "hi": "पीएएफ परिवार रिकॉर्ड नहीं मिला या अधिक्रमित है"
    },
    "paf.paf_id_allocation_collision_exhausted": {
      "en": "Paf Id Allocation Collision Exhausted",
      "hi": "पीएएफ आईडी आवंटन प्रयास समाप्त हो गए"
    },
    "paf.pan_not_verified": {
      "en": "Pan Not Verified",
      "hi": "आगे बढ़ने से पहले परिवार के मुखिया का पैन सत्यापित करें"
    },
    "paf.pan_required": {
      "en": "Pan Required",
      "hi": "परिवार के मुखिया का पैन सत्यापन अनिवार्य है"
    },
    "paf.pan_verification_required": {
      "en": "Pan Verification Required",
      "hi": "जनगणना लॉक करने से पहले पैन सत्यापन आवश्यक है"
    },
    "paf_id_allocation_collision_exhausted": {
      "en": "Paf Id Allocation Collision Exhausted",
      "hi": "पीएएफ आईडी आवंटन प्रयास समाप्त हो गए"
    },
    "pages.back_to_register": {
      "en": "Back to Registry",
      "hi": "Back to Registry"
    },
    "pages.error_loading": {
      "en": "Failed to load record",
      "hi": "Failed to load record"
    },
    "pages.loading_family": {
      "en": "Loading PAF family record...",
      "hi": "Loading PAF family record..."
    },
    "pages.paf_id_label": {
      "en": "PAF ID:",
      "hi": "PAF ID:"
    },
    "pages.project": {
      "en": "Project:",
      "hi": "Project:"
    },
    "pages.registered": {
      "en": "Registered:",
      "hi": "Registered:"
    },
    "pan.available": {
      "en": "PAN Available",
      "hi": "पैन"
    },
    "pan.checking": {
      "en": "PAN Checking",
      "hi": "पैन"
    },
    "pan.cross_project_warning": {
      "en": "PAN Cross Project Warning",
      "hi": "पैन चेतावनी"
    },
    "pan.duplicate": {
      "en": "PAN Duplicate",
      "hi": "पैन"
    },
    "pan.unverified": {
      "en": "PAN Unverified",
      "hi": "पैन असत्यापित"
    },
    "pan.verified": {
      "en": "PAN Verified",
      "hi": "पैन सत्यापित"
    },
    "pan_not_verified": {
      "en": "Pan Not Verified",
      "hi": "आगे बढ़ने से पहले परिवार के मुखिया का पैन सत्यापित करें"
    },
    "pan_required": {
      "en": "Pan Required",
      "hi": "परिवार के मुखिया का पैन सत्यापन अनिवार्य है"
    },
    "pan_verification_required": {
      "en": "Pan Verification Required",
      "hi": "जनगणना लॉक करने से पहले पैन सत्यापन आवश्यक है"
    },
    "placeholders.account_number": {
      "en": "Account Number",
      "hi": "Account Number"
    },
    "placeholders.asset_description": {
      "en": "Material condition, age of structure, species of tree, or field notes...",
      "hi": "Material condition, age of structure, species of tree, or field notes..."
    },
    "placeholders.bank_name": {
      "en": "e.g. State Bank of India",
      "hi": "e.g. State Bank of India"
    },
    "placeholders.branch_name": {
      "en": "Branch Name / Location",
      "hi": "Branch Name / Location"
    },
    "placeholders.dependency_years": {
      "en": "e.g. 5 (Non-landowners require minimum 3 years)",
      "hi": "e.g. 5 (Non-landowners require minimum 3 years)"
    },
    "placeholders.desc_required_other": {
      "en": "Required if type is OTHER",
      "hi": "Required if type is OTHER"
    },
    "placeholders.enter_plot_no": {
      "en": "Enter Plot No",
      "hi": "Enter Plot No"
    },
    "placeholders.ifsc_code": {
      "en": "e.g. SBIN0001234",
      "hi": "e.g. SBIN0001234"
    },
    "placeholders.income_source": {
      "en": "e.g. Agriculture / Daily Wage / Business",
      "hi": "e.g. Agriculture / Daily Wage / Business"
    },
    "placeholders.justification_notes": {
      "en": "State ground verification findings, date of inspection, and reasons why discrepancy is resolved...",
      "hi": "State ground verification findings, date of inspection, and reasons why discrepancy is resolved..."
    },
    "placeholders.member_name": {
      "en": "Full legal name as per ID",
      "hi": "Full legal name as per ID"
    },
    "placeholders.relation": {
      "en": "Relation",
      "hi": "Relation"
    },
    "placeholders.select": {
      "en": "Select",
      "hi": "Select"
    },
    "placeholders.select_category": {
      "en": "Select a category",
      "hi": "Select a category"
    },
    "placeholders.select_gender": {
      "en": "Select gender",
      "hi": "Select gender"
    },
    "placeholders.select_house_type": {
      "en": "Select House Type",
      "hi": "Select House Type"
    },
    "placeholders.select_income_band": {
      "en": "Select Income Band",
      "hi": "Select Income Band"
    },
    "placeholders.select_plot": {
      "en": "Select Registered Plot",
      "hi": "Select Registered Plot"
    },
    "placeholders.select_relation": {
      "en": "Select relation",
      "hi": "Select relation"
    },
    "placeholders.select_type": {
      "en": "Select type",
      "hi": "Select type"
    },
    "placeholders.select_unit": {
      "en": "Select Unit",
      "hi": "Select Unit"
    },
    "registry.add_record": {
      "en": "Add Family",
      "hi": "परिवार जोड़ें"
    },
    "registry.assets": {
      "en": "Assets",
      "hi": "संपत्तियां"
    },
    "registry.col_actions": {
      "en": "Actions",
      "hi": "कार्रवाई"
    },
    "registry.col_category": {
      "en": "Category",
      "hi": "श्रेणी"
    },
    "registry.col_created": {
      "en": "Registered",
      "hi": "पंजीकृत"
    },
    "registry.col_family_name": {
      "en": "Family Head",
      "hi": "परिवार का मुखिया"
    },
    "registry.col_paf_id": {
      "en": "PAF ID",
      "hi": "पीएएफ आईडी"
    },
    "registry.col_pan": {
      "en": "PAN",
      "hi": "पैन"
    },
    "registry.col_stats": {
      "en": "Assets / Members",
      "hi": "संपत्ति / सदस्य"
    },
    "registry.col_status": {
      "en": "Status",
      "hi": "स्थिति"
    },
    "registry.desc": {
      "en": "Statutory Project Affected Families census & verification roster",
      "hi": "सांविधिक परियोजना प्रभावित परिवार जनगणना एवं सत्यापन रोस्टर"
    },
    "registry.entries_desc_active": {
      "en": "Showing families for proposal: {code}",
      "hi": "प्रस्ताव के लिए परिवार प्रदर्शित: {code}"
    },
    "registry.entries_desc_inactive": {
      "en": "Select a proposal above to view records",
      "hi": "रिकॉर्ड देखने के लिए ऊपर एक प्रस्ताव चुनें"
    },
    "registry.entries_title": {
      "en": "PAF Census Records",
      "hi": "पीएएफ जनगणना रिकॉर्ड"
    },
    "registry.error": {
      "en": "Unknown error",
      "hi": "अज्ञात त्रुटि"
    },
    "registry.filter_all_states": {
      "en": "Registry Filter All States",
      "hi": "फ़िल्टर"
    },
    "registry.filter_state": {
      "en": "Registry Filter State",
      "hi": "फ़िल्टर राज्य"
    },
    "registry.import_agency": {
      "en": "Registry Import Agency",
      "hi": "Registry Import Agency"
    },
    "registry.import_agency_desc": {
      "en": "Registry Import Agency Description",
      "hi": "Registry Import Agency Description"
    },
    "registry.load_failed": {
      "en": "Failed to load records",
      "hi": "रिकॉर्ड लोड करने में विफल"
    },
    "registry.members": {
      "en": "Members",
      "hi": "सदस्य"
    },
    "registry.no_records": {
      "en": "No PAF records found for this proposal.",
      "hi": "इस प्रस्ताव के लिए कोई पीएएफ रिकॉर्ड नहीं मिला।"
    },
    "registry.overview": {
      "en": "Overview",
      "hi": "अवलोकन"
    },
    "registry.select_proposal": {
      "en": "Select Proposal",
      "hi": "प्रस्ताव चुनें"
    },
    "registry.stats_locked": {
      "en": "Registry Statistics Locked",
      "hi": "लॉक किया गया"
    },
    "registry.stats_total": {
      "en": "Registry Statistics Total",
      "hi": "कुल"
    },
    "registry.stats_verified": {
      "en": "Registry Statistics Verified",
      "hi": "सत्यापित"
    },
    "registry.title": {
      "en": "PAF Census Register",
      "hi": "पीएएफ जनगणना रजिस्टर"
    },
    "registry.view": {
      "en": "View",
      "hi": "देखें"
    },
    "relations.DAUGHTER": {
      "en": "Daughter",
      "hi": "पुत्री"
    },
    "relations.DAUGHTER_IN_LAW": {
      "en": "Daughter-in-Law",
      "hi": "बहू"
    },
    "relations.FATHER": {
      "en": "Father",
      "hi": "पिता"
    },
    "relations.GRANDCHILD": {
      "en": "Grandchild",
      "hi": "पोता/पोती"
    },
    "relations.MOTHER": {
      "en": "Mother",
      "hi": "माता"
    },
    "relations.OTHER": {
      "en": "Other",
      "hi": "अन्य"
    },
    "relations.SIBLING": {
      "en": "Sibling",
      "hi": "भाई/बहन"
    },
    "relations.SON": {
      "en": "Son",
      "hi": "पुत्र"
    },
    "relations.SON_IN_LAW": {
      "en": "Son-in-Law",
      "hi": "दामाद"
    },
    "relations.SPOUSE": {
      "en": "Spouse",
      "hi": "पति/पत्नी"
    },
    "review.category": {
      "en": "Category",
      "hi": "श्रेणी"
    },
    "review.census_det": {
      "en": "Census Details",
      "hi": "जनगणना विवरण"
    },
    "review.family_id": {
      "en": "Family Identification",
      "hi": "पारिवारिक पहचान"
    },
    "review.head_name": {
      "en": "Head Name",
      "hi": "मुखिया का नाम"
    },
    "review.pan": {
      "en": "PAN",
      "hi": "पैन"
    },
    "review.status": {
      "en": "Status",
      "hi": "स्थिति"
    },
    "review.total_assets": {
      "en": "Total Assets",
      "hi": "कुल संपत्तियां"
    },
    "review.total_members": {
      "en": "Total Members",
      "hi": "कुल सदस्य"
    },
    "states.fieldsurvey": {
      "en": "FIELDSURVEY",
      "hi": "फ़ील्ड सर्वे (सत्यापन लंबित)"
    },
    "states.intake": {
      "en": "INTAKE (Draft)",
      "hi": "प्रारंभिक (ड्राफ्ट)"
    },
    "states.intake_stage": {
      "en": "INTAKE STAGE",
      "hi": "INTAKE STAGE"
    },
    "states.locked": {
      "en": "LOCKED (Final)",
      "hi": "अंतिम रूप से लॉक"
    },
    "states.submitted": {
      "en": "SUBMITTED",
      "hi": "SUBMITTED"
    },
    "states.verification": {
      "en": "VERIFICATION",
      "hi": "क्षेत्र स्तरीय संवीक्षा"
    },
    "status.affected": {
      "en": "Affected Family",
      "hi": "Affected Family"
    },
    "status.affected_title": {
      "en": "Affected Family (Allowances Only)",
      "hi": "Affected Family (Allowances Only)"
    },
    "status.attached": {
      "en": "Document Attached",
      "hi": "Document Attached"
    },
    "status.attached_tick": {
      "en": "Attached",
      "hi": "Attached"
    },
    "status.dependent": {
      "en": "Dependent",
      "hi": "Dependent"
    },
    "status.displaced": {
      "en": "Displaced Family",
      "hi": "Displaced Family"
    },
    "status.displaced_title": { en: "Displaced PAF (R&R Stage Colony Plot & House Grant Eligible)", hi: "विस्थापित PAF (पुनर्वास एवं पुनर्स्थापन चरण कॉलोनी भूखंड एवं आवास अनुदान पात्र)" },
    "status.independent": {
      "en": "Independent",
      "hi": "Independent"
    },
    "status.missing": {
      "en": "Missing",
      "hi": "Missing"
    },
    "status.not_attached": {
      "en": "Not Attached",
      "hi": "Not Attached"
    },
    "status.optional": {
      "en": "Passbook Attachment Pending",
      "hi": "Passbook Attachment Pending"
    },
    "status.pending": {
      "en": "Pending",
      "hi": "Pending"
    },
    "status.required": {
      "en": "Required",
      "hi": "Required"
    },
    "step1.bank_details_desc": {
      "en": "Step1 Bank Details Description",
      "hi": "बैंक विवरण"
    },
    "step1.bank_details_title": {
      "en": "Step1 Bank Details Title",
      "hi": "बैंक विवरण शीर्षक"
    },
    "step1.bank_title": {
      "en": "Bank Account",
      "hi": "Bank Account"
    },
    "step1.baseline_active": {
      "en": "Step1 Baseline Active",
      "hi": "आधारभूत रेखा सक्रिय"
    },
    "step1.caste_document_hint": {
      "en": "Required for statutory reservation and special R&R entitlement verification.",
      "hi": "Required for statutory reservation and special R&R entitlement verification."
    },
    "step1.cut_off_description": {
      "en": "Step1 Cut Off Description",
      "hi": "विवरण"
    },
    "step1.cut_off_pending": {
      "en": "Step1 Cut Off Pending",
      "hi": "लंबित"
    },
    "step1.demographics_subtitle": {
      "en": "Primary claimant personal profile, social category, and statutory entitlement status",
      "hi": "Primary claimant personal profile, social category, and statutory entitlement status"
    },
    "step1.demographics_title": {
      "en": "Head of Family Demographics & Eligibility",
      "hi": "Head of Family Demographics & Eligibility"
    },
    "step1.description": {
      "en": "Enter basic demographics and PAN information.",
      "hi": "मूल जनसांख्यिकीय और पैन विवरण दर्ज करें।"
    },
    "step1.flags": {
      "en": "Demographic Flags",
      "hi": "जनसांख्यिकीय विवरण"
    },
    "step1.pan_document_hint": {
      "en": "Step1 PAN Document Hint",
      "hi": "पैन दस्तावेज़"
    },
    "step1.passbook_desc": {
      "en": "Attach a certified copy of the bank passbook or cancelled cheque for DBT account validation.",
      "hi": "Attach a certified copy of the bank passbook or cancelled cheque for DBT account validation."
    },
    "step1.passbook_document_hint": {
      "en": "Copy of passbook front page or cancelled cheque for DBT account validation.",
      "hi": "Copy of passbook front page or cancelled cheque for DBT account validation."
    },
    "step1.socioeconomic_desc": {
      "en": "Livelihood dependence, primary income, and occupation assessed for rehabilitation",
      "hi": "Livelihood dependence, primary income, and occupation assessed for rehabilitation"
    },
    "step1.socioeconomic_title": {
      "en": "Socio-Economic Profile & Livelihood",
      "hi": "Socio-Economic Profile & Livelihood"
    },
    "step1.statutory_baseline": {
      "en": "Step1 Statutory Baseline",
      "hi": "वैधानिक आधारभूत रेखा"
    },
    "step1.title": {
      "en": "Family Identification",
      "hi": "परिवार पहचान"
    },
    "step1.upload_bpl_cert": {
      "en": "Step1 Upload BPL Cert",
      "hi": "अपलोड बीपीएल"
    },
    "step1.upload_caste_cert": {
      "en": "Attach Caste Certificate",
      "hi": "Attach Caste Certificate"
    },
    "step1.upload_disability_cert": {
      "en": "Step1 Upload Disability Cert",
      "hi": "अपलोड"
    },
    "step1.upload_pan_card": {
      "en": "Step1 Upload PAN Card",
      "hi": "अपलोड पैन"
    },
    "step1.upload_passbook": {
      "en": "Step1 Upload Passbook",
      "hi": "अपलोड पासबुक"
    },
    "step2.cut_off_major_hint": {
      "en": "Step2 Cut Off Major Hint",
      "hi": "Step2 Cut Off Major Hint"
    },
    "step2.cut_off_notice": {
      "en": "Step2 Cut Off Notice",
      "hi": "Step2 Cut Off Notice"
    },
    "step2.delete_confirm": {
      "en": "Are you sure you want to remove this family member from the PAF census record?",
      "hi": "Are you sure you want to remove this family member from the PAF census record?"
    },
    "step2.delete_title": {
      "en": "Remove Member",
      "hi": "Remove Member"
    },
    "step2.desc_detail": {
      "en": "Step2 Description Detail",
      "hi": "Step2 Description Detail"
    },
    "step2.description": {
      "en": "Add dependent or co-resident family members.",
      "hi": "आश्रित या सह-निवासी परिवार के सदस्यों को जोड़ें।"
    },
    "step2.empty_state": {
      "en": "No additional family members registered yet.",
      "hi": "अभी तक कोई सदस्य पंजीकृत नहीं किया गया है।"
    },
    "step2.major_unit": {
      "en": "Step2 Major Unit",
      "hi": "इकाई"
    },
    "step2.minor_dependent": {
      "en": "Step2 Minor Dependent",
      "hi": "Step2 Minor Dependent"
    },
    "step2.no_members": {
      "en": "No members added yet.",
      "hi": "अभी तक कोई सदस्य नहीं जोड़ा गया।"
    },
    "step2.subtitle": {
      "en": "All co-resident household members and legal heirs assessed for R&R entitlements",
      "hi": "पात्रता एवं पुनर्वास लाभों के लिए सह-निवासी और आश्रित पारिवारिक इकाइयां"
    },
    "step2.title": {
      "en": "Family Members",
      "hi": "परिवार के सदस्य"
    },
    "step3.asset_docs_desc": {
      "en": "Attach geo-tagged field photos, measurement sheets, or valuation documents.",
      "hi": "Attach geo-tagged field photos, measurement sheets, or valuation documents."
    },
    "step3.asset_docs_title": {
      "en": "Asset Photos & Verification Documents",
      "hi": "Asset Photos & Verification Documents"
    },
    "step3.delete_confirm": {
      "en": "Are you sure you want to remove this asset from the PAF census record?",
      "hi": "Are you sure you want to remove this asset from the PAF census record?"
    },
    "step3.delete_title": {
      "en": "Remove Asset",
      "hi": "Remove Asset"
    },
    "step3.desc_detail": {
      "en": "Step3 Description Detail",
      "hi": "Step3 Description Detail"
    },
    "step3.description": {
      "en": "Add structures, trees, crops, and other assets.",
      "hi": "संरचनाएं, पेड़, फसलें और अन्य संपत्तियां जोड़ें।"
    },
    "step3.dimensions_title": {
      "en": "Structure Measurements",
      "hi": "Structure Measurements"
    },
    "step3.empty_state": {
      "en": "No assets recorded for this family record.",
      "hi": "इस परिवार रिकॉर्ड के लिए कोई परिसंपत्ति दर्ज नहीं है।"
    },
    "step3.no_assets": {
      "en": "No assets added for this category.",
      "hi": "इस श्रेणी के लिए कोई संपत्ति नहीं जोड़ी गई।"
    },
    "step3.photos": {
      "en": "Photos & GPS",
      "hi": "Photos & GPS"
    },
    "step3.subtitle": {
      "en": "Structures, trees, crops, and water sources surveyed within project acquisition boundary",
      "hi": "परियोजना अधिग्रहण सीमा के भीतर सर्वेक्षित संरचनाएं, वृक्ष, फसलें और जल स्रोत"
    },
    "step3.title": {
      "en": "Family Assets",
      "hi": "पारिवारिक संपत्ति"
    },
    "step3.upload_photos": {
      "en": "Upload Asset Photos & Docs",
      "hi": "Upload Asset Photos & Docs"
    },
    "step4.cut_off_baseline_note": {
      "en": "Step4 Cut Off Baseline Note",
      "hi": "आधारभूत रेखा"
    },
    "step4.dependency_hint": {
      "en": "Step4 Dependency Hint",
      "hi": "Step4 Dependency Hint"
    },
    "step4.description": {
      "en": "Enter additional socio-economic details for R&R planning.",
      "hi": "आरएंडआर योजना के लिए अतिरिक्त सामाजिक-आर्थिक विवरण दर्ज करें।"
    },
    "step4.residence_document_hint": {
      "en": "Upload proof of continuous residence/dependency prior to cut-off date (e.g., voter slip, local authority cert, affidavit).",
      "hi": "Upload proof of continuous residence/dependency prior to cut-off date (e.g., voter slip, local authority cert, affidavit)."
    },
    "step4.title": {
      "en": "Socio-Economic Data",
      "hi": "सामाजिक-आर्थिक डेटा"
    },
    "step4.upload_residence_proof": {
      "en": "Attach Residence Proof / Affidavit",
      "hi": "Attach Residence Proof / Affidavit"
    },
    "step5.alert.desc": {
      "en": "Once submitted, this census will be moved to FIELDSURVEY state and locked for surveyor edits pending verification.",
      "hi": "Once submitted, this census will be moved to FIELDSURVEY state and locked for surveyor edits pending verification."
    },
    "step5.alert.title": {
      "en": "Almost Done",
      "hi": "Almost Done"
    },
    "step5.declaration": {
      "en": "I declare that the information provided is true and correct to the best of my knowledge.",
      "hi": "मैं घोषणा करता/करती हूं कि प्रदान की गई जानकारी मेरी सर्वोत्तम जानकारी के अनुसार सत्य और सही है।"
    },
    "step5.description": {
      "en": "Review the collected information and submit the census.",
      "hi": "एकत्र की गई जानकारी की समीक्षा करें और जनगणना जमा करें।"
    },
    "step5.paf_id_label": { en: "16-Digit Verified Unique PAF ID", hi: "16-अंकीय सत्यापित विशिष्ट PAF पहचान संख्या" },
    "step5.review.category": {
      "en": "Category",
      "hi": "Category"
    },
    "step5.review.census_det": {
      "en": "Census Inventory Details",
      "hi": "Census Inventory Details"
    },
    "step5.review.family_id": {
      "en": "Family Identification",
      "hi": "Family Identification"
    },
    "step5.review.head_name": {
      "en": "Head Name",
      "hi": "Head Name"
    },
    "step5.review.pan": {
      "en": "PAN",
      "hi": "PAN"
    },
    "step5.review.status": {
      "en": "Status",
      "hi": "Status"
    },
    "step5.review.statutory_docs_notice": {
      "en": "Documents categorized under PAF_CENSUS_DOC_TYPES",
      "hi": "Documents categorized under PAF_CENSUS_DOC_TYPES"
    },
    "step5.review.supporting_docs": {
      "en": "Supporting Documents Verification",
      "hi": "Supporting Documents Verification"
    },
    "step5.review.total_assets": {
      "en": "Total Assets (Plots Assigned)",
      "hi": "Total Assets (Plots Assigned)"
    },
    "step5.review.total_members": {
      "en": "Total Members",
      "hi": "Total Members"
    },
    "step5.title": {
      "en": "Review & Submit",
      "hi": "समीक्षा करें और जमा करें"
    },
    "stepper.assets": {
      "en": "Stepper Assets",
      "hi": "परिसंपत्तियां"
    },
    "stepper.identification": {
      "en": "Stepper Identification",
      "hi": "Stepper Identification"
    },
    "stepper.members": {
      "en": "Stepper Members",
      "hi": "सदस्य"
    },
    "stepper.return_to_step1": {
      "en": "Stepper Return To Step1",
      "hi": "Stepper Return To Step1"
    },
    "stepper.review": {
      "en": "Stepper Review",
      "hi": "समीक्षा"
    },
    "stepper.socioeconomic": {
      "en": "Stepper Socioeconomic",
      "hi": "Stepper Socioeconomic"
    },
    "stepper.step1_required": {
      "en": "Stepper Step1 Required",
      "hi": "Stepper Step1 Required"
    },
    "submitting": {
      "en": "Submitting — please do not close or refresh…",
      "hi": "Submitting — please do not close or refresh…"
    },
    "tabs.assets": {
      "en": "Assets & Property",
      "hi": "Assets & Property"
    },
    "tabs.checklist": {
      "en": "Statutory Checklist",
      "hi": "Statutory Checklist"
    },
    "tabs.members": {
      "en": "Family Members",
      "hi": "Family Members"
    },
    "tabs.overview": {
      "en": "Overview & Head",
      "hi": "Overview & Head"
    },
    "validation.duplicate_paf_id_in_batch": {
      "en": "Duplicate PAF ID found within upload batch",
      "hi": "अपलोड बैच में डुप्लिकेट पीएएफ संख्या पाई गई"
    },
    "validation.paf_code_checksum": {
      "en": "Possible transcription error — please re-check the PAF number",
      "hi": "प्रतिलेखन त्रुटि हो सकती है - कृपया पीएएफ संख्या पुनः जांचें"
    },
    "validation.paf_code_format": {
      "en": "PAF number must be a 16-digit code",
      "hi": "पीएएफ संख्या 16 अंकों का कोड होना चाहिए"
    },
    "validation.paf_code_unsupported_format": {
      "en": "Legacy PAF format is no longer supported",
      "hi": "पुराना पीएएफ प्रारूप अब समर्थित नहीं है"
    },
    "validation.plot_required": {
      "en": "Registered plot is mandatory for every family asset",
      "hi": "प्रत्येक पारिवारिक संपत्ति के लिए पंजीकृत भूखंड अनिवार्य है"
    },
    "warnings.flagged_assets_block_lock": { en: "One or more structures are flagged in the satellite baseline comparison. An Area Officer must record formal justification notes before this census record can be finalized.", hi: "उपग्रह आधार स्थिति तुलना में एक या अधिक संरचनाएं चिह्नित हैं। इस जनगणना अभिलेख को अंतिम रूप देने से पहले क्षेत्र अधिकारी को औपचारिक औचित्य नोट दर्ज करना होगा।" },
    "pages.wizard_edit_title": { en: "Edit PAF Census Record", hi: "पीएएफ जनगणना रिकॉर्ड संपादित करें" },
  },
  "payroll_builder": {
    "bank.col_bank_status": {
      "en": "Bank Account & Proof",
      "hi": "बैंक स्थिति"
    },
    "bank.unbanked_badge": {
      "en": "Unbanked / No Proof",
      "hi": "बैंक"
    },
    "err_acc_required": {
      "en": "Account number is required",
      "hi": "Account number is required"
    },
    "err_ifsc_invalid": {
      "en": "Valid 11-digit IFSC code is required",
      "hi": "आईएफएससी"
    },
    "bank.saved_success": {
      "en": "Bank details saved successfully",
      "hi": "बैंक सफल"
    },
    "bank.modal_title": {
      "en": "Payee Bank Account & Proof",
      "hi": "बैंक शीर्षक"
    },
    "bank.modal_desc": {
      "en": "Bank Modal Description",
      "hi": "बैंक"
    },
    "inspect_payee": {
      "en": "Landowner:",
      "hi": "Landowner:"
    },
    "bank.linked_badge": {
      "en": "Current Masked Account:",
      "hi": "बैंक"
    },
    "bank.account_number": {
      "en": "Account Number *",
      "hi": "बैंक खाता"
    },
    "bank.account_holder": {
      "en": "Account Holder Name",
      "hi": "बैंक खाता धारक"
    },
    "bank.ifsc_code": {
      "en": "IFSC Code *",
      "hi": "बैंक आईएफएससी"
    },
    "bank.bank_name": {
      "en": "Bank Name",
      "hi": "बैंक"
    },
    "bank.branch_name": {
      "en": "Branch Name",
      "hi": "बैंक शाखा"
    },
    "bank.upload_proof": {
      "en": "Attach Passbook / Cancelled Cheque (PDF/Image)",
      "hi": "बैंक अपलोड"
    },
    "bank.save_btn": {
      "en": "Save Bank Details",
      "hi": "बैंक सहेजें"
    },
    "terminal_card.award_published": {
      "en": "Award Published",
      "hi": "अधिनिर्णय"
    },
    "terminal_card.permanent_award": {
      "en": "Permanent Award",
      "hi": "अधिनिर्णय"
    },
    "terminal_card.statutory_award_finalized": {
      "en": "Statutory Award Finalized",
      "hi": "वैधानिक अधिनिर्णय"
    },
    "terminal_card.gazette_published_desc": {
      "en": "Terminal Card Gazette Published Description",
      "hi": "Terminal Card Gazette Published Description"
    },
    "terminal_card.claim_window_title": {
      "en": "60-Day Statutory Claim Window",
      "hi": "दावा शीर्षक"
    },
    "terminal_card.claim_window_closed": {
      "en": "Claim Window Closed (Tribunal Deposit Pending)",
      "hi": "दावा"
    },
    "terminal_card.days_remaining": {
      "en": "Terminal Card Days Remaining",
      "hi": "दिन"
    },
    "terminal_card.unbanked_warning": {
      "en": "Terminal Card Unbanked Warning",
      "hi": "चेतावनी"
    },
    "terminal_card.export_award_schedule": {
      "en": "Export Award Schedule (PDF)",
      "hi": "निर्यात अधिनिर्णय"
    },
    "terminal_card.print_form_xi": {
      "en": "Print Form-XI Public Notice",
      "hi": "प्रिंट"
    },
    "wizard_records": { "en": "Records", "hi": "रिकॉर्ड" },
    "wizard_section_regime": { en: "Statutory Regime & Rate Parameters", hi: "वैधानिक नियम एवं दर मानदंड" },
    "wizard_section_regime_desc": { en: "Legal compensation basis, solatium factors, and multiplier rules.", hi: "कानूनी मुआवज़ा आधार, अतिरिक्त अनुदान (सोलेशियम) कारक और गुणक नियम।" },
    "wizard_section_scope": { en: "Target Scope & Project Master", hi: "लक्षित कार्यक्षेत्र एवं परियोजना मास्टर" },
    "wizard_section_scope_desc": { en: "Assign target baseline-locked project and optional proposal reference.", hi: "लक्षित आधाररेखा-बद्ध परियोजना और वैकल्पिक प्रस्ताव संदर्भ निर्दिष्ट करें।" },
    "form_d.field.subsistence_grant_amount": { en: "Subsistence Grant Amount (Rs.)", hi: "निर्वाह अनुदान राशि (रु.)" },
    "form_d.field.subsistence_grant_payment_date": { en: "Subsistence Grant Payment Date", hi: "निर्वाह अनुदान भुगतान तिथि" },
    "form_d.field.transportation_cost_amount": { en: "Transportation Cost Amount (Rs.)", hi: "परिवहन व्यय राशि (रु.)" },
    "form_d.field.transportation_cost_payment_date": { en: "Transportation Cost Payment Date", hi: "परिवहन व्यय भुगतान तिथि" },
    "form_d.field.cattle_shed_grant_amount": { en: "Cattle Shed / Petty Shop Grant Amount (Rs.)", hi: "पशुशाला / छोटी दुकान अनुदान राशि (रु.)" },
    "form_d.field.cattle_shed_grant_payment_date": { en: "Cattle Shed / Petty Shop Grant Payment Date", hi: "पशुशाला / छोटी दुकान अनुदान भुगतान तिथि" },
    "form_d.field.artisan_grant_amount": { en: "One-Time Artisan / Small Trader Grant Amount (Rs.)", hi: "कारीगर / लघु व्यापारी एकमुश्त अनुदान राशि (रु.)" },
    "form_d.field.artisan_grant_payment_date": { en: "One-Time Artisan / Small Trader Grant Payment Date", hi: "कारीगर / लघु व्यापारी एकमुश्त अनुदान भुगतान तिथि" },
    "form_d.field.other_payment_details": { en: "Any Other Payment (Specify Details)", hi: "कोई अन्य भुगतान (विवरण निर्दिष्ट करें)" },
    "form_d.field.other_payment_amount": { en: "Other Payment Amount (Rs.)", hi: "अन्य भुगतान राशि (रु.)" },
    "form_d.field.other_payment_date": { en: "Other Payment Date", hi: "अन्य भुगतान तिथि" },
  },
  "project_master": {
    "employment_compliance.proposed": {
      "en": "Proposed Employment Quota",
      "hi": "प्रस्तावित रोज़गार कोटा"
    },
    "back": { en: "Back", hi: "वापस" },
    "cancel": { en: "Cancel", hi: "रद्द करें" },
    "clearance_obtained": { en: "Obtained", hi: "प्राप्त" },
    "clearance_pending": { en: "Pending", hi: "लंबित" },
    "delete_error": { en: "Failed to delete project", hi: "परियोजना हटाने में विफल" },
    "delete_project": { en: "Delete Project Baseline", hi: "परियोजना आधाररेखा हटाएं" },
    "files.desc": { en: "Uploaded documents and statutory clearances", hi: "अपलोड किए गए दस्तावेज़ और वैधानिक स्वीकृतियां" },
    "files.title": { en: "Project Files & Clearances", hi: "परियोजना फ़ाइलें एवं स्वीकृतियां" },
    "locked_on": { en: "locked on", hi: "को लॉक किया गया" },
    "no_projects_found": { en: "No projects found", hi: "कोई परियोजना नहीं मिली" },
    "project_deleted": { en: "Project deleted successfully", hi: "परियोजना सफलतापूर्वक हटाई गई" },
    "required_uploads": { en: "Required Clearances & Uploads", hi: "आवश्यक स्वीकृतियां एवं अपलोड" },
    "search_placeholder": { en: "Search by project name, code, or mine...", hi: "परियोजना नाम, कोड या खदान से खोजें..." },
    "statutory_clearance": { en: "Statutory Clearance", hi: "वैधानिक स्वीकृति" },
    "upload_success": { en: "Document uploaded successfully", hi: "दस्तावेज़ सफलतापूर्वक अपलोड किया गया" },
    "uploaded_documents": { en: "Uploaded Documents", hi: "अपलोड किए गए दस्तावेज़" },
  },
  "workflow": {
    "show_less": { "en": "Show less", "hi": "कम दिखाएं" },
    "show_details": { "en": "Show details", "hi": "विवरण दिखाएं" },
    "tasks": { "en": "tasks", "hi": "कार्य" },
    "attachments": { "en": "attachments", "hi": "संलग्नक" },
    "has_justification": { "en": "remarks", "hi": "टिप्पणी" },
    "pending_work_items": { "en": "Pending Work & Action Items", "hi": "लंबित कार्य एवं कार्रवाई" },
    "all_prereqs_complete": { "en": "All active stage prerequisites complete! You may execute available workflow transitions.", "hi": "सभी सक्रिय चरण पूर्वापेक्षाएँ पूर्ण! आप उपलब्ध वर्कफ़्लो संक्रमण निष्पादित कर सकते हैं।" },
    "available_transition_actions": { "en": "Available Workflow Transition Actions", "hi": "उपलब्ध वर्कफ़्लो संक्रमण कार्रवाइयाँ" },
    "assigned_official_role": { "en": "Assigned Official / Role:", "hi": "नियुक्त अधिकारी / भूमिका:" },
    "current_stage": { "en": "Current Stage", "hi": "वर्तमान चरण" },
    "dossier_seal_certified": { "en": "Case Dossier Sealed", "hi": "प्रकरण डॉज़ियर सीलबंद" },
    "spine_connected": { "en": "Workflow Connected", "hi": "वर्कफ़्लो जुड़ा" },
    "completed": { "en": "Completed", "hi": "पूर्ण" },
    "action_flagged_incomplete": { "en": "Flagged Incomplete", "hi": "अपूर्ण चिह्नित" },
    "preview_document": { "en": "Preview in new tab", "hi": "नए टैब में पूर्वावलोकन" },
    "download_document": { "en": "Download", "hi": "डाउनलोड" },
    "supporting_attachments": { "en": "Supporting Documents", "hi": "सहायक दस्तावेज़" },
    "action_forward": { "en": "Forward", "hi": "आगे भेजें" },
    "ready": { "en": "Ready", "hi": "तैयार" },
    "action_advisory": { en: "Advisory", hi: "परामर्श" },
    "action_advisory_request": { en: "Advisory Review", hi: "परामर्श समीक्षा" },
    "action_advisory_response": { en: "Advisory Response", hi: "परामर्श प्रतिक्रिया" },
    "action_advisory_review": { en: "Request Advisory Review", hi: "समीक्षा / परामर्श का अनुरोध करें" },
    "action_blocked_desc": { en: "All prerequisite checks above must be satisfied before this record can advance to the next stage.", hi: "इस अभिलेख को अगले चरण में अग्रेषित करने से पहले उपरोक्त सभी पूर्व-आवश्यक जाँचें पूर्ण होनी अनिवार्य हैं।" },
    "action_blocked_title": { en: "Stage Advancement Blocked", hi: "चरण प्रगति अवरुद्ध" },
    "action_dossier_sealed": { en: "Dossier Sealed", hi: "दस्तावेज़ संपुट (डॉसियर) मुहरबंद" },
    "action_enter_rates": { en: "Enter Rates", hi: "दरें दर्ज करें" },
    "action_escalate": { en: "Escalate", hi: "उच्च स्तर पर भेजें" },
    "action_forward_proposal": { en: "Forward to Next Stage", hi: "अगले चरण में अग्रेषित करें" },
    "action_open_checklist": { en: "Open Checklist", hi: "जांच-सूची खोलें" },
    "action_open_plots": { en: "Open Plots Tab", hi: "भूखंड अनुभाग खोलें" },
    "action_re_execute": { en: "Revise & Re-forward", hi: "संशोधित कर पुनः अग्रेषित करें" },
    "action_rejected": { en: "Stage Rejected", hi: "चरण अस्वीकृत" },
    "action_request_review": { en: "Review", hi: "समीक्षा / परामर्श" },
    "action_respond": { en: "Respond", hi: "प्रतिक्रिया दें" },
    "action_return": { en: "Return", hi: "वापस भेजें" },
    "action_returned": { en: "Stage Returned", hi: "चरण वापस भेजा गया" },
    "action_review": { en: "Review", hi: "समीक्षा / परामर्श" },
    "action_review_request": { en: "Review Request", hi: "समीक्षा अनुरोध" },
    "action_review_response": { en: "Review Response", hi: "समीक्षा प्रतिक्रिया" },
    "action_submit_sheet": { en: "Submit Now", hi: "अभी प्रस्तुत करें" },
    "action_tag_mines": { en: "Tag Mines", hi: "खदानें संलग्न करें" },
    "action_view_mines": { en: "View Colliery", hi: "कोलियरी देखें" },
    "action_view_rates": { en: "Edit Rates", hi: "दरें संपादित करें" },
    "action_view_sheet": { en: "View Sheet", hi: "पत्रक देखें" },
    "actions_logged_on_forward": { en: "Actions are permanently logged upon stage forwards and returns.", hi: "चरण अग्रेषित करने और वापस भेजने पर कार्रवाइयाँ स्थायी रूप से अभिलेखित होती हैं।" },
    "active_stage": { en: "Active Stage", hi: "सक्रिय चरण" },
    "advisory_desc": { en: "Advisory consultation requests feedback from receiving desk officers without changing the current stage.", hi: "परामर्श अनुरोध वर्तमान चरण को बदले बिना प्राप्तकर्ता डेस्क अधिकारियों से राय मांगता है।" },
    "advisory_only": { en: "Advisory Review (Non-blocking)", hi: "परामर्श समीक्षा (गैर-अवरोधक)" },
    "advisory_retention": { en: "Current Stage Retained:", hi: "वर्तमान चरण यथावत:" },
    "advisory_review_details": { en: "Advisory Review Details", hi: "परामर्श समीक्षा विवरण" },
    "all_actions": { en: "All Action Types", hi: "सभी कार्रवाई प्रकार" },
    "attach_supporting_docs": { en: "Supporting Docs", hi: "सहायक दस्तावेज़" },
    "audit_trail_heading": { en: "Permanent Action Audit Trail", hi: "स्थायी कार्रवाई ऑडिट अभिलेख" },
    "auto_desk_routing": { en: "-- Automatic Desk Assignment (Unassigned) --", hi: "-- स्वतः डेस्क आवंटन (अनावंटित) --" },
    "awaiting_claim_recallable": { en: "Awaiting Receiving Desk Claim", hi: "प्राप्तकर्ता डेस्क द्वारा कार्यभार ग्रहण की प्रतीक्षा में" },
    "br9_balanced": { en: "Net Acquisition Area Balanced", hi: "शुद्ध अधिग्रहण क्षेत्र संतुलित" },
    "br9_breached": { en: "Net Acquisition Area Mismatch", hi: "शुद्ध अधिग्रहण क्षेत्र असंतुलित" },
    "breadcrumb": { en: "Breadcrumb", hi: "मार्गदर्शक पथ" },
    "cancel": { en: "Cancel", hi: "रद्द करें" },
    "cannot_re_execute_desc": { en: "One or more tasks in the target stage have already been completed. Direct revision is not permitted — use formal Return instead.", hi: "लक्षित चरण में एक या अधिक कार्य पहले ही पूर्ण हो चुके हैं। प्रत्यक्ष संशोधन अनुमत नहीं है — इसके बजाय औपचारिक 'वापस भेजें' का उपयोग करें।" },
    "chars_min": { en: "characters minimum", hi: "न्यूनतम अक्षर" },
    "checklist_pending": { en: "Checklist Pending", hi: "जांच-सूची लंबित" },
    "checklist_rules": { en: "Statutory Checklist Requirements", hi: "वैधानिक जांच-सूची आवश्यकताएँ" },
    "checklist_satisfied": { en: "Checklist Cleared", hi: "जांच-सूची पूर्ण" },
    "claim_desk": { en: "Claim Desk", hi: "कार्यभार ग्रहण करें" },
    "claim_desk_action": { en: "Claim Desk to Take Action", hi: "कार्रवाई के लिए कार्यभार ग्रहण करें" },
    "claim_desk_prompt": { en: "Claim this proposal to your working desk to unlock forward, return, and review options.", hi: "अग्रेषित करने, वापस भेजने और समीक्षा विकल्पों को सक्रिय करने के लिए इस प्रस्ताव का कार्यभार अपने डेस्क पर ग्रहण करें।" },
    "claim_desk_restricted": { en: "Claiming is restricted to the assigned desk ({desk}) within its organizational scope.", hi: "कार्यभार ग्रहण करना केवल इसके संगठनात्मक क्षेत्राधिकार के अंतर्गत निर्धारित डेस्क ({desk}) तक सीमित है।" },
    "claim_success": { en: "Proposal pinned to your desk", hi: "प्रस्ताव आपके कार्यपट्ट (डेस्क) पर ग्रहण किया गया" },
    "claimant": { en: "Claimed by", hi: "कार्यभार ग्रहणकर्ता" },
    "claimed_by": { en: "Claimed by", hi: "कार्यभार ग्रहणकर्ता" },
    "claimed_by_other_desc": { en: "This proposal is claimed by Officer {name}. Only the assigned officer can take forward, return, or review actions.", hi: "इस प्रस्ताव का कार्यभार अधिकारी {name} द्वारा ग्रहण किया गया है। केवल कार्यभार ग्रहण करने वाले अधिकारी ही अग्रेषित, वापस या समीक्षा कार्रवाई कर सकते हैं।" },
    "claimed_by_you": { en: "Claimed by You", hi: "आपके द्वारा ग्रहण किया गया" },
    "comment_min_length": { en: "Review comments must be at least 20 characters long.", hi: "समीक्षा टिप्पणी कम से कम 20 अक्षरों की होनी चाहिए।" },
    "comments_label": { en: "Statutory Action Comments / Justification", hi: "वैधानिक कार्रवाई टिप्पणी / औचित्य" },
    "complete": { en: "Complete", hi: "पूर्ण" },
    "confirm_forward": { en: "Confirm & Route", hi: "पुष्टि करें एवं अग्रेषित करें" },
    "confirm_re_execute": { en: "Confirm Revision & Re-Forward", hi: "संशोधन एवं पुनः अग्रेषण की पुष्टि करें" },
    "confirm_return": { en: "Confirm Return", hi: "वापस भेजने की पुष्टि करें" },
    "confirm_review_request": { en: "Submit Advisory Request", hi: "परामर्श अनुरोध प्रस्तुत करें" },
    "corrects_action": { en: "Corrects and supersedes prior dispatch", hi: "पिछले प्रेषण को संशोधित और प्रतिस्थापित करता है" },
    "cost_sheet_finalized": { en: "Cost Sheet & Rates OK", hi: "लागत पत्रक और दरें सत्यापित" },
    "cost_sheet_pending": { en: "Cost Sheet Pending", hi: "लागत पत्रक लंबित" },
    "current": { en: "Current", hi: "वर्तमान" },
    "current_state": { en: "Current stage:", hi: "वर्तमान चरण:" },
    "desk_acted_tooltip": { en: "Receiving desk has acted — use formal Return", hi: "प्राप्तकर्ता डेस्क ने कार्रवाई कर दी है — औपचारिक 'वापस भेजें' का उपयोग करें" },
    "desk_claimed_locked": { en: "Desk Claimed — Actions Locked", hi: "कार्यभार ग्रहण किया गया — कार्रवाइयाँ अवरुद्ध" },
    "desk_prefix": { en: "Assigned Desk", hi: "नामित डेस्क" },
    "desk_recipient_label": { en: "Designated Desk Recipient (Operational Role)", hi: "नामित डेस्क प्राप्तकर्ता (परिचालन भूमिका)" },
    "dialog_claimed_by_other": { en: "This approval record is claimed by Officer #{id}. Only the assigned officer can execute stage routing.", hi: "इस अनुमोदन अभिलेख का कार्यभार अधिकारी #{id} द्वारा ग्रहण किया गया है। केवल कार्यभार ग्रहण करने वाले अधिकारी ही चरण अग्रेषण कर सकते हैं।" },
    "dossier_download_fail": { en: "Failed to download dossier docket", hi: "दस्तावेज़ संपुट (डॉसियर) डाउनलोड करने में विफल" },
    "dossier_download_started": { en: "Dossier docket download started", hi: "दस्तावेज़ संपुट (डॉसियर) डाउनलोड प्रारंभ हुआ" },
    "dossier_seal_info": { en: "Case docket, statutory schedules, signed instruments, and inspection logs permanently locked and digitally attested.", hi: "प्रकरण संपुट, वैधानिक अनुसूचियाँ, हस्ताक्षरित प्रपत्र और निरीक्षण अभिलेख स्थायी रूप से लॉक एवं डिजिटल रूप से प्रमाणित हैं।" },
    "download_dossier": { en: "Download Dossier", hi: "दस्तावेज़ संपुट (डॉसियर) डाउनलोड करें" },
    "download_sealed_dossier": { en: "Download Sealed Dossier Archive", hi: "मुहरबंद दस्तावेज़ संपुट (डॉसियर) पैकेज डाउनलोड करें" },
    "evaluating_readiness": { en: "Evaluating statutory readiness checks...", hi: "वैधानिक तत्परता जाँचों का मूल्यांकन हो रहा है..." },
    "event_plural": { en: "Action Events", hi: "कार्रवाई अभिलेख" },
    "event_singular": { en: "Action Event", hi: "कार्रवाई अभिलेख" },
    "executing": { en: "Routing...", hi: "अग्रेषित किया जा रहा है..." },
    "file_repository": { en: "File Repository", hi: "दस्तावेज़ भंडार" },
    "filter_actions": { en: "Filter by officer, role, or text...", hi: "अधिकारी, भूमिका या पाठ से फ़िल्टर करें..." },
    "filter_type": { en: "Action Type", hi: "कार्रवाई प्रकार" },
    "form_xvi_signed": { en: "Forms Attested", hi: "प्रपत्र प्रमाणित" },
    "forward_workflow_desc": { en: "Advance record to the next statutory desk once prerequisites are satisfied.", hi: "पूर्व-आवश्यकताओं के पूर्ण होने पर अभिलेख को अगले वैधानिक डेस्क पर अग्रेषित करें।" },
    "fresh_justification": { en: "Correction Reason & Justification", hi: "संशोधन कारण एवं औचित्य" },
    "fresh_recommendation": { en: "Corrected Recommendation (Optional)", hi: "संशोधित अनुशंसा (वैकल्पिक)" },
    "from": { en: "From", hi: "प्रेषक" },
    "from_state": { en: "from", hi: "से" },
    "history_error": { en: "Failed to load approval history", hi: "अनुमोदन इतिहास लोड करने में विफल" },
    "holder_with": { en: "With", hi: "के पास" },
    "incomplete": { en: "Incomplete", hi: "अपूर्ण" },
    "internal_handoff": { en: "Internal Unit Handoff", hi: "आंतरिक इकाई हस्तांतरण" },
    "justification": { en: "Justification / Purpose", hi: "औचित्य / उद्देश्य" },
    "justification_heading": { en: "Statutory Justification / Remarks", hi: "वैधानिक औचित्य / अभ्युक्तियाँ" },
    "justification_min_error": { en: "Justification must contain at least 20 characters.", hi: "औचित्य में कम से कम 20 अक्षर होने चाहिए।" },
    "justification_placeholder": { en: "Statutory justification (min 20 characters)...", hi: "वैधानिक औचित्य दर्ज करें (न्यूनतम 20 अक्षर)..." },
    "justification_too_short": { en: "Minimum 20 characters required (Statutory Justification Rule).", hi: "न्यूनतम 20 अक्षर आवश्यक हैं (वैधानिक औचित्य नियम)।" },
    "loading_history": { en: "Loading statutory routing history...", hi: "वैधानिक अग्रेषण इतिहास लोड हो रहा है..." },
    "loading_timeline": { en: "Loading permanent approval audit history...", hi: "स्थायी अनुमोदन ऑडिट इतिहास लोड हो रहा है..." },
    "missing_signatures": { en: "Missing Signatures", hi: "हस्ताक्षर शेष हैं" },
    "more_actions": { en: "More Actions", hi: "अधिक कार्रवाइयाँ" },
    "more_tasks": { en: "more tasks completed", hi: "अन्य कार्य पूर्ण" },
    "never_updated": { en: "Initial stage", hi: "प्रारंभिक स्थिति" },
    "next_stage": { en: "Next Stage", hi: "अगला चरण" },
    "next_statutory_desk": { en: "Next Statutory Stage", hi: "अगला वैधानिक चरण" },
    "no_return_targets": { en: "Current stage has no prior return destinations available.", hi: "वर्तमान चरण के लिए वापस भेजने हेतु कोई पूर्व गंतव्य उपलब्ध नहीं है।" },
    "no_routing_actions": { en: "No routing actions recorded yet", hi: "अभी तक कोई अग्रेषण कार्रवाई दर्ज नहीं की गई है" },
    "open_checklist": { en: "Verify Checklist", hi: "जांच-सूची सत्यापित करें" },
    "open_documents": { en: "Official Printable Forms", hi: "आधिकारिक मुद्रण योग्य प्रपत्र" },
    "open_file_repo": { en: "File Workspace", hi: "दस्तावेज़ कार्यक्षेत्र" },
    "pending": { en: "Prerequisites Pending", hi: "पूर्व-आवश्यकताएँ लंबित" },
    "pending_action": { en: "Action Required", hi: "कार्रवाई आवश्यक" },
    "pending_prerequisites": { en: "Pending Gate Requirements", hi: "लंबित चरण आवश्यकताएँ" },
    "phase_3_recipes": { en: "Stage Step Rules Catalog", hi: "चरण प्रक्रिया नियम सूची" },
    "preflight_readiness_title": { en: "Pre-Forward Readiness Checks", hi: "अग्रेषण-पूर्व तत्परता जाँच" },
    "prerequisite_pending": { en: "Prerequisites pending", hi: "पूर्व-आवश्यकताएँ लंबित" },
    "print_narrative": { en: "Print Record", hi: "अभिलेख मुद्रित करें" },
    "rates_pending": { en: "Rates Missing", hi: "दरें अनुपलब्ध" },
    "re_execute_action": { en: "Revise & Re-Forward", hi: "संशोधित कर पुनः अग्रेषित करें" },
    "re_execute_desc": { en: "Correct an erroneous dispatch. This marks the previous dispatch as superseded and forwards it again with a fresh official record.", hi: "त्रुटिपूर्ण प्रेषण को सुधारें। इससे पिछला प्रेषण प्रतिस्थापित के रूप में चिह्नित होगा और नए आधिकारिक अभिलेख के साथ पुनः अग्रेषित किया जाएगा।" },
    "re_execute_eligible": { en: "Pre-condition met: 0 tasks completed in target stage.", hi: "पूर्व-शर्त पूर्ण: लक्षित चरण में 0 कार्य पूर्ण हुए हैं।" },
    "re_execute_justification_placeholder": { en: "Explain why this dispatch is being revised and re-forwarded (min 20 characters)...", hi: "स्पष्ट करें कि इस प्रेषण को संशोधित कर पुनः क्यों अग्रेषित किया जा रहा है (न्यूनतम 20 अक्षर)..." },
    "re_execute_route": { en: "Revise & Re-Forward", hi: "संशोधित कर पुनः अग्रेषित करें" },
    "re_execute_success": { en: "Routing action recorded successfully", hi: "अग्रेषण कार्रवाई सफलतापूर्वक दर्ज की गई" },
    "re_execute_title": { en: "Revise & Re-Forward Routing", hi: "प्रेषण संशोधन एवं पुनः अग्रेषण" },
    "re_executing": { en: "Re-Forwarding...", hi: "पुनः अग्रेषित किया जा रहा है..." },
    "re_forward_action": { en: "Re-Forward / Correct", hi: "पुनः अग्रेषित / संशोधित करें" },
    "readiness_error": { en: "Failed to evaluate readiness", hi: "तत्परता का मूल्यांकन करने में विफल" },
    "readiness_title": { en: "Statutory Readiness & Stage Checks", hi: "वैधानिक तत्परता एवं चरण जाँच" },
    "ready_for_forward": { en: "Ready for Forward", hi: "अग्रेषण हेतु तैयार" },
    "recall_reforward_btn": { en: "Recall / Re-Forward Proposal", hi: "प्रस्ताव वापस लें / पुनः अग्रेषित करें" },
    "recall_target_stage": { en: "Recall Destination", hi: "वापसी गंतव्य" },
    "recall_to_my_desk": { en: "Recall to My Desk", hi: "मेरे कार्यपट्ट (डेस्क) पर वापस लें" },
    "recalling_from": { en: "recalling from", hi: "से वापस लिया जा रहा है" },
    "receiving_desk_acted": { en: "Receiving Desk Has Acted", hi: "प्राप्तकर्ता डेस्क द्वारा कार्रवाई की जा चुकी है" },
    "recipes_table_desc": { en: "Official register of stage requirements: completion source, required checks, section mapping, and approval gates.", hi: "चरण आवश्यकताओं की आधिकारिक पंजी: पूर्णता स्रोत, आवश्यक जाँच, अनुभाग मानचित्रण और अनुमोदन द्वार।" },
    "recipes_table_title": { en: "Stage Step Requirements Catalog", hi: "चरण-वार आवश्यकता सूची" },
    "recommendation": { en: "Recommendation", hi: "अनुशंसा" },
    "recommendation_heading": { en: "Advisory Recommendation", hi: "परामर्श अनुशंसा" },
    "recommendation_placeholder": { en: "Optional advisory comments...", hi: "वैकल्पिक परामर्श टिप्पणियाँ..." },
    "refresh": { en: "Refresh", hi: "ताज़ा करें" },
    "release_claim": { en: "Release / Unclaim Desk", hi: "कार्यभार छोड़ें" },
    "release_success": { en: "Proposal released from your desk", hi: "प्रस्ताव आपके कार्यपट्ट (डेस्क) से मुक्त किया गया" },
    "requested_by": { en: "Requested by", hi: "अनुरोधकर्ता" },
    "requester_justification": { en: "Requester Justification", hi: "अनुरोधकर्ता का औचित्य" },
    "requester_recommendation": { en: "Requester Recommendation", hi: "अनुरोधकर्ता की अनुशंसा" },
    "required_documents": { en: "Statutory Documents & Digital Signatures", hi: "वैधानिक दस्तावेज़ एवं डिजिटल हस्ताक्षर" },
    "requirements_pending": { en: "Requirements Pending", hi: "आवश्यकताएँ लंबित" },
    "resolving_routes": { en: "Loading available routing options...", hi: "उपलब्ध अग्रेषण विकल्प लोड हो रहे हैं..." },
    "respond_desc": { en: "Your comments will be logged into the permanent audit record and close this review request.", hi: "आपकी टिप्पणियाँ स्थायी ऑडिट अभिलेख में दर्ज की जाएँगी और यह समीक्षा अनुरोध पूर्ण हो जाएगा।" },
    "respond_to_review_title": { en: "Provide Advisory Review Comments", hi: "परामर्श समीक्षा टिप्पणियाँ प्रदान करें" },
    "responded": { en: "Responded", hi: "प्रतिक्रिया दी गई" },
    "response_placeholder": { en: "Document your findings, recommendations, or clearance advice for the initiator (minimum 20 characters)...", hi: "प्रारंभकर्ता के लिए अपने निष्कर्ष, अनुशंसाएँ या स्वीकृति सलाह दर्ज करें (न्यूनतम 20 अक्षर)..." },
    "retry": { en: "Retry", hi: "पुनः प्रयास करें" },
    "return_destination": { en: "Return Destination Stage", hi: "वापसी गंतव्य चरण" },
    "return_workflow_desc": { en: "Select destination desk or prior stage and record mandatory justification.", hi: "गंतव्य डेस्क या पूर्व चरण का चयन करें और अनिवार्य औचित्य दर्ज करें।" },
    "reverses_action": { en: "Reverses prior forward", hi: "पूर्व अग्रेषण को वापस लौटाता है" },
    "review_advisory_title": { en: "Advisory Review Request", hi: "परामर्श समीक्षा अनुरोध" },
    "review_comments_label": { en: "Review Comments & Advice", hi: "समीक्षा टिप्पणियाँ एवं परामर्श" },
    "review_out": { en: "Out for review", hi: "समीक्षा के लिए भेजा गया" },
    "review_requested_by": { en: "Review requested for", hi: "के लिए समीक्षा अनुरोधित" },
    "review_response_submitted": { en: "Review comments submitted successfully", hi: "समीक्षा टिप्पणियाँ सफलतापूर्वक प्रस्तुत की गईं" },
    "review_workflow_desc": { en: "Request advisory consultation from peer or specialized review desks without advancing the current stage.", hi: "वर्तमान चरण को आगे बढ़ाए बिना समकक्ष या विशेषज्ञ समीक्षा डेस्क से परामर्श का अनुरोध करें।" },
    "routing_history_desc": { en: "Permanent chronological audit record of all approval routing actions for", hi: "सभी अनुमोदन अग्रेषण कार्रवाइयों का स्थायी कालानुक्रमिक ऑडिट अभिलेख —" },
    "routing_history_title": { en: "Statutory Routing Audit Record", hi: "वैधानिक अग्रेषण ऑडिट अभिलेख" },
    "search_recipes": { en: "Search rule, role, section...", hi: "नियम, भूमिका, अनुभाग खोजें..." },
    "select_action_type": { en: "Action Intent", hi: "कार्रवाई का प्रकार" },
    "show_more": { en: "More", hi: "अधिक देखें" },
    "since": { en: "since", hi: "से" },
    "sla_deadline_passed": { en: "Statutory timeline deadline passed", hi: "वैधानिक समय-सीमा समाप्त हो चुकी है" },
    "sla_overdue_days": { en: "Overdue (Days)", hi: "अतिदेय (दिन)" },
    "sla_overdue_hours": { en: "Overdue (Hours)", hi: "अतिदेय (घंटे)" },
    "stage_counter": { en: "Stage {current} of {total}: {label}", hi: "चरण {current} / {total}: {label}" },
    "stage_progression": { en: "Approval Stage Progression", hi: "अनुमोदन चरण प्रगति" },
    "state_label": { en: "Status", hi: "स्थिति" },
    "states_and_transitions": { en: "Stages & Transitions", hi: "चरण एवं रूपांतरण" },
    "states_catalog": { en: "Official Approval Stages", hi: "आधिकारिक अनुमोदन चरण" },
    "states_desc": { en: "Approval stages with rules governing editing and review permissions.", hi: "संपादन और समीक्षा अनुमतियों को नियंत्रित करने वाले नियमों सहित अनुमोदन चरण।" },
    "statutory_gates": { en: "Statutory Approval Gates", hi: "वैधानिक अनुमोदन चरण-द्वार" },
    "step_1_destination": { en: "Destination Desk & Recipient", hi: "गंतव्य डेस्क एवं प्राप्तकर्ता" },
    "step_2_justification": { en: "Mandatory Justification (Statutory Rule)", hi: "अनिवार्य औचित्य (वैधानिक नियम)" },
    "step_groups_hierarchy": { en: "Process Step Groups (Sequential Stages)", hi: "प्रक्रिया चरण समूह (क्रमिक चरण)" },
    "stepper.branch_incomplete": { en: "Incomplete — Obstruction Pending", hi: "अपूर्ण — बाधा निराकरण लंबित" },
    "stepper.branch_rejected": { en: "Rejected — Re-survey Required", hi: "अस्वीकृत — पुनः सर्वेक्षण आवश्यक" },
    "stepper.loading": { en: "Loading stage progression...", hi: "चरण प्रगति लोड हो रही है..." },
    "stepper.stage_of": { en: "Stage {current} of {total}: {label}", hi: "चरण {current} / {total}: {label}" },
    "stepper.stage_progress": { en: "Stage Progress", hi: "चरण प्रगति" },
    "submit_response": { en: "Submit Review Advice", hi: "समीक्षा परामर्श प्रस्तुत करें" },
    "submitting": { en: "Submitting...", hi: "प्रस्तुत किया जा रहा है..." },
    "superseded": { en: "Superseded", hi: "प्रतिस्थापित" },
    "target_desks": { en: "Desks", hi: "डेस्क" },
    "target_stage": { en: "Current Target Stage", hi: "वर्तमान लक्षित चरण" },
    "target_stage_label": { en: "Forward Target Stage", hi: "अग्रेषण लक्षित चरण" },
    "target_state": { en: "Target:", hi: "लक्ष्य:" },
    "task_type_checklist": { en: "Checklist Rule", hi: "जांच-सूची नियम" },
    "task_type_custom": { en: "Action Item", hi: "कार्रवाई मद" },
    "task_type_document": { en: "Document Attached", hi: "दस्तावेज़ संलग्न" },
    "task_type_gate": { en: "Prerequisite Gate", hi: "पूर्व-आवश्यक जाँच" },
    "task_type_milestone": { en: "Statutory Milestone", hi: "वैधानिक मील का पत्थर" },
    "tasks_completed_heading": { en: "Tasks Completed during this Stage", hi: "इस चरण के दौरान पूर्ण किए गए कार्य" },
    "timeline_title": { en: "Approval Progression & Audit Trail", hi: "अनुमोदन प्रगति एवं ऑडिट अभिलेख" },
    "title_forward_workflow": { en: "Approve & Forward Proposal", hi: "अनुमोदित कर प्रस्ताव अग्रेषित करें" },
    "title_request_advisory": { en: "Request Advisory Review", hi: "परामर्श समीक्षा का अनुरोध करें" },
    "title_return_workflow": { en: "Return to Previous Desk / Stage", hi: "पिछले डेस्क / चरण पर वापस भेजें" },
    "to": { en: "To", hi: "प्राप्तकर्ता" },
    "transitions_catalog": { en: "Stage Transitions", hi: "चरण रूपांतरण" },
    "transitions_desc": { en: "Permitted stage moves, required roles, and permissions.", hi: "अनुमत चरण परिवर्तन, आवश्यक भूमिकाएँ और अनुमतियाँ।" },
    "unassigned": { en: "Unassigned", hi: "अनावंटित" },
    "unassigned_desk_pool": { en: "Unclaimed Desk Pool", hi: "अनाधिकृत डेस्क पूल" },
    "unclaim": { en: "Unclaim", hi: "कार्यभार छोड़ें" },
    "unclaimed_recall_desc": { en: "You previously dispatched this proposal to {desk}. Because no officer has claimed it yet, you can recall it to your desk or re-forward it.", hi: "आपने पहले यह प्रस्ताव {desk} को प्रेषित किया था। चूँकि किसी अधिकारी ने अभी तक इसका कार्यभार ग्रहण नहीं किया है, आप इसे अपने डेस्क पर वापस ले सकते हैं या पुनः अग्रेषित कर सकते हैं।" },
    "updated": { en: "Updated", hi: "अद्यतन" },
    "vacant": { en: "Vacant", hi: "रिक्त" },
    "verified": { en: "Verified", hi: "सत्यापित" },
    "view_comment": { en: "View Comment", hi: "टिप्पणी देखें" },
    "view_parent_forward": { en: "Jump to Forward", hi: "मूल अग्रेषण पर जाएँ" },
    "view_proposal_workspace": { en: "View Proposal Workspace", hi: "प्रस्ताव कार्यक्षेत्र देखें" },
    "view_superseded": { en: "View Superseded", hi: "प्रतिस्थापित अभिलेख देखें" },
    "view_task_doc": { en: "View Document", hi: "दस्तावेज़ देखें" },
    "workflow_action_center": { en: "Approval Action Center", hi: "अनुमोदन कार्रवाई केंद्र" },
    "workflow_action_success": { en: "Approval routing recorded successfully", hi: "अनुमोदन अग्रेषण सफलतापूर्वक दर्ज किया गया" },
    "workflow_config_desc": { en: "Read-only reference of official approval stages, transition permissions, and stage step rules.", hi: "आधिकारिक अनुमोदन चरणों, रूपांतरण अनुमतियों और चरण प्रक्रिया नियमों का केवल-पठनीय संदर्भ।" },
    "workflow_config_title": { en: "Approval Stages & Rules Catalog", hi: "अनुमोदन चरण एवं नियम सूची" },
  },
  "workflow_inbox": {
    "claimed_by_you": { "en": "Claimed by You", "hi": "आपके द्वारा दावा किया गया" },
    "unassigned_pool": { "en": "Unassigned Pool", "hi": "अनियुक्त पूल" },
    "spine_connected": { "en": "Workflow Connected", "hi": "वर्कफ़्लो जुड़ा" },
    "subtitle": { "en": "Unified workflow desk queue, task claiming, and transition routing", "hi": "एकीकृत वर्कफ़्लो डेस्क कतार, कार्य दावा और संक्रमण रूटिंग" },
    "title": { "en": "Workflow Dynamic Inbox", "hi": "वर्कफ़्लो डायनामिक इनबॉक्स" },
    "all_required_must_be_checked": {
      "en": "All mandatory checklist items must be verified.",
      "hi": "All mandatory checklist items must be verified."
    },
    "checklist_verified_and_completed": {
      "en": "Checklist Verified And Completed",
      "hi": "चेकलिस्ट सत्यापित पूर्ण"
    },
    "failed_to_complete_checklist": {
      "en": "Failed to complete checklist task",
      "hi": "चेकलिस्ट"
    },
    "checklist_action_title": {
      "en": "Checklist Verification",
      "hi": "चेकलिस्ट शीर्षक"
    },
    "checklist_task": {
      "en": "Workflow Compliance Checklist",
      "hi": "चेकलिस्ट कार्य"
    },
    "col_phase": {
      "en": "Phase",
      "hi": "Phase"
    },
    "col_proposal": {
      "en": "Proposal Ref",
      "hi": "Proposal Ref"
    },
    "checklist_progress": {
      "en": "Verification Progress",
      "hi": "चेकलिस्ट"
    },
    "verification_items_label": {
      "en": "Verification Items",
      "hi": "सत्यापन"
    },
    "required": {
      "en": "Required",
      "hi": "Required"
    },
    "optional": {
      "en": "Optional",
      "hi": "Optional"
    },
    "general_remarks_label": {
      "en": "Verification Observations / Remarks",
      "hi": "टिप्पणी"
    },
    "checklist_remarks_placeholder": {
      "en": "Checklist Remarks Placeholder",
      "hi": "चेकलिस्ट टिप्पणी"
    },
    "complete_checklist": {
      "en": "Verify & Complete",
      "hi": "चेकलिस्ट"
    },
    "remarks_min_length": {
      "en": "Remarks must be at least 5 characters for this decision.",
      "hi": "टिप्पणी लंबाई"
    },
    "failed_to_complete_task": {
      "en": "Failed to complete review task",
      "hi": "कार्य"
    },
    "review_decision_title": {
      "en": "Review & Decision",
      "hi": "समीक्षा निर्णय शीर्षक"
    },
    "review_task": {
      "en": "Workflow Review Task",
      "hi": "समीक्षा कार्य"
    },
    "decision_label": {
      "en": "Decision",
      "hi": "निर्णय"
    },
    "decision_approve": {
      "en": "Approve",
      "hi": "निर्णय स्वीकृत करें"
    },
    "decision_query": {
      "en": "Query / Return",
      "hi": "निर्णय प्रश्न"
    },
    "decision_reject": {
      "en": "Reject",
      "hi": "निर्णय अस्वीकार करें"
    },
    "remarks_label": {
      "en": "Remarks / Justification",
      "hi": "टिप्पणी"
    },
    "remarks_approve_placeholder": {
      "en": "Enter approval observations or remarks (optional)...",
      "hi": "टिप्पणी स्वीकृत करें"
    },
    "remarks_query_placeholder": {
      "en": "Remarks Query Placeholder",
      "hi": "टिप्पणी प्रश्न"
    },
    "remarks_reject_placeholder": {
      "en": "State statutory grounds or reasons for rejection...",
      "hi": "टिप्पणी अस्वीकार करें"
    },
    "confirm_approve": {
      "en": "Confirm Approval",
      "hi": "पुष्टि करें स्वीकृत करें"
    },
    "confirm_reject": {
      "en": "Confirm Rejection",
      "hi": "पुष्टि करें अस्वीकार करें"
    },
    "submit_query": {
      "en": "Submit Query",
      "hi": "सबमिट करें प्रश्न"
    },
    "signature_required": {
      "en": "Please draw or affix your digital signature before continuing.",
      "hi": "हस्ताक्षर"
    },
    "statutory_affirmation_required": {
      "en": "Statutory Affirmation Required",
      "hi": "वैधानिक"
    },
    "signed_and_sealed": {
      "en": "Digitally signed and sealed",
      "hi": "हस्ताक्षरित"
    },
    "failed_to_sign_task": {
      "en": "Failed to complete digital signature",
      "hi": "कार्य"
    },
    "digital_signature_title": {
      "en": "Digital Signature Ceremony",
      "hi": "हस्ताक्षर शीर्षक"
    },
    "signature_task": {
      "en": "Workflow Statutory Signature",
      "hi": "हस्ताक्षर कार्य"
    },
    "affix_signature_label": {
      "en": "Affix Digital Signature",
      "hi": "हस्ताक्षर"
    },
    "statutory_affirmation_prefix": {
      "en": "Statutory Declaration:",
      "hi": "वैधानिक"
    },
    "signature_remarks_label": {
      "en": "Endorsement Remarks (Optional)",
      "hi": "हस्ताक्षर टिप्पणी"
    },
    "signature_remarks_placeholder": {
      "en": "Add optional endorsement observations...",
      "hi": "हस्ताक्षर टिप्पणी"
    },
    "affix_and_complete": {
      "en": "Affix Signature & Seal",
      "hi": "Affix Signature & Seal"
    },
    "fetch_error": {
      "en": "Failed to fetch workflow inbox",
      "hi": "त्रुटि"
    },
    "sla_standard": {
      "en": "Standard SLA",
      "hi": "एसएलए"
    },
    "sla_overdue_days": {
      "en": "Overdue",
      "hi": "एसएलए अतिदेय दिन"
    },
    "sla_overdue": {
      "en": "Overdue",
      "hi": "एसएलए अतिदेय"
    },
    "sla_due_hours": {
      "en": "SLA Due Hours",
      "hi": "एसएलए देय घंटे"
    },
    "sla_due_days": {
      "en": "SLA Due Days",
      "hi": "एसएलए देय दिन"
    },
    "sla_on_track": {
      "en": "SLA On Track",
      "hi": "एसएलए"
    },
    "live_sync": {
      "en": "Live Stream",
      "hi": "Live Stream"
    },
    "polling": { en: "Updating", hi: "अद्यतन हो रहा है" },
    "scope_my": {
      "en": "Assigned to Me",
      "hi": "Assigned to Me"
    },
    "scope_all_unauthorized": {
      "en": "Requires supervisory permission",
      "hi": "Requires supervisory permission"
    },
    "scope_all": {
      "en": "All Team Tasks",
      "hi": "All Team Tasks"
    },
    "refresh": {
      "en": "Refresh",
      "hi": "ताज़ा करें"
    },
    "stat_signature": {
      "en": "Signatures Required",
      "hi": "हस्ताक्षर"
    },
    "stat_checklists": {
      "en": "Checklists & Reviews",
      "hi": "Checklists & Reviews"
    },
    "tab_pending": {
      "en": "Pending",
      "hi": "लंबित"
    },
    "tab_completed": {
      "en": "Completed",
      "hi": "पूर्ण"
    },
    "tab_all": {
      "en": "All",
      "hi": "All"
    },
    "search_placeholder": {
      "en": "Search tasks, proposals, phases...",
      "hi": "खोजें"
    },
    "sort_newest": {
      "en": "Newest First",
      "hi": "क्रमबद्ध करें"
    },
    "sort_oldest": {
      "en": "Oldest First",
      "hi": "क्रमबद्ध करें"
    },
    "sort_urgent": {
      "en": "Due Soonest",
      "hi": "क्रमबद्ध करें"
    },
    "sort_label": {
      "en": "Task Name",
      "hi": "क्रमबद्ध करें"
    },
    "type_filter_label": {
      "en": "Type:",
      "hi": "फ़िल्टर"
    },
    "loading_tasks": {
      "en": "Loading workflow tasks...",
      "hi": "लोड हो रहा है… कार्य"
    },
    "empty_inbox_title": {
      "en": "No tasks found",
      "hi": "इनबॉक्स शीर्षक"
    },
    "empty_filter_desc": {
      "en": "No tasks match your current filter criteria. Try resetting filters.",
      "hi": "फ़िल्टर"
    },
    "empty_inbox_desc": {
      "en": "All caught up! There are no pending statutory tasks in your queue.",
      "hi": "इनबॉक्स"
    },
    "unnamed_task": {
      "en": "Workflow Task",
      "hi": "कार्य"
    },
    "blocking_stage": {
      "en": "Stage Gate",
      "hi": "Stage Gate"
    },
    "assigned_time": {
      "en": "Assigned Time",
      "hi": "Assigned Time"
    },
    "completed_ago": {
      "en": "Completed Ago",
      "hi": "पूर्ण"
    },
    "action_open_sign": {
      "en": "Open & Sign",
      "hi": "खोलें"
    },
    "action_verify_checklist": {
      "en": "Verify on Page",
      "hi": "चेकलिस्ट"
    },
    "action_review_decide": {
      "en": "Open & Review",
      "hi": "समीक्षा"
    },
    "action_open_editor": {
      "en": "Open Editor",
      "hi": "खोलें"
    },
    "action_complete": {
      "en": "Open Task",
      "hi": "Open Task"
    },
    "status_completed": {
      "en": "Completed",
      "hi": "स्थिति पूर्ण"
    },
    "showing_tasks": {
      "en": "Showing Tasks",
      "hi": "कार्य"
    },
    "per_page": {
      "en": "Rows:",
      "hi": "Rows:"
    },
    "all_modules": { en: "All Sections", hi: "सभी अनुभाग" },
    "cancel": { en: "Cancel", hi: "रद्द करें" },
    "claim_success": { en: "Task claimed to your working desk", hi: "कार्य आपके कार्यपट्ट (डेस्क) पर ग्रहण कर लिया गया है" },
    "col_actions": { en: "Actions", hi: "कार्रवाइयाँ" },
    "col_claimed": { en: "Working Desk", hi: "कार्यपट्ट (डेस्क)" },
    "col_entered": { en: "Entered", hi: "दर्ज तिथि" },
    "col_entity": { en: "Record Reference", hi: "अभिलेख संदर्भ" },
    "col_module": { en: "Section Flow", hi: "अनुभाग प्रक्रिया" },
    "col_project": { en: "Project", hi: "परियोजना" },
    "col_role": { en: "Assigned Role", hi: "नामित भूमिका" },
    "col_state": { en: "Approval Stage", hi: "अनुमोदन चरण" },
    "col_urgency": { en: "Status", hi: "स्थिति" },
    "empty_all_desc": { en: "All caught up! There are currently no pending tasks in this desk scope.", hi: "सब अद्यतन है! इस कार्यपट्ट क्षेत्र में वर्तमान में कोई लंबित कार्य नहीं है।" },
    "empty_queue_title": { en: "No tasks in this queue", hi: "इस कतार में कोई कार्य नहीं है" },
    "loading_inbox": { en: "Loading approval flow tasks...", hi: "अनुमोदन प्रक्रिया के कार्य लोड हो रहे हैं..." },
    "module_filter": { en: "Section:", hi: "अनुभाग:" },
    "release_success": { en: "Task released from your desk", hi: "कार्य आपके कार्यपट्ट (डेस्क) से मुक्त कर दिया गया है" },
    "statutory_affirmation_text": { en: "I hereby certify and confirm that the records, boundaries, and schedules in this stage have been authenticated in compliance with the Land Acquisition Act and statutory guidelines.", hi: "मैं एतद्द्वारा प्रमाणित एवं पुष्ट करता/करती हूँ कि इस चरण के अभिलेख, सीमाएँ और अनुसूचियाँ भूमि अधिग्रहण अधिनियम एवं वैधानिक दिशानिर्देशों के अनुपालन में सत्यापित की गई हैं।" },
    "tab_desk_tasks": { en: "Desk Role Tasks (Unclaimed)", hi: "डेस्क भूमिका कार्य (अनाधिकृत)" },
    "tab_my_tasks": { en: "My Tasks", hi: "मेरे कार्य" },
  },
  "form_i_claim": {
    "registry.status_form3": {
      "en": "FORM III GENERATED",
      "hi": "स्थिति"
    },
    "registry.status_form2": {
      "en": "FORM II GENERATED",
      "hi": "स्थिति"
    },
    "registry.status_approved": {
      "en": "FORM I APPROVED",
      "hi": "स्थिति स्वीकृत"
    },
    "registry.status_rejected": {
      "en": "REJECTED",
      "hi": "स्थिति अस्वीकृत"
    },
    "registry.status_submitted": {
      "en": "SUBMITTED FORM 1",
      "hi": "स्थिति प्रस्तुत"
    },
    "registry.status_paid": { "en": "Compensation Paid", "hi": "मुआवज़ा भुगतान किया गया" },
    "registry.status_pending_upload": {
      "en": "PENDING SIGNED FORM-I UPLOAD",
      "hi": "स्थिति लंबित अपलोड"
    },
    "registry.status_draft": {
      "en": "DRAFT",
      "hi": "स्थिति प्रारूप"
    },
    "wizard.doc_photo": {
      "en": "Passport Size Photograph *",
      "hi": "विज़ार्ड फोटो"
    },
    "wizard.doc_affidavit": {
      "en": "First-Class Magistrate Affidavit *",
      "hi": "विज़ार्ड"
    },
    "wizard.doc_passbook": {
      "en": "Bank Passbook / Cheque *",
      "hi": "विज़ार्ड पासबुक"
    },
    "wizard.doc_title_deed": {
      "en": "Parcha / Title Deed Proof *",
      "hi": "पर्चा / स्वामित्व विलेख प्रमाण *"
    },
    "wizard.doc_caste_cert": {
      "en": "Caste Certificate *",
      "hi": "जाति प्रमाण पत्र *"
    },
    "wizard.ps_name": {
      "en": "Police Station (PS)",
      "hi": "थाना (पुलिस स्टेशन)"
    },
    "wizard.village_ward": {
      "en": "Village / Ward",
      "hi": "ग्राम / वार्ड"
    },
    "wizard.step1_nav": {
      "en": "Personal & KYC",
      "hi": "विज़ार्ड"
    },
    "wizard.step2_nav": {
      "en": "Land Schedule",
      "hi": "विज़ार्ड"
    },
    "wizard.bank_details_title": {
      "en": "Financial & Bank",
      "hi": "विज़ार्ड बैंक विवरण शीर्षक"
    },
    "wizard.step3_nav": {
      "en": "Declarations & Bank",
      "hi": "विज़ार्ड"
    },
    "wizard.documents_title": {
      "en": "Document Uploads",
      "hi": "विज़ार्ड दस्तावेज़ शीर्षक"
    },
    "wizard.step4_nav": {
      "en": "Documents & Submit",
      "hi": "विज़ार्ड"
    },
    "wizard.personal_info": {
      "en": "Land Loser Personal & Demographic Details",
      "hi": "विज़ार्ड सूचना"
    },
    "wizard.desc_new": {
      "en": "Description New",
      "hi": "विज़ार्ड"
    },
    "wizard.claimant_name": {
      "en": "1. Name of Land Loser (Full Name)",
      "hi": "विज़ार्ड दावेदार"
    },
    "wizard.claimant_name_ph": {
      "en": "Full Name (Letters only)",
      "hi": "विज़ार्ड दावेदार"
    },
    "wizard.father_husband_name": {
      "en": "2. Name of Father / Husband",
      "hi": "विज़ार्ड पिता पति"
    },
    "wizard.father_husband_name_ph": {
      "en": "Father or Husband name (Letters only)",
      "hi": "विज़ार्ड पिता पति"
    },
    "wizard.gender": {
      "en": "3. Gender",
      "hi": "विज़ार्ड लिंग"
    },
    "wizard.gender_male": {
      "en": "Male",
      "hi": "विज़ार्ड लिंग पुरुष"
    },
    "wizard.gender_female": {
      "en": "Female",
      "hi": "विज़ार्ड लिंग महिला"
    },
    "wizard.gender_other": {
      "en": "Transgender",
      "hi": "विज़ार्ड लिंग अन्य"
    },
    "wizard.dob": {
      "en": "4. Date of Birth",
      "hi": "विज़ार्ड"
    },
    "wizard.auth_epic": {
      "en": "5. Voter Card (EPIC)",
      "hi": "विज़ार्ड"
    },
    "wizard.occupation": {
      "en": "6. Occupation",
      "hi": "विज़ार्ड व्यवसाय"
    },
    "wizard.occupation_ph": {
      "en": "e.g. Agriculture / Cultivator",
      "hi": "विज़ार्ड व्यवसाय"
    },
    "wizard.nationality": {
      "en": "7. Nationality",
      "hi": "विज़ार्ड"
    },
    "wizard.religion": {
      "en": "8. Religion",
      "hi": "विज़ार्ड"
    },
    "wizard.caste_category": {
      "en": "9. Caste Category *",
      "hi": "विज़ार्ड श्रेणी"
    },
    "wizard.pincode": {
      "en": "10. PIN Code",
      "hi": "विज़ार्ड पिन कोड"
    },
    "wizard.state": {
      "en": "State (Master)",
      "hi": "विज़ार्ड राज्य"
    },
    "wizard.district": {
      "en": "District (Master)",
      "hi": "विज़ार्ड ज़िला"
    },
    "wizard.block": {
      "en": "Block (Master)",
      "hi": "विज़ार्ड"
    },
    "wizard.village": {
      "en": "Village (Master)",
      "hi": "विज़ार्ड गाँव"
    },
    "wizard.present_address": {
      "en": "Present Address *",
      "hi": "विज़ार्ड पता"
    },
    "wizard.permanent_address": {
      "en": "Permanent Address *",
      "hi": "विज़ार्ड पता"
    },
    "wizard.same_as_present": {
      "en": "Same as Present",
      "hi": "विज़ार्ड"
    },
    "wizard.btn_next": {
      "en": "Next: Select Plot Schedule(s) →",
      "hi": "विज़ार्ड अगला"
    },
    "wizard.plot_schedule_title": {
      "en": "Step 2: Multi-Plot Schedule Selection",
      "hi": "विज़ार्ड प्लॉट शीर्षक"
    },
    "wizard.master_location_filter": {
      "en": "Search & Select Approved Plots (Master Location Filter)",
      "hi": "विज़ार्ड फ़िल्टर"
    },
    "wizard.clear_filters": {
      "en": "Clear Filters",
      "hi": "विज़ार्ड"
    },
    "wizard.filter_state": {
      "en": "1. State (Master)",
      "hi": "विज़ार्ड फ़िल्टर राज्य"
    },
    "wizard.filter_district": {
      "en": "2. District (Master)",
      "hi": "विज़ार्ड फ़िल्टर ज़िला"
    },
    "wizard.filter_block": {
      "en": "3. Block (Master)",
      "hi": "विज़ार्ड फ़िल्टर"
    },
    "wizard.filter_mouza": {
      "en": "4. Mouza (Master)",
      "hi": "विज़ार्ड फ़िल्टर मौजा"
    },
    "wizard.search_add_plot": {
      "en": "5. Search & Add Plot",
      "hi": "विज़ार्ड खोजें प्लॉट"
    },
    "wizard.selected_plots": {
      "en": "Selected Plots",
      "hi": "विज़ार्ड प्लॉट"
    },
    "wizard.no_plot_selected": {
      "en": "Number Plot Selected",
      "hi": "विज़ार्ड प्लॉट"
    },
    "wizard.selected_schedule_table": {
      "en": "Selected Plot Schedule Table",
      "hi": "विज़ार्ड तालिका"
    },
    "wizard.total_plots": {
      "en": "Selected Plot Schedule Table",
      "hi": "विज़ार्ड कुल प्लॉट"
    },
    "wizard.total_share": {
      "en": "Total Share",
      "hi": "विज़ार्ड कुल अंश"
    },
    "wizard.plot_and_mouza": {
      "en": "Plot No & Mouza (Selected)",
      "hi": "विज़ार्ड प्लॉट मौजा"
    },
    "wizard.khatian_number": {
      "en": "Khatian Number",
      "hi": "विज़ार्ड"
    },
    "wizard.own_share_col": {
      "en": "Own Share (Acres)",
      "hi": "विज़ार्ड अंश"
    },
    "wizard.total_ror_col": {
      "en": "Total ROR Area",
      "hi": "विज़ार्ड कुल"
    },
    "wizard.opted_monetary_col": {
      "en": "Opted Monetary Compensation in Lieu of Employment",
      "hi": "विज़ार्ड"
    },
    "wizard.remove_col": {
      "en": "Remove",
      "hi": "विज़ार्ड"
    },
    "wizard.separate_khatian": {
      "en": "Separate Khatian",
      "hi": "विज़ार्ड"
    },
    "wizard.apply_to_all": {
      "en": "Apply to All",
      "hi": "विज़ार्ड"
    },
    "wizard.opted_monetary_note": {
      "en": "Opted Monetary Note",
      "hi": "विज़ार्ड"
    },
    "wizard.bank_name": {
      "en": "Bank Name",
      "hi": "विज़ार्ड बैंक"
    },
    "wizard.bank_name_ph": {
      "en": "e.g. State Bank of India",
      "hi": "विज़ार्ड बैंक"
    },
    "wizard.bank_branch": {
      "en": "Bank Branch Name",
      "hi": "विज़ार्ड बैंक शाखा"
    },
    "wizard.bank_branch_ph": {
      "en": "e.g. ECL Area Branch",
      "hi": "विज़ार्ड बैंक शाखा"
    },
    "wizard.bank_account_no": {
      "en": "Account Number",
      "hi": "विज़ार्ड बैंक खाता"
    },
    "wizard.bank_account_no_ph": {
      "en": "Enter Bank Account number",
      "hi": "विज़ार्ड बैंक खाता"
    },
    "wizard.bank_ifsc": {
      "en": "IFSC Code (11 characters)",
      "hi": "विज़ार्ड बैंक आईएफएससी"
    },
    "wizard.bank_ifsc_ph": {
      "en": "e.g. SBIN0001234",
      "hi": "विज़ार्ड बैंक आईएफएससी"
    },
    "wizard.statutory_declarations": {
      "en": "Step 4: Statutory Declarations (Questions 9, 11 - 15)",
      "hi": "चरण 4: वैधानिक घोषणाएं (प्रश्न 9, 11 - 15)"
    },
    "wizard.q9_label": {
      "en": "9. If any compensation has been received earlier for these plots of lands from ECL or any other Authority by him/her or his/her family? If so, give details:",
      "hi": "9. क्या इन भूखंडों के लिए उनके या उनके परिवार द्वारा पहले ईसीएल या किसी अन्य प्राधिकरण से कोई मुआवजा प्राप्त हुआ है? यदि हां, तो विवरण दें:"
    },
    "wizard.yes": {
      "en": "YES",
      "hi": "हाँ"
    },
    "wizard.no": {
      "en": "NO",
      "hi": "नहीं"
    },
    "wizard.q11_label": {
      "en": "11. If any part of these plots was included in another employment in ECL? If so, give details:",
      "hi": "11. क्या इन भूखंडों का कोई हिस्सा ईसीएल में किसी अन्य रोजगार में शामिल था? यदि हां, तो विवरण दें:"
    },
    "wizard.q12_label": {
      "en": "12. Whether these plots/lands are presently free from any disputes or court case with the co-shares, bargadar or adjacent landowners? If not so, give details:",
      "hi": "12. क्या ये भूखंड/भूमि वर्तमान में सह-साझेदारों, बटाईदारों या आस-पास के भूस्वामियों के साथ किसी भी विवाद या अदालती मामले से मुक्त हैं? यदि नहीं, तो विवरण दें:"
    },
    "wizard.case_dispute_details": {
      "en": "Case / Dispute Details",
      "hi": "विज़ार्ड विवरण"
    },
    "wizard.dispute_details_ph": {
      "en": "Dispute Details Placeholder",
      "hi": "विज़ार्ड विवरण"
    },
    "wizard.supporting_clearance_doc": {
      "en": "Supporting Clearance / Legal Document",
      "hi": "विज़ार्ड"
    },
    "wizard.supporting_clearance_desc": {
      "en": "Supporting Clearance Description",
      "hi": "विज़ार्ड"
    },
    "wizard.doc_type_select": {
      "en": "Document Type",
      "hi": "विज़ार्ड"
    },
    "wizard.remove_plot": {
      "en": "Remove",
      "hi": "विज़ार्ड प्लॉट"
    },
    "wizard.q13_label": {
      "en": "13. Whether these plots/lands are presently free from any encumbrances? If not, give details:",
      "hi": "13. क्या ये भूखंड/भूमि वर्तमान में किसी भी भार (encumbrance) से मुक्त हैं? यदि नहीं, तो विवरण दें:"
    },
    "wizard.encumbrance_details_ph": {
      "en": "Describe encumbrance details...",
      "hi": "विज़ार्ड विवरण"
    },
    "wizard.q14_label": {
      "en": "14. Whether he/she is able to handover peaceful and encumbrance-free possession of above lands to the ECL? If not, give reasons:",
      "hi": "14. क्या वह उपरोक्त भूमि का शांतिपूर्ण और भार-मुक्त कब्जा ईसीएल को सौंपने में सक्षम हैं? यदि नहीं, तो कारण बताएं:"
    },
    "wizard.q15_label": { en: "15. Statutory Election: One-Time Monetary Compensation in Lieu of Employment (Irrevocable Choice Rule)", hi: "15. वैधानिक चयन: रोज़गार के बदले एकमुश्त मौद्रिक मुआवज़ा (अपरिवर्तनीय विकल्प नियम)" },
    "wizard.upload_category_select": {
      "en": "Select Document Category to Upload",
      "hi": "विज़ार्ड अपलोड श्रेणी"
    },
    "wizard.upload_category_desc": {
      "en": "Choose document type to activate file browse box.",
      "hi": "विज़ार्ड अपलोड श्रेणी"
    },
    "wizard.uploaded_checklist_table": {
      "en": "Uploaded Documents Checklist Table",
      "hi": "विज़ार्ड अपलोड किया गया चेकलिस्ट तालिका"
    },
    "wizard.total_files_uploaded": {
      "en": "Total Files Uploaded",
      "hi": "विज़ार्ड कुल अपलोड किया गया"
    },
    "wizard.review_title": {
      "en": "Final Review Before Submission",
      "hi": "विज़ार्ड समीक्षा शीर्षक"
    },
    "wizard.review_desc": {
      "en": "Review Description",
      "hi": "विज़ार्ड समीक्षा"
    },
    "wizard.total_claim_area": {
      "en": "Total Claimed Land Share",
      "hi": "विज़ार्ड कुल दावा क्षेत्रफल"
    },
    "wizard.cert_title": {
      "en": "Statutory Certification",
      "hi": "वैधानिक प्रमाणीकरण"
    },
    "wizard.cert_text": {
      "en": "I certify to the best of my knowledge and belief that the particulars mentioned above by me are genuine & authentic. Moreover, if any of the particulars is found incorrect or suppressed at any time, my nominee, if appointed, may be dismissed as per your company's norms and regulation.",
      "hi": "मैं अपनी पूरी जानकारी और विश्वास के अनुसार प्रमाणित करता/करती हूँ कि मेरे द्वारा ऊपर दिए गए विवरण सही एवं प्रामाणिक हैं। इसके अतिरिक्त, यदि किसी भी समय कोई विवरण गलत या छुपाया हुआ पाया जाता है, तो मेरे नामित व्यक्ति, यदि नियुक्त किया गया है, को आपकी कंपनी के नियमों और विनियमों के अनुसार सेवा से बर्खास्त किया जा सकता है।"
    },
    "wizard.submitting": {
      "en": "Submitting Form-I Claim — please do not refresh…",
      "hi": "विज़ार्ड"
    },
    "share_register.title": { en: "Proposal Share Register (Citizen Claims Title Register)", hi: "प्रस्ताव अंश रजिस्टर (नागरिक दावा स्वत्व रजिस्टर)" },
    "registry.tab_form_i": {
      "en": "Form 1 Claims",
      "hi": "Form 1 Claims"
    },
    "registry.tab_form_ii": {
      "en": "Form 2 Inquiry Registry",
      "hi": "Form 2 Inquiry Registry"
    },
    "registry.tab_form_iii": {
      "en": "Form 3 Allotment",
      "hi": "Form 3 Allotment"
    },
    "registry.title": {
      "en": "Form-I Claims Registry",
      "hi": "शीर्षक"
    },
    "registry.description": {
      "en": "Registry Description",
      "hi": "विवरण"
    },
    "registry.select_all": {
      "en": "Select All",
      "hi": "Select All"
    },
    "registry.search_label": {
      "en": "Search Claim Code / Land Loser",
      "hi": "खोजें"
    },
    "registry.search_placeholder": {
      "en": "Search Claim Code, Name, EPIC...",
      "hi": "खोजें"
    },
    "registry.filter_project": {
      "en": "Filter by Project",
      "hi": "फ़िल्टर"
    },
    "registry.all_projects": {
      "en": "All Active Projects",
      "hi": "All Active Projects"
    },
    "registry.filter_status": {
      "en": "Filter by Status",
      "hi": "फ़िल्टर स्थिति"
    },
    "registry.all_statuses": {
      "en": "All Statuses",
      "hi": "All Statuses"
    },
    "registry.reset": {
      "en": "Reset",
      "hi": "रीसेट करें"
    },
    "registry.new_claim": {
      "en": "New Form-I Claim",
      "hi": "दावा"
    },
    "registry.claims_selected": {
      "en": "Claim(s) Selected",
      "hi": "दावे"
    },
    "registry.download_pdfs": {
      "en": "Download Form 1 PDFs",
      "hi": "डाउनलोड"
    },
    "registry.generate_form2": {
      "en": "Generate Form 2",
      "hi": "Generate Form 2"
    },
    "registry.deselect": {
      "en": "Deselect",
      "hi": "Deselect"
    },
    "registry.col_code": {
      "en": "Code",
      "hi": "Code"
    },
    "registry.col_land_loser": {
      "en": "Land Loser",
      "hi": "भूमि"
    },
    "registry.col_plots": {
      "en": "Plots",
      "hi": "प्लॉट"
    },
    "registry.col_share": {
      "en": "Share (ac)",
      "hi": "अंश"
    },
    "registry.col_status": {
      "en": "Status",
      "hi": "स्थिति"
    },
    "registry.col_actions": {
      "en": "Action",
      "hi": "Action"
    },
    "registry.status_payment_approved": { en: "PAYMENT APPROVED", hi: "भुगतान स्वीकृत" },
    "registry.status_released": { en: "PAYMENT RELEASED", hi: "भुगतान जारी" },
    "registry.status_settled": { en: "PAYMENT SETTLED", hi: "भुगतान निपटाया गया" },
    "registry.tab_public_notices": { en: "Public Notices (21-Day)", hi: "सार्वजनिक सूचनाएं (21-दिवसीय)" },
    "share_register.description": { en: "Connects Land Acquisition plot schedules to Citizen Form-I claims, Compensation Payroll, and Nominee Pooling.", hi: "भूमि अधिग्रहण भूखंड अनुसूचियों को नागरिक प्रपत्र-I दावों, मुआवज़ा पेरोल और नामिती पूलिंग से जोड़ता है।" },
    "success_dialog.ack_download_failed": { en: "Failed to download acknowledgment receipt. Please try again.", hi: "पावती रसीद डाउनलोड करने में विफल। कृपया पुनः प्रयास करें।" },
    "success_dialog.ack_missing_id": { en: "Unable to download acknowledgment: claim reference is missing.", hi: "पावती डाउनलोड करने में असमर्थ: दावा संदर्भ उपलब्ध नहीं है।" },
    "success_dialog.badge": { en: "CBA Act 1957 Statutory Claim", hi: "CBA Act 1957 वैधानिक दावा" },
    "success_dialog.btn_citizen_dashboard": { en: "Return to Citizen Dashboard (Upload Later)", hi: "नागरिक डैशबोर्ड पर लौटें (बाद में अपलोड करें)" },
    "success_dialog.btn_dashboard": { en: "Go to Dashboard (Upload Later)", hi: "डैशबोर्ड पर जाएं (बाद में अपलोड करें)" },
    "success_dialog.btn_download_ack": { en: "Download Acknowledgment Receipt (PDF)", hi: "पावती रसीद डाउनलोड करें (PDF)" },
    "success_dialog.btn_proceed": { en: "Open Form-I Upload Workspace", hi: "प्रपत्र-I अपलोड कार्यक्षेत्र खोलें" },
    "success_dialog.claim_ref": { en: "Official Claim Reference", hi: "आधिकारिक दावा संदर्भ" },
    "success_dialog.claimant": { en: "Land Loser (Applicant)", hi: "भूमि स्वामी (आवेदक)" },
    "success_dialog.code_copied": { en: "Claim Code copied to clipboard!", hi: "दावा संख्या कॉपी हो गई!" },
    "success_dialog.copy_tooltip": { en: "Copy Claim Code", hi: "दावा संख्या कॉपी करें" },
    "success_dialog.desc": { en: "Your Form-I application has been officially recorded in the COALRR statutory claims register.", hi: "आपका प्रपत्र-I आवेदन COALRR वैधानिक दावा पंजी में आधिकारिक रूप से दर्ज हो गया है।" },
    "success_dialog.next_steps_desc": { en: "Proceed to the Form-I Upload Workspace to generate and download your pre-filled Form-I document, affix physical signature, and upload the signed scan.", hi: "अपना पूर्व-भरा प्रपत्र-I दस्तावेज़ प्राप्त और डाउनलोड करने, भौतिक हस्ताक्षर करने तथा हस्ताक्षरित स्कैन अपलोड करने के लिए प्रपत्र-I अपलोड कार्यक्षेत्र पर जाएं।" },
    "success_dialog.next_steps_title": { en: "Next Step: Statutory Document & Signed Copy Upload", hi: "अगला चरण: वैधानिक दस्तावेज़ एवं हस्ताक्षरित प्रति अपलोड" },
    "success_dialog.share_area": { en: "Claimed Share Area", hi: "दावा किया गया हिस्सा क्षेत्रफल" },
    "success_dialog.title": { en: "Form-I Submitted Successfully!", hi: "प्रपत्र-I सफलतापूर्वक जमा हो गया!" },
    "wizard.documents_and_declarations": { en: "Step 4: Statutory Documents & Declarations", hi: "चरण 4: वैधानिक दस्तावेज़ एवं घोषणाएं" },
    "wizard.documents_and_declarations_desc": { en: "Upload mandatory documents, answer statutory declarations regarding prior benefits/disputes, and declare per-plot monetary compensation preferences.", hi: "अनिवार्य दस्तावेज़ अपलोड करें, पूर्व लाभ/विवाद से संबंधित वैधानिक घोषणाओं का उत्तर दें और प्रत्येक भूखंड के लिए मुआवज़ा भुगतान विकल्प घोषित करें।" },
    "wizard.field15_subtext": { en: "Under CIL R&R Policy & ECL Annuity Scheme, choosing monetary compensation for a plot share irrevocably extinguishes statutory employment entitlement for that plot share.", hi: "CIL आर एंड आर नीति और ECL वार्षिकी योजना के अंतर्गत, किसी भूखंड हिस्से के लिए मुआवज़ा भुगतान चुनने से उस हिस्से पर वैधानिक रोज़गार पात्रता स्थायी रूप से समाप्त हो जाती है।" },
    "wizard.field15_title": { en: "15. Statutory Election: One-Time Monetary Compensation in Lieu of Employment", hi: "15. वैधानिक विकल्प: रोज़गार के बदले एकमुश्त नकद मुआवज़ा" },
    "wizard.monetary_opt_reason_label": { en: "If employment is preferred for any plot, state nomination reason / particulars (Optional):", hi: "यदि किसी भूखंड के लिए रोज़गार वांछित है, तो नामांकन कारण / विवरण लिखें (वैकल्पिक):" },
    "wizard.primary_mobile": { en: "7. Primary Mobile", hi: "7. प्राथमिक मोबाइल नंबर" },
    "wizard.type_plot_hint": { en: "Enter plot number above (e.g. 201 or 105/2) to search approved plots.", hi: "स्वीकृत भूखंड खोजने के लिए ऊपर भूखंड संख्या (जैसे 201 या 105/2) दर्ज करें।" },
  },
  "Dashboard": {
    "view.live_updates": {
      "en": "Live Updates",
      "hi": "देखें"
    },
    "view.connecting": {
      "en": "Connecting...",
      "hi": "देखें"
    },
    "view.pending": {
      "en": "Pending",
      "hi": "देखें लंबित"
    },
    "view.sla_standard": {
      "en": "Standard SLA",
      "hi": "देखें एसएलए"
    },
    "view.sla_overdue_days": {
      "en": "SLA Overdue Days",
      "hi": "देखें एसएलए अतिदेय दिन"
    },
    "view.sla_overdue": {
      "en": "SLA Overdue",
      "hi": "देखें एसएलए अतिदेय"
    },
    "view.sla_due_hours": {
      "en": "SLA Due Hours",
      "hi": "देखें एसएलए देय घंटे"
    },
    "view.sla_due_days": {
      "en": "SLA Due Days",
      "hi": "देखें एसएलए देय दिन"
    },
    "view.sla_on_track": {
      "en": "SLA On Track",
      "hi": "देखें एसएलए"
    },
    "view.action_center_title": {
      "en": "Live Action Center",
      "hi": "देखें शीर्षक"
    },
    "view.view_all_inbox": {
      "en": "View Inbox",
      "hi": "देखें इनबॉक्स"
    },
    "view.no_pending_tasks": {
      "en": "All Caught Up",
      "hi": "देखें लंबित कार्य"
    },
    "view.no_pending_tasks_desc": {
      "en": "No pending statutory workflow tasks assigned to you.",
      "hi": "देखें लंबित कार्य"
    },
    "view.unnamed_task": {
      "en": "Workflow Task",
      "hi": "देखें कार्य"
    },
    "view.action_open": {
      "en": "Open Task",
      "hi": "देखें खोलें"
    },
    "view.active_payrolls": { "en": "Active Payrolls", "hi": "सक्रिय पेरोल" },
    "view.active_payrolls_desc": { "en": "Active compensation payrolls", "hi": "सक्रिय मुआवज़ा पेरोल" },
    "view.alert_grievances": { "en": "Grievance Alerts", "hi": "शिकायत अलर्ट" },
    "view.alert_pending_reviews": { "en": "Pending Reviews Alert", "hi": "लंबित समीक्षा अलर्ट" },
    "view.alert_sla": { "en": "SLA Alerts", "hi": "एसएलए अलर्ट" },
    "view.alerts_desc": { "en": "System-wide alerts", "hi": "सिस्टम-वाइड अलर्ट" },
    "view.alerts_title": { "en": "Alerts", "hi": "अलर्ट" },
    "view.budget_desc": { "en": "Budget overview", "hi": "बजट अवलोकन" },
    "view.budget_title": { "en": "Budget", "hi": "बजट" },
    "view.col_code": { "en": "Code", "hi": "कोड" },
    "view.col_created": { "en": "Created", "hi": "बनाया गया" },
    "view.col_landowners": { "en": "Landowners", "hi": "भूमिस्वामी" },
    "view.col_project": { "en": "Project", "hi": "परियोजना" },
    "view.col_state": { "en": "State", "hi": "राज्य" },
    "view.col_total_award": { "en": "Total Award", "hi": "कुल पुरस्कार" },
    "view.days_left": { "en": "Days Left", "hi": "बचे दिन" },
    "view.grievances_desc": { "en": "Grievances", "hi": "शिकायतें" },
    "view.grievances_none": { "en": "No grievances", "hi": "कोई शिकायत नहीं" },
    "view.grievances_title": { "en": "Grievances", "hi": "शिकायतें" },
    "view.kpi_employment": { "en": "Employment", "hi": "रोजगार" },
    "view.kpi_form1": { "en": "Form-I Claims", "hi": "फॉर्म-I दावे" },
    "view.kpi_ledger": { "en": "Ledger", "hi": "बहीखाता" },
    "view.kpi_ledger_sub": { "en": "Total Disbursed", "hi": "कुल वितरित" },
    "view.kpi_payrolls": { "en": "Payrolls", "hi": "पेरोल" },
    "view.kpi_plots": { "en": "Plots", "hi": "भूखंड" },
    "view.kpi_projects": { "en": "Projects", "hi": "परियोजनाएं" },
    "view.kpi_projects_sub": { "en": "Active Projects", "hi": "सक्रिय परियोजनाएं" },
    "view.land_type_desc": { "en": "Land type breakdown", "hi": "भूमि प्रकार का विवरण" },
    "view.land_type_title": { "en": "Land Type", "hi": "भूमि प्रकार" },
    "view.loading_tasks": { "en": "Loading tasks…", "hi": "कार्य लोड हो रहे हैं…" },
    "view.of_total": { "en": "of total", "hi": "कुल में से" },
    "view.open_builder": { "en": "Open Builder", "hi": "बिल्डर खोलें" },
    "view.overview_desc": { "en": "Cross-module KPIs, SLA countdowns, and pending approvals", "hi": "क्रॉस-मॉड्यूल केपीआई, एसएलए डाउनटाइम और लंबित अनुमोदन" },
    "view.overview_title": { "en": "Overview", "hi": "अवलोकन" },
    "view.plots": { "en": "Plots", "hi": "भूखंड" },
    "view.recent_ledger": { "en": "Recent Ledger", "hi": "हाल का लेज़र" },
    "view.recent_ledger_desc": { "en": "Recent payment ledger entries", "hi": "हाल के भुगतान लेज़र प्रविष्टियां" },
    "view.remaining": { "en": "Remaining", "hi": "शेष" },
    "view.unit_acres": { "en": "Unit Acres", "hi": "यूनिट एकड़" },
    "metadata.title": { en: "Dashboard | COALRR", hi: "डैशबोर्ड | COALRR" },
  },
  "employment": {
    "appointment_confirmed": {
      "en": "Nominee Appointed Successfully!",
      "hi": "Nominee Appointed Successfully!"
    },
    "appointment_failed": {
      "en": "Appointment Rejected",
      "hi": "Appointment Rejected"
    },
    "inbox_title": {
      "en": "Applications Inbox",
      "hi": "इनबॉक्स शीर्षक"
    },
    "search_placeholder": {
      "en": "Search nominee, code...",
      "hi": "खोजें"
    },
    "no_applications_match": {
      "en": "No applications found matching filter",
      "hi": "No applications found matching filter"
    },
    "select_app": {
      "en": "Application Dossier",
      "hi": "Application Dossier"
    },
    "select_prompt": {
      "en": "Select Prompt",
      "hi": "Select Prompt"
    },
    "stage_progress": {
      "en": "Statutory 9-Stage Pipeline",
      "hi": "Statutory 9-Stage Pipeline"
    },
    "dossier_gender": {
      "en": "Gender",
      "hi": "लिंग"
    },
    "dossier_category": {
      "en": "Category",
      "hi": "श्रेणी"
    },
    "dossier_pooled": {
      "en": "Pooled Acreage",
      "hi": "Pooled Acreage"
    },
    "dossier_shares": {
      "en": "Family Shares",
      "hi": "Family Shares"
    },
    "form_ix_title": {
      "en": "Form-IX: Project Land Deducted for Employment",
      "hi": "शीर्षक"
    },
    "form_x_title": {
      "en": "Form-X: Project Employment Quota Consumption",
      "hi": "शीर्षक"
    },
    "eight_gates_title": {
      "en": "Live 8-Gate Statutory Verification",
      "hi": "शीर्षक"
    },
    "eight_gates_desc": {
      "en": "Eight Gates Description",
      "hi": "Eight Gates Description"
    },
    "gates_pre_appointment_desc": {
      "en": "Every gate must PASS before the atomic appointment procedure unlocks.",
      "hi": "नियुक्ति प्रक्रिया अनलॉक होने से पहले प्रत्येक शर्त का उत्तीर्ण होना अनिवार्य है।"
    },
    "gates_post_appointment_desc": {
      "en": "Historical statutory verification record — nominee has already been appointed and permanent job serial allocated.",
      "hi": "ऐतिहासिक वैधानिक सत्यापन अभिलेख — नामिती की नियुक्ति पहले ही हो चुकी है और स्थायी नौकरी क्रमांक आवंटित किया जा चुका है।"
    },
    "gates_appointment_completed_title": {
      "en": "Appointment Completed — Terminal Record.",
      "hi": "नियुक्ति पूर्ण — अंतिम अभिलेख।"
    },
    "gates_appointment_completed_desc": {
      "en": "All statutory gates were cleared prior to appointment. Pool acreage and job quota are permanently consumed.",
      "hi": "नियुक्ति से पूर्व सभी वैधानिक शर्तें पूर्ण कर ली गई थीं। पूल क्षेत्रफल और रोज़गार कोटा स्थायी रूप से उपयोग हो चुका है।"
    },
    "appointment_panel": {
      "en": "Appointment Action Panel",
      "hi": "Appointment Action Panel"
    },
    "no_app_selected": {
      "en": "Select an application to view appointment controls.",
      "hi": "Select an application to view appointment controls."
    },
    "permanent_serial_title": {
      "en": "Permanent Job Serial Code",
      "hi": "शीर्षक"
    },
    "permanent_serial_desc": {
      "en": "Statutory unique employee identifier upon appointment",
      "hi": "Statutory unique employee identifier upon appointment"
    },
    "serial_allocated": {
      "en": "Allocated Job Serial Code",
      "hi": "Allocated Job Serial Code"
    },
    "serial_permanent_notice": {
      "en": "Immutable record in disbursement.entitlement_ledger",
      "hi": "Immutable record in disbursement.entitlement_ledger"
    },
    "serial_pending": {
      "en": "Serial Code Pending Allocation",
      "hi": "लंबित"
    },
    "quota_position": {
      "en": "Quota Position",
      "hi": "कोटा"
    },
    "appointment_execution": {
      "en": "Appointment Execution",
      "hi": "Appointment Execution"
    },
    "appoint_nominee_button": {
      "en": "Appoint Nominee & Allocate Serial",
      "hi": "नामिती"
    },
    "confirm_appointment_title": {
      "en": "Confirm Statutory Appointment",
      "hi": "पुष्टि करें शीर्षक"
    },
    "post_title_label": {
      "en": "Designation / Post Title",
      "hi": "शीर्षक"
    },
    "unit_cd_label": {
      "en": "Colliery Unit Code",
      "hi": "इकाई"
    },
    "joining_date_label": {
      "en": "Joining Date (YYYY-MM-DD)",
      "hi": "तिथि"
    },
    "statutory_letters": {
      "en": "Statutory Documents & Reports",
      "hi": "वैधानिक"
    },
    "download_appointment_letter": {
      "en": "Download Appointment Letter (PDF)",
      "hi": "डाउनलोड"
    },
    "form_ix_exported": {
      "en": "Form-IX land deduction statement ready",
      "hi": "Form-IX land deduction statement ready"
    },
    "export_form_ix": {
      "en": "Export Form-IX Land Deduction Statement",
      "hi": "निर्यात"
    },
    "form_x_exported": {
      "en": "Form-X quota consumption register ready",
      "hi": "Form-X quota consumption register ready"
    },
    "export_form_x": {
      "en": "Export Form-X Quota Register with Serials",
      "hi": "निर्यात"
    },
    "back_to_directory": { en: "Back to Nominee Pool Directory", hi: "नामिती पूल निर्देशिका पर वापस जाएं" },
    "go_to_directory": { en: "Go to Nominee Pool Directory", hi: "नामिती पूल निर्देशिका पर जाएं" },
    "no_app_selected_desc": { en: "Select a candidate with a submitted application directly from the Nominee Pool Directory to inspect their verification dossier, 8-gate compliance, and statutory appointment.", hi: "सत्यापन फ़ाइल, 8-चरणीय अनुपालन और वैधानिक नियुक्ति की जांच करने के लिए नामिती पूल निर्देशिका से सीधे जमा किए गए आवेदन वाले उम्मीदवार का चयन करें।" },
    "no_application_selected": { en: "No Employment Application Selected", hi: "कोई रोज़गार आवेदन चयनित नहीं है" },
    "subtitle": { en: "Comprehensive Colliery Desk: Dossier, Statutory Clearances, Live 8-Gate Vetting, and Unified Tier Workflow", hi: "समेकित कोलियरी डेस्क: दस्तावेज़ फ़ाइल, वैधानिक स्वीकृतियां, 8-चरणीय जांच एवं एकीकृत स्तरीय कार्यप्रवाह" },
    "success_dialog.action_guide_desc": { en: "Under ECL employment intake norms, download your pre-filled statutory forms, execute physical wet-ink signatures along with two permanent ECL employee witnesses, and upload scanned copies.", hi: "ECL रोज़गार नियमानुसार, अपने पूर्व-भरे वैधानिक प्रपत्र डाउनलोड करें, दो स्थायी ECL कर्मचारी गवाहों के साथ वास्तविक स्याही से हस्ताक्षर करें और स्कैन की गई प्रतियां अपलोड करें।" },
    "success_dialog.action_guide_title": { en: "4-Step Statutory Execution Guide (Mandatory Action Required)", hi: "4-चरणीय वैधानिक निष्पादन मार्गदर्शिका (अनिवार्य कार्रवाई आवश्यक)" },
    "success_dialog.app_ref": { en: "Official Application Reference", hi: "आधिकारिक आवेदन संदर्भ" },
    "success_dialog.btn_dashboard": { en: "Go to Dashboard (Upload Later)", hi: "डैशबोर्ड पर जाएं (बाद में अपलोड करें)" },
    "success_dialog.btn_download_ack": { en: "Download Acknowledgment Slip (PDF)", hi: "पावती पर्ची डाउनलोड करें (PDF)" },
    "success_dialog.btn_download_form_v": { en: "Download Pre-filled Form-V (PDF)", hi: "पूर्व-भरा प्रपत्र-V डाउनलोड करें (PDF)" },
    "success_dialog.btn_download_form_vi": { en: "Download Pre-filled Form-VI (PDF)", hi: "पूर्व-भरा प्रपत्र-VI डाउनलोड करें (PDF)" },
    "success_dialog.btn_proceed_upload": { en: "Proceed to Statutory Document Center", hi: "वैधानिक दस्तावेज़ केंद्र पर जाएं" },
    "success_dialog.candidate_name": { en: "Nominee Candidate", hi: "नामित उम्मीदवार" },
    "success_dialog.code_copied": { en: "Application Reference Code copied to clipboard!", hi: "आवेदन संदर्भ संख्या कॉपी हो गई!" },
    "success_dialog.colliery_project": { en: "Colliery Project", hi: "कोलियरी परियोजना" },
    "success_dialog.copy_tooltip": { en: "Copy Application Code", hi: "आवेदन संख्या कॉपी करें" },
    "success_dialog.default_project": { en: "ECL Project Area", hi: "ECL परियोजना क्षेत्र" },
    "success_dialog.desc": { en: "Your application has been officially recorded in the ECL Land Loser Employment register.", hi: "आपका आवेदन ECL भूमि-विस्थापित रोज़गार पंजी में आधिकारिक रूप से दर्ज हो गया है।" },
    "success_dialog.missing_target": { en: "Cannot download: Missing pool or application reference", hi: "डाउनलोड नहीं हो सका: पूल या आवेदन संदर्भ उपलब्ध नहीं है" },
    "success_dialog.pooled_acreage": { en: "Pooled Acreage", hi: "संकलित क्षेत्रफल" },
    "success_dialog.statutory_badge": { en: "Coal India R&R Policy 2012 §164.04 (Form-V & Form-VI Intake)", hi: "कोल इंडिया आर एंड आर नीति 2012 §164.04 (प्रपत्र-V एवं प्रपत्र-VI)" },
    "success_dialog.step1_desc": { en: "Pre-filled Form-V & Form-VI (Official PDF)", hi: "पूर्व-भरे प्रपत्र-V एवं प्रपत्र-VI (आधिकारिक PDF)" },
    "success_dialog.step1_title": { en: "1. Download", hi: "1. डाउनलोड करें" },
    "success_dialog.step2_desc": { en: "Print on legal bond paper", hi: "लीगल बॉन्ड पेपर पर प्रिंट करें" },
    "success_dialog.step2_title": { en: "2. Print", hi: "2. प्रिंट करें" },
    "success_dialog.step3_desc": { en: "Candidate sign + 2 ECL witnesses (with employee ID & stamp)", hi: "उम्मीदवार के हस्ताक्षर + 2 ECL गवाह (कर्मचारी पहचान व मुहर सहित)" },
    "success_dialog.step3_title": { en: "3. Wet-Ink Sign", hi: "3. स्याही से हस्ताक्षर" },
    "success_dialog.step4_desc": { en: "Upload signed scans in Document Center", hi: "दस्तावेज़ केंद्र में हस्ताक्षरित स्कैन अपलोड करें" },
    "success_dialog.step4_title": { en: "4. Upload", hi: "4. अपलोड करें" },
    "success_dialog.threshold_met": { en: "Threshold Met", hi: "सीमा पूर्ण" },
    "success_dialog.title": { en: "Form-V Employment Application Submitted!", hi: "प्रपत्र-V रोज़गार आवेदन जमा हो गया!" },
    "title": { en: "Employment Verification & Statutory Appointment Workspace", hi: "रोज़गार सत्यापन एवं वैधानिक नियुक्ति कार्यक्षेत्र" },
    "form_a.field.father_name": { en: "Father's Name of the Land Loser", hi: "भूमि विस्थापित के पिता का नाम" },
    "form_a.field.nominee_father_name": { en: "Father's / Husband's Name of the Nominee", hi: "नामिती के पिता / पति का नाम" },
    "form_a.field.nomination_reason": { en: "Reason for Nomination", hi: "नामांकन का कारण" },
    "form_a.field.nominee_pan_no": { en: "Nominee PAN Number (Optional)", hi: "नामिती का पैन नंबर (वैकल्पिक)" },
    "form_b.field.package_deal_reference": { en: "Package Deal Approval Reference No. (Optional)", hi: "पैकेज डील अनुमोदन संदर्भ संख्या (वैकल्पिक)" },
    "form_b.field.relaxation_reference": { en: "Norm / R&R Policy Relaxation Reference No. (Optional)", hi: "मानदंड / आर एंड आर नीति में छूट संदर्भ संख्या (वैकल्पिक)" },
    "form_b.field.objection_status": { en: "Objection Received & Current Status (Optional)", hi: "अब तक प्राप्त आपत्ति एवं उसकी वर्तमान स्थिति (वैकल्पिक)" },
    "form_b.field.working_area_status": { en: "Lying Over Approved Working Area", hi: "क्या उक्त भूमि अनुमोदित कार्य क्षेत्र के अंतर्गत स्थित है" },
    "form_b.field.previous_acquisition_status": { en: "Never Previously Acquired / Belongs to ECL Status", hi: "क्या भूमि पूर्व में ECL द्वारा अधिग्रहित/क्रय नहीं की गई है या ECL की नहीं है" },
    "form_b.field.erstwhile_management_status": { en: "Acquired / Purchased by Erstwhile Management Status", hi: "क्या उक्त भूमि पूर्ववर्ती प्रबंधन द्वारा अधिग्रहित/क्रय की गई थी" },
    "form_b.field.nationalization_damage_status": { en: "Affected / Damaged Before Nationalization Status", hi: "क्या उक्त भूमि राष्ट्रीयकरण से पूर्व प्रभावित/क्षतिग्रस्त हुई थी" },
    "form_b.field.state_government_land_status": { en: "State Government / Vested Land Status", hi: "क्या उक्त भूमि राज्य सरकार / निहित (वेस्टेड) भूमि है" },
    "form_b.field.mutation_status": { en: "Mutation Status in Favor of ECL", hi: "क्या उक्त भूमि का ECL के पक्ष में नामांतरण (म्यूटेशन) हो गया है" },
    "form_b.field.land_inventory_status": { en: "Bound Register & Computerized Land Inventory Status", hi: "बाउंड पृष्ठांकित रजिस्टर एवं कंप्यूटरीकृत भूमि इन्वेंटरी स्थिति" },
    "form_c.field.nominee_father_name": { en: "Father's / Husband's Name of the Nominee", hi: "नामिती के पिता / पति का नाम" },
    "form_c.field.aadhaar_no": { en: "Nominee Aadhaar Number (Optional)", hi: "नामिती का आधार नंबर (वैकल्पिक)" },
    "form_c.field.technical_qualification": { en: "Technical Qualification (Optional)", hi: "तकनीकी योग्यता (वैकल्पिक)" },
    "form_c.field.is_physically_challenged": { en: "Whether Candidate is Physically Challenged?", hi: "क्या उम्मीदवार दिव्यांग (शारीरिक रूप से अक्षम) है?" },
    "form_c.field.disability_details": { en: "Disability Details", hi: "दिव्यांगता का विवरण" },
    "form_c.field.medical_certificate_page_no": { en: "Medical Certificate Page No.", hi: "चिकित्सा प्रमाणपत्र पृष्ठ संख्या" },
    "form_c.field.belongs_to_ecl_family": { en: "Whether Candidate Belongs to ECL Family?", hi: "क्या उम्मीदवार ECL परिवार से संबंधित है?" },
    "form_c.field.ecl_employee_name": { en: "ECL Employee Name", hi: "ECL कर्मचारी का नाम" },
    "form_c.field.posting_place": { en: "Place of Posting", hi: "पदस्थापन स्थान" },
    "form_c.field.employee_designation": { en: "Employee Designation", hi: "कर्मचारी का पदनाम" },
    "form_c.field.employee_um_no": { en: "Employee U.M. No.", hi: "कर्मचारी यू.एम. संख्या (U.M. No.)" },
    "form_c.field.genealogy_verified": { en: "Has Genealogical Chart Been Verified from Source?", hi: "क्या उम्मीदवार द्वारा प्रस्तुत वंशावली चार्ट स्रोत से सत्यापित किया गया है?" },
    "form_c.field.relationship_verified": { en: "Does Relationship Comply with Company Norms?", hi: "क्या कम से कम एक नामितकर्ता और नामिती के बीच संबंध कंपनी के मानदंडों के अनुरूप है?" },
    "form_c.field.verified_nominator": { en: "Name of Verified Nominator", hi: "सत्यापित नामितकर्ता का नाम" },
  },
  "form_a": {
    "field.father_name": { en: "Father's Name of the Land Loser", hi: "भूमि विस्थापित के पिता का नाम" },
    "field.nominee_father_name": { en: "Father's / Husband's Name of the Nominee", hi: "नामिती के पिता / पति का नाम" },
    "field.nomination_reason": { en: "Reason for Nomination", hi: "नामांकन का कारण" },
    "field.nominee_pan_no": { en: "Nominee PAN Number (Optional)", hi: "नामिती का पैन नंबर (वैकल्पिक)" },
  },
  "form_b": {
    "field.package_deal_reference": { en: "Package Deal Approval Reference No. (Optional)", hi: "पैकेज डील अनुमोदन संदर्भ संख्या (वैकल्पिक)" },
    "field.relaxation_reference": { en: "Norm / R&R Policy Relaxation Reference No. (Optional)", hi: "मानदंड / आर एंड आर नीति में छूट संदर्भ संख्या (वैकल्पिक)" },
    "field.objection_status": { en: "Objection Received & Current Status (Optional)", hi: "अब तक प्राप्त आपत्ति एवं उसकी वर्तमान स्थिति (वैकल्पिक)" },
    "field.working_area_status": { en: "Lying Over Approved Working Area", hi: "क्या उक्त भूमि अनुमोदित कार्य क्षेत्र के अंतर्गत स्थित है" },
    "field.previous_acquisition_status": { en: "Never Previously Acquired / Belongs to ECL Status", hi: "क्या भूमि पूर्व में ECL द्वारा अधिग्रहित/क्रय नहीं की गई है या ECL की नहीं है" },
    "field.erstwhile_management_status": { en: "Acquired / Purchased by Erstwhile Management Status", hi: "क्या उक्त भूमि पूर्ववर्ती प्रबंधन द्वारा अधिग्रहित/क्रय की गई थी" },
    "field.nationalization_damage_status": { en: "Affected / Damaged Before Nationalization Status", hi: "क्या उक्त भूमि राष्ट्रीयकरण से पूर्व प्रभावित/क्षतिग्रस्त हुई थी" },
    "field.state_government_land_status": { en: "State Government / Vested Land Status", hi: "क्या उक्त भूमि राज्य सरकार / निहित (वेस्टेड) भूमि है" },
    "field.mutation_status": { en: "Mutation Status in Favor of ECL", hi: "क्या उक्त भूमि का ECL के पक्ष में नामांतरण (म्यूटेशन) हो गया है" },
    "field.land_inventory_status": { en: "Bound Register & Computerized Land Inventory Status", hi: "बाउंड पृष्ठांकित रजिस्टर एवं कंप्यूटरीकृत भूमि इन्वेंटरी स्थिति" },
  },
  "form_c": {
    "field.nominee_father_name": { en: "Father's / Husband's Name of the Nominee", hi: "नामिती के पिता / पति का नाम" },
    "field.aadhaar_no": { en: "Nominee Aadhaar Number (Optional)", hi: "नामिती का आधार नंबर (वैकल्पिक)" },
    "field.technical_qualification": { en: "Technical Qualification (Optional)", hi: "तकनीकी योग्यता (वैकल्पिक)" },
    "field.is_physically_challenged": { en: "Whether Candidate is Physically Challenged?", hi: "क्या उम्मीदवार दिव्यांग (शारीरिक रूप से अक्षम) है?" },
    "field.disability_details": { en: "Disability Details", hi: "दिव्यांगता का विवरण" },
    "field.medical_certificate_page_no": { en: "Medical Certificate Page No.", hi: "चिकित्सा प्रमाणपत्र पृष्ठ संख्या" },
    "field.belongs_to_ecl_family": { en: "Whether Candidate Belongs to ECL Family?", hi: "क्या उम्मीदवार ECL परिवार से संबंधित है?" },
    "field.ecl_employee_name": { en: "ECL Employee Name", hi: "ECL कर्मचारी का नाम" },
    "field.posting_place": { en: "Place of Posting", hi: "पदस्थापन स्थान" },
    "field.employee_designation": { en: "Employee Designation", hi: "कर्मचारी का पदनाम" },
    "field.employee_um_no": { en: "Employee U.M. No.", hi: "कर्मचारी यू.एम. संख्या (U.M. No.)" },
    "field.genealogy_verified": { en: "Has Genealogical Chart Been Verified from Source?", hi: "क्या उम्मीदवार द्वारा प्रस्तुत वंशावली चार्ट स्रोत से सत्यापित किया गया है?" },
    "field.relationship_verified": { en: "Does Relationship Comply with Company Norms?", hi: "क्या कम से कम एक नामितकर्ता और नामिती के बीच संबंध कंपनी के मानदंडों के अनुरूप है?" },
    "field.verified_nominator": { en: "Name of Verified Nominator", hi: "सत्यापित नामितकर्ता का नाम" },
  },
  "form_d": {
    "field.subsistence_grant_amount": { en: "Subsistence Grant Amount (Rs.)", hi: "निर्वाह अनुदान राशि (रु.)" },
    "field.subsistence_grant_payment_date": { en: "Subsistence Grant Payment Date", hi: "निर्वाह अनुदान भुगतान तिथि" },
    "field.transportation_cost_amount": { en: "Transportation Cost Amount (Rs.)", hi: "परिवहन व्यय राशि (रु.)" },
    "field.transportation_cost_payment_date": { en: "Transportation Cost Payment Date", hi: "परिवहन व्यय भुगतान तिथि" },
    "field.cattle_shed_grant_amount": { en: "Cattle Shed / Petty Shop Grant Amount (Rs.)", hi: "पशुशाला / छोटी दुकान अनुदान राशि (रु.)" },
    "field.cattle_shed_grant_payment_date": { en: "Cattle Shed / Petty Shop Grant Payment Date", hi: "पशुशाला / छोटी दुकान अनुदान भुगतान तिथि" },
    "field.artisan_grant_amount": { en: "One-Time Artisan / Small Trader Grant Amount (Rs.)", hi: "कारीगर / लघु व्यापारी एकमुश्त अनुदान राशि (रु.)" },
    "field.artisan_grant_payment_date": { en: "One-Time Artisan / Small Trader Grant Payment Date", hi: "कारीगर / लघु व्यापारी एकमुश्त अनुदान भुगतान तिथि" },
    "field.other_payment_details": { en: "Any Other Payment (Specify Details)", hi: "कोई अन्य भुगतान (विवरण निर्दिष्ट करें)" },
    "field.other_payment_amount": { en: "Other Payment Amount (Rs.)", hi: "अन्य भुगतान राशि (रु.)" },
    "field.other_payment_date": { en: "Other Payment Date", hi: "अन्य भुगतान तिथि" },
  },
  "employment_wizard": {
    "formvi.fix_validation_errors": {
      "en": "Formvi Fix Validation Errors",
      "hi": "Formvi Fix Validation Errors"
    },
    "formvi.category": {
      "en": "Social Category",
      "hi": "श्रेणी"
    },
    "formvi.select_category": {
      "en": "Select category",
      "hi": "श्रेणी"
    },
    "formvi.pan": {
      "en": "Nominee PAN (Sole Identity Key)",
      "hi": "पैन"
    },
    "formvi.technical_skills": {
      "en": "Formvi Technical Skills",
      "hi": "Formvi Technical Skills"
    },
    "formvi.skills_placeholder": {
      "en": "e.g. Fitter, Welder, Electrician, Heavy Driver",
      "hi": "e.g. Fitter, Welder, Electrician, Heavy Driver"
    },
    "formvi.experience": {
      "en": "Work Experience (Years / Role)",
      "hi": "Work Experience (Years / Role)"
    },
    "formvi.exp_placeholder": {
      "en": "e.g. 2 years apprentice at workshop",
      "hi": "e.g. 2 years apprentice at workshop"
    },
    "formvi.medical_fitness_title": {
      "en": "Declaration of Medical Fitness",
      "hi": "शीर्षक"
    },
    "formvi.medical_fitness_desc": {
      "en": "Formvi Medical Fitness Description",
      "hi": "Formvi Medical Fitness Description"
    },
    "formvi.declaration_section_title": {
      "en": "Form-VI: Statutory Relationship & Exclusivity Undertaking",
      "hi": "शीर्षक"
    },
    "formvi.relationship_label": {
      "en": "Relationship with Primary Landloser",
      "hi": "संबंध"
    },
    "formvi.never_employed_title": {
      "en": "Never-Employed Undertaking: ",
      "hi": "शीर्षक"
    },
    "formvi.never_employed_desc": {
      "en": "Formvi Never Employed Description",
      "hi": "Formvi Never Employed Description"
    },
    "formvi.xor_title": { en: "Mutual Exclusivity Acknowledgment: ", hi: "परस्पर अनन्यता स्वीकृति: " },
    "formvi.xor_desc": { en: "Form-VI Mutually Exclusive Choice Declaration", hi: "Form-VI परस्पर अनन्य विकल्प घोषणा" },
    "back": { "en": "Back", "hi": "वापस" },
    "next": { "en": "Next", "hi": "अगला" },
    "title": { en: "Employment Application Filing", hi: "रोज़गार आवेदन प्रक्रिया" },
    "bio_saved": { en: "Biodata Saved", hi: "व्यक्तिगत विवरण सहेजा गया" },
    "bio_saved_desc": { en: "Form-V particulars and Form-VI declarations have been saved.", hi: "प्रपत्र-V का विवरण और प्रपत्र-VI की घोषणाएं सहेज ली गई हैं।" },
    "create_failed": { en: "Failed to Start Application", hi: "आवेदन शुरू करने में विफल" },
    "docs.accepted_formats": { en: "Accepted Formats", hi: "स्वीकृत फ़ाइल प्रारूप" },
    "docs.conditional_desc": { en: "Female nominee counseling record (Form-XXIII) is required for this land pool.", hi: "इस भूमि पूल के लिए महिला नामिती परामर्श अभिलेख (प्रपत्र-XXIII) आवश्यक है।" },
    "docs.conditional_title": { en: "Additional Requirement", hi: "अतिरिक्त आवश्यकता" },
    "docs.desc": { en: "Upload required supporting certificates for your Form-V employment application", hi: "अपने प्रपत्र-V रोज़गार आवेदन के लिए आवश्यक सहायक प्रमाण-पत्र अपलोड करें" },
    "docs.format_detail": { en: "PDF, JPG, or PNG files (maximum 10 MB per document)", hi: "PDF, JPG या PNG फ़ाइलें (प्रति दस्तावेज़ अधिकतम 10 MB)" },
    "docs.pending": { en: "Pending", hi: "लंबित" },
    "docs.title": { en: "Step 4: Supporting Documents", hi: "चरण 4: सहायक दस्तावेज़" },
    "docs.uploaded": { en: "Uploaded", hi: "अपलोड किया गया" },
    "docs.validation_notice": { en: "All uploaded certificates will be verified against your Form-V particulars during official scrutiny.", hi: "आधिकारिक जांच के दौरान सभी अपलोड किए गए प्रमाण-पत्रों का मिलान आपके प्रपत्र-V विवरण से किया जाएगा।" },
    "docs.xxiii_label": { en: "Form-XXIII Female Nominee Counseling Record", hi: "प्रपत्र-XXIII महिला नामिती परामर्श अभिलेख" },
    "draft_created": { en: "Draft Application Created", hi: "आवेदन मसौदा तैयार हो गया" },
    "draft_persisted": { en: "Moved to step {step} and saved your progress.", hi: "चरण {step} पर आगे बढ़े और आपकी प्रगति सहेजी गई।" },
    "elig.back_to_pools": { en: "Back to Land Pools", hi: "भूमि पूलों पर वापस जाएं" },
    "elig.crossed": { en: "Minimum 2.0000 acre threshold cleared", hi: "न्यूनतम 2.0000 एकड़ सीमा पूर्ण" },
    "elig.defense_desc": { en: "All contributed plot shares are locked against duplicate employment claims or monetary annuity payout.", hi: "सभी योगदान किए गए भूखंड हिस्से दोहरे रोज़गार दावे या नकद मुआवज़ा भुगतान के विरुद्ध सुरक्षित हैं।" },
    "elig.defense_title": { en: "Single-Benefit Protection", hi: "एकल-लाभ सुरक्षा" },
    "elig.desc": { en: "Verify pooled land acreage and eligibility before initiating your employment application", hi: "अपना रोज़गार आवेदन शुरू करने से पहले संकलित भूमि क्षेत्रफल और पात्रता सत्यापित करें" },
    "elig.field_contributions": { en: "Plot Contributions", hi: "भूखंड योगदान" },
    "elig.field_nominee": { en: "Nominee Name", hi: "नामित उम्मीदवार का नाम" },
    "elig.field_project": { en: "Project / Colliery", hi: "परियोजना / कोलियरी" },
    "elig.field_state": { en: "Pool Status", hi: "पूल की स्थिति" },
    "elig.loading": { en: "Loading land pool details...", hi: "भूमि पूल का विवरण लोड हो रहा है..." },
    "elig.pool_unavailable": { en: "Selected land pool details are currently unavailable.", hi: "चयनित भूमि पूल का विवरण वर्तमान में उपलब्ध नहीं है।" },
    "elig.pooled_total": { en: "Total Pooled Area", hi: "कुल संकलित क्षेत्रफल" },
    "elig.short": { en: "{value} acres short of the 2.0000 acre minimum", hi: "न्यूनतम 2.0000 एकड़ सीमा से {value} एकड़ कम" },
    "elig.threshold": { en: "Minimum Required", hi: "न्यूनतम आवश्यक" },
    "elig.title": { en: "Step 2: Eligibility Verification", hi: "चरण 2: पात्रता सत्यापन" },
    "formvi.address": { en: "Permanent Residential Address", hi: "स्थायी निवास पता" },
    "formvi.address_placeholder": { en: "Village, Post, PS, District, PIN", hi: "ग्राम, डाकघर, थाना, ज़िला, पिन कोड" },
    "formvi.desc": { en: "Statutory employment bio-data and family declarations", hi: "वैधानिक रोज़गार व्यक्तिगत विवरण एवं पारिवारिक घोषणाएं" },
    "formvi.dob": { en: "Date of Birth (DOB)", hi: "जन्म तिथि" },
    "formvi.education": { en: "Highest Qualification", hi: "उच्चतम शैक्षणिक योग्यता" },
    "formvi.full_name": { en: "Full Name of Nominee", hi: "नामित उम्मीदवार का पूरा नाम" },
    "formvi.gender": { en: "Gender", hi: "लिंग" },
    "formvi.mandatory_notice": { en: "All Form-V bio-data and Form-VI declarations are legally binding under the CBA Act 1957 and Coal India R&R Policy.", hi: "प्रपत्र-V के सभी व्यक्तिगत विवरण और प्रपत्र-VI की घोषणाएं CBA Act 1957 एवं कोल इंडिया आर एंड आर नीति के अंतर्गत कानूनी रूप से बाध्यकारी हैं।" },
    "formvi.mobile": { en: "Mobile Number (10 digits)", hi: "मोबाइल नंबर (10 अंक)" },
    "formvi.name_placeholder": { en: "Enter nominee full name", hi: "नामित उम्मीदवार का पूरा नाम दर्ज करें" },
    "formvi.select_education": { en: "Select qualification", hi: "योग्यता चुनें" },
    "formvi.select_gender": { en: "Select gender", hi: "लिंग चुनें" },
    "formvi.title": { en: "Form-V Nominee Biodata & Form-VI Undertaking", hi: "प्रपत्र-V नामिती विवरण एवं प्रपत्र-VI वचनबद्धता" },
    "pool.acres": { en: "Acres", hi: "एकड़" },
    "pool.apply": { en: "Proceed to Apply", hi: "आवेदन के लिए आगे बढ़ें" },
    "pool.contributions": { en: "Contributions", hi: "योगदान" },
    "pool.load_failed": { en: "Unable to load nominee land pools", hi: "नामित भूमि पूल लोड करने में असमर्थ" },
    "pool.loading": { en: "Loading your nomination pools...", hi: "आपके नामांकन पूल लोड हो रहे हैं..." },
    "pool.nominee": { en: "Nominee", hi: "नामित उम्मीदवार" },
    "pool.none_found": { en: "No Nomination Pools Found", hi: "कोई नामांकन पूल नहीं मिला" },
    "pool.none_found_hint": { en: "You have not been nominated in any land pooling record yet.", hi: "अभी तक किसी भूमि संकलन (पूलिंग) अभिलेख में आपका नामांकन दर्ज नहीं है।" },
    "pool.pooled": { en: "Pooled", hi: "संकलित" },
    "pool.select_desc": { en: "Choose an eligible land nomination pool (minimum 2.0000 acres) to start your employment application", hi: "अपना रोज़गार आवेदन शुरू करने के लिए एक पात्र भूमि नामांकन पूल (न्यूनतम 2.0000 एकड़) चुनें" },
    "pool.select_title": { en: "Step 1: Select Nomination Pool", hi: "चरण 1: नामांकन पूल चुनें" },
    "pool.threshold_not_met": { en: "Minimum Not Met", hi: "न्यूनतम सीमा अपूर्ण" },
    "pool.unit_ac": { en: "Ac", hi: "एकड़" },
    "reference_label": { en: "Reference Code", hi: "संदर्भ संख्या" },
    "save_failed": { en: "Failed to Save Details", hi: "विवरण सहेजने में विफल" },
    "start_my_application": { en: "Start My Application", hi: "मेरा आवेदन शुरू करें" },
    "status.active_flags": { en: "Special Conditions / Remarks", hi: "विशेष शर्तें / टिप्पणियां" },
    "status.countdown_title": { en: "21-Day Public Notice Window Remaining", hi: "21-दिवसीय सार्वजनिक सूचना अवधि शेष" },
    "status.desc": { en: "Live status of your submitted Form-V and Form-VI employment application", hi: "आपके जमा किए गए प्रपत्र-V एवं प्रपत्र-VI रोज़गार आवेदन की वर्तमान स्थिति" },
    "status.loading": { en: "Loading application status...", hi: "आवेदन की स्थिति लोड हो रही है..." },
    "status.na": { en: "Not Applicable", hi: "लागू नहीं" },
    "status.none_found": { en: "No Submitted Application Found", hi: "कोई जमा किया गया आवेदन नहीं मिला" },
    "status.none_found_hint": { en: "Complete the earlier steps to submit your employment application.", hi: "अपना रोज़गार आवेदन जमा करने के लिए पिछले चरण पूरे करें।" },
    "status.submitted": { en: "Submitted", hi: "जमा किया गया" },
    "status.submitted_on": { en: "Submitted On", hi: "जमा करने की तिथि" },
    "status.title": { en: "Step 5: Application Status", hi: "चरण 5: आवेदन की स्थिति" },
    "status.triggered": { en: "Applicable", hi: "लागू" },
    "status.unit_days": { en: "Days", hi: "दिन" },
    "status.unit_hours": { en: "Hours", hi: "घंटे" },
    "status.unit_minutes": { en: "Minutes", hi: "मिनट" },
    "status.unit_seconds": { en: "Seconds", hi: "सेकंड" },
    "status.window_ends": { en: "Public Notice Window Ends On", hi: "सार्वजनिक सूचना अवधि समाप्ति तिथि" },
    "step_auto_saved": { en: "Progress Saved", hi: "प्रगति सहेजी गई" },
    "step_of": { en: "Step {current} of {total}", hi: "चरण {current} / {total}" },
    "submission_failed": { en: "Application Submission Failed", hi: "आवेदन जमा करने में विफल" },
    "submit_application": { en: "Submit Employment Application", hi: "रोज़गार आवेदन जमा करें" },
    "submitted_toast": { en: "Application {code} Submitted", hi: "आवेदन {code} जमा हो गया" },
    "submitted_toast_desc": { en: "Your Form-V and Form-VI employment application has been forwarded for Unit scrutiny.", hi: "आपका प्रपत्र-V और प्रपत्र-VI रोज़गार आवेदन यूनिट स्तर की जांच के लिए अग्रेषित कर दिया गया है।" },
    "subtitle": { en: "Step-by-step employment application under Coal India R&R Policy (minimum 2.0000 acres pooled land)", hi: "कोल इंडिया आर एंड आर नीति के अंतर्गत क्रमबद्ध रोज़गार आवेदन (न्यूनतम 2.0000 एकड़ संकलित भूमि)" },
    "threshold_not_met": { en: "Minimum Land Requirement Not Met", hi: "न्यूनतम भूमि आवश्यकता अपूर्ण" },
    "threshold_not_met_desc": { en: "At least 2.0000 acres of pooled land is required before you can apply for employment.", hi: "रोज़गार के लिए आवेदन करने से पहले कम से कम 2.0000 एकड़ संकलित भूमि आवश्यक है।" },
  },
  "possession": {
    "no_coords_title": {
      "en": "No boundary coordinates recorded",
      "hi": "कोई सीमा निर्देशांक दर्ज नहीं किया गया"
    },
    "no_coords_desc": {
      "en": "Add points manually, import KML / GeoJSON, or detect current GPS location.",
      "hi": "बिंदुओं को मैन्युअल रूप से जोड़ें, KML / GeoJSON आयात करें, या वर्तमान GPS स्थान का पता लगाएं।"
    },
    "no_photos_title": {
      "en": "No boundary photos attached",
      "hi": "कोई सीमा फ़ोटो संलग्न नहीं है"
    },
    "no_photos_desc": {
      "en": "Attach geotagged field photos of pillars and boundary demarcation.",
      "hi": "खंभों और सीमा सीमांकन के जियोटैग्ड फ़ील्ड फ़ोटो संलग्न करें।"
    },
    "no_structures_title": {
      "en": "No PAF census structures mapped to this proposal",
      "hi": "इस प्रस्ताव से कोई पीएएफ जनगणना संरचनाएं मैप नहीं की गई हैं"
    },
    "no_structures_desc": {
      "en": "If dwellings or assets exist on ground, ensure PAF census records are uploaded and linked.",
      "hi": "यदि जमीन पर आवास या संपत्तियां मौजूद हैं, तो सुनिश्चित करें कि पीएएफ जनगणना रिकॉर्ड अपलोड और लिंक किए गए हैं।"
    },
    "error.at_least_one_coord": {
      "en": "At least one valid boundary coordinate is required",
      "hi": "कम से कम एक मान्य सीमा निर्देशांक आवश्यक है"
    },
    "error.no_plot_schedule": {
      "en": "No land schedule plots found for this proposal. Please ensure schedule plots are configured before recording field inspection.",
      "hi": "इस प्रस्ताव के लिए कोई भूमि अनुसूची भूखंड नहीं मिला। कृपया फ़ील्ड निरीक्षण रिकॉर्ड करने से पहले सुनिश्चित करें कि अनुसूची भूखंड कॉन्फ़िगर किए गए हैं।"
    },
    "ui.collector_sign.title": { "en": "Record Collector Signature", "hi": "कलेक्टर हस्ताक्षर रिकॉर्ड करें" },
    "ui.dispatch.title": { en: "Field Team Dispatch", hi: "क्षेत्रीय दल रवानगी प्रक्रिया" },
    "desc": { en: "Physical demarcation & Section 11/14 statutory mutation readiness", hi: "भौतिक सीमांकन एवं धारा 11/14 वैधानिक नामांतरण तत्परता" },
    "encroachment": { en: "Encroachment Check", hi: "अतिक्रमण जांच" },
    "form_iv_date": { en: "Form-IV Handover Date:", hi: "Form-IV हस्तांतरण तिथि:" },
    "mutation": { en: "S-11 Mutation Ready", hi: "धारा-11 नामांतरण तैयार" },
    "pending": { en: "PENDING", hi: "लंबित" },
    "pillars": { en: "Demarcation Pillars", hi: "सीमांकन स्तंभ" },
    "ready": { en: "READY", hi: "तैयार" },
    "survey": { en: "Cadastral Survey", hi: "भू-अभिलेख सर्वेक्षण" },
    "ui.collector_sign.btn_record": { en: "Record Collector Sign-off", hi: "कलेक्टर हस्ताक्षर दर्ज करें" },
    "ui.collector_sign.btn_submit": { en: "Record Collector Sign-off", hi: "कलेक्टर हस्ताक्षर दर्ज करें" },
    "ui.collector_sign.description": { en: "Enter endorsement details from the physical Form-IV executed on ₹10 stamp paper and attach the scanned return copy.", hi: "₹10 स्टांप पेपर पर निष्पादित भौतिक Form-IV के पृष्ठांकन विवरण दर्ज करें और स्कैन की गई वापसी प्रति संलग्न करें।" },
    "ui.collector_sign.designation_label": { en: "Official Designation", hi: "आधिकारिक पदनाम" },
    "ui.collector_sign.form_ii_desc": { en: "Issued during Landowner Claims title scrutiny upon legal title clearance. Verified prior to physical possession dispatch.", hi: "कानूनी स्वामित्व स्वीकृति पर भूमिस्वामी दावा जांच के दौरान जारी। भौतिक कब्ज़ा रवानगी से पहले सत्यापित।" },
    "ui.collector_sign.form_ii_title": { en: "Form-II: 13-Point Land Use Certificate (Landowner Claims)", hi: "Form-II: 13-बिंदु भूमि उपयोग प्रमाणपत्र (भूमिस्वामी दावे)" },
    "ui.collector_sign.form_iii_desc": { en: "Hoisted on ECL website & notice boards. 21-day window elapsed with zero active grievances.", hi: "ECL वेबसाइट और सूचना पट्टों पर प्रदर्शित। बिना किसी सक्रिय शिकायत के 21-दिवसीय अवधि पूर्ण हुई।" },
    "ui.collector_sign.form_iii_title": { en: "Form-III: 21-Day Public Notice & Objection Window (Landowner Claims)", hi: "Form-III: 21-दिवसीय सार्वजनिक सूचना एवं आपत्ति अवधि (भूमिस्वामी दावे)" },
    "ui.collector_sign.label_name": { en: "Collector name is required", hi: "कलेक्टर का नाम आवश्यक है" },
    "ui.collector_sign.memo_date_label": { en: "Endorsement Date", hi: "पृष्ठांकन तिथि" },
    "ui.collector_sign.memo_no_label": { en: "Collector Endorsement Memo No.", hi: "कलेक्टर पृष्ठांकन ज्ञापन संख्या" },
    "ui.collector_sign.proof_label": { en: "Scanned Form-IV Stamp Copy (PDF / Scan Image)", hi: "स्कैन की गई Form-IV स्टांप प्रति (PDF / स्कैन छवि)" },
    "ui.collector_sign.remarks_label": { en: "Additional Remarks / Endorsement Notes", hi: "अतिरिक्त टिप्पणियां / पृष्ठांकन नोट्स" },
    "ui.collector_sign.replace_file": { en: "Replace File", hi: "फ़ाइल बदलें" },
    "ui.collector_sign.signatory_name_label": { en: "Signatory Officer Name", hi: "हस्ताक्षरकर्ता अधिकारी का नाम" },
    "ui.collector_sign.success": { en: "Collector sign-off recorded successfully", hi: "कलेक्टर हस्ताक्षर सफलतापूर्वक दर्ज किए गए" },
    "ui.collector_sign.upload_file": { en: "Upload Scanned Copy", hi: "स्कैन की गई प्रति अपलोड करें" },
    "ui.dispatch.badge_grievance_none": { en: "0 Open Disputes", hi: "0 खुले विवाद" },
    "ui.dispatch.badge_pending": { en: "Pending", hi: "लंबित" },
    "ui.dispatch.badge_published": { en: "Published", hi: "प्रकाशित" },
    "ui.dispatch.btn_dispatch": { en: "Dispatch Team →", hi: "टीम रवाना करें →" },
    "ui.dispatch.col_area": { en: "Area (ac)", hi: "क्षेत्रफल (एकड़)" },
    "ui.dispatch.col_mouza": { en: "Mouza", hi: "मौज़ा" },
    "ui.dispatch.col_plot_no": { en: "Plot No", hi: "भूखंड संख्या" },
    "ui.dispatch.col_status": { en: "Status", hi: "स्थिति" },
    "ui.dispatch.description": { en: "Follow the 3-step statutory dispatch process per SOP §5.1 to deploy surveyor teams.", hi: "सर्वेक्षक टीमों को तैनात करने के लिए SOP §5.1 के अनुसार 3-चरणीय वैधानिक रवानगी प्रक्रिया का पालन करें।" },
    "ui.dispatch.gate_award_desc": { en: "Award published by CMD", hi: "CMD द्वारा पंचाट प्रकाशित" },
    "ui.dispatch.gate_award_label": { en: "Compensation Award", hi: "मुआवजा पंचाट" },
    "ui.dispatch.gate_grievance_desc": { en: "Pending claims dispute & objection check", hi: "दावा विवाद एवं आपत्ति जांच" },
    "ui.dispatch.gate_grievance_label": { en: "Active Grievances & Objections", hi: "सक्रिय शिकायतें एवं आपत्तियां" },
    "ui.dispatch.gate_grievance_open": { en: "{count} Open Disputes", hi: "{count} खुले विवाद" },
    "ui.dispatch.gate_locked_title": { en: "Possession Locked — {count} Blockers Active", hi: "कब्ज़ा अवरुद्ध — {count} अवरोधक सक्रिय" },
    "ui.dispatch.gate_section_title": { en: "Statutory Field Unlock Gate Status", hi: "वैधानिक फील्ड रवानगी पात्रता स्थिति" },
    "ui.dispatch.gate_unlocked_desc": { en: "Statutory readiness criteria verified. Ready to select plots and dispatch field officers.", hi: "वैधानिक तैयारी मानदंड सत्यापित। भूखंड चुनने और फील्ड अधिकारी रवाना करने के लिए तैयार।" },
    "ui.dispatch.gate_unlocked_title": { en: "Possession Unlocked", hi: "कब्ज़ा रवानगी स्वीकृत" },
    "ui.dispatch.gate_window_active": { en: "Window Active", hi: "अवधि सक्रिय" },
    "ui.dispatch.gate_window_cleared": { en: "Cleared (0 Objections)", hi: "स्वीकृत (0 आपत्तियां)" },
    "ui.dispatch.gate_window_desc": { en: "Form-III notice board & website hoisting", hi: "Form-III सूचना पट्ट एवं वेबसाइट प्रकाशन" },
    "ui.dispatch.gate_window_label": { en: "21-Day Public Window", hi: "21-दिवसीय सार्वजनिक अवधि" },
    "ui.dispatch.officer_mobile_hint": { en: "The dispatched surveyor captures field evidence from their registered mobile device when connected.", hi: "रवाना किया गया सर्वेक्षक नेटवर्क से जुड़ने पर अपने पंजीकृत मोबाइल उपकरण से फील्ड साक्ष्य दर्ज करता है।" },
    "ui.dispatch.offline_warning": { en: "Field officer will receive an offline field package containing boundary maps and PAF census structure profiles.", hi: "फील्ड अधिकारी को सीमा मानचित्र और पीएएफ जनगणना संरचना विवरण वाला ऑफ़लाइन फील्ड पैकेज प्राप्त होगा।" },
    "ui.dispatch.step_gate": { en: "Eligibility Check", hi: "पात्रता जांच" },
    "ui.dispatch.stepper_confirm": { en: "Confirm", hi: "पुष्टि करें" },
    "ui.dispatch.stepper_plots": { en: "Select Plots & Form-II", hi: "भूखंड चुनें एवं Form-II" },
    "ui.dispatch.summary_form_ii": { en: "Form-II Land Use Certificate:", hi: "Form-II भूमि उपयोग प्रमाणपत्र:" },
    "ui.dispatch.summary_form_ii_value": { en: "Verified (Issued during Landowner Claims Title Scrutiny)", hi: "सत्यापित (भूमिस्वामी दावा स्वामित्व जांच द्वारा जारी)" },
    "ui.dispatch.summary_form_iii": { en: "Form-III Public Notice:", hi: "Form-III सार्वजनिक सूचना:" },
    "ui.dispatch.summary_form_iii_value": { en: "Cleared (21d Window · 0 Grievances)", hi: "स्वीकृत (21 दिवसीय अवधि · 0 शिकायतें)" },
    "ui.dispatch.summary_mode_unknown": { en: "Coal Bearing Areas (CBA) Act, 1957", hi: "कोल बेयरिंग एरियाज़ (CBA Act 1957)" },
    "ui.dispatch.summary_not_selected": { en: "Not selected", hi: "चयनित नहीं" },
    "ui.dispatch.summary_officer": { en: "Assigned Field Officer:", hi: "नामित फील्ड अधिकारी:" },
    "ui.dispatch.summary_plots": { en: "Target Plots:", hi: "लक्षित भूखंड:" },
    "ui.dispatch.summary_post_capture_value": { en: "Form-IV Collector Signature (Paper/₹10 Stamp)", hi: "Form-IV कलेक्टर हस्ताक्षर (कागज़/₹10 स्टांप)" },
    "ui.dispatch.summary_target_plots": { en: "{count} plots ({area} acres)", hi: "{count} भूखंड ({area} एकड़)" },
    "ui.dispatch.summary_title": { en: "Dispatch Summary:", hi: "रवानगी सारांश:" },
    "ui.list officer_placeholder": { en: "Select Field Surveyor / Officer...", hi: "फील्ड सर्वेक्षक / अधिकारी चुनें..." },
    "ui.list.btn_back": { en: "Back", hi: "वापस" },
    "ui.list.btn_cancel": { en: "Cancel", hi: "रद्द करें" },
    "ui.list.btn_direct": { en: "Direct Possess", hi: "प्रत्यक्ष कब्ज़ा" },
    "ui.list.btn_direct_possess": { en: "Direct Possession (Direct Purchase / RFCTLARR Act 2013)", hi: "प्रत्यक्ष कब्ज़ा (प्रत्यक्ष क्रय / RFCTLARR Act 2013)" },
    "ui.list.btn_next": { en: "Next", hi: "आगे" },
    "ui.list.col_last_updated": { en: "Last Updated", hi: "अंतिम अद्यतन" },
    "ui.list.col_possession_progress": { en: "Possession Progress", hi: "कब्ज़ा प्रगति" },
    "ui.list.col_proposal": { en: "Proposal", hi: "प्रस्ताव" },
    "ui.list.col_status": { en: "Status", hi: "स्थिति" },
    "ui.list.empty": { en: "No physical possession proposals found matching the filters.", hi: "फ़िल्टर से मेल खाता कोई भौतिक कब्ज़ा प्रस्ताव नहीं मिला।" },
    "ui.list.kpi_acres": { en: "{acres} acres across all project mines", hi: "सभी परियोजना खदानों में {acres} एकड़" },
    "ui.list.kpi_completion": { en: "{pct}% overall completion", hi: "{pct}% समग्र प्रगति" },
    "ui.list.kpi_pending": { en: "Pending Plot Handover", hi: "लंबित भूखंड हस्तांतरण" },
    "ui.list.kpi_pending_desc": { en: "Awaiting physical boundary handover", hi: "भौतिक सीमा हस्तांतरण प्रतीक्षित" },
    "ui.list.kpi_progress": { en: "{possessed} / {total}", hi: "{possessed} / {total}" },
    "ui.list.kpi_total_proposals": { en: "Total Acquisition & Possession Proposals", hi: "कुल अधिग्रहण एवं कब्ज़ा प्रस्ताव" },
    "ui.list.mode_all": { en: "All Statutory Modes", hi: "सभी वैधानिक माध्यम" },
    "ui.list.mode_cba": { en: "CBA Act 1957 (Mode 1)", hi: "CBA Act 1957 (माध्यम 1)" },
    "ui.list.mode_other": { en: "Other Modes (Govt/Forest)", hi: "अन्य माध्यम (सरकारी/वन)" },
    "ui.list.mode_rfctlarr": { en: "RFCTLARR Act 2013 (Mode 2)", hi: "RFCTLARR Act 2013 (माध्यम 2)" },
    "ui.list.pending_handover": { en: "Pending handover", hi: "हस्तांतरण लंबित" },
    "ui.list.plots_label": { en: "Assign to Field Surveyor / Officer:", hi: "फील्ड सर्वेक्षक / अधिकारी नामित करें:" },
    "ui.list.status_all": { en: "All Stages", hi: "सभी चरण" },
    "ui.list.status_awaiting": { en: "Awaiting Dispatch", hi: "रवानगी प्रतीक्षित" },
    "ui.list.status_captured": { en: "Field Captured", hi: "फील्ड विवरण दर्ज" },
    "ui.list.status_geotag": { en: "Boundary Verified", hi: "सीमा सत्यापित" },
    "ui.list.status_incomplete": { en: "Incomplete", hi: "अपूर्ण" },
    "ui.list.status_rejected": { en: "Rejected", hi: "अस्वीकृत" },
    "ui.list.status_signed": { en: "Signed & Finalized", hi: "हस्ताक्षरित एवं अंतिम रूप" },
    "ui.workspace.btn_collector_sign": { en: "Record Collector Sign-off", hi: "कलेक्टर हस्ताक्षर दर्ज करें" },
    "ui.workspace.btn_direct_step": { en: "Direct Physical Possession (Step-by-Step)", hi: "प्रत्यक्ष भौतिक कब्ज़ा (चरण-दर-चरण)" },
    "ui.workspace.btn_dispatch_wizard": { en: "Open Field Dispatch", hi: "फील्ड रवानगी खोलें" },
    "ui.workspace.btn_field_inspection": { en: "Record Field Inspection", hi: "फील्ड निरीक्षण दर्ज करें" },
    "ui.workspace.btn_verify_geotag": { en: "Verify Boundary Coordinates", hi: "सीमा निर्देशांक सत्यापित करें" },
    "ui.workspace.desk_actions": { en: "Possession Desk Actions", hi: "कब्ज़ा डेस्क कार्रवाइयां" },
    "ui.workspace.error_geotag_default": { en: "Failed to verify boundary coordinates", hi: "सीमा निर्देशांक सत्यापित करने में विफल" },
    "ui.workspace.error_no_record": { en: "No active possession record to verify", hi: "सत्यापित करने के लिए कोई सक्रिय कब्ज़ा रिकॉर्ड नहीं" },
    "ui.workspace.gate_card_title": { en: "Unlock Gate Summary", hi: "पात्रता जांच सारांश" },
    "ui.workspace.gate_window_active": { en: "Active Window", hi: "सक्रिय अवधि" },
    "ui.workspace.gate_window_expired": { en: "Expired (0 Objections)", hi: "समाप्त (0 आपत्तियां)" },
    "ui.workspace.mode_fallback": { en: "Land Acquisition", hi: "भूमि अधिग्रहण" },
    "ui.workspace.subtitle": { en: "Streamlined land possession: direct step-by-step handover for Direct Purchase & RFCTLARR Act 2013, and statutory checklist verification for CBA Act 1957 parcels.", hi: "सुव्यवस्थित भूमि कब्ज़ा: प्रत्यक्ष क्रय एवं RFCTLARR Act 2013 के लिए चरण-दर-चरण हस्तांतरण, तथा CBA Act 1957 भूखंडों के लिए वैधानिक चेकलिस्ट सत्यापन।" },
    "ui.workspace.tab_cba": { en: "CBA Checklist", hi: "CBA चेकलिस्ट" },
    "ui.workspace.title": { en: "Physical Possession Register", hi: "भौतिक कब्ज़ा रजिस्टर" },
    "loading": { en: "Loading…", hi: "लोड हो रहा है…" },
    "toggle_collapse": { en: "Collapse", hi: "संक्षिप्त करें" },
    "toggle_expand": { en: "Expand", hi: "विस्तारित करें" },
    "unavailable": { en: "Unavailable", hi: "उपलब्ध नहीं" }
  },
  "rnr": {
    "colony.page_title": {
      "en": "Resettlement Colony Management",
      "hi": "पुनर्वास कॉलोनी प्रबंधन"
    },
    "colony.module_badge": {
      "en": "Module 10",
      "hi": "मॉड्यूल 10"
    },
    "colony.page_subtitle": {
      "en": "Statutory residential township planning, approval workflow, civic amenities certification, and displaced PAF allotment dockets",
      "hi": "नागरिक सुविधाएँ प्रमाणित करें"
    },
    "colony.checklist_desc": {
      "en": "Complete statutory site verification, census entitlement, and valuation checklist items before Area Vetting.",
      "hi": "क्षेत्रीय जांच से पहले वैधानिक स्थल सत्यापन, जनगणना पात्रता और मूल्यांकन चेकलिस्ट मदें पूर्ण करें।"
    },
    "colony.amenities_certified_success": {
      "en": "Civic Amenities Certified",
      "hi": "नागरिक सुविधाएँ प्रमाणित हुईं"
    },
    "colony.amenities_certified_desc": {
      "en": "Plot possession handover is now unlocked for this colony.",
      "hi": "इस कॉलोनी के लिए भूखंड कब्ज़ा हस्तांतरण अब अनलॉक है।"
    },
    "colony.amenities_certify_failed": {
      "en": "Certification Failed",
      "hi": "प्रमाणन विफल"
    },
    "colony.claim_to_desk": {
      "en": "Claim to My Desk",
      "hi": "मेरे डेस्क पर क्लेम करें"
    },
    "colony.claimed_to_desk": {
      "en": "Colony workflow claimed to your desk",
      "hi": "कॉलोनी कार्यप्रवाह आपके डेस्क पर क्लेम किया गया"
    },
    "colony.claim_failed": {
      "en": "Failed to claim workflow",
      "hi": "कार्यप्रवाह क्लेम करने में विफल"
    },
    "colony.workflow_advanced": {
      "en": "Colony workflow updated",
      "hi": "कॉलोनी कार्यप्रवाह अपडेट किया गया"
    },
    "colony.workflow_advance_failed": {
      "en": "Workflow transition blocked",
      "hi": "कार्यप्रवाह संक्रमण अवरुद्ध"
    },
    "colony.allotment_locked_notice_title": {
      "en": "Plot Allotment Disabled Until Colony is ACTIVE",
      "hi": "कॉलोनी ACTIVE होने तक भूखंड आवंटन अक्षम है"
    },
    "colony.allotment_locked_notice_desc": {
      "en": "Complete Unit, Area, and HQ L&RE approval (with offline CMD Sanction milestone) to activate this colony before initiating PAF plot allotment dockets.",
      "hi": "पीएएफ भूखंड आवंटन डॉकेट शुरू करने से पहले इस कॉलोनी को सक्रिय करने हेतु यूनिट, क्षेत्र और मुख्यालय एलएंडआरई अनुमोदन (ऑफ़लाइन सीएमडी स्वीकृति माइलस्टोन सहित) पूर्ण करें।"
    },
    "colony.hq_milestones_title": {
      "en": "Offline Apex Sanctions (CMD Sanction / Corporate Board)",
      "hi": "ऑफ़लाइन शीर्ष स्वीकृतियाँ (सीएमडी स्वीकृति / कॉर्पोरेट बोर्ड)"
    },
    "colony.hq_milestones_desc": {
      "en": "Record RNR_CMD_SANCTION (and RNR_BOARD_APPROVAL if policy relaxation applies) to activate this colony.",
      "hi": "इस कॉलोनी को सक्रिय करने के लिए RNR_CMD_SANCTION (और यदि नीति छूट लागू हो तो RNR_BOARD_APPROVAL) दर्ज करें।"
    },
    "colony.plot_matrix_title": {
      "en": "Interactive Cadastral Plot Matrix",
      "hi": "इंटरैक्टिव कैडस्ट्रल भूखंड मैट्रिक्स"
    },
    "colony.plot_matrix_desc_active": {
      "en": "Color-coded demarcation grid. Click any vacant green parcel to initiate a DRAFT allotment docket for an eligible displaced PAF.",
      "hi": "रंग-कोडित सीमांकन ग्रिड। पात्र विस्थापित पीएएफ के लिए DRAFT आवंटन डॉकेट शुरू करने हेतु किसी भी रिक्त हरे भूखंड पर क्लिक करें।"
    },
    "colony.plot_matrix_desc_locked": {
      "en": "Preview mode — plot pairing is locked until this resettlement colony reaches ACTIVE status.",
      "hi": "पूर्वावलोकन मोड — इस पुनर्वास कॉलोनी के ACTIVE स्थिति तक पहुँचने तक भूखंड आवंटन लॉक है।"
    },
    "colony.filter_all": {
      "en": "All",
      "hi": "सभी"
    },
    "colony.status_vacant": {
      "en": "Vacant",
      "hi": "रिक्त"
    },
    "colony.status_reserved": {
      "en": "Reserved",
      "hi": "आरक्षित"
    },
    "colony.status_allotted": {
      "en": "Allotted",
      "hi": "आवंटित"
    },
    "colony.status_handed_over": {
      "en": "Handed Over",
      "hi": "सौंपा गया"
    },
    "colony.search_plots_ph": {
      "en": "Search plot or PAF ID...",
      "hi": "भूखंड या पीएएफ आईडी खोजें..."
    },
    "colony.loading_plots": {
      "en": "Demarcating colony plot grid...",
      "hi": "कॉलोनी भूखंड ग्रिड लोड हो रहा है..."
    },
    "colony.no_plots_found": {
      "en": "No plots found matching filter",
      "hi": "फ़िल्टर से मेल खाने वाला कोई भूखंड नहीं मिला"
    },
    "colony.no_plots_hint": {
      "en": "Try resetting the status filter or search query",
      "hi": "स्थिति फ़िल्टर या खोज क्वेरी रीसेट करके देखें"
    },
    "colony.vacant_plot_desc": {
      "en": "Demarcated & available for displaced family allotment.",
      "hi": "सीमांकित एवं विस्थापित परिवार आवंटन के लिए उपलब्ध।"
    },
    "colony.pair_paf_cta": {
      "en": "Initiate Allotment Docket",
      "hi": "आवंटन डॉकेट शुरू करें"
    },
    "colony.locked_until_active": {
      "en": "Awaiting Colony Activation",
      "hi": "कॉलोनी सक्रियण की प्रतीक्षा"
    },
    "colony.earmarked_for": {
      "en": "Reserved For:",
      "hi": "के लिए आरक्षित:"
    },
    "colony.handed_over_to": {
      "en": "Handed Over:",
      "hi": "सौंपा गया:"
    },
    "colony.occupant_label": {
      "en": "Occupant:",
      "hi": "कब्ज़ाधारी:"
    },
    "colony.reserved_civic_desc": {
      "en": "Earmarked for Civic Amenities / Community Infrastructure.",
      "hi": "नागरिक सुविधाओं / सामुदायिक अवसंरचना के लिए आरक्षित।"
    },
    "colony.dockets_section_title": {
      "en": "Allotment Dockets",
      "hi": "आवंटन डॉकेट"
    },
    "colony.dockets_section_desc": {
      "en": "Track 10-stage plot allotment workflows from DRAFT through SANCTIONED, POSSESSION_GIVEN, and deed CLOSED.",
      "hi": "DRAFT से SANCTIONED, POSSESSION_GIVEN और विलेख CLOSED तक 10-चरणीय भूखंड आवंटन कार्यप्रवाह ट्रैक करें।"
    },
    "colony.no_dockets_yet": {
      "en": "No allotment dockets initiated for this colony yet. Activate the colony and click a VACANT plot to initiate a DRAFT docket.",
      "hi": "इस कॉलोनी के लिए अभी तक कोई आवंटन डॉकेट शुरू नहीं किया गया है। कॉलोनी को सक्रिय करें और DRAFT डॉकेट शुरू करने के लिए किसी VACANT भूखंड पर क्लिक करें।"
    },
    "colony.open_docket_btn": {
      "en": "Open Docket",
      "hi": "डॉकेट खोलें"
    },
    "colony.draft_docket_created": {
      "en": "Draft Allotment Docket Created",
      "hi": "ड्राफ्ट आवंटन डॉकेट बनाया गया"
    },
    "colony.draft_docket_banner_title": {
      "en": "Draft Allotment Docket Initiated",
      "hi": "ड्राफ्ट आवंटन डॉकेट प्रारंभ किया गया"
    },
    "colony.draft_docket_banner_desc": {
      "en": "PAF {paf_id} / Plot {plot_no} is in DRAFT. Open the docket to advance verification, earmark the plot, sanction, and hand over possession.",
      "hi": "पीएएफ {paf_id} / भूखंड {plot_no} DRAFT स्थिति में है। सत्यापन, भूखंड चयन, स्वीकृति और कब्ज़ा हस्तांतरण आगे बढ़ाने के लिए डॉकेट खोलें।"
    },
    "colony.allotment_blocked": {
      "en": "Allotment Blocked by Statutory Invariant",
      "hi": "वैधानिक नियम द्वारा आवंटन अवरुद्ध"
    },
    "colony.select_paf_required": {
      "en": "Please select an eligible displaced PAF to initiate a docket",
      "hi": "डॉकेट शुरू करने के लिए कृपया एक पात्र विस्थापित पीएएफ चुनें"
    },
    "colony.pairing_modal_title": {
      "en": "Initiate Allotment Docket for Plot {plot_no}",
      "hi": "भूखंड {plot_no} के लिए आवंटन डॉकेट शुरू करें"
    },
    "colony.pairing_modal_desc": {
      "en": "Create a DRAFT resettlement allotment docket in {colony_name} ({area_sqm} m²) from the verified R&R candidate pipeline.",
      "hi": "सत्यापित आरएंडआर उम्मीदवार पाइपलाइन से {colony_name} ({area_sqm} m²) में DRAFT पुनर्वास आवंटन डॉकेट बनाएँ।"
    },
    "colony.pairing_invariant_title": { en: "Statutory Allotment Verification (One Colony Plot per Displaced Family Rule)", hi: "वैधानिक आवंटन सत्यापन (प्रति विस्थापित परिवार एक कॉलोनी भूखंड नियम)" },
    "colony.pairing_invariant_desc": {
      "en": "Only verified displaced PAFs opting for PLOT with a published R&R award (and no cash-in-lieu or existing plot) appear below. Plot reservation occurs when the docket advances to PLOT_SELECTED.",
      "hi": "नीचे केवल प्रकाशित आरएंडआर अधिनिर्णय वाले विस्थापित पीएएफ दिखते हैं जिन्होंने PLOT विकल्प चुना है। भूखंड आरक्षण डॉकेट के PLOT_SELECTED चरण पर पहुँचने पर होता है।"
    },
    "colony.search_pafs_ph": {
      "en": "Search eligible displaced families by name or PAF ID...",
      "hi": "नाम या पीएएफ आईडी से पात्र विस्थापित परिवार खोजें..."
    },
    "colony.loading_pafs": { en: "Identifying eligible displaced families (One Colony Plot per Displaced Family Rule)...", hi: "पात्र विस्थापित परिवारों की पहचान हो रही है (प्रति विस्थापित परिवार एक कॉलोनी भूखंड नियम)..." },
    "colony.no_eligible_pafs": {
      "en": "No unallotted displaced families found",
      "hi": "कोई अनावंटित विस्थापित परिवार नहीं मिला"
    },
    "colony.no_eligible_pafs_desc": {
      "en": "All verified displaced PLOT candidates in this project have dockets or no R&R award has published eligible candidates yet.",
      "hi": "इस परियोजना के सभी सत्यापित विस्थापित PLOT उम्मीदवारों के पास डॉकेट हैं या अभी तक किसी आरएंडआर अधिनिर्णय ने पात्र उम्मीदवार प्रकाशित नहीं किए हैं।"
    },
    "colony.create_draft_docket_btn": {
      "en": "Initiate DRAFT Docket",
      "hi": "DRAFT डॉकेट शुरू करें"
    },
    "colony.justification_label": {
      "en": "Statutory Justification (min 20 characters) *",
      "hi": "वैधानिक औचित्य (न्यूनतम 20 अक्षर) *"
    },
    "colony.justification_placeholder": {
      "en": "Record site inspection, vetting observations, or approval basis (at least 20 characters)...",
      "hi": "स्थल निरीक्षण, जांच टिप्पणी या अनुमोदन आधार दर्ज करें (कम से कम 20 अक्षर)..."
    },
    "colony.confirm_transition_btn": {
      "en": "Submit Transition",
      "hi": "संक्रमण सबमिट करें"
    },
    "docket.col_ref": {
      "en": "Docket Ref",
      "hi": "डॉकेट संदर्भ"
    },
    "docket.col_paf": {
      "en": "PAF ID / Family Head",
      "hi": "पीएएफ आईडी / परिवार मुखिया"
    },
    "docket.col_plot": {
      "en": "Plot No",
      "hi": "भूखंड सं."
    },
    "docket.col_stage": {
      "en": "Docket Stage",
      "hi": "डॉकेट चरण"
    },
    "docket.col_possession": {
      "en": "Possession",
      "hi": "कब्ज़ा"
    },
    "docket.col_deed": {
      "en": "Deed Reg No",
      "hi": "विलेख पंजीकरण सं."
    },
    "docket.col_action": {
      "en": "Action",
      "hi": "कार्रवाई"
    },
    "docket.loading": {
      "en": "Loading allotment docket...",
      "hi": "आवंटन डॉकेट लोड हो रहा है..."
    },
    "docket.back_to_colonies": {
      "en": "Back to Resettlement Colonies",
      "hi": "पुनर्वास कॉलोनियों पर वापस जाएँ"
    },
    "docket.not_found": {
      "en": "Allotment docket not found",
      "hi": "आवंटन डॉकेट नहीं मिला"
    },
    "docket.subtitle": { en: "Statutory 10-stage resettlement colony plot allotment docket under One Colony Plot per Displaced Family Rule", hi: "प्रति विस्थापित परिवार एक कॉलोनी भूखंड नियम के अंतर्गत वैधानिक 10-चरणीय पुनर्वास कॉलोनी भूखंड आवंटन प्रपत्र" },
    "docket.stepper_title": { en: "Allotment Processing Progression (10-Stage Approval Flow)", hi: "आवंटन प्रक्रिया प्रगति (10-चरणीय अनुमोदन प्रवाह)" },
    "docket.paf_card_title": {
      "en": "Displaced PAF Details",
      "hi": "विस्थापित पीएएफ विवरण"
    },
    "docket.paf_id": {
      "en": "PAF ID",
      "hi": "पीएएफ आईडी"
    },
    "docket.family_head": {
      "en": "Family Head",
      "hi": "परिवार मुखिया"
    },
    "docket.category": {
      "en": "Category",
      "hi": "श्रेणी"
    },
    "docket.resettlement_option": {
      "en": "Resettlement Option",
      "hi": "पुनर्वास विकल्प"
    },
    "docket.colony_plot_card_title": {
      "en": "Colony & Plot Allocation",
      "hi": "कॉलोनी एवं भूखंड आवंटन"
    },
    "docket.colony": {
      "en": "Colony",
      "hi": "कॉलोनी"
    },
    "docket.plot_no": {
      "en": "Plot No",
      "hi": "भूखंड सं."
    },
    "docket.possession_status": {
      "en": "Possession Status",
      "hi": "कब्ज़ा स्थिति"
    },
    "docket.deed_reg_no": {
      "en": "Deed Reg No",
      "hi": "विलेख पंजीकरण सं."
    },
    "docket.action_panel_title": {
      "en": "Workflow Action Panel",
      "hi": "कार्यप्रवाह कार्रवाई पैनल"
    },
    "docket.action_panel_desc": {
      "en": "Advance, return, or cancel this docket with mandatory statutory justification (minimum 20 characters).",
      "hi": "अनिवार्य वैधानिक औचित्य (न्यूनतम 20 अक्षर) के साथ इस डॉकेट को आगे बढ़ाएँ, लौटाएँ या रद्द करें।"
    },
    "docket.terminal_notice": {
      "en": "This docket is in a terminal state ({status}). No further transitions are available.",
      "hi": "यह डॉकेट अंतिम स्थिति ({status}) में है। आगे कोई संक्रमण उपलब्ध नहीं है।"
    },
    "docket.select_plot_label": {
      "en": "Colony Plot Number (Earmark on PLOT_SELECTED)",
      "hi": "कॉलोनी भूखंड संख्या (PLOT_SELECTED पर चिह्नित करें)"
    },
    "docket.deed_reg_no_label": {
      "en": "Registered Title Deed No *",
      "hi": "पंजीकृत स्वत्व विलेख सं. *"
    },
    "docket.deed_reg_date_label": {
      "en": "Deed Registration Date (Optional)",
      "hi": "विलेख पंजीकरण तिथि (वैकल्पिक)"
    },
    "docket.justification_label": {
      "en": "Statutory Justification (min 20 characters) *",
      "hi": "वैधानिक औचित्य (न्यूनतम 20 अक्षर) *"
    },
    "docket.justification_placeholder": {
      "en": "Enter verification findings, statutory checks, or reason for return/cancellation (minimum 20 characters)...",
      "hi": "सत्यापन निष्कर्ष, वैधानिक जाँच, या वापसी/रद्दीकरण का कारण दर्ज करें (न्यूनतम 20 अक्षर)..."
    },
    "docket.transition_success": {
      "en": "Allotment docket updated",
      "hi": "आवंटन डॉकेट अपडेट किया गया"
    },
    "docket.transition_failed": {
      "en": "Docket transition blocked",
      "hi": "डॉकेट संक्रमण अवरुद्ध"
    },
    "docket.history_title": {
      "en": "Docket Workflow Audit History",
      "hi": "डॉकेट कार्यप्रवाह ऑडिट इतिहास"
    },
    "docket.history_empty": {
      "en": "No workflow transitions recorded yet.",
      "hi": "अभी तक कोई कार्यप्रवाह संक्रमण दर्ज नहीं किया गया है।"
    },
    "validation.required": {
      "en": "This field is required",
      "hi": "यह फ़ील्ड आवश्यक है"
    },
    "validation.min_20_chars": {
      "en": "Justification must be at least 20 characters",
      "hi": "औचित्य कम से कम 20 अक्षरों का होना चाहिए"
    },
    "validation.justification_min_20_chars": {
      "en": "Justification must be at least 20 characters",
      "hi": "औचित्य कम से कम 20 अक्षरों का होना चाहिए"
    },
    "validation.deed_reg_no_required": {
      "en": "Registered deed number is required to close allotment",
      "hi": "आवंटन बंद करने के लिए पंजीकृत विलेख संख्या आवश्यक है"
    },
    "validation.role_name_min_length": {
      "en": "Role key must be at least 2 characters",
      "hi": "भूमिका कुंजी कम से कम 2 अक्षरों की होनी चाहिए"
    },
    "validation.role_name_upper_snake_case": {
      "en": "Role key must be UPPER_SNAKE_CASE (e.g. UNIT_SURVEYOR)",
      "hi": "भूमिका कुंजी UPPER_SNAKE_CASE प्रारूप में होनी चाहिए (जैसे UNIT_SURVEYOR)"
    },
    "validation.display_name_min_length": {
      "en": "Display Name must be at least 2 characters",
      "hi": "प्रदर्शन नाम कम से कम 2 अक्षरों का होना चाहिए"
    }
  },
  nominee: {
    // Document Center (NomineeDocumentCenterModal / nominee dialogs)
    "document_center.title": { "en": "Document Center", "hi": "दस्तावेज़ केंद्र" },
    "document_center.description": { "en": "Generate statutory forms and upload signed copies for scrutiny readiness", "hi": "वैधानिक फॉर्म उत्पन्न करें और जांच की तैयारी के लिए हस्ताक्षरित प्रतियां अपलोड करें" },
    "document_center.form_a_title": { "en": "Form-A (Nomination Deed)", "hi": "फॉर्म-A (नामांकन विलेख)" },
    "document_center.form_a_subtitle": { "en": "Statutory nomination instrument pre-filled from Form-A-Template.docx", "hi": "फॉर्म-ए-टेम्पलेट.docx से पूर्व-भरा वैधानिक नामांकन उपकरण" },
    "document_center.form_a_sop": { "en": "Download → Print → Execute with Candidate, Landowner & 2 Witnesses → Scan & Upload", "hi": "डाउनलोड करें → प्रिंट करें → उम्मीदवार, भूमिस्वामी और 2 गवाहों के साथ निष्पादित करें → स्कैन करें और अपलोड करें" },
    "document_center.form_v_title": { "en": "Form-V (Candidate Bio-Data)", "hi": "फॉर्म-V (उम्मीदवार बायो-डेटा)" },
    "document_center.form_v_subtitle": { "en": "Pre-populated personal bio-data, educational credentials, and identification marks", "hi": "पूर्व-भरा व्यक्तिगत बायो-डेटा, शैक्षणिक योग्यता और पहचान चिह्न" },
    "document_center.form_v_sop": { "en": "Review pre-filled data → Print → Sign → Scan & Upload", "hi": "पूर्व-भरे डेटा की समीक्षा करें → प्रिंट करें → हस्ताक्षर करें → स्कैन करें और अपलोड करें" },
    "document_center.form_vi_title": { "en": "Form-VI (Self-Declaration & Plots)", "hi": "फॉर्म-VI (स्व-घोषणा और प्लॉट)" },
    "document_center.form_vi_subtitle": { "en": "Pre-populated plot schedule, self-declaration & 2 employee witness section", "hi": "पूर्व-भरा प्लॉट शेड्यूल, स्व-घोषणा और 2 कर्मचारी गवाह अनुभाग" },
    "document_center.form_vi_sop": { "en": "Verify plot details → Print → Self-declare & Witness signatures → Scan & Upload", "hi": "प्लॉट विवरण सत्यापित करें → प्रिंट करें → स्व-घोषणा और गवाह हस्ताक्षर → स्कैन करें और अपलोड करें" },
    "document_center.age_proof_title": { "en": "Age Proof (Matric/Class 10th)", "hi": "आयु प्रमाण (मैट्रिक/कक्षा 10वीं)" },
    "document_center.age_proof_subtitle": { "en": "Conclusive proof of age and minimum educational qualification", "hi": "आयु और न्यूनतम शैक्षणिक योग्यता का निर्णायक प्रमाण" },
    "document_center.age_proof_sop": { "en": "Upload scanned Matriculation/Class 10th certificate (original or attested copy)", "hi": "मैट्रिकुलेशन/कक्षा 10वीं प्रमाणपत्र की स्कैन की गई प्रति अपलोड करें (मूल या सत्यापित प्रति)" },
    "document_center.affidavit_title": { "en": "Land Loser Non-Employment Affidavit", "hi": "भूमि हारे गैर-रोजगार हलफनामा" },
    "document_center.affidavit_subtitle": { "en": "Executed on ₹100 Non-Judicial Stamp Paper", "hi": "₹100 गैर-न्यायिक स्टैम्प पेपर पर निष्पादित" },
    "document_center.affidavit_sop": { "en": "Declare no other family member has obtained employment against this holding → Notarize → Upload", "hi": "घोषित करें कि इस होल्डिंग के खिलाफ कोई अन्य परिवार सदस्य रोजगार प्राप्त नहीं किया → नोटरी कराएं → अपलोड करें" },
    "document_center.section1_title": { "en": "Statutory Document Generation & Download", "hi": "वैधानिक दस्तावेज़ निर्माण और डाउनलोड" },
    "document_center.section1_desc": { "en": "Generate fresh pre-filled statutory forms via DocxEngine. Download PDF/DOCX, execute physically, then return here to upload.", "hi": "DocxEngine के माध्यम से नए पूर्व-भरे वैधानिक फॉर्म उत्पन्न करें। PDF/DOCX डाउनलोड करें, भौतिक रूप से निष्पादित करें, फिर यहां लौटकर अपलोड करें।" },
    "document_center.section2_title": { "en": "Upload Signed Statutory Documents", "hi": "हस्ताक्षरित वैधानिक दस्तावेज़ अपलोड करें" },
    "document_center.section2_desc": { "en": "Attach physically executed & scanned copies. All 4 slots must be complete for scrutiny readiness.", "hi": "भौतिक रूप से निष्पादित और स्कैन की गई प्रतियां संलग्न करें। जांच की तैयारी के लिए सभी 4 स्लॉट पूरे होने चाहिए।" },
    "document_center.badge_docxengine": { "en": "DocxEngine Generated", "hi": "DocxEngine निर्मित" },
    "document_center.sop_instructions": { "en": "Standard Operating Procedure for Document Completion", "hi": "दस्तावेज़ पूर्णता के लिए मानक संचालन प्रक्रिया" },
    "document_center.sop_1": { "en": "Click 'Download' on each form card to generate a fresh pre-filled PDF/DOCX via DocxEngine", "hi": "प्रत्येक फॉर्म कार्ड पर 'डाउनलोड' पर क्लिक करके DocxEngine के माध्यम से एक नया पूर्व-भरा PDF/DOCX उत्पन्न करें" },
    "document_center.sop_2": { "en": "Print the form and execute it physically with all required signatures (Candidate, Landowner, Witnesses)", "hi": "फॉर्म प्रिंट करें और सभी आवश्यक हस्ताक्षरों (उम्मीदवार, भूमिस्वामी, गवाह) के साथ भौतिक रूप से निष्पादित करें" },
    "document_center.sop_3": { "en": "Scan the executed document clearly (PDF/PNG/JPG, max 10 MB) and upload using the uploader in each slot", "hi": "निष्पादित दस्तावेज़ को स्पष्ट रूप से स्कैन करें (PDF/PNG/JPG, अधिकतम 10 एमबी) और प्रत्येक स्लॉट में अपलोडर का उपयोग करके अपलोड करें" },
    "document_center.sop_4": { "en": "When all 4 slots show green checkmarks, the dossier is Scrutiny-Ready — Area Office can proceed with physical verification", "hi": "जब सभी 4 स्लॉट हरे चेकमार्क दिखाते हैं, तो डोजियर जांच-तैयार होता है — क्षेत्र कार्यालय भौतिक सत्यापन के साथ आगे बढ़ सकता है" },
    "document_center.form_a_card_title": { "en": "Form-A (Nomination Deed)", "hi": "फॉर्म-A (नामांकन विलेख)" },
    "document_center.form_a_card_desc": { "en": "Statutory nomination instrument generated from Form-A-Template.docx", "hi": "फॉर्म-ए-टेम्पलेट.docx से उत्पन्न वैधानिक नामांकन उपकरण" },
    "document_center.form_v_card_title": { "en": "Form-V (Candidate Bio-Data)", "hi": "फॉर्म-V (उम्मीदवार बायो-डेटा)" },
    "document_center.form_v_card_desc": { "en": "Pre-populated bio-data, education, and identification marks", "hi": "पूर्व-भरा बायो-डेटा, शिक्षा और पहचान चिह्न" },
    "document_center.form_vi_card_title": { "en": "Form-VI (Self-Declaration & Plots)", "hi": "फॉर्म-VI (स्व-घोषणा और प्लॉट)" },
    "document_center.form_vi_card_desc": { "en": "Pre-populated plot schedule with self-declaration & witness section", "hi": "स्व-घोषणा और गवाह अनुभाग के साथ पूर्व-भरा प्लॉट शेड्यूल" },
    "document_center.download_form_a_pdf": { "en": "Download Form-A (PDF)", "hi": "फॉर्म-A डाउनलोड करें (पीडीएफ)" },
    "document_center.download_form_a_docx": { "en": "Download Form-A (Word/DOCX)", "hi": "फॉर्म-A डाउनलोड करें (वर्ड/डॉक्यूएक्स)" },
    "document_center.download_form_v_pdf": { "en": "Download Form-V (PDF)", "hi": "फॉर्म-V डाउनलोड करें (पीडीएफ)" },
    "document_center.download_form_vi_pdf": { "en": "Download Form-VI (PDF)", "hi": "फॉर्म-VI डाउनलोड करें (पीडीएफ)" },
    "document_center.uploaded_count": { "en": "{count} of {total} uploaded", "hi": "{total} में से {count} अपलोड हो चुके" },
    "document_center.complete_title": { "en": "Dossier Complete — Scrutiny Ready", "hi": "डोजियर पूर्ण — जांच के लिए तैयार" },
    "document_center.complete_desc": { "en": "All 4 statutory document slots are filled. Area Office can now proceed with physical scrutiny.", "hi": "सभी 4 वैधानिक दस्तावेज़ स्लॉट भरे गए हैं। क्षेत्र कार्यालय अब भौतिक जांच के साथ आगे बढ़ सकता है।" },
    "document_center.signed_copy_attached": { "en": "Signed Copy Attached", "hi": "हस्ताक्षरित प्रति संलग्न" },
    "document_center.uploaded": { "en": "Uploaded", "hi": "अपलोड हो चुका" },
    "document_center.pending": { "en": "Pending", "hi": "लंबित" },
    "document_center.or_upload_witness": { "en": "Or upload via Witness-Assisted Form-A workflow", "hi": "या गवाह-सहायता फॉर्म-A कार्यप्रवाह के माध्यम से अपलोड करें" },
    "document_center.completeness": { "en": "Completeness: {count}/{total} documents", "hi": "पूर्णता: {total} में से {count} दस्तावेज़" },
    "document_center.stage1_title": { "en": "1. Generate & Execute", "hi": "1. उत्पन्न और निष्पादित" },
    "document_center.stage1_desc": { "en": "Download forms, print, physically sign with all parties", "hi": "फॉर्म डाउनलोड करें, प्रिंट करें, सभी पक्षों के साथ भौतिक रूप से हस्ताक्षर करें" },
    "document_center.stage2_title": { "en": "2. Scan & Upload", "hi": "2. स्कैन और अपलोड" },
    "document_center.stage2_desc": { "en": "Scan executed documents, upload to each slot", "hi": "निष्पादित दस्तावेज़ स्कैन करें, प्रत्येक स्लॉट पर अपलोड करें" },
    "document_center.stage3_title": { "en": "3. Scrutiny Ready", "hi": "3. जांच के लिए तैयार" },
    "document_center.stage3_desc": { "en": "All slots complete → Area Office physical verification", "hi": "सभी स्लॉट पूर्ण → क्षेत्र कार्यालय भौतिक सत्यापन" },
    "document_center.close": { "en": "Close", "hi": "बंद करें" },
    "document_center.upload_success": { "en": "Document uploaded successfully", "hi": "दस्तावेज़ सफलतापूर्वक अपलोड हो गया" },
    "document_center.upload_removed": { "en": "Document removed", "hi": "दस्तावेज़ हटा दिया गया" },
    "select_form_a": { en: "Please select scanned signed Form-A document", hi: "कृपया स्कैन की गई हस्ताक्षरित फॉर्म-A दस्तावेज़ चुनें" },
    "no_active_pool": { en: "No active nominee pool found", hi: "कोई सक्रिय नामिती पूल नहीं मिला" },
    "upload_failed": { en: "Document upload failed", hi: "दस्तावेज़ अपलोड विफल रहा" },
    "link_failed": { en: "Failed to link signed document", hi: "हस्ताक्षरित दस्तावेज़ लिंक करने में विफल" },
    "form_a_attached": { en: "Signed Form-A attached successfully", hi: "हस्ताक्षरित फॉर्म-A सफलतापूर्वक संलग्न" },
    "submission_failed": { en: "Submission failed", hi: "जमा करना विफल रहा" },
    "back_to_dashboard": { en: "Back to Nominee Dashboard", hi: "नामिती डैशबोर्ड पर वापस जाएं" },
    "employment_wizard": { en: "Form-V & Form-VI Employment Application Process", hi: "फॉर्म-V और फॉर्म-VI रोजगार आवेदन प्रक्रिया" },
    "select_nomination": { en: "Select Nomination:", hi: "नामांकन चुनें:" },
    "form_a_pending": { en: "Signed Form-A copy upload pending", hi: "हस्ताक्षरित फॉर्म-A प्रति अपलोड लंबित" },
    "upload_now": { en: "Upload Now", hi: "अभी अपलोड करें" },
    "form_a_required": { en: "Signed Form-A copy required for all nominee pools before employment application can proceed", hi: "रोजगार आवेदन आगे बढ़ने से पहले सभी नामिती पूलों के लिए हस्ताक्षरित फॉर्म-A प्रति आवश्यक" },
    "employment_candidate": { en: "Employment Candidate", hi: "रोजगार उम्मीदवार" },
    "appointment_cleared": { en: "Appointment Cleared", hi: "नियुक्ति मंजूर" },
    "threshold_cleared": { en: "Minimum threshold met ({pooled} / {required} acres)", hi: "न्यूनतम सीमा पूरी हुई ({pooled} / {required} एकड़)" },
    "pooling_in_progress": { en: "Land pooling in progress ({pooled} / {required} acres)", hi: "भूमि एकत्रीकरण चल रहा है ({pooled} / {required} एकड़)" },
    "colliery_project": { en: "Colliery Project", hi: "कोलियरी परियोजना" },
    "pooled_land": { en: "Pooled Land", hi: "एकत्रित भूमि" },
    "application_code": { en: "Application Code", hi: "आवेदन कोड" },
    "in_scrutiny": { en: "In Scrutiny", hi: "जांच में" },
    "pooling_stage": { en: "Pooling Stage", hi: "एकत्रीकरण चरण" },
    "ready_to_apply": { en: "Ready to Apply", hi: "आवेदन के लिए तैयार" },
    "document_center.remove_failed": { en: "Failed to remove document", hi: "दस्तावेज़ हटाने में विफल" },
    "document_center.upload_failed": { en: "Document upload failed", hi: "दस्तावेज़ अपलोड विफल रहा" },
    "document_center.form_a_locked": { en: "Signed Form-A is locked after application intake.", hi: "आवेदन स्वीकृति के बाद हस्ताक्षरित प्रपत्र-A लॉक हो गया है।" },
    "document_center.upload_error": { en: "Failed to sync signed document", hi: "हस्ताक्षरित दस्तावेज़ सिंक करने में विफल" },
    "document_center.remove_error": { en: "Failed to remove signed Form-A", hi: "हस्ताक्षरित प्रपत्र-A हटाने में विफल" },
    "document_center.locked": { en: "Locked", hi: "लॉक" },
    "document_center.form_v_submitted_locked_title": { en: "Signed Form-V & Form-VI Submitted & Locked", hi: "हस्ताक्षरित प्रपत्र-V और प्रपत्र-VI जमा एवं लॉक" },
    "document_center.form_v_submitted_locked_desc": { en: "Your signed Form-V and Form-VI copies are verified and locked. Supporting documents (Age Proof and Affidavit) lock once uploaded or upon application acceptance.", hi: "आपकी हस्ताक्षरित प्रपत्र-V और प्रपत्र-VI प्रतियां सत्यापित एवं लॉक हो चुकी हैं। सहायक दस्तावेज़ (आयु प्रमाण और शपथपत्र) अपलोड होने या आवेदन स्वीकृति के बाद लॉक हो जाएंगे।" },
    "document_center.all_slots_locked_desc": { en: "Your application has entered official verification and all statutory document slots are locked in read-only mode.", hi: "आपका आवेदन आधिकारिक सत्यापन में प्रवेश कर चुका है और सभी वैधानिक दस्तावेज़ स्लॉट केवल-पठन मोड में लॉक हैं।" },
    "document_center.signed_copies_submitted_locked": { en: "Signed copies verified & application submitted (locked)", hi: "हस्ताक्षरित प्रतियां सत्यापित और आवेदन जमा (लॉक)" },
    "document_center.slot_locked_error": { en: "This document slot is locked and cannot be modified.", hi: "यह दस्तावेज़ स्लॉट लॉक है और इसे बदला नहीं जा सकता।" },
    "document_center.slot_locked_no_file": { en: "Submission locked — no document uploaded", hi: "जमा लॉक — कोई दस्तावेज़ अपलोड नहीं किया गया" },
    "document_center.loading_docs": { en: "Loading uploaded documents...", hi: "अपलोड किए गए दस्तावेज़ लोड हो रहे हैं..." },
    "per_contribution_form_a": { en: "Per-Contribution Signed Form-A Status", hi: "प्रति-योगदान हस्ताक्षरित प्रपत्र-A स्थिति" },
    "contribution_pending": { en: "Form-A Pending", hi: "प्रपत्र-A लंबित" },
    "upload_for_contribution": { en: "Upload Form-A", hi: "प्रपत्र-A अपलोड करें" },
    "contribution_attached": { en: "Form-A Attached", hi: "प्रपत्र-A संलग्न" },
    "all_contributions_signed": { en: "All Landowner Contributions Signed", hi: "सभी भूमिस्वामी योगदान हस्ताक्षरित" },
  },

  "admin": {
    "roles.manage_permissions": { "en": "Manage Permissions", "hi": "अनुमतियाँ प्रबंधित करें" },
    "roles.manage_permissions_desc": { "en": "Select the permissions this role should have. Changes apply immediately on save.", "hi": "इस भूमिका के लिए अनुमतियाँ चुनें। परिवर्तन सहेजने पर तुरंत प्रभावी होंगे।" },
    "roles.permissions_btn": { "en": "Permissions", "hi": "अनुमतियाँ" },
    "roles.permissions_selected": { "en": "permission(s) selected", "hi": "अनुमति(यां) चयनित" },
    "roles.save_permissions": { "en": "Save Permissions", "hi": "अनुमतियाँ सहेजें" },
    "profile.metadata_title": { "en": "User Profile | COALRR", "hi": "उपयोगकर्ता प्रोफ़ाइल | COALRR" },
    "roles.delete_confirm": { "en": "Are you sure you want to delete this role?", "hi": "क्या आप वाकई इस भूमिका को हटाना चाहते हैं?" },
    "roles.deleted": { "en": "Role deleted", "hi": "भूमिका हटा दी गई" },
    "roles.title": { "en": "Roles & Permissions", "hi": "भूमिकाएँ एवं अनुमतियाँ" },
    "roles.desc": { "en": "Manage system roles, granular permissions, and group assignments.", "hi": "सिस्टम भूमिकाएँ, सूक्ष्म अनुमतियाँ और समूह असाइनमेंट प्रबंधित करें।" },
    "roles.tab": { "en": "Roles", "hi": "भूमिकाएँ" },
    "roles.section.title": { "en": "System Roles", "hi": "सिस्टम भूमिकाएँ" },
    "roles.table.name": { "en": "Role Name", "hi": "भूमिका नाम" },
    "roles.table.display_name": { "en": "Display Name", "hi": "प्रदर्शन नाम" },
    "roles.table.guard": { "en": "Guard", "hi": "गार्ड" },
    "roles.table.description": { "en": "Description", "hi": "विवरण" },
    "roles.table.system_role": { "en": "System Role", "hi": "सिस्टम भूमिका" },
    "roles.table.created": { "en": "Created", "hi": "बनाया गया" },
    "permissions.delete_confirm": { "en": "Are you sure you want to delete this permission?", "hi": "क्या आप वाकई इस अनुमति को हटाना चाहते हैं?" },
    "permissions.deleted": { "en": "Permission deleted", "hi": "अनुमति हटा दी गई" },
    "permissions.tab": { "en": "Permissions", "hi": "अनुमतियाँ" },
    "permissions.section.title": { "en": "Granular Permissions", "hi": "सूक्ष्म अनुमतियाँ" },
    "permissions.table.permission_key": { "en": "Permission Key", "hi": "अनुमति कुंजी" },
    "permissions.table.display_name": { "en": "Display Name", "hi": "प्रदर्शन नाम" },
    "permissions.table.module": { "en": "Module", "hi": "मॉड्यूल" },
    "permissions.table.group": { "en": "Group", "hi": "समूह" },
    "permissions.table.description": { "en": "Description", "hi": "विवरण" },
    "users.delete_confirm": { "en": "Are you sure you want to delete this user?", "hi": "क्या आप वाकई इस उपयोगकर्ता को हटाना चाहते हैं?" },
    "users.deleted": { "en": "User deleted", "hi": "उपयोगकर्ता हटा दिया गया" },
    "users.disabled": { "en": "User disabled", "hi": "उपयोगकर्ता अक्षम किया गया" },
    "users.activated": { "en": "User activated", "hi": "उपयोगकर्ता सक्रिय किया गया" },
    "users.title": { "en": "User Management", "hi": "उपयोगकर्ता प्रबंधन" },
    "users.desc": { "en": "Manage system users, roles, and access.", "hi": "सिस्टम उपयोगकर्ता, भूमिकाएँ और पहुँच प्रबंधित करें।" },
    "users.table.name": { "en": "Name", "hi": "नाम" },
    "users.table.eis_id": { "en": "EIS / Emp ID", "hi": "ईआईएस / कर्मचारी आईडी" },
    "users.table.username": { "en": "Username", "hi": "उपयोगकर्ता नाम" },
    "users.table.email": { "en": "Email", "hi": "ईमेल" },
    "users.table.mobile": { "en": "Mobile", "hi": "मोबाइल" },
    "users.table.role": { "en": "Role", "hi": "भूमिका" },
    "users.table.designation": { "en": "Designation", "hi": "पदनाम" },
    "users.table.tenant": { "en": "Tenant / Organization", "hi": "टenant / संगठन" },
    "users.table.status": { "en": "Status", "hi": "स्थिति" },
    "users.status.online": { "en": "Online", "hi": "ऑनलाइन" },
    "users.status.unverified": { "en": "Unverified", "hi": "असत्यापित" },
    "users.status.active": { "en": "Active", "hi": "सक्रिय" },
    "users.status.disabled": { "en": "Disabled", "hi": "अक्षम" },
    "users.aria.toggle_status": { "en": "Toggle active status", "hi": "सक्रिय स्थिति टॉगल करें" },
    "users.tabs.verified": { "en": "Verified", "hi": "सत्यापित" },
    "users.tabs.unverified": { "en": "Unverified", "hi": "असत्यापित" },
    "users.stats.total": { "en": "Total Users", "hi": "कुल उपयोगकर्ता" },
    "users.stats.registered": { "en": "Registered accounts", "hi": "पंजीकृत खाते" },
    "users.stats.verified": { "en": "Verified / Active", "hi": "सत्यापित / सक्रिय" },
    "users.stats.approved": { "en": "Approved users", "hi": "अनुमोदित उपयोगकर्ता" },
    "users.stats.pending": { "en": "Pending Verification", "hi": "सत्यापन लंबित" },
    "users.stats.awaiting": { "en": "Awaiting approval", "hi": "अनुमोदन की प्रतीक्षा" },
    "common.na": { "en": "N/A", "hi": "लागू नहीं" },
    "users.access": { "en": "Access", "hi": "पहुँच" },
    "users.access_manage": { "en": "Manage Access — {name}", "hi": "पहुँच प्रबंधित करें — {name}" },
    "users.access_desc": { "en": "Assign roles or direct permissions to this user. Role-based permissions inherit automatically.", "hi": "इस उपयोगकर्ता को भूमिकाएँ या सीधी अनुमतियाँ असाइन करें। भूमिका-आधारित अनुमतियाँ स्वचालित रूप से विरासत में मिलती हैं।" },
    "users.tab_roles": { "en": "Roles", "hi": "भूमिकाएँ" },
    "users.tab_permissions": { "en": "Direct Permissions", "hi": "सीधी अनुमतियाँ" },
    "users.no_roles": { "en": "No roles found.", "hi": "कोई भूमिका नहीं मिली।" },
    "users.system": { "en": "System", "hi": "सिस्टम" },
    "users.role_selected": { "en": "{count} role selected", "hi": "{count} भूमिका चयनित" },
    "users.permission_selected": { "en": "{count} permission selected", "hi": "{count} अनुमति चयनित" },
    "users.save_roles": { "en": "Save Roles", "hi": "भूमिकाएँ सहेजें" },
    "users.save_permissions": { "en": "Save Permissions", "hi": "अनुमतियाँ सहेजें" },
    "users.saving": { "en": "Saving…", "hi": "सहेजा जा रहा है…" },
    "users.roles_updated": { "en": "Roles updated for {name}", "hi": "{name} के लिए भूमिकाएँ अपडेट की गईं" },
    "users.permissions_updated": { "en": "Permissions updated for {name}", "hi": "{name} के लिए अनुमतियाँ अपडेट की गईं" },
    "users.review_approve": { "en": "Review & Approve", "hi": "समीक्षा और अनुमोदन" },
    "users.review_title": { "en": "Review ECL Officer Registration", "hi": "ईसीएल अधिकारी पंजीकरण की समीक्षा" },
    "users.review_desc": { "en": "Verify applicant credentials, posting jurisdiction, and assign operational roles.", "hi": "आवेदक के क्रेडेंशियल, पोस्टिंग अधिकार क्षेत्र और परिचालन भूमिकाएँ सत्यापित करें।" },
    "users.pending_verification": { "en": "Pending Verification", "hi": "सत्यापन लंबित" },
    "users.assign_roles": { "en": "Assign Canonical System Roles", "hi": "मानक सिस्टम भूमिकाएँ असाइन करें" },
    "users.assign_roles_desc": { "en": "Select official authorization roles to grant upon activation.", "hi": "सक्रियण पर आधिकारिक प्राधिकरण भूमिकाएँ चुनें।" },
    "users.reject_title": { "en": "Reject Registration Application", "hi": "पंजीकरण आवेदन अस्वीकार करें" },
    "users.reject_desc": { "en": "Please provide the justification for rejecting this application. This remark will be permanently logged in the statutory audit trail.", "hi": "कृपया इस आवेदन को अस्वीकार करने का औचित्य प्रदान करें। यह टिप्पणी स्थायी रूप से वैधानिक ऑडिट ट्रेल में लॉग की जाएगी।" },
    "users.reject_placeholder": { "en": "e.g., Staff credentials could not be physically verified against ECL HRMS master roll.", "hi": "उदा., कर्मचारी क्रेडेंशियल ईसीएल एचआरएमएस मास्टर रोल के खिलाफ भौतिक रूप से सत्यापित नहीं किए जा सके।" },
    "users.reject_registration": { "en": "Reject Registration...", "hi": "पंजीकरण अस्वीकार करें..." },
    "users.approve_activate": { "en": "Approve & Activate Account", "hi": "खाता अनुमोदित और सक्रिय करें" },
    "users.back_to_review": { "en": "Back to Review", "hi": "समीक्षा पर वापस" },
    "users.confirm_rejection": { "en": "Confirm Rejection", "hi": "अस्वीकार करें पुष्टि करें" },
    "users.select_role_error": { "en": "Please select at least one role to grant before approving.", "hi": "अनुमोदन करने से पहले कम से कम एक भूमिका चुनें।" },
    "users.approved_success": { "en": "Official account approved and activated for {name}", "hi": "{name} के लिए आधिकारिक खाता अनुमोदित और सक्रिय किया गया" },
    "users.approve_failed": { "en": "Failed to approve registration", "hi": "पंजीकरण को अनुमोदित करने में विफल" },
    "users.reject_reason_required": { "en": "Please specify a rejection reason for the statutory audit trail.", "hi": "कृपया वैधानिक ऑडिट ट्रेल के लिए अस्वीकृति का कारण निर्दिष्ट करें।" },
    "users.reject_failed": { "en": "Failed to reject registration", "hi": "पंजीकरण को अस्वीकार करने में विफल" },
    "users.rejected_success": { "en": "Registration application rejected for {name}", "hi": "{name} के लिए पंजीकरण आवेदन अस्वीकृत कर दिया गया" },
    "common.not_specified": { "en": "Not specified", "hi": "निर्दिष्ट नहीं" },
    "users.scope": { "en": "Scope", "hi": "स्कोप" },
    "users.scope_assign_title": { "en": "Assign Organizational Scope", "hi": "संगठनात्मक स्कोप असाइन करें" },
    "users.scope_title": { "en": "Assign Scope", "hi": "स्कोप असाइन करें" },
    "users.scope_desc": { "en": "Assign organizational scope for {name}.", "hi": "{name} के लिए संगठनात्मक स्कोप असाइन करें।" },
    "users.current_hq": { "en": "Currently HQ", "hi": "वर्तमान में मुख्यालय" },
    "users.current_area": { "en": "Currently Area: {area}", "hi": "वर्तमान में क्षेत्र: {area}" },
    "users.current_mine": { "en": "Currently Mine: {mine}", "hi": "वर्तमान में खदान: {mine}" },
    "users.scope_level": { "en": "Scope Level", "hi": "स्कोप स्तर" },
    "users.hq": { "en": "Headquarters (All Access)", "hi": "मुख्यालय (सभी पहुंच)" },
    "users.area_level": { "en": "Area Level", "hi": "क्षेत्र स्तर" },
    "users.unit_mine_level": { "en": "Unit / Mine Level", "hi": "यूनिट / खदान स्तर" },
    "users.area": { "en": "Area", "hi": "क्षेत्र" },
    "users.mine_unit": { "en": "Mine / Unit", "hi": "खदान / यूनिट" },
    "users.select_area": { "en": "Select Area", "hi": "क्षेत्र चुनें" },
    "users.select_mine": { "en": "Select Mine", "hi": "खदान चुनें" },
    "users.confirm_assignment": { "en": "Confirm Assignment", "hi": "असाइनमेंट पुष्टि करें" },
    "nominee.select_form_a": { "en": "Please select the scanned signed Form-A document", "hi": "कृपया स्कैन किए गए हस्ताक्षरित फॉर्म-A दस्तावेज़ चुनें" },
    "nominee.no_active_pool": { "en": "No active nomination pool found", "hi": "कोई सक्रिय नामांकन पूल नहीं मिला" },
    "nominee.upload_failed": { "en": "Failed to upload document", "hi": "दस्तावेज़ अपलोड करने में विफल" },
    "nominee.link_failed": { "en": "Failed to link signed document", "hi": "हस्ताक्षरित दस्तावेज़ लिंक करने में विफल" },
    "nominee.form_a_attached": { "en": "Physically signed Form-A and witness details successfully attached!", "hi": "भौतिक रूप से हस्ताक्षरित फॉर्म-A और गवाह विवरण सफलतापूर्वक संलग्न किए गए!" },
    "nominee.submission_failed": { "en": "Submission failed", "hi": "जमा करने में विफल" },
    "nominee.back_to_dashboard": { "en": "Back to Nominee Dashboard", "hi": "नामांकित डैशबोर्ड पर वापस जाएं" },
    "nominee.employment_wizard": { en: "Form-V & Form-VI Employment Application", hi: "Form-V एवं Form-VI रोज़गार आवेदन प्रक्रिया" },
    "nominee.select_nomination": { "en": "Select Nomination:", "hi": "नामांकन चुनें:" },
    "nominee.form_a_pending": { "en": "Form-A Signed Copy Pending Upload", "hi": "फॉर्म-A हस्ताक्षरित प्रति अपलोड लंबित" },
    "nominee.upload_now": { "en": "Upload Now", "hi": "अभी अपलोड करें" },
    "nominee.form_a_required": { "en": "Employment application cannot proceed until all nomination pools have a signed Form-A copy attached.", "hi": "सभी नामांकन पूलों में हस्ताक्षरित फॉर्म-A प्रति संलग्न होने तक रोजगार आवेदन आगे नहीं बढ़ सकता।" },
    "nominee.employment_candidate": { "en": "Employment Nominee Candidate", "hi": "रोजगार नामांकित उम्मीदवार" },
    "nominee.appointment_cleared": { "en": "Official Appointment Cleared", "hi": "आधिकारिक नियुक्ति मंजूर" },
    "nominee.threshold_cleared": { "en": "Threshold Cleared ({pooled} / {required} Acres)", "hi": "सीमा मंजूर ({pooled} / {required} एकड़)" },
    "nominee.pooling_in_progress": { "en": "Pooling In Progress ({pooled} / {required} Acres)", "hi": "पूलिंग प्रगति पर है ({pooled} / {required} एकड़)" },
    "nominee.colliery_project": { "en": "Colliery Project", "hi": "कोलियरी परियोजना" },
    "nominee.pooled_land": { "en": "Pooled Land Holding", "hi": "पूल की गई भूमि होल्डिंग" },
    "nominee.application_code": { "en": "Application Code", "hi": "आवेदन कोड" },
    "nominee.job_serial": { "en": "Job Serial Number", "hi": "नौकरी क्रम संख्या" },
    "nominee.pending_sanction": { "en": "Pending Sanction", "hi": "अनुमोदन लंबित" },
    "nominee.statutory_acreage": { "en": "Statutory Acreage Meter", "hi": "वैधानिक एकड़ मीटर" },
    "nominee.required_acres": { "en": "Required: {value} Acres", "hi": "आवश्यक: {value} एकड़" },
    "nominee.requirement_met": { "en": "Requirement Met", "hi": "आवश्यकता पूरी हुई" },
    "nominee.acres_remaining": { "en": "{value} Acres Remaining", "hi": "{value} एकड़ शेष" },
    "nominee.land_ownership_question": { "en": "Do you also own land acquired by Eastern Coalfields Limited?", "hi": "क्या आप पूर्वी कोलफील्ड्स लिमिटेड द्वारा अधिग्रहित भूमि के मालिक भी हैं?" },
    "nominee.land_ownership_desc": { "en": "Nominees who also hold an ownership share in acquired land can file a statutory Form-I claim directly with their Title Deed / Parcha — no prior share registration or PAN pre-entry required.", "hi": "जो नामांकित व्यक्ति अधिग्रहित भूमि में स्वामित्व हिस्सेदारी रखते हैं, वे अपने शीर्षक विलेख / पर्चा के साथ सीधे फॉर्म-I दावा दायर कर सकते हैं — किसी पूर्व शेयर पंजीकरण या PAN पूर्व-एंट्री की आवश्यकता नहीं है।" },
    "nominee.file_form_i_claim": { "en": "+ File Form-I Claim", "hi": "+ फॉर्म-I दावा दाखिल करें" },
    "nominee.persona_action_required": { "en": "Mandatory Nominee Persona Action Required", "hi": "अनिवार्य नामांकित व्यक्ति व्यक्तित्व कार्रवाई आवश्यक" },
    "nominee.persona_action_desc": { "en": "Nomination goal reached (2.0000 Acres). Candidate {name} must log into their own separate Citizen Account to submit the official Employment Application.", "hi": "नामांकन लक्ष्य पूरा हुआ (2.0000 एकड़)। उम्मीदवार {name} को आधिकारिक रोजगार आवेदन जमा करने के लिए अपने अलग नागरिक खाते में लॉग इन करना होगा।" },
    "nominee.candidate_login_required": { "en": "Candidate Login Required", "hi": "उम्मीदवार लॉगिन आवश्यक" },
    "nominee.form_a_required_title": { "en": "Form-A Signed Copy Required", "hi": "फॉर्म-A हस्ताक्षरित प्रति आवश्यक" },
    "nominee.action_required": { "en": "Action Required", "hi": "कार्रवाई आवश्यक" },
    "nominee.form_a_first_desc": { "en": "Complete Form-A upload first before starting the application. A physically signed and witnessed Form-A copy must be attached to the nomination pool to unlock the Employment Application (Form-V & VI).", "hi": "आवेदन शुरू करने से पहले पहले फॉर्म-A अपलोड पूरा करें। नामांकन पूल को रोजगार आवेदन (फॉर्म-V और VI) अनलॉक करने के लिए एक भौतिक रूप से हस्ताक्षरित और गवाहित फॉर्म-A प्रति संलग्न की जानी चाहिए।" },
    "nominee.upload_signed_form_a": { "en": "Upload Signed Form-A", "hi": "हस्ताक्षरित फॉर्म-A अपलोड करें" },
    "nominee.all_pools_require_form_a": { "en": "All Nomination Pools Require Signed Form-A", "hi": "सभी नामांकन पूलों को हस्ताक्षरित फॉर्म-A की आवश्यकता है" },
    "nominee.pending": { "en": "Pending", "hi": "लंबित" },
    "nominee.all_pools_desc": { "en": "All nomination pools must have a signed Form-A uploaded first before starting the Employment Application (Form-V & VI). Please upload the remaining {count} Form-A document(s) above.", "hi": "रोजगार आवेदन (फॉर्म-V और VI) शुरू करने से पहले सभी नामांकन पूलों में हस्ताक्षरित फॉर्म-A अपलोड होना चाहिए। कृपया ऊपर शेष {count} फॉर्म-A दस्तावेज़ अपलोड करें।" },
    "nominee.start_application": { "en": "Start Application ({forms})", "hi": "आवेदन शुरू करें ({forms})" },
    "nominee.threshold_met": { "en": "Statutory Threshold Met (2.00+ Acres)", "hi": "वैधानिक सीमा पूरी हुई (2.00+ एकड़)" },
    "nominee.ready_to_apply": { "en": "Ready to Apply", "hi": "आवेदन करने के लिए तैयार" },
    "nominee.application_submitted": { "en": "Application Submitted ({code})", "hi": "आवेदन जमा किया गया ({code})" },
    "nominee.submitted_on": { "en": "Submitted on {date}", "hi": "{date} को जमा किया गया" },
    "nominee.verification_underway": { "en": "Physical verification and scrutiny underway at ECL Land Cell.", "hi": "ईसीएल भूमि सेल पर भौतिक सत्यापन और जांच जारी है।" },
    "nominee.statutory_progress_tracker": { "en": "Statutory Application Progress Tracker", "hi": "वैधानिक आवेदन प्रगति ट्रैकर" },
    "nominee.progress_tracker_desc": { "en": "Real-time milestone progression across ECL Unit, Area, Headquarters, and Medical Board", "hi": "ईसीएल यूनिट, क्षेत्र, मुख्यालय और मेडिकल बोर्ड में वास्तविक समय में मील के पत्थर की प्रगति" },
    "nominee.step1_title": { "en": "Nominated", "hi": "नामांकित" },
    "nominee.step1_subtitle": { "en": "Form-A Land Pooling", "hi": "फॉर्म-A भूमि पूलिंग" },
    "nominee.step1_desc": { "en": "Landowner Form-A nomination & 2.00 Acre threshold", "hi": "भूमिस्वामी फॉर्म-A नामांकन और 2.00 एकड़ सीमा" },
    "nominee.step2_title": { "en": "Scrutiny Passed", "hi": "जांच पारित" },
    "nominee.step2_subtitle": { "en": "Unit & Area Office", "hi": "यूनिट और क्षेत्र कार्यालय" },
    "nominee.step2_desc": { "en": "Title verification & land loser lineage clearance", "hi": "शीर्षक सत्यापन और भूमि हारे वंशावली मंजूरी" },
    "nominee.step3_title": { "en": "Medical Board", "hi": "चिकित्सा बोर्ड" },
    "nominee.step3_subtitle": { "en": "Colliery Hospital", "hi": "कोलियरी अस्पताल" },
    "nominee.step3_desc": { "en": "Medical Fitness Standard A-1 examination", "hi": "चिकित्सा फिटनेस मानक ए-1 परीक्षा" },
    "nominee.step4_title": { "en": "Form-C Sanctioned", "hi": "फॉर्म-C मंजूर" },
    "nominee.step4_subtitle": { "en": "CMD & HQ Approval", "hi": "सीएमडी और मुख्यालय अनुमोदन" },
    "nominee.step4_desc": { "en": "21-day public notice cleared & statutory sanction", "hi": "21-दिवसीय सार्वजनिक सूचना मंजूर और वैधानिक स्वीकृति" },
    "nominee.step5_title": { "en": "Appointed", "hi": "नियुक्त" },
    "nominee.step5_subtitle": { "en": "Permanent Employment", "hi": "स्थायी रोजगार" },
    "nominee.step5_desc": { "en": "Official Appointment Letter & locked Job Serial", "hi": "आधिकारिक नियुक्ति पत्र और लॉक किया गया जॉब सीरियल" },
    "nominee.sections_unlocked": { "en": "Sections 2–4 Unlocked After Application", "hi": "आवेदन के बाद अनुभाग 2-4 अनलॉक" },
    "nominee.sections_unlocked_desc": { "en": "The Statutory Checklist, Medical Board status, and Appointment Order sections will appear once you submit your Employment Application (Form-V & VI).", "hi": "आपके रोजगार आवेदन (फॉर्म-V और VI) जमा करने के बाद वैधानिक चेकलिस्ट, चिकित्सा बोर्ड स्थिति और नियुक्ति आदेश अनुभाग दिखाई देंगे।" },
    "nominee.form_a_physical_execution": { "en": "1. Form-A Physical Execution", "hi": "1. फॉर्म-A भौतिक निष्पादन" },
    "nominee.docx_engine": { "en": "DocxEngine", "hi": "डॉक्सएंजिन" },
    "nominee.form_a_prefilled_desc": { "en": "Pre-filled statutory nomination deed generated dynamically from Form-A-Template.docx", "hi": "फॉर्म-ए-टेम्पलेट.docx से गतिशील रूप से उत्पन्न पूर्व-भरा वैधानिक नामांकन विलेख" },
    "nominee.signed_copy_attached": { "en": "Signed Copy Attached", "hi": "हस्ताक्षरित प्रति संलग्न" },
    "nominee.awaiting_physical_upload": { "en": "Awaiting Physical Upload", "hi": "भौतिक अपलोड की प्रतीक्षा" },
    "nominee.docx_template": { "en": "Form-A-Template.docx", "hi": "फॉर्म-ए-टेम्पलेट.docx" },
    "nominee.form_a_downloaded": { "en": "Form-A Digitally Archived", "hi": "फॉर्म-A डिजिटल रूप से संग्रहीत" },
    "nominee.view_uploaded_copy": { "en": "View Uploaded Copy", "hi": "अपलोड की गई प्रति देखें" },
    "nominee.download_form_a_pdf": { "en": "Download Form-A (PDF)", "hi": "फॉर्म-A डाउनलोड करें (पीडीएफ)" },
    "nominee.acknowledgment_slip": { "en": "Acknowledgment Slip (PDF)", "hi": "स्वीकारोक्ति पर्ची (पीडीएफ)" },
    "nominee.download_form_a_docx": { "en": "Download Form-A (Word/DOCX)", "hi": "फॉर्म-A डाउनलोड करें (वर्ड/डॉक्यूएक्स)" },
    "nominee.document_center": { "en": "Document Center", "hi": "दस्तावेज़ केंद्र" },
    "nominee.replace_signed_copy": { "en": "Replace Signed Copy", "hi": "हस्ताक्षरित प्रति बदलें" },
    "nominee.upload_signed_copy": { "en": "Upload Signed Copy", "hi": "हस्ताक्षरित प्रति अपलोड करें" },
    "nominee.no_nomination_pool": { "en": "No nomination pool record linked", "hi": "कोई नामांकन पूल रिकॉर्ड लिंक नहीं है" },
    "nominee.candidate_statutory_checklist": { "en": "2. Candidate Statutory Checklist", "hi": "2. उम्मीदवार वैधानिक चेकलिस्ट" },
    "nominee.checklist_desc": { "en": "Mandatory statutory certificates required for ECL Colliery intake", "hi": "ईसीएल कोलियरी सेवन के लिए अनिवार्य वैधानिक प्रमाणपत्र" },
    "nominee.checklist_cert_desc": { "en": "Ensure your Age proof, Land Loser Affidavit, and Character certificates comply with ECL Human Resource statutory standards before the scrutiny deadline.", "hi": "जांच की अंतिम तिथि से पहले अपनी आयु प्रमाण, भूमि हारे हलफनामा और चरित्र प्रमाणपत्र ईसीएल मानव संसाधन वैधानिक मानकों का अनुपालन सुनिश्चित करें।" },
    "nominee.review_requirements": { "en": "Review requirements & guidelines", "hi": "आवश्यकताओं और दिशानिर्देशों की समीक्षा करें" },
    "nominee.view_checklist_details": { "en": "View Checklist Details", "hi": "चेकलिस्ट विवरण देखें" },
    "nominee.medical_board_fitness": { "en": "3. Medical Board & Fitness Status", "hi": "3. चिकित्सा बोर्ड और फिटनेस स्थिति" },
    "nominee.medical_exam_desc": { "en": "Coal Mines Regulations Medical Examination (Standard A-1)", "hi": "कोयला खदान विनियमन चिकित्सा परीक्षा (मानक ए-1)" },
    "nominee.fit_standard_a1": { "en": "Fit Standard A-1", "hi": "मानक ए-1 फिट" },
    "nominee.board_schedule_scheduled": { "en": "Board Schedule Scheduled", "hi": "बोर्ड शेड्यूल निर्धारित" },
    "nominee.medical_exam_requirement": { "en": "Candidates must undergo statutory initial medical examination at the designated Colliery Central Hospital (Sanctoria / Kalla) under Form-O of the Coal Mines Regulations.", "hi": "उम्मीदवारों को नामित कोलियरी केंद्रीय अस्पताल (सैंटोरिया / कल्ला) में कोयला खदान विनियमनों के तहत फॉर्म-ओ में वैधानिक प्रारंभिक चिकित्सा परीक्षा से गुजरना होगा।" },
    "nominee.designated_hospital": { "en": "Designated Hospital:", "hi": "नामित अस्पताल:" },
    "nominee.standard_required": { "en": "Standard Required:", "hi": "आवश्यक मानक:" },
    "nominee.board_schedule": { "en": "Board Schedule:", "hi": "बोर्ड शेड्यूल:" },
    "nominee.appointment_order_job_serial": { "en": "4. Appointment Order & Job Serial", "hi": "4. नियुक्ति आदेश और जॉब सीरियल" },
    "nominee.appointment_sanction_desc": { "en": "Official Appointment Sanction and Locked Entitlement Serial", "hi": "आधिकारिक नियुक्ति मंजूरी और लॉक किया गया पात्रता सीरियल" },
    "nominee.sanctioned_issued": { "en": "Sanctioned & Issued", "hi": "मंजूर और जारी" },
    "nominee.queue_position_active": { "en": "Queue Position Active", "hi": "कतार स्थिति सक्रिय" },
    "nominee.permanent_job_serial": { "en": "Permanent Job Serial:", "hi": "स्थायी जॉब सीरियल:" },
    "nominee.cadre_designation": { "en": "Cadre & Designation:", "hi": "कैडर और पदनाम:" },
    "nominee.sanction_authority": { "en": "Sanction Authority:", "hi": "मंजूरी प्राधिकरण:" },
    "nominee.appointment_letter_desc": { "en": "Following 21-day transparent website publication with zero sustained objections and Chairman-cum-Managing Director (CMD) sanction, your permanent serial number and official appointment letter will be issued here.", "hi": "अध्यक्ष-सह-प्रबंध निदेशक (सीएमडी) मंजूरी के बाद 21-दिवसीय पारदर्शी वेबसाइट प्रकाशन के साथ शून्य स्थायी आपत्तियों के बाद, आपका स्थायी सीरियल नंबर और आधिकारिक नियुक्ति पत्र यहां जारी किया जाएगा।" },
    "nominee.download_appointment_order": { "en": "Download Official Appointment Order (PDF)", "hi": "आधिकारिक नियुक्ति आदेश डाउनलोड करें (पीडीएफ)" },
    "nominee.gate_status": { "en": "Gate Status: Awaiting HQ Sanction", "hi": "गेट स्थिति: मुख्यालय मंजूरी की प्रतीक्षा" },
    "nominee.sop_step_5": { "en": "SOP Step 5", "hi": "एसओपी चरण 5" },
    "nominee.helpline_cell": { "en": "Employment Assistance Cell", "hi": "रोजगार सहायता सेल" },
    "nominee.candidate_support": { "en": "For candidate support, call toll-free {helpline} ({timing})", "hi": "उम्मीदवार सहायता के लिए, टोल-फ्री {helpline} ({समय}) पर कॉल करें" },
    "nominee.upload_signed_form_a_modal": { "en": "Upload Physically Signed Form-A", "hi": "भौतिक रूप से हस्ताक्षरित फॉर्म-A अपलोड करें" },
    "nominee.attach_form_a_desc": { "en": "Attach the scanned Form-A legal instrument signed by Candidate ({name}), Landowner, and 2 independent witnesses.", "hi": "उम्मीदवार ({name}), भूमिस्वामी और 2 स्वतंत्र गवाहों द्वारा हस्ताक्षरित फॉर्म-A कानूनी उपकरण की स्कैन की गई प्रति संलग्न करें।" },
    "nominee.select_scanned_form_a": { "en": "Select scanned signed Form-A document", "hi": "स्कैन किए गए हस्ताक्षरित फॉर्म-A दस्तावेज़ का चयन करें" },
    "nominee.pdf_png_jpg_limit": { "en": "PDF, PNG, or JPG up to 10 MB", "hi": "10 एमबी तक पीडीएफ, पीएनजी या जेपीजी" },
    "nominee.witness1_name": { "en": "Witness 1 Name", "hi": "गवाह 1 का नाम" },
    "nominee.witness_full_name": { "en": "Full Name", "hi": "पूरा नाम" },
    "nominee.witness1_contact": { "en": "Witness 1 Contact / Aadhaar", "hi": "गवाह 1 संपर्क / आधार" },
    "nominee.witness_phone_last4": { "en": "Phone or Last 4", "hi": "फोन या अंतिम 4" },
    "nominee.witness2_name": { "en": "Witness 2 Name", "hi": "गवाह 2 का नाम" },
    "nominee.witness2_contact": { "en": "Witness 2 Contact / Aadhaar", "hi": "गवाह 2 संपर्क / आधार" },
    "nominee.cancel": { "en": "Cancel", "hi": "रद्द करें" },
    "nominee.upload_attach_form_a": { "en": "Upload & Attach Form-A", "hi": "फॉर्म-A अपलोड और संलग्न करें" },
    "nominee.candidate_statutory_intake_checklist": { "en": "Candidate Statutory Intake Checklist", "hi": "उम्मीदवार वैधानिक सेवन चेकलिस्ट" },
    "nominee.every_document_required": { "en": "Every document required for physical scrutiny at ECL Personnel Office", "hi": "ईसीएल कार्मिक कार्यालय में भौतिक जांच के लिए आवश्यक प्रत्येक दस्तावेज़" },
    "nominee.matriculation_certificate": { "en": "Matriculation / Class 10th Certificate", "hi": "मैट्रिकुलेशन / कक्षा 10 वीं प्रमाणपत्र" },
    "nominee.matriculation_verified": { "en": "Verified", "hi": "सत्यापित" },
    "nominee.matriculation_desc": { "en": "Serves as conclusive proof of age and minimum educational qualification.", "hi": "आयु और न्यूनतम शैक्षणिक योग्यता का निर्णायक प्रमाण के रूप में कार्य करता है।" },
    "nominee.land_loser_affidavit": { "en": "Land Loser Non-Employment Affidavit", "hi": "भूमि हारे गैर-रोजगार हलफनामा" },
    "nominee.land_loser_affidavit_desc": { "en": "Executed on ₹100 Non-Judicial Stamp Paper declaring no other family member has obtained employment against this holding.", "hi": "₹100 गैर-न्यायिक स्टैम्प पेपर पर निष्पादित, घोषणा करता है कि इस होल्डिंग के खिलाफ कोई अन्य परिवार के सदस्य ने रोजगार प्राप्त नहीं किया है।" },
    "nominee.police_verification_form": { "en": "Police Verification Form", "hi": "पुलिस सत्यापन फॉर्म" },
    "nominee.pending_station_report": { "en": "Pending Station Report", "hi": "स्टेशन रिपोर्ट लंबित" },
    "nominee.police_verification_desc": { "en": "Character & Antecedents certificate verified by local Police Station.", "hi": "स्थानीय पुलिस स्टेशन द्वारा सत्यापित चरित्र और पूर्ववृत्त प्रमाणपत्र।" },
    "nominee.medical_fitness_a1": { "en": "Medical Fitness Standard A-1", "hi": "चिकित्सा फिटनेस मानक ए-1" },
    "nominee.medical_fitness_fit": { "en": "Fit for Underground", "hi": "भूगर्भीय कार्य के लिए फिट" },
    "nominee.medical_clearance_desc": { "en": "Clearance certificate from ECL Central Hospital Medical Board.", "hi": "ईसीएल केंद्रीय अस्पताल चिकित्सा बोर्ड से मंजूरी प्रमाणपत्र।" },
    "nominee.close_checklist": { "en": "Close Checklist", "hi": "चेकलिस्ट बंद करें" },
    "nominee.colliery_medical_board": { "en": "Colliery Medical Board Examination Instructions", "hi": "कोलियरी चिकित्सा बोर्ड परीक्षा निर्देश" },
    "nominee.medical_board_protocol": { "en": "Protocol for Candidate Initial Medical Examination under CMR 2017", "hi": "सीएमआर 2017 के तहत उम्मीदवार प्रारंभिक चिकित्सा परीक्षा के लिए प्रोटोकॉल" },
    "nominee.reporting_venue_timings": { "en": "Reporting Venue & Timings", "hi": "रिपोर्टिंग स्थान और समय" },
    "nominee.reporting_venue_desc": { "en": "ECL Central Hospital, Sanctoria, P.O. Dishergarh, Dist. Paschim Bardhaman, West Bengal. Reporting time: 08:30 AM sharp on scheduled examination date.", "hi": "ईसीएल केंद्रीय अस्पताल, सैंटोरिया, पो. दिशेरगढ़, जिला पश्चिम बर्धमान, पश्चिम बंगाल। रिपोर्टिंग समय: निर्धारित परीक्षा तिथि पर सुबह 08:30 बजे।" },
    "nominee.requirements_bring": { "en": "Requirements to bring on the day:", "hi": "दिन के लिए लाने वाली आवश्यकताएं:" },
    "nominee.pan_aadhaar": { "en": "Original PAN Card and Aadhaar Card.", "hi": "मूल पैन कार्ड और आधार कार्ड।" },
    "nominee.passport_photos": { "en": "4 recent passport-size color photographs.", "hi": "4 हाल के पासपोर्ट आकार की रंगीन तस्वीरें।" },
    "nominee.form_a_receipt": { "en": "Pre-filled Form-A nomination receipt.", "hi": "पूर्व-भरा फॉर्म-A नामांकन रसीद।" },
    "nominee.fasting_state": { "en": "Candidate must report in fasting state (12 hours) for blood and sugar testing.", "hi": "उम्मीदवार को रक्त और शर्करा परीक्षण के लिए उपवास की स्थिति (12 घंटे) में रिपोर्ट करना होगा।" },
    "nominee.understood": { "en": "Understood", "hi": "समझ गया" },

    "audit.desc": { en: "Review chronological system activity, user actions, and compliance records.", hi: "कालानुक्रमिक प्रणाली गतिविधि, उपयोगकर्ता कार्रवाइयों और अनुपालन अभिलेखों की समीक्षा करें।" },
    "audit.loading": { en: "Loading audit logs...", hi: "ऑडिट अभिलेख लोड हो रहे हैं..." },
    "audit.metadata_desc": { en: "Official chronological record of administrative and statutory actions across COALRR.", hi: "COALRR में प्रशासनिक और वैधानिक कार्रवाइयों का आधिकारिक कालानुक्रमिक अभिलेख।" },
    "audit.metadata_title": { en: "Audit Logs | COALRR Administration", hi: "ऑडिट अभिलेख | COALRR प्रशासन" },
    "audit.title": { en: "Audit Logs", hi: "ऑडिट अभिलेख" },
    "dashboard.active_roles": { en: "Active Roles", hi: "सक्रिय भूमिकाएँ" },
    "dashboard.active_roles_desc": { en: "Configured operational roles and permissions", hi: "निर्धारित परिचालन भूमिकाएँ और अनुमतियाँ" },
    "dashboard.desc": { en: "Manage operational users, roles, master registers, and system settings.", hi: "परिचालन उपयोगकर्ताओं, भूमिकाओं, मास्टर पंजियों और प्रणाली सेटिंग्स का प्रबंधन करें।" },
    "dashboard.title": { en: "Administration Overview", hi: "प्रशासन अवलोकन" },
    "dashboard.total_users": { en: "Total Users", hi: "कुल उपयोगकर्ता" },
    "dashboard.total_users_delta": { en: "Registered operational accounts", hi: "पंजीकृत परिचालन खाते" },
    "errors.load_master_table": { en: "Failed to load master register", hi: "मास्टर पंजी लोड करने में विफल" },
    "errors.load_roles": { en: "Failed to load roles and permissions", hi: "भूमिकाएँ और अनुमतियाँ लोड करने में विफल" },
    "errors.load_settings": { en: "Failed to load system settings", hi: "प्रणाली सेटिंग्स लोड करने में विफल" },
    "errors.load_users": { en: "Failed to load user directory", hi: "उपयोगकर्ता निर्देशिका लोड करने में विफल" },
    "localization.desc": { en: "Manage supported languages and official multilingual labels across all sections.", hi: "सभी अनुभागों में समर्थित भाषाओं और आधिकारिक बहुभाषी लेबलों का प्रबंधन करें।" },
    "localization.metadata_title": { en: "Language & Translation Management | COALRR", hi: "भाषा और अनुवाद प्रबंधन | COALRR" },
    "localization.tab_languages": { en: "Languages", hi: "भाषाएँ" },
    "localization.tab_translations": { en: "Translations", hi: "अनुवाद" },
    "localization.title": { en: "Localization & Translations", hi: "स्थानीयकरण एवं अनुवाद" },
    "master_data.desc": { en: "Inspect and maintain authoritative reference tables, areas, collieries, and statutory lookups.", hi: "आधिकारिक संदर्भ तालिकाओं, क्षेत्रों, कोलियरियों और वैधानिक पंजियों का निरीक्षण और रखरखाव करें।" },
    "master_data.title": { en: "Master Data Registers", hi: "मास्टर डेटा पंजियाँ" },

          },
          "auth": {
    "reset.confirm_password": { "en": "Confirm Password", "hi": "पासवर्ड की पुष्टि करें" },
    "reset.create_new_password": { "en": "Create New Password", "hi": "नया पासवर्ड बनाएं" },
    "reset.enter_new_password": { "en": "Enter New Password", "hi": "नया पासवर्ड दर्ज करें" },
    "reset.invalid_token": { "en": "Invalid or expired reset token", "hi": "अमान्य या समाप्त रीसेट टोकन" },
    "reset.new_password": { "en": "New Password", "hi": "नया पासवर्ड" },
    "reset.password_reset_success": { "en": "Password reset successful", "hi": "पासवर्ड रीसेट सफल" },
    "reset.password_reset_success_desc": { "en": "Your password has been reset successfully. You can now log in with your new password.", "hi": "आपका पासवर्ड सफलतापूर्वक रीसेट हो गया है। अब आप अपने नए पासवर्ड से लॉग इन कर सकते हैं।" },
    "reset.password_too_short": { "en": "Password is too short", "hi": "पासवर्ड बहुत छोटा है" },
    "reset.passwords_mismatch": { "en": "Passwords do not match", "hi": "पासवर्ड मेल नहीं खाते" },
    "reset.redirecting": { "en": "Redirecting...", "hi": "रिडायरेक्ट हो रहा है..." },
    "reset.reset_failed": { "en": "Password reset failed", "hi": "पासवर्ड रीसेट विफल" },
    "reset.return_to_login": { "en": "Return to login", "hi": "लॉगिन पर वापस जाएं" },
    "reset.update_password": { "en": "Update Password", "hi": "पासवर्ड अपडेट करें" }
  },
  "error": {
    "title": { "en": "Error", "hi": "त्रुटि" },
    "try_again": { "en": "Try again", "hi": "पुनः प्रयास करें" },
    "desc": { en: "An unexpected error occurred while loading this page. Please try again or contact support if the issue persists.", hi: "इस पृष्ठ को लोड करते समय एक अप्रत्याशित त्रुटि हुई। कृपया पुनः प्रयास करें या समस्या बनी रहने पर सहायता टीम से संपर्क करें।" },
    "digest": { en: "Error Reference:", hi: "त्रुटि संदर्भ:" },
  },
  "payment_ledger": {
    "title": { "en": "Payment Ledger", "hi": "भुगतान लेज़र" },
    "add_desc": { en: "Record a new sealed compensation disbursement entry in Form-D", hi: "प्रपत्र-D में एक नई मुहरबंद मुआवज़ा भुगतान प्रविष्टि दर्ज करें" },
    "add_title": { en: "Record New Payment Entry", hi: "नई भुगतान प्रविष्टि दर्ज करें" },
    "canonical_input": { en: "Verified Entry Particulars", hi: "सत्यापित प्रविष्टि विवरण" },
    "chain_broken": { en: "Register Continuity Discrepancy Detected:", hi: "पंजी क्रम में विसंगति पाई गई:" },
    "chain_broken_at": { en: "Discrepancy at Entry Reference", hi: "प्रविष्टि संदर्भ पर विसंगति" },
    "chain_broken_detail": { en: "{verified} of {total} entries verified in sequence.", hi: "क्रम में {total} में से {verified} प्रविष्टियां सत्यापित हैं।" },
    "chain_verified": { en: "Register Integrity Verified:", hi: "पंजी अखंडता सत्यापित:" },
    "chain_verified_detail": { en: "{count} sequential payment entries verified with no tampering.", hi: "{count} क्रमिक भुगतान प्रविष्टियां बिना किसी छेड़छाड़ के सत्यापित हैं।" },
    "chain_verify_error": { en: "Unable to verify register continuity right now.", hi: "अभी पंजी क्रम का सत्यापन नहीं किया जा सका।" },
    "chain_verifying": { en: "Verifying register continuity...", hi: "पंजी क्रम का सत्यापन हो रहा है..." },
    "click_row_hint": { en: "Select any payment entry to view its official verification particulars and bank transfer reference.", hi: "आधिकारिक सत्यापन विवरण और बैंक अंतरण संदर्भ देखने के लिए किसी भी भुगतान प्रविष्टि का चयन करें।" },
    "col_land": { en: "Land Compensation", hi: "भूमि मुआवज़ा" },
    "col_paid": { en: "Paid", hi: "भुगतान तिथि" },
    "col_payee": { en: "Payee", hi: "प्राप्तकर्ता" },
    "col_plot": { en: "Plot No.", hi: "भूखंड सं." },
    "col_rnr": { en: "R&R Grant", hi: "आर एंड आर अनुदान" },
    "col_status": { en: "Status", hi: "स्थिति" },
    "col_total": { en: "Total Paid", hi: "कुल भुगतान" },
    "db_trigger_desc": { en: "Each official entry is permanently linked to the preceding record so past payment entries cannot be altered.", hi: "प्रत्येक आधिकारिक प्रविष्टि पिछले अभिलेख से स्थायी रूप से जुड़ी होती है ताकि पिछली भुगतान प्रविष्टियों में कोई बदलाव न किया जा सके।" },
    "detail_title": { en: "Entry Verification Details", hi: "प्रविष्टि सत्यापन विवरण" },
    "entries_desc": { en: "Chronological list of sealed land and R&R compensation disbursements", hi: "मुहरबंद भूमि एवं आर एंड आर मुआवज़ा भुगतानों की क्रमानुसार सूची" },
    "entries_title": { en: "Form-D Payment Register Entries", hi: "प्रपत्र-D भुगतान पंजी प्रविष्टियां" },
    "entry_sealed": { en: "Payment entry sealed and recorded in Form-D.", hi: "भुगतान प्रविष्टि मुहरबंद कर प्रपत्र-D में दर्ज हो गई है।" },
    "form_land": { en: "Land Amount (₹)", hi: "भूमि राशि (₹)" },
    "form_payee": { en: "Payee Full Name", hi: "प्राप्तकर्ता का पूरा नाम" },
    "form_plot": { en: "Select Plot", hi: "भूखंड चुनें" },
    "form_rnr": { en: "R&R Amount (₹)", hi: "आर एंड आर राशि (₹)" },
    "genesis_pending": { en: "Initial Entry (No Prior Record)", hi: "प्रारंभिक प्रविष्टि (कोई पूर्व अभिलेख नहीं)" },
    "integrity_title": { en: "Register Continuity Check", hi: "पंजी क्रम जांच" },
    "load_error": { en: "Unable to load payment register entries. Please try again.", hi: "भुगतान पंजी प्रविष्टियां लोड करने में असमर्थ। कृपया पुनः प्रयास करें।" },
    "loading_projects": { en: "Loading project plots...", hi: "परियोजना के भूखंड लोड हो रहे हैं..." },
    "once_sealed_note": { en: "Once recorded, this payment entry is permanently sealed and cannot be edited or deleted.", hi: "एक बार दर्ज होने के बाद, यह भुगतान प्रविष्टि स्थायी रूप से मुहरबंद हो जाती है और इसे संपादित या हटाया नहीं जा सकता।" },
    "pagination_showing": { en: "Showing {from} to {to} of {total} entries", hi: "{total} में से {from} से {to} प्रविष्टियां दिखाई जा रही हैं" },
    "payee_placeholder": { en: "Enter payee full name", hi: "प्राप्तकर्ता का पूरा नाम दर्ज करें" },
    "pending": { en: "Pending", hi: "लंबित" },
    "seal_append": { en: "Seal & Record Payment", hi: "भुगतान मुहरबंद कर दर्ज करें" },
    "sealed": { en: "Sealed", hi: "मुहरबंद" },
    "select_option": { en: "-- Select a plot --", hi: "-- भूखंड चुनें --" },
    "select_row_hint": { en: "Select an entry to inspect details", hi: "विवरण देखने के लिए कोई प्रविष्टि चुनें" },
    "stat_disbursed": { en: "Total Amount Disbursed (Page)", hi: "कुल वितरित राशि (पृष्ठ)" },
    "stat_immutable": { en: "Verified Sealed Entries", hi: "सत्यापित मुहरबंद प्रविष्टियां" },
    "stat_total_entries": { en: "Total Register Entries", hi: "कुल पंजी प्रविष्टियां" },
    "stats_title": { en: "Register Summary", hi: "पंजी सारांश" },
    "subtitle": { en: "Tamper-Proof Permanent Payment Register (Form-D) for Land Compensation & R&R Disbursements", hi: "भूमि मुआवज़ा और आर एंड आर भुगतान के लिए छेड़छाड़-रोधी स्थायी भुगतान पंजी (प्रपत्र-D)" },
    "form_d.field.subsistence_grant_amount": { en: "Subsistence Grant Amount (Rs.)", hi: "निर्वाह अनुदान राशि (रु.)" },
    "form_d.field.subsistence_grant_payment_date": { en: "Subsistence Grant Payment Date", hi: "निर्वाह अनुदान भुगतान तिथि" },
    "form_d.field.transportation_cost_amount": { en: "Transportation Cost Amount (Rs.)", hi: "परिवहन व्यय राशि (रु.)" },
    "form_d.field.transportation_cost_payment_date": { en: "Transportation Cost Payment Date", hi: "परिवहन व्यय भुगतान तिथि" },
    "form_d.field.cattle_shed_grant_amount": { en: "Cattle Shed / Petty Shop Grant Amount (Rs.)", hi: "पशुशाला / छोटी दुकान अनुदान राशि (रु.)" },
    "form_d.field.cattle_shed_grant_payment_date": { en: "Cattle Shed / Petty Shop Grant Payment Date", hi: "पशुशाला / छोटी दुकान अनुदान भुगतान तिथि" },
    "form_d.field.artisan_grant_amount": { en: "One-Time Artisan / Small Trader Grant Amount (Rs.)", hi: "कारीगर / लघु व्यापारी एकमुश्त अनुदान राशि (रु.)" },
    "form_d.field.artisan_grant_payment_date": { en: "One-Time Artisan / Small Trader Grant Payment Date", hi: "कारीगर / लघु व्यापारी एकमुश्त अनुदान भुगतान तिथि" },
    "form_d.field.other_payment_details": { en: "Any Other Payment (Specify Details)", hi: "कोई अन्य भुगतान (विवरण निर्दिष्ट करें)" },
    "form_d.field.other_payment_amount": { en: "Other Payment Amount (Rs.)", hi: "अन्य भुगतान राशि (रु.)" },
    "form_d.field.other_payment_date": { en: "Other Payment Date", hi: "अन्य भुगतान तिथि" },
  },
  "land_purchase_tally": {
    "title": { "en": "Land Purchase Tally & Benefit Reconciliation", "hi": "भूमि खरीद टैली एवं लाभ समन्वय" },
    "actions.export_csv": { en: "Export CSV", hi: "CSV निर्यात करें" },
    "actions.refresh": { en: "Refresh", hi: "ताज़ा करें" },
    "columns.cadastre": { en: "Cadastral Parcel", hi: "राजस्व भूखंड विवरण" },
    "columns.compensation": { en: "Compensation Award", hi: "मुआवज़ा अधिनिर्णय" },
    "columns.disbursement": { en: "Cash Disbursed", hi: "वितरित नकद राशि" },
    "columns.employment": { en: "Colliery Employment", hi: "कोलियरी नियोजन" },
    "columns.ownership": { en: "Ownership & Khatian", hi: "स्वामित्व एवं खतियान" },
    "columns.rnr": { en: "R&R Resettlement", hi: "आर एंड आर पुनर्वास" },
    "description": { en: "Statutory land parcel purchase tally matching acquired acreage, monetary awards, released disbursements, colliery employment, and R&R grants without duplication.", hi: "बिना दोहराव के अधिग्रहीत रकबा, मुआवज़ा राशि, वितरित भुगतान, कोलियरी नियोजन और आर एंड आर अनुदान का मिलान करने वाला वैधानिक भूमि क्रय विवरण।" },
    "filters.employment_status": { en: "Employment Benefit", hi: "नियोजन लाभ" },
    "filters.financial_status": { en: "Financial Status", hi: "वित्तीय स्थिति" },
    "filters.proposal": { en: "Proposal", hi: "प्रस्ताव" },
    "filters.search": { en: "Search Plot / Owner / Nominee", hi: "भूखंड / स्वामी / नामिती खोजें" },
    "filters.title": { en: "Cadastral & Reconciliation Filters", hi: "भू-अभिलेख एवं मिलान फ़िल्टर" },
    "kpi.employment_rnr": { en: "Jobs & Resettlement", hi: "नियोजन एवं पुनर्वास" },
    "kpi.total_award": { en: "Total Statutory Award", hi: "कुल वैधानिक मुआवज़ा अधिनिर्णय" },
    "kpi.total_disbursed": { en: "Cash Disbursed", hi: "कुल वितरित राशि" },
    "kpi.total_plots": { en: "Survey Plots Acquired", hi: "अधिग्रहीत सर्वेक्षण भूखंड" },
    "table.empty": { en: "No matching land purchase tally records found.", hi: "कोई मेल खाता भूमि क्रय विवरण अभिलेख नहीं मिला।" },
    "table.title": { en: "Deduplicated Land Purchase & Benefit Register", hi: "दोहराव-रहित भूमि क्रय एवं लाभ पंजी" },
  },
  "documentUploader": {
    "drop_here": { en: "Drop the files here ...", hi: "फ़ाइलें यहाँ छोड़ें ..." },
    "error_type": { en: "File type not allowed.", hi: "इस प्रकार की फ़ाइल की अनुमति नहीं है।" },
    "infected": { en: "Infected", hi: "संक्रमित" },
    "pending": { en: "Pending", hi: "लंबित" },
    "supported_formats": { en: "Supported formats: PDF, JPG, PNG, DOCX (Max 10MB)", hi: "समर्थित प्रारूप: PDF, JPG, PNG, DOCX (अधिकतम 10MB)" },
    "upload_queue": { en: "Upload Queue", hi: "अपलोड सूची" },
  },
  "paf": {
    "assets_locked": { en: "Locked for R&R award determination", hi: "पुनर्वास एवं पुनर्स्थापन पंचाट निर्धारण हेतु लॉक" },
    "assets_title": { en: "Field-Surveyed & Verified Assets ({count})", hi: "क्षेत्र-सर्वेक्षित एवं सत्यापित संपत्तियां ({count})" },
    "card_credential": { en: "Official CR-80 PVC credential issued under ECL Land & R&R Policy.", hi: "ECL भूमि एवं पुनर्वास नीति के अंतर्गत जारी आधिकारिक CR-80 PVC पहचान पत्र।" },
    "category": { en: "Census Category", hi: "जनगणना श्रेणी" },
    "colliery": { en: "Colliery / Mine", hi: "कोलियरी / खदान" },
    "dependent": { en: "Dependent", hi: "आश्रित" },
    "family_head": { en: "Family Head", hi: "परिवार मुखिया" },
    "female": { en: "Female", hi: "महिला" },
    "independent": { en: "Independent", hi: "स्वतंत्र" },
    "locked": { en: "Locked", hi: "लॉक" },
    "male": { en: "Male", hi: "पुरुष" },
    "modal.desc": { en: "Project Affected Family (PAF) census, statutory member roster, verified assets & digital identification card.", hi: "परियोजना प्रभावित परिवार (PAF) जनगणना, वैधानिक सदस्य रोस्टर, सत्यापित संपत्तियां एवं डिजिटल पहचान पत्र।" },
    "modal.title": { en: "PAF Census & Family Roster — {name}", hi: "पीएएफ जनगणना एवं परिवार रोस्टर — {name}" },
    "paf_id": { en: "PAF Identification", hi: "पीएएफ पहचान संख्या" },
    "print_card": { en: "Print / Save Card", hi: "कार्ड प्रिंट / सहेजें" },
    "print_pdf": { en: "Print / Save PDF", hi: "प्रिंट / पीडीएफ सहेजें" },
    "quantity": { en: "Quantity", hi: "मात्रा" },
    "roster_title": { en: "Statutory Family Members & Nominees ({count})", hi: "वैधानिक परिवार सदस्य एवं नामिती ({count})" },
    "roster_verified": { en: "Verified under CL-3 R&R Census", hi: "CL-3 पुनर्वास एवं पुनर्स्थापन जनगणना के अंतर्गत सत्यापित" },
    "tab_card": { en: "Digital PAF Card", hi: "डिजिटल पीएएफ कार्ड" },
    "tab_print": { en: "A4 Docket", hi: "A4 डॉकेट" },
    "tab_roster": { en: "Family Roster ({count})", hi: "परिवार रोस्टर ({count})" },
    "table.aadhaar": { en: "Aadhaar (Last 4)", hi: "आधार (अंतिम 4)" },
    "table.age": { en: "Age", hi: "आयु" },
    "table.dependency": { en: "Dependency", hi: "निर्भरता" },
    "table.gender": { en: "Gender", hi: "लिंग" },
    "table.member_name": { en: "Member Name", hi: "सदस्य का नाम" },
    "table.nominee_role": { en: "Nominee Role", hi: "नामिती भूमिका" },
    "table.relationship": { en: "Relationship", hi: "संबंध" },
    "years": { en: "yrs", hi: "वर्ष" },
  },
  "possession.workspace": {
    "possession.workspace.paf_census": { en: "PAF Census Register | COALRR", hi: "पीएएफ जनगणना रजिस्टर | COALRR" },
    "possession.workspace.payrolls": { en: "Compensation Payrolls | COALRR", hi: "मुआवज़ा भुगतान | COALRR" },
    "possession.workspace.terminal_title": { en: "Possession Signed & Finalized", hi: "कब्ज़ा हस्ताक्षरित एवं अंतिम" },
  },
  "profile": {
    "metadata_title": { en: "My Profile | COALRR", hi: "मेरा प्रोफ़ाइल | COALRR" },
  },
}

  const langs: Record<string, string> = { en: enLang.language_id, hi: hiLang.language_id, bn: bnLang.language_id }

  // Bengali values must never contain Devanagari letters or signs (mixed-script
  // corruption). U+0964/U+0965 (danda / double danda) are shared sentence
  // terminators used by Bengali too, so they are excluded from the check.
  const DEVANAGARI_RANGE = /[\u0900-\u0963\u0966-\u097F]/
  const assertBengaliScript = (moduleName: string, key: string, langCode: string, value: string) => {
    if (langCode === 'bn' && DEVANAGARI_RANGE.test(value)) {
      throw new Error(
        `[translations.seed] Bengali value for ${moduleName}.${key} contains Devanagari characters: "${value}"`
      )
    }
  }

  // Bengali rows (possession workspace + corrected nav labels). Same upsert
  // semantics as en/hi so re-seeding is idempotent.
  for (const [moduleName, keys] of Object.entries(bengaliTranslations)) {
    for (const [key, value] of Object.entries(keys)) {
      assertBengaliScript(moduleName, key, 'bn', value)
      await db.translation.upsert({
        where: { module_key_language_id: { module: moduleName, key, language_id: langs.bn } },
        update: { value, updt_ts: new Date() },
        create: {
          translation_id: randomUUID(),
          module: moduleName,
          key,
          language_id: langs.bn,
          value,
          updt_ts: new Date(),
        },
      })
    }
  }

  // Possession workspace tabs call `t('ui.overview.*')` and friends with
  // `useAppTranslation('possession')`, which resolves to module 'possession' +
  // key 'ui.*'. The live rows for this module were imported with the module name
  // repeated inside the key, so these rows add the shape the components use.
  for (const [key, values] of Object.entries(possessionUiTranslations)) {
    for (const [langCode, val] of Object.entries(values)) {
      assertBengaliScript('possession', key, langCode, val)
      await db.translation.upsert({
        where: { module_key_language_id: { module: 'possession', key, language_id: langs[langCode] } },
        update: { value: val, updt_ts: new Date() },
        create: {
          translation_id: randomUUID(),
          module: 'possession',
          key,
          language_id: langs[langCode],
          value: val,
          updt_ts: new Date(),
        },
      })
    }
  }

  // Merge additional translations into the flatKeys processing
  for (const [moduleName, keys] of Object.entries(additionalTranslations)) {
    for (const [key, values] of Object.entries(keys)) {
      for (const [langCode, val] of Object.entries(values)) {
        if (langs[langCode]) {
          assertBengaliScript(moduleName, key, langCode, val as string)
          await db.translation.upsert({
            where: { module_key_language_id: { module: moduleName, key: key, language_id: langs[langCode] } },
            update: { value: val as string, updt_ts: new Date() },
            create: {
              translation_id: randomUUID(),
              module: moduleName,
              key: key,
              language_id: langs[langCode],
              value: val as string,
              updt_ts: new Date()
            }
          })
        }
      }
    }
  }

  // Iterate over translation object and insert flat keys required by next-intl/DB

  for (const [moduleName, entities] of Object.entries(translations)) {
    const flatten = (obj: any, prefix = ''): { key: string, values: any }[] => {
      let result: { key: string, values: any }[] = []
      for (const [k, v] of Object.entries(obj)) {
        if (v && typeof v === 'object' && ('en' in v || 'hi' in v)) {
          result.push({ key: prefix + k, values: v })
        } else {
          result = result.concat(flatten(v, prefix + k + '.'))
        }
      }
      return result
    }

    const flatKeys = flatten(entities)
    
    for (const { key, values } of flatKeys) {
      for (const [langCode, val] of Object.entries(values)) {
        if (langs[langCode]) {
          assertBengaliScript(moduleName, key, langCode, val as string)
          await db.translation.upsert({
            where: { module_key_language_id: { module: moduleName, key: key, language_id: langs[langCode] } },
            update: { value: val as string, updt_ts: new Date() },
            create: {
              translation_id: randomUUID(),
              module: moduleName,
              key: key,
              language_id: langs[langCode],
              value: val as string,
              updt_ts: new Date()
            }
          })
        }
      }
    }
  }

  console.log('✅ Translations seeded successfully!')
}
