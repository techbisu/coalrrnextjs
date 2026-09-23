import type { PrismaClient } from '@prisma/client'
import { randomUUID } from 'crypto'

export async function seedTranslations(db: PrismaClient) {
  console.log('Seeding translations (simplified)...')

  // Ensure English language exists
  let enLang = await db.language.findUnique({ where: { code: 'en' } })
  if (!enLang) {
    enLang = await db.language.create({
      data: { id: randomUUID(), code: 'en', name: 'English', native_name: 'English', is_default: true, updt_ts: new Date() }
    })
  }
  
  let hiLang = await db.language.findUnique({ where: { code: 'hi' } })
  if (!hiLang) {
    hiLang = await db.language.create({
      data: { id: randomUUID(), code: 'hi', name: 'Hindi', native_name: 'हिन्दी', is_default: false, updt_ts: new Date() }
    })
  }

  let bnLang = await db.language.findUnique({ where: { code: 'bn' } })
  if (!bnLang) {
    bnLang = await db.language.create({
      data: { id: randomUUID(), code: 'bn', name: 'Bengali', native_name: 'বাংলা', is_default: false, updt_ts: new Date() }
    })
  }

  // Translation seed structure per module (complies with translations.md):
  const translations = {
    common: {
      nav: {
        dashboard: { label: { en: 'Dashboard' }, desc: { en: 'Cross-module KPIs, SLA countdowns, and pending approvals' } },
        "project-master": { label: { en: 'Project Master & GIS' }, desc: { en: 'Locked baseline, statutory clearances, GIS boundary' } },
        acquisition: { label: { en: 'Land Acquisition' }, desc: { en: 'Plot acquisition proposals, CL-1 checklists, area/HQ vetting' } },
        "form-i-wizard": { label: { en: 'Form-I Claim Wizard' }, desc: { en: 'Public portal multi-step claim submission (21-day timer)' } },
        "payroll-builder": { label: { en: 'Compensation Payroll' }, desc: { en: 'Live Math Engine preview, batch award calculation' } },
        "paf-census": { label: { en: 'PAF Census Register' }, desc: { en: 'Project Affected Families census, photo ID cards, satellite freeze' } },
        "rnr-asset": { label: { en: 'R&R Asset Proposal' }, desc: { en: 'Homestead, shifting, cattle shed, subsistence grant payrolls' } },
        "payment-ledger": { label: { en: 'Form-D Payment Ledger' }, desc: { en: 'Immutable hash-chained payment register' } },
        nomination: { label: { en: 'Nominee Package Deal' }, desc: { en: 'Form-A nomination, nominee pooling toward 2.00-acre threshold' } },
        employment: { label: { en: 'Employment Verification' }, desc: { en: '2.00-acre nominee pooling gate, Form-IX/X quota, CL-4 checklist' } },
        "employment-wizard": { label: { en: 'Employment Application' }, desc: { en: 'Form-V/VI bio-data wizard, document upload, status tracker' } },
        "workflow-inbox": { label: { en: 'Workflow Inbox' }, desc: { en: 'Pending approvals across all modules' } },
        "admin-settings": { label: { en: 'System Settings' }, desc: { en: 'Configure core platform parameters and preferences' } },
        "admin-audit": { label: { en: 'Audit Logs' }, desc: { en: 'Immutable record of system-wide changes' } },
        "admin-users": { label: { en: 'User Management' }, desc: { en: 'Manage system users, passwords, and assignments' } },
        "admin-roles": { label: { en: 'Roles & Profiles' }, desc: { en: 'Define access roles and operational profiles' } },
        "admin-permissions": { label: { en: 'Permissions' }, desc: { en: 'Granular access control policies' } },
        "admin-master": { label: { en: 'Master Data' }, desc: { en: 'Manage lookup tables, dictionaries, and constants' } },
      },
      shell: {
        loading: { en: 'Loading COALRR…' },
        logout: { en: 'Logout' },
        menu: { en: 'Menu' },
        version: { en: 'Version' },
      },
      sidebar: {
        workspace: { en: 'Workspace' },
      },
      common: {
        cancel: { en: 'Cancel' },
        locking: { en: 'Locking…' },
        upload_success: { en: 'Uploaded: {name}' },
        upload_failed: { en: 'Failed to upload file' },
        save_changes: { en: 'Save Changes' },
        loading_approvals: { en: 'Loading approvals…' },
        uploaded: { en: 'Uploaded' },
        view_proposal: { en: 'View Proposal →' },
        edit: { en: 'Edit' },
        cleared: { en: 'cleared' },
        issued_on: { en: 'issued' },
      },
      config: {
        CATEGORY_AUTHENTICATION: { en: 'Authentication', hi: 'प्रमाणीकरण' },
        CATEGORY_NOTIFICATIONS: { en: 'Notifications', hi: 'सूचनाएं' },
        CATEGORY_SYSTEM: { en: 'System Settings', hi: 'सिस्टम सेटिंग्स' },
        TYPE_NUMBER: { en: 'Number', hi: 'संख्या' },
        TYPE_STRING: { en: 'Text', hi: 'पाठ' },
        TYPE_BOOLEAN: { en: 'Toggle (Yes/No)', hi: 'टॉगल (हां/नहीं)' },
      }
    },
    project_master: {
      lock_error: { en: 'Failed to lock baseline' },
      lock_success: { en: 'Baseline LOCKED for "{name}".' },
      lock_baseline_title: { en: 'Lock Baseline' },
      lock_baseline_desc: { en: 'This action is irreversible. Once locked, the project baseline (land limit, budget ceiling, employment quota) becomes immutable and downstream modules bind to it.' },
      irreversible_op: { en: 'Irreversible operation' },
      lock_confirm_prompt: { en: 'You are about to lock the baseline for ' },
      lock_type_confirm: { en: 'Type the project name exactly as shown below to confirm.' },
      type_name_to_confirm: { en: 'Type the project name to confirm' },
      name_matches: { en: 'Name matches — ready to lock.' },
      expected: { en: 'Expected:' },
      lock_baseline_btn: { en: 'Lock Baseline' },
      area_compliance: { en: 'Area Compliance' },
      save_error: { en: 'Failed to save project' },
      update_success: { en: 'Project updated.' },
      create_success: { en: 'Project "{name}" created as draft.' },
      edit_baseline: { en: 'Edit Project Baseline' },
      edit_baseline_desc: { en: 'Update draft baseline details. Once locked, these fields become immutable.' },
      new_project_desc: { en: 'Create a new draft project baseline. The baseline can be edited until it is locked.' },
      fields: {
        name: { en: 'Project name' },
        name_ph: { en: 'e.g. Bhubaneswari OCP Phase-III' },
        state: { en: 'State' },
        state_ph: { en: 'Select State...' },
        area: { en: 'Area' },
        area_ph: { en: 'Select Area...' },
        mine: { en: 'Mine / Colliery' },
        mine_ph: { en: 'Select Mine...' },
        mouzas: { en: 'Mapped Mouzas' },
        mouzas_ph: { en: 'Select Mouzas...' },
        land_limit: { en: 'Land limit (acres)' },
        employment_quota: { en: 'Employment quota' },
        budget_ceiling: { en: 'Total budget ceiling (₹)' },
        pr_doc: { en: 'Approved PR Document' },
        pr_doc_upload: { en: 'Upload document' },
      },
      form: {
        projectName: { en: 'Project Name *' },
        projectNamePlaceholder: { en: 'e.g. Bhubaneswari OCP Phase-III' },
        state: { en: 'State' },
        statePlaceholder: { en: 'Select State...' },
        area: { en: 'Area' },
        areaPlaceholder: { en: 'Select Area...' },
        mine: { en: 'Mine / Colliery' },
        minePlaceholder: { en: 'Select Mine...' },
        landLimitAcres: { en: 'Land limit (acres)' },
        landLimitPlaceholder: { en: '450.0000' },
        employmentQuota: { en: 'Employment quota' },
        employmentQuotaPlaceholder: { en: '0' },
        landBudget: { en: 'Land Budget (INR)' },
        landBudgetPlaceholder: { en: '0' },
        rrBudget: { en: 'R&R Budget (INR)' },
        rrBudgetPlaceholder: { en: '0' },
        approvalDate: { en: 'Approval Date *' },
        approvalDatePlaceholder: { en: 'Select approval date' },
        boardRef: { en: 'Board Ref / File No *' },
        boardRefPlaceholder: { en: 'e.g. CIL/BOARD/2026/01' },
        initialBaselineDoc: { en: 'Initial Baseline Approval Document (Form-I / Board Resolution) *' },
        proposedArea: { en: 'Proposed Additional Area (Acres)' },
        proposedAreaPlaceholder: { en: 'e.g. 50' },
        proposedJobs: { en: 'Proposed Additional Jobs' },
        proposedJobsPlaceholder: { en: 'e.g. 10' },
        boardApprovalDate: { en: 'Board Approval Date *' },
        dgmsStatus: { en: 'DGMS Clearance Status' },
        envStatus: { en: 'Environment Clearance Status' },
        forestStatus: { en: 'Forest Clearance Status' },
        selectStatus: { en: 'Select status...' },
        formXXIIDoc: { en: 'Form-XXII Approved Document *' }
      },
      form_xxii_error: { en: 'Failed to load Form-XXII approvals' },
      form_xxii_title: { en: 'Board Deviation Approvals (Form-XXII)' },
      form_xxii_desc: { en: 'Proposals that exceeded project limits and received formal Board approval' },
      simulate_form_xxii: { en: 'Simulate Form-XXII' },
      title: { en: 'Project Master' },
      no_projects_desc: { en: 'No projects yet — create one to get started.' },
      new_project: { en: 'New Project' },
      baseline_locked: { en: 'Baseline Locked' },
      draft_status: { en: 'Draft — not locked' },
      colliery_code: { en: 'Colliery code' },
      switch_project: { en: 'Switch project:' },
      baseline_not_locked_title: { en: 'Baseline not locked' },
      baseline_not_locked_desc: { en: 'This project is still in draft. Downstream modules (Form-I claims, compensation payrolls, Form-D ledger) cannot bind to an unlocked baseline. Lock it to enable acquisition workflows.' },
      stats: {
        land_limit: { en: 'Land Limit' },
        budget_ceiling: { en: 'Budget Ceiling' },
        utilized_pct: { en: 'utilized {pct}%' },
        statutory_jobs: { en: 'statutory jobs' },
        employment_quota: { en: 'Employment Quota' },
        plots_registered: { en: 'Plots Registered' },
      },
      map: {
        title: { en: 'Project Boundary & Plots' },
        desc: { en: 'PostGIS-style geometry viewer with statutory land-type color coding' },
      },
      clearances: {
        title: { en: 'Statutory Clearances' },
        desc: { en: 'DGMS, Environment, Forest Dept.' },
      },
      plot_schedule: {
        title: { en: 'Plot Schedule' },
        desc: { en: 'Master land registry (LIS mirror) with exhausted-area-for-jobs denormalized column' },
        cols: {
          plot: { en: 'Plot' },
          mouza: { en: 'Mouza' },
          type: { en: 'Type' },
          area: { en: 'Area (ac)' },
          exhausted: { en: 'Exhausted (jobs)' },
          job_quota: { en: 'Job Quota' },
        }
      },
      budget_compliance: {
        title: { en: 'Budget Compliance' },
        desc: { en: 'WithinProjectBaseline guard — payslips cannot exceed ceiling' },
        disbursed: { en: 'Disbursed vs. ceiling' },
        within_baseline: { en: 'Within baseline — {pct}% utilized, headroom for {count} active payroll(s).' },
        breach_warning: { en: 'Approaching ceiling — baseline breach will route payrolls to Board Escalation.' },
      },
      aprv_type: {
        initial_pr: { en: 'Initial PR Baseline' },
        form_xxii_deviation: { en: 'Form-XXII Deviation' },
      },
      aprv_level: {
        cmd: { en: 'CMD Approval' },
        board_of_directors: { en: 'Board of Directors' },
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
      title: { en: 'Upload Documents' },
      description: { en: 'Drag and drop files here, or click to browse.' },
      btn_browse: { en: 'Browse Files' },
      btn_done: { en: 'Done' },
      btn_upload: { en: 'Upload' },
      btn_cancel: { en: 'Cancel' },
      constraints: { en: 'Supported formats: PDF, DOCX, JPG, PNG (up to 10MB)' },
      uploading: { en: 'Uploading...' },
      success: { en: 'Upload successful' },
      scanning: { en: 'Scanning for viruses...' },
      clean: { en: 'Clean' },
    },
    roles: {
      land_clerk: { en: 'Land Clerk / Revenue Inspector', hi: 'भूमि लिपिक / राजस्व निरीक्षक' },
      surveyor: { en: 'Unit Surveyor', hi: 'इकाई सर्वेक्षक' },
      colliery_manager: { en: 'Colliery / Project Manager', hi: 'कोलियरी / परियोजना प्रबंधक' },
      project_agent: { en: 'Project / Colliery Agent', hi: 'परियोजना / कोलियरी एजेंट' },
      area_land_officer: { en: 'Area Land Dealing Officer (ALDO)', hi: 'क्षेत्रीय भूमि अधिकारी' },
      area_land_cell_member: { en: 'Area Land Cell Committee Member', hi: 'क्षेत्रीय भूमि सेल सदस्य' },
      area_gm: { en: 'Area General Manager (AGM)', hi: 'क्षेत्रीय महाप्रबंधक' },
      land_officer_lre: { en: 'Land Officer (L&RE HQ)', hi: 'भूमि अधिकारी (मुख्यालय)' },
      gm_lre: { en: 'General Manager (Land & Revenue HQ)', hi: 'महाप्रबंधक (भूमि एवं राजस्व)' },
      gm_planning: { en: 'General Manager (Planning HQ)', hi: 'महाप्रबंधक (योजना)' },
      gm_finance: { en: 'General Manager (Finance HQ)', hi: 'महाप्रबंधक (वित्त)' },
      gm_safety: { en: 'General Manager (Safety HQ)', hi: 'महाप्रबंधक (सुरक्षा)' },
      director: { en: 'Director / CMD', hi: 'निदेशक / सीएमडी' },
      super_admin: { en: 'System Super Administrator', hi: 'सिस्टम सुपर प्रशासक' },
    },
    forms: {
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
        generate: { en: 'Generate Document', hi: 'दस्तावेज़ तैयार करें', bn: 'নথি প্রস্তুত করুন' },
        save_draft: { en: 'Save Draft Inputs', hi: 'प्रारूप सहेजें', bn: 'খসড়া ইনপুট সংরক্ষণ করুন' },
        request_review: { en: 'Request Review', hi: 'समीक्षा का अनुरोध करें', bn: 'পর্যালোচনার জন্য অনুরোধ করুন' },
        apply_signature: { en: 'Sign & Authorize', hi: 'हस्ताक्षर एवं अधिकृत करें', bn: 'স্বাক্ষর ও অনুমোদন করুন' },
        download_docx: { en: 'Download DOCX', hi: 'DOCX डाउनलोड करें', bn: 'DOCX ডাউনলোড করুন' },
      }
    },
    form_i_claim: {
      registry: {
        title: { en: 'Form-I Claims Registry', hi: 'प्रपत्र-I दावा रजिस्ट्री', bn: 'ফর্ম-১ দাবি রেজিস্ট্রি' },
        description: { en: 'Manage landowner claims, statutory Form-I sheets & Document Engine Workspace', hi: 'भूमि स्वामी दावों, वैधानिक प्रपत्र-I प्रपत्रों और दस्तावेज़ इंजन का प्रबंधन करें', bn: 'জমির মালিকের দাবি, সংবিধিবদ্ধ ফর্ম-১ শীট এবং ডকুমেন্ট ইঞ্জিন ওয়ার্কস্পেস পরিচালনা করুন' },
        search_label: { en: 'Search Claim Code / Land Loser', hi: 'दावा कोड / भूमि स्वामी खोजें', bn: 'দাবি কোড / জমির মালিক অনুসন্ধান করুন' },
        search_placeholder: { en: 'Search Claim Code, Name, EPIC...', hi: 'दावा कोड, नाम, एपिक खोजें...', bn: 'দাবি কোড, নাম, এপিক অনুসন্ধান করুন...' },
        filter_project: { en: 'Filter by Project', hi: 'परियोजना द्वारा फ़िल्टर करें', bn: 'প্রকল্প দ্বারা ফিল্টার করুন' },
        all_projects: { en: 'All Active Projects', hi: 'सभी सक्रिय परियोजनाएं', bn: 'সমস্ত সক্রিয় প্রকল্প' },
        filter_status: { en: 'Filter by Status', hi: 'स्थिति द्वारा फ़िल्टर करें', bn: 'অবস্থা দ্বারা ফিল্টার করুন' },
        all_statuses: { en: 'All Statuses', hi: 'सभी स्थितियां', bn: 'সমস্ত অবস্থা' },
        status_form3: { en: 'Form III Generated', hi: 'प्रपत्र III तैयार', bn: 'ফর্ম ৩ প্রস্তুত' },
        status_form2: { en: 'Form II Generated', hi: 'प्रपत्र II तैयार', bn: 'ফর্ম ২ প্রস্তুত' },
        status_pending_upload: { en: 'Pending Signed Form-1 Upload', hi: 'हस्ताक्षरित प्रपत्र-1 अपलोड लंबित', bn: 'স্বাক্ষরিত ফর্ম-১ আপলোড বাকি' },
        status_submitted: { en: 'Submitted Form 1', hi: 'प्रपत्र 1 प्रस्तुत किया गया', bn: 'জমা দেওয়া ফর্ম ১' },
        status_approved: { en: 'Form I Approved', hi: 'प्रपत्र I स्वीकृत', bn: 'ফর্ম ১ অনুমোদিত' },
        status_rejected: { en: 'Rejected', hi: 'अस्वीकृत', bn: 'প্রত্যাখ্যাত' },
        status_draft: { en: 'Draft', hi: 'प्रारूप', bn: 'খসড়া' },
        reset: { en: 'Reset', hi: 'रीसेट', bn: 'রিসেট' },
        new_claim: { en: 'New Form-I Claim', hi: 'नया प्रपत्र-I दावा', bn: 'নতুন ফর্ম-১ দাবি' },
        select_all: { en: 'Select All', hi: 'सभी चुनें', bn: 'সব নির্বাচন করুন' },
        claims_selected: { en: 'Claim(s) Selected', hi: 'दावे चुने गए', bn: 'দাবি নির্বাচিত' },
        download_pdfs: { en: 'Download Form 1 PDFs', hi: 'प्रपत्र 1 पीडीएफ डाउनलोड करें', bn: 'ফর্ম ১ পিডিএফ ডাউনলোড করুন' },
        generate_form2: { en: 'Generate Form 2', hi: 'प्रपत्र 2 तैयार करें', bn: 'ফর্ম ২ প্রস্তুত করুন' },
        deselect: { en: 'Deselect', hi: 'अचयनित करें', bn: 'নির্বাচন বাতিল করুন' },
        tab_form_i: { en: 'Form 1 Claims', hi: 'प्रपत्र 1 दावे', bn: 'ফর্ম ১ দাবি' },
        tab_form_ii: { en: 'Form 2 Inquiry Registry', hi: 'प्रपत्र 2 जांच रजिस्ट्री', bn: 'ফর্ম ২ তদন্ত রেজিস্ট্রি' },
        tab_form_iii: { en: 'Form 3 Allotment', hi: 'प्रपत्र 3 आवंटन', bn: 'ফর্ম ৩ বরাদ্দ' },
        col_code: { en: 'Code', hi: 'कोड', bn: 'কোড' },
        col_land_loser: { en: 'Land Loser', hi: 'भूमि विस्थापित / स्वामी', bn: 'জমির মালিক / উচ্ছেদিত' },
        col_plots: { en: 'Plots', hi: 'भूखंड', bn: 'প্লট' },
        col_share: { en: 'Claim Share (Acres)', hi: 'दावा हिस्सा (एकड़)', bn: 'দাবিকৃত অংশ (একর)' },
        col_mouza: { en: 'Mouza', hi: 'मौजा', bn: 'মৌজা' },
        col_status: { en: 'Status', hi: 'स्थिति', bn: 'অবস্থা' },
        col_actions: { en: 'Actions', hi: 'कार्यवाही', bn: 'পদক্ষেপ' }
      },
      wizard: {
        title_new: { en: 'Form-I Statutory Claim Registration', hi: 'प्रपत्र-I वैधानिक दावा पंजीकरण', bn: 'ফর্ম-১ সংবিধিবদ্ধ দাবি নিবন্ধন' },
        title_edit: { en: 'Edit Draft Form-I Claim', hi: 'प्रारूप प्रपत्र-I दावा संपादित करें', bn: 'খসড়া ফর্ম-১ দাবি সম্পাদনা করুন' },
        desc_new: { en: 'Register a new landowner claim under Section 9 / CBA Act with statutory land schedule & verified KYC.', hi: 'धारा 9 / सीबीए अधिनियम के तहत वैधानिक भूमि अनुसूची और सत्यापित केवाईसी के साथ एक नया भूमि स्वामी दावा पंजीकृत करें।', bn: 'ধারা ৯ / সিবিএ আইনের অধীনে সংবিধিবদ্ধ জমি তফসিল ও যাচাইকৃত কেওয়াইসি সহ নতুন দাবি নিবন্ধন করুন।' },
        desc_edit: { en: 'Update draft claim details before final submission.', hi: 'अंतिम प्रस्तुति से पहले प्रारूप दावा विवरण अपडेट करें।', bn: 'চূড়ান্তভাবে জমা দেওয়ার আগে খসড়া দাবির বিবরণ আপডেট করুন।' },
        step1_nav: { en: 'Personal & KYC', hi: 'व्यक्तिगत एवं केवाईसी', bn: 'ব্যক্তিগত ও কেওয়াইসি' },
        step2_nav: { en: 'Land Schedule', hi: 'भूमि अनुसूची', bn: 'জমি তফসিল' },
        step3_nav: { en: 'Declarations & Bank', hi: 'घोषणाएं एवं बैंक', bn: 'ঘোষণা ও ব্যাংক' },
        step4_nav: { en: 'Documents & Submit', hi: 'दस्तावेज़ एवं सबमिट', bn: 'নথিপত্র ও জমা দিন' },
        citizen_auth: { en: 'Citizen Identity & Authentication', hi: 'नागरिक पहचान एवं प्रमाणीकरण', bn: 'নাগরিক পরিচয় ও প্রমাণীকরণ' },
        auth_pan: { en: 'Income Tax PAN', hi: 'आयकर पैन', bn: 'আয়কর প্যান' },
        auth_aadhaar: { en: 'Aadhaar Card', hi: 'आधार कार्ड', bn: 'আধার কার্ড' },
        auth_epic: { en: 'Voter ID (EPIC)', hi: 'मतदाता पहचान पत्र (EPIC)', bn: 'ভোটার আইডি (EPIC)' },
        otp_verified: { en: 'Aadhaar OTP Verified', hi: 'आधार ओटीपी सत्यापित', bn: 'আধার ওটিপি যাচাইকৃত' },
        verified: { en: 'Verified', hi: 'सत्यापित', bn: 'যাচাইকৃত' },
        unverified: { en: 'Unverified', hi: 'असत्यापित', bn: 'অযাচাইকৃত' },
        personal_info: { en: 'Land Loser Personal Details', hi: 'भूमि स्वामी व्यक्तिगत विवरण', bn: 'জমির মালিকের ব্যক্তিগত বিবরণ' },
        claimant_name: { en: 'Land Loser Full Name *', hi: 'भूमि स्वामी का पूरा नाम *', bn: 'জমির মালিকের পুরো নাম *' },
        claimant_name_ph: { en: 'e.g. Ramesh Kumar Hansda', hi: 'उदा. रमेश कुमार हांसदा', bn: 'উদা. রমেশ কুমার হাঁসদা' },
        father_husband_name: { en: 'Father / Husband Name *', hi: 'पिता / पति का नाम *', bn: 'পিতা / স্বামীর নাম *' },
        father_husband_name_ph: { en: 'e.g. Late Somai Hansda', hi: 'उदा. स्वर्गीय सोमाई हांसदा', bn: 'উদা. স্বর্গীয় সোমাই হাঁসদা' },
        gender: { en: 'Gender *', hi: 'लिंग *', bn: 'লিঙ্গ *' },
        gender_male: { en: 'Male', hi: 'पुरुष', bn: 'পুরুষ' },
        gender_female: { en: 'Female', hi: 'महिला', bn: 'মহিলা' },
        gender_other: { en: 'Transgender / Other', hi: 'अन्य', bn: 'অন্যান্য' },
        dob: { en: 'Date of Birth', hi: 'जन्म तिथि', bn: 'জন্ম তারিখ' },
        caste_category: { en: 'Caste Category *', hi: 'जाति श्रेणी *', bn: 'জাতি বিভাগ *' },
        nationality: { en: 'Nationality', hi: 'राष्ट्रीयता', bn: 'জাতীয়তা' },
        religion: { en: 'Religion *', hi: 'धर्म *', bn: 'धर्म *' },
        occupation: { en: 'Occupation *', hi: 'व्यवसाय *', bn: 'পেশা *' },
        occupation_ph: { en: 'e.g. Agriculture / Cultivator', hi: 'उदा. कृषि / काश्तकार', bn: 'উদা. কৃষি / চাষী' },
        mobile: { en: 'Primary Mobile No', hi: 'प्राथमिक मोबाइल नंबर', bn: 'প্রাথমিক মোবাইল নম্বর' },
        present_address: { en: 'Present Address *', hi: 'वर्तमान पता *', bn: 'বর্তমান ঠিকানা *' },
        permanent_address: { en: 'Permanent Address *', hi: 'स्थायी पता *', bn: 'স্থায়ী ঠিকানা *' },
        pincode: { en: 'PIN Code *', hi: 'पिन कोड *', bn: 'পিন কোড *' },
        state: { en: 'State', hi: 'राज्य', bn: 'রাজ্য' },
        district: { en: 'District', hi: 'जिला', bn: 'জেলা' },
        block: { en: 'Block / Tehsil', hi: 'प्रखंड / तहसील', bn: 'ব্লক / তহসিল' },
        village: { en: 'Village / Town', hi: 'गांव / शहर', bn: 'গ্রাম / শহর' },
        same_as_present: { en: 'Same as Present Address', hi: 'वर्तमान पते के समान', bn: 'বর্তমান ঠিকানার অনুরূপ' },
        plot_schedule_title: { en: 'Affected Land Schedule & Plots', hi: 'प्रभावित भूमि अनुसूची एवं भूखंड', bn: 'ক্ষতিগ্রস্ত জমি তফসিল ও প্লট' },
        master_location_filter: { en: 'Search & Select Approved Plots (Master Location Filter)', hi: 'स्वीकृत भूखंड खोजें एवं चुनें (स्थान फ़िल्टर)', bn: 'অনুমোদিত প্লট অনুসন্ধান ও নির্বাচন করুন (অবস্থান ফিল্টার)' },
        filter_state: { en: '1. State (Master)', hi: '1. राज्य (मास्टर)', bn: '১. রাজ্য (মাস্টার)' },
        filter_district: { en: '2. District (Master)', hi: '2. जिला (मास्टर)', bn: '২. জেলা (মাস্টার)' },
        filter_block: { en: '3. Block (Master)', hi: '3. प्रखंड (मास्टर)', bn: '৩. ব্লক (মাস্টার)' },
        filter_mouza: { en: '4. Mouza (Master)', hi: '4. मौजा (मास्टर)', bn: '৪. মৌজা (মাস্টার)' },
        search_add_plot: { en: '5. Search & Add Plot', hi: '5. भूखंड खोजें एवं जोड़ें', bn: '৫. প্লট অনুসন্ধান ও যোগ করুন' },
        clear_filters: { en: 'Clear Filters', hi: 'फ़िल्टर हटाएं', bn: 'ফিল্টার মুছুন' },
        selected_plots: { en: 'Selected Plots', hi: 'चयनित भूखंड', bn: 'নির্বাচিত প্লট' },
        no_plot_selected: { en: 'No plot selected yet. Select a plot from the box above to generate schedule table.', hi: 'अभी तक कोई भूखंड नहीं चुना गया है। तालिका बनाने के लिए ऊपर दिए गए बॉक्स से भूखंड चुनें।', bn: 'এখনও কোনো প্লট নির্বাচন করা হয়নি। তফসিল টেবিল তৈরি করতে উপরের বক্স থেকে একটি প্লট নির্বাচন করুন।' },
        selected_schedule_table: { en: 'Selected Plot Schedule Table', hi: 'चयनित भूखंड अनुसूची तालिका', bn: 'নির্বাচিত প্লট তফসিল টেবিল' },
        total_share: { en: 'Total Share', hi: 'कुल हिस्सा', bn: 'মোট অংশ' },
        plot_and_mouza: { en: 'Plot No & Mouza (Selected)', hi: 'भूखंड संख्या एवं मौजा (चयनित)', bn: 'প্লট নম্বর ও মৌজা (নির্বাচিত)' },
        khatian_number: { en: 'Khatian Number', hi: 'खतियान संख्या', bn: 'খতিয়ান নম্বর' },
        own_share_col: { en: 'Own Share (Acres)', hi: 'स्वयं का हिस्सा (एकड़)', bn: 'নিজের অংশ (একর)' },
        total_ror_col: { en: 'Total ROR Area', hi: 'कुल आरओआर क्षेत्र', bn: 'মোট আরওআর এলাকা' },
        opted_monetary_col: { en: 'Opted Monetary Compensation in Lieu of Employment', hi: 'रोजगार के बदले एकमुश्त नकद मुआवजा का विकल्प चुना', bn: 'চাকরির পরিবর্তে এককালীন নগদ ক্ষতিপূরণের বিকল্প বেছে নেওয়া হয়েছে' },
        opted_monetary_note: { en: "Agreed to accept 'One Time Monetary Compensation in lieu of employment' against this land", hi: "इस भूमि के बदले 'रोजगार के एवज में एकमुश्त मौद्रिक मुआवजा' स्वीकार करने पर सहमत", bn: "এই জমির বিপরীতে 'চাকরির পরিবর্তে এককালীন আর্থিক ক্ষতিপূরণ' গ্রহণ করতে সম্মত" },
        remove_col: { en: 'Remove', hi: 'हटाएं', bn: 'মুছুন' },
        apply_to_all: { en: 'Apply to All', hi: 'सभी पर लागू करें', bn: 'সবগুলিতে প্রয়োগ করুন' },
        separate_khatian: { en: 'Separate Khatian', hi: 'अलग खतियान', bn: 'পৃথক খতিয়ান' },
        select_plot: { en: 'Select Acquired Plot from Gazette *', hi: 'गजट से अधिग्रहीत भूखंड चुनें *', bn: 'গেজেট থেকে অধিগ্রহণকৃত প্লট নির্বাচন করুন *' },
        khatian_no: { en: 'Khatian / Khata Number *', hi: 'खतियान / खाता संख्या *', bn: 'খতিয়ান / খাতা নম্বর *' },
        khatian_no_ph: { en: 'e.g. 102/4', hi: 'उदा. 102/4', bn: 'উদা. ১০২/৪' },
        own_share_acres: { en: 'Own Share in Plot (Acres) *', hi: 'भूखंड में स्वयं का हिस्सा (एकड़) *', bn: 'প্লটে নিজের অংশ (একর) *' },
        own_share_acres_ph: { en: 'e.g. 1.2500', hi: 'उदा. 1.2500', bn: 'উদা. ১.২৫০০' },
        total_ror_area: { en: 'Total RoR Area (Acres)', hi: 'कुल आरओआर क्षेत्र (एकड़)', bn: 'মোট আরওআর এলাকা (একর)' },
        link_deed_no: { en: 'Link Deed / Mutation Case No', hi: 'लिंक डीड / नामांतरण वाद संख्या', bn: 'লিঙ্ক দলিল / নামপত্তন কেস নম্বর' },
        ownership_date: { en: 'Date of Ownership / Transfer', hi: 'स्वामित्व / हस्तांतरण की तिथि', bn: 'মালিকানা / হস্তান্তরের তারিখ' },
        transferor_name: { en: 'Transferor / Ancestor Name', hi: 'हस्तांतरणकर्ता / पूर्वज का नाम', bn: 'হস্তান্তরকারী / পূর্বপুরুষের নাম' },
        add_plot: { en: 'Add Another Plot Entry', hi: 'एक और भूखंड जोड़ें', bn: 'আরেকটি প্লট যোগ করুন' },
        remove_plot: { en: 'Remove Plot', hi: 'भूखंड हटाएं', bn: 'প্লট সরান' },
        total_claim_area: { en: 'Total Claim Area (Acres)', hi: 'कुल दावा क्षेत्र (एकड़)', bn: 'মোট দাবি এলাকা (একর)' },
        statutory_declarations: { en: 'Statutory Declarations & Undertakings', hi: 'वैधानिक घोषणाएं एवं वचनबद्धता', bn: 'সংবিধিবদ্ধ ঘোষণা ও অঙ্গীকার' },
        q9_label: { en: '9. If any compensation has been received earlier for these plots of lands from ECL or any other Authority by him/her or his/her family? If so, give details:', hi: '9. क्या इन भूखंडों के लिए पहले ईसीएल या किसी अन्य प्राधिकरण से उनके या उनके परिवार द्वारा कोई मुआवजा प्राप्त हुआ है? यदि हाँ, तो विवरण दें:', bn: '৯. এই প্লটগুলির জন্য পূর্বে ইসিএল বা অন্য কোনো কর্তৃপক্ষের কাছ থেকে তার বা তার পরিবারের দ্বারা কোনো ক্ষতিপূরণ পাওয়া গেছে কি না? যদি হ্যাঁ, তবে বিবরণ দিন:' },
        q11_label: { en: '11. If any part of these plots was included in another employment in ECL? If so, give details:', hi: '11. क्या इन भूखंडों का कोई हिस्सा ईसीएल में किसी अन्य रोजगार में शामिल था? यदि हाँ, तो विवरण दें:', bn: '১১. এই প্লটগুলির কোনো অংশ কি ইসিএলে অন্য কোনো চাকরিতে অন্তর্ভুক্ত ছিল? যদি হ্যাঁ, তবে বিবরণ দিন:' },
        q12_label: { en: '12. Whether these plots/lands are presently free from any disputes or court case with the co-shares, bargadar or adjacent landowners? If not so, give detail:', hi: '12. क्या ये भूखंड वर्तमान में सह-हिस्सेदारों, बटाईदारों या आस-पास के भूमि स्वामियों के साथ किसी भी विवाद या अदालती मामले से मुक्त हैं? यदि नहीं, तो विवरण दें:', bn: '১২. এই প্লটগুলি কি বর্তমানে সহ-অংশীদার, বর্গাদার বা সংলগ্ন জমির মালিকদের সাথে কোনো বিরোধ বা আদালতের মামলা থেকে মুক্ত? যদি না হয়, বিবরণ দিন:' },
        q13_label: { en: '13. Whether these plots/lands are presently free from any encumbrances? If not, give details:', hi: '13. क्या ये भूखंड वर्तमान में किसी भी प्रकार के भार/बंधक से मुक्त हैं? यदि नहीं, तो विवरण दें:', bn: '১৩. এই প্লটগুলি কি বর্তমানে কোনো দায়বদ্ধতা বা বন্ধক থেকে মুক্ত? যদি না হয়, বিবরণ দিন:' },
        q14_label: { en: '14. Whether he/she has able to handover peaceful and encumbrance-free possession of above lands to the ECL? If not, give reasons:', hi: '14. क्या वह उपरोक्त भूमि का शांतिपूर्ण और भार-मुक्त कब्जा ईसीएल को सौंपने में सक्षम है? यदि नहीं, तो कारण बताएं:', bn: '১৪. তিনি কি ইসিএলকে উক্ত জমির শান্তিপূর্ণ ও দায়মুক্ত দখল হস্তান্তর করতে সক্ষম? যদি না হয়, কারণ দর্শান:' },
        q15_label: { en: "15. Has he/she agreed to accept 'One time Monetary compensation of CIL R&R Policy / One Time lumpsum / modified annuity scheme of ECL in lieu of employment' against above land? If not, give reason:", hi: "15. क्या वह उपरोक्त भूमि के बदले 'रोजगार के एवज में सीआईएल आरएंडआर नीति / एकमुश्त राशि / ईसीएल की संशोधित वार्षिकी योजना' स्वीकार करने के लिए सहमत हैं? यदि नहीं, तो कारण बताएं:", bn: "১৫. যিনি কি উক্ত জমির বিপরীতে 'চাকরির পরিবর্তে সিআইএল আরঅ্যান্ডআর নীতি / এককালীন একমুঠো / ইসিএলের সংশোধিত বার্ষিকী প্রকল্পের এককালীন আর্থিক ক্ষতিপূরণ' গ্রহণ করতে সম্মত হয়েছেন? যদি না হয়, কারণ দর্শান:" },
        case_dispute_details: { en: 'Case / Dispute Details', hi: 'मामला / विवाद विवरण', bn: 'মামলা / বিরোধ বিবরণ' },
        supporting_clearance_doc: { en: 'Supporting Clearance / Legal Document', hi: 'सहायक अनापत्ति / कानूनी दस्तावेज़', bn: 'সহায়ক ছাড়পত্র / আইনি নথি' },
        supporting_clearance_desc: { en: 'Upload any one supporting document: Legal Document, NOC from co-sharers/bargadar, Affidavit, Latest Case Status, or Court Order (Verdict).', hi: 'कोई भी एक सहायक दस्तावेज़ अपलोड करें: कानूनी दस्तावेज़, सह-साझेदारों/बटाईदार से एनओसी, शपथ पत्र, नवीनतम केस स्थिति, या न्यायालय का आदेश।', bn: 'যেকোনো একটি সহায়ক নথি আপলোড করুন: আইনি নথি, সহ-অংশীদার/বর্গাদারের এনওসি, হলফনামা, সর্বশেষ মামলার স্থিতি বা আদালতের আদেশ।' },
        doc_type_select: { en: 'Document Type', hi: 'दस्तावेज़ का प्रकार', bn: 'নথির ধরন' },
        upload_category_select: { en: 'Select Document Category to Upload', hi: 'अपलोड करने के लिए दस्तावेज़ श्रेणी चुनें', bn: 'আপলোড করতে নথির বিভাগ নির্বাচন করুন' },
        upload_category_desc: { en: 'Choose document type to activate file browse box.', hi: 'फ़ाइल ब्राउज़ बॉक्स सक्रिय करने के लिए दस्तावेज़ का प्रकार चुनें।', bn: 'ফাইল ব্রাউজ বক্স সক্রিয় করতে নথির ধরন বেছে নিন।' },
        uploaded_checklist_table: { en: 'Uploaded Documents Checklist Table', hi: 'अपलोड किए गए दस्तावेज़ों की चेकलिस्ट तालिका', bn: 'আপলোড করা নথির চেকলিস্ট টেবিল' },
        total_files_uploaded: { en: 'Total Files Uploaded', hi: 'कुल अपलोड की गई फाइलें', bn: 'মোট আপলোড করা ফাইল' },
        review_title: { en: 'Final Review Before Submission', hi: 'प्रस्तुतीकरण से पहले अंतिम समीक्षा', bn: 'জমা দেওয়ার আগে চূড়ান্ত পর্যালোচনা' },
        review_desc: { en: 'Please carefully review all entered particulars below from Step 1 through Step 5 before certifying & locking your digital Form-I claim.', hi: 'कृपया अपने डिजिटल प्रपत्र-I दावे को प्रमाणित और लॉक करने से पहले चरण 1 से चरण 5 तक नीचे दिए गए सभी विवरणों की सावधानीपूर्वक समीक्षा करें।', bn: 'আপনার ডিজিটাল ফর্ম-১ দাবি প্রত্যয়ন এবং লক করার আগে অনুগ্রহ করে ধাপ ১ থেকে ধাপ ৫ পর্যন্ত নিচে দেওয়া সমস্ত বিবরণ সাবধানে পর্যালোচনা করুন।' },
        cert_title: { en: 'Statutory Certification', hi: 'वैधानिक प्रमाणीकरण', bn: 'সংবিধিবদ্ধ প্রত্যয়ন' },
        cert_text: { en: 'I certify to the best of my knowledge and belief that the particulars mentioned above by me are genuine & authentic. Moreover, if any of the particulars is found incorrect or suppressed at any time, my nominee, if appointed, may be dismissed as per your company’s norms and regulation.', hi: 'मैं अपने सर्वोत्तम ज्ञान और विश्वास के अनुसार प्रमाणित करता/करती हूँ कि मेरे द्वारा ऊपर उल्लिखित विवरण वास्तविक एवं प्रामाणिक हैं। इसके अलावा, यदि किसी भी समय कोई विवरण गलत या छुपाया हुआ पाया जाता है, तो मेरे नामांकित व्यक्ति को, यदि नियुक्त किया गया है, आपकी कंपनी के नियमों और विनियमों के अनुसार बर्खास्त किया जा सकता है।', bn: 'আমি আমার সর্বোত্তম জ্ঞান ও বিশ্বাস অনুসারে প্রত্যয়ন করছি যে আমার দ্বারা উপরে উল্লিখিত বিবরণগুলি খাঁটি ও প্রামাণিক। অধিকন্তু, যদি কোনো বিবরণ যে কোনো সময় ভুল বা গোপন পাওয়া যায়, তাহলে আমার মনোনীত ব্যক্তি, নিযুক্ত হলে, আপনার কোম্পানির নিয়ম ও প্রবিধান অনুসারে বরখাস্ত হতে পারেন।' },
        q_disputes: { en: 'Is the land free from any title disputes, court litigations, or family partition disputes?', hi: 'क्या भूमि किसी भी स्वत्व विवाद, न्यायालयी मुकदमेबाजी या पारिवारिक बंटवारे के विवाद से मुक्त है?', bn: 'জমিটি কি কোনো স্বত্ব বিরোধ, আদালতের মামলা বা পারিবারিক ভাগাভাগির বিরোধ থেকে মুক্ত?' },
        q_encumbrances: { en: 'Is the land free from any encumbrances, bank mortgages, or liens?', hi: 'क्या भूमि किसी भी भार, बैंक बंधक या ग्रहणाधिकार से मुक्त है?', bn: 'জমিটি কি কোনো দায়বদ্ধতা, ব্যাংক বন্ধক বা লিয়েন থেকে মুক্ত?' },
        q_possession: { en: 'Are you in physical possession and able to hand over vacant physical possession of the land?', hi: 'क्या आप भौतिक कब्जे में हैं और भूमि का खाली भौतिक कब्जा सौंपने में सक्षम हैं?', bn: 'আপনি কি জমিতে সশরীরে দখলে আছেন এবং ফাঁকা দখল হস্তান্তর করতে সক্ষম?' },
        q_monetary_opt: { en: 'Do you wish to opt for one-time Lump Sum Cash Grant in lieu of Employment?', hi: 'क्या आप रोजगार के बदले एकमुश्त नकद अनुदान का विकल्प चुनना चाहते हैं?', bn: 'আপনি কি চাকরির পরিবর্তে এককালীন নগদ অনুদানের বিকল্প বেছে নিতে চান?' },
        yes: { en: 'Yes', hi: 'हाँ', bn: 'হ্যাঁ' },
        no: { en: 'No', hi: 'नहीं', bn: 'না' },
        dispute_details_ph: { en: 'Provide brief details of pending litigation, case number, court name...', hi: 'लंबित मुकदमे, वाद संख्या, न्यायालय का नाम का संक्षिप्त विवरण दें...', bn: 'মুলতুবি মামলা, কেস নম্বর, আদালতের নামের সংক্ষিপ্ত বিবরণ দিন...' },
        encumbrance_details_ph: { en: 'Provide bank name, loan amount, mortgage details...', hi: 'बैंक का नाम, ऋण राशि, बंधक विवरण प्रदान करें...', bn: 'ব্যাংকের নাম, ঋণের পরিমাণ, বন্ধকের বিবরণ দিন...' },
        bank_details_title: { en: 'Bank Account Details for Direct Benefit Transfer (DBT)', hi: 'प्रत्यक्ष लाभ अंतरण (DBT) हेतु बैंक खाता विवरण', bn: 'সরাসরি সুবিধা হস্তান্তরের (DBT) জন্য ব্যাংক অ্যাকাউন্টের বিবরণ' },
        bank_name: { en: 'Bank Name', hi: 'बैंक का नाम', bn: 'ব্যাংকের নাম' },
        bank_name_ph: { en: 'e.g. State Bank of India', hi: 'उदा. भारतीय स्टेट बैंक', bn: 'উদা. স্টেট ব্যাংক অফ ইন্ডিয়া' },
        bank_branch: { en: 'Branch Name', hi: 'शाखा का नाम', bn: 'শাখার নাম' },
        bank_branch_ph: { en: 'e.g. Raniganj Main Branch', hi: 'उदा. रानीगंज मुख्य शाखा', bn: 'উদা. রাণীগঞ্জ প্রধান শাখা' },
        bank_account_no: { en: 'Account Number', hi: 'खाता संख्या', bn: 'অ্যাকাউন্ট নম্বর' },
        bank_account_no_ph: { en: 'e.g. 30129481029', hi: 'उदा. 30129481029', bn: 'উদা. ৩০১২৯৪৮১০২৯' },
        bank_ifsc: { en: 'IFSC Code', hi: 'आईएफएससी कोड', bn: 'আইএফএসসি কোড' },
        bank_ifsc_ph: { en: 'e.g. SBIN0000123', hi: 'उदा. SBIN0000123', bn: 'উদা. SBIN0000123' },
        documents_title: { en: 'Mandatory Document Enclosures', hi: 'अनिवार्य दस्तावेज़ संलग्नक', bn: 'বাধ্যতামূলক নথি সংযুক্তি' },
        doc_photo: { en: 'Passport Size Photograph *', hi: 'पासपोर्ट आकार का फोटो *', bn: 'পাসপোর্ট আকারের ছবি *' },
        doc_affidavit: { en: 'First-Class Judicial Magistrate Affidavit *', hi: 'प्रथम श्रेणी न्यायिक मजिस्ट्रेट शपथ पत्र *', bn: 'প্রথম শ্রেণীর জুডিশিয়াল ম্যাজিস্ট্রেট হলফনামা *' },
        doc_passbook: { en: 'Bank Passbook Front Page / Cancelled Cheque *', hi: 'बैंक पासबुक का मुख्य पृष्ठ / रद्द किया गया चेक *', bn: 'ব্যাংক পাসবইয়ের প্রথম পাতা / বাতিল চেক *' },
        doc_title_deed: { en: 'Parcha / Certified RoR / Title Deed Proof *', hi: 'पर्चा / प्रमाणित आरओआर / मालिकाना दस्तावेज़ *', bn: 'পর্চা / প্রত্যয়িত আরওআর / দলিলের প্রমাণ *' },
        btn_back: { en: 'Back', hi: 'पीछे', bn: 'পেছনে' },
        btn_next: { en: 'Next Step', hi: 'अगला चरण', bn: 'পরবর্তী ধাপ' },
        btn_save_draft: { en: 'Save Draft', hi: 'प्रारूप सहेजें', bn: 'খসড়া সংরক্ষণ করুন' },
        btn_submit: { en: 'Submit Form-I Claim', hi: 'प्रपत्र-I दावा प्रस्तुत करें', bn: 'ফর্ম-১ দাবি জমা দিন' },
        saving: { en: 'Saving...', hi: 'सहेजा जा रहा है...', bn: 'সংরক্ষণ করা হচ্ছে...' },
        submitting: { en: 'Submitting...', hi: 'प्रस्तुत किया जा रहा है...', bn: 'জমা দেওয়া হচ্ছে...' },
        claim_submitted_success: { en: 'Form-I Claim submitted successfully!', hi: 'प्रपत्र-I दावा सफलतापूर्वक प्रस्तुत किया गया!', bn: 'ফর্ম-১ দাবি সফলভাবে জমা দেওয়া হয়েছে!' },
        claim_saved_success: { en: 'Form-I Claim draft saved.', hi: 'प्रपत्र-I दावा प्रारूप सहेजा गया।', bn: 'ফর্ম-১ দাবির খসড়া সংরক্ষিত হয়েছে।' },
        validation_error: { en: 'Please complete all mandatory fields correctly before proceeding.', hi: 'कृपया आगे बढ़ने से पहले सभी अनिवार्य फ़ील्ड सही ढंग से भरें।', bn: 'অনুগ্রহ করে এগিয়ে যাওয়ার আগে সমস্ত বাধ্যতামূলক ক্ষেত্র সঠিকভাবে পূরণ করুন।' },
        total_plots: { en: 'Total Plots', hi: 'कुल भूखंड', bn: 'মোট প্লট' },
        total_acres: { en: 'Total Area', hi: 'कुल क्षेत्र', bn: 'মোট এলাকা' },
        close: { en: 'Close', hi: 'बंद करें', bn: 'বন্ধ করুন' }
      }
    }
  }

  // Iterate over translation object and insert flat keys required by next-intl/DB
  const langs: Record<string, string> = { en: enLang.id, hi: hiLang.id, bn: bnLang.id }

  for (const [moduleName, entities] of Object.entries(translations)) {
    const flatten = (obj: any, prefix = ''): { key: string, values: any }[] => {
      let result: { key: string, values: any }[] = []
      for (const [k, v] of Object.entries(obj)) {
        if (v && typeof v === 'object' && ('en' in v || 'hi' in v || 'bn' in v)) {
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
          await db.translation.upsert({
            where: { module_key_language_id: { module: moduleName, key: key, language_id: langs[langCode] } },
            update: { value: val as string, updt_ts: new Date() },
            create: {
              id: randomUUID(),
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
