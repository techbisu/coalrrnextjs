import { CitizenManualItem, CitizenManualSlug } from './types'

export const CITIZEN_MANUALS: Record<CitizenManualSlug, CitizenManualItem> = {
  'form-i-claims': {
    id: 'form-i-claims',
    slug: 'form-i-claims',
    title: 'Form-I Land Compensation & Title Verification Claim Manual',
    shortTitle: 'Form-I Land Claims',
    applicationCode: 'M03-APP1',
    badge: 'CBA Act 1957 Statutory',
    statutoryRef: 'Sections 4, 7, 9 & 11 of Coal Bearing Areas (Acquisition & Development) Act (CBA Act), 1957',
    readTimeMinutes: 8,
    iconName: 'FileText',
    targetAudience: 'Landlosers, Recorded Tenants, Joint Pattadars, and Legal Heirs',
    description:
      'Official statutory procedure for filing Form-I claims to receive land compensation, establish legal title, opt for monetary compensation or employment quota, and obtain the certified Form-I Acknowledgment Slip.',
    quickHighlights: [
      { label: 'Statute', value: 'CBA Act 1957' },
      { label: 'Notice Window', value: '21 Calendar Days' },
      { label: 'Intake Format', value: '4-Step Digital Wizard' },
      { label: 'Verification', value: 'Field Joint Measurement' },
    ],
    statutoryWarning: {
      lawAct: 'Sections 9 & 11, CBA Act 1957 & DPDP Act 2023',
      title: 'Mandatory Statutory Disclosure & Criminal Anti-Fraud Notice',
      type: 'warning',
      content:
        'All claims filed on this portal are recorded under the Coal Bearing Areas (Acquisition & Development) Act 1957. Submitting fraudulent land records, forged Khatians, or impersonating legal heirs constitutes a cognizable offense punishable under Sections 420, 467, 468, and 471 of the Indian Penal Code / Bharatiya Nyaya Sanhita, 2023. Personal information and bank details are processed in strict compliance with Section 4(1) of the Digital Personal Data Protection Act, 2023 (DPDP Act 2023).',
    },
    tableOfContents: [
      { id: 'statutory-overview', title: '1. Statutory Legal Basis & Overview' },
      { id: 'intake-wizard', title: '2. 4-Step Intake Wizard Step-by-Step Guide' },
      { id: 'plot-selection', title: '3. Plot Schedule, Mouza & Share Determination' },
      { id: 'bank-linking', title: '4. AES-256 Encrypted Bank Account Linking' },
      { id: 'mandatory-documents', title: '5. Mandatory Document Checklist' },
      { id: 'transparency-window', title: '6. 21-Day Public Notice & Transparency Window' },
      { id: 'scrutiny-process', title: '7. Scrutiny, Joint Measurement & Verification' },
      { id: 'acknowledgment-slip', title: '8. Downloading Official Form-I Acknowledgment Slip' },
      { id: 'faq', title: '9. Frequently Asked Questions (FAQ)' },
    ],
    sections: [
      {
        id: 'statutory-overview',
        title: '1. Statutory Legal Basis & Overview',
        badge: 'Legal Mandate',
        lead: 'When coal-bearing lands are notified under Section 4 and vested in the Central Government / Eastern Coalfields Limited under Section 9 of the CBA Act 1957, all recorded landholders are legally entitled to compensation determined under Section 11.',
        paragraphs: [
          'Form-I is the prescribed statutory declaration under the Coal Bearing Areas (Acquisition and Development) Act 1957 through which an affected landholder or their legitimate legal heir submits their claim to the Competent Authority / Land Acquisition Collector.',
          'Upon submission through this portal, your claim is digitally registered into the COALRR Immutable Land Ledger, generating a unique Claim Code (e.g., CLM-2026-0001) and timestamped cryptographic hash. This ensures that no unauthorized alterations, duplications, or unauthorized share reductions can take place.',
        ],
        callout: {
          type: 'info',
          title: 'Monetary Relief vs Employment Quota',
          message:
            'During Form-I submission, claimants must indicate whether they opt for monetary compensation in lieu of employment or intend to pool their land share towards employment nomination under the CIL R&R Policy 2012. This selection impacts downstream entitlement processing.',
          statutoryRef: 'CIL R&R Policy 2012 Clause 4.1',
        },
      },
      {
        id: 'intake-wizard',
        title: '2. 4-Step Intake Wizard Step-by-Step Guide',
        badge: 'Step-by-Step',
        lead: 'The Form-I intake wizard is designed for simple, error-free submission in 4 sequential stages. You can save your draft and return at any time.',
        steps: [
          {
            stepNumber: 1,
            title: 'Citizen Identity & KYC Verification',
            description:
              'Verify your personal particulars against the National Aadhaar / PAN database via Aadhaar OTP or biometric e-KYC.',
            bullets: [
              'Ensure your full name matches your official land records (RoR/Khatian) or provide an affidavit in case of minor spelling variations.',
              'Provide Father / Husband Name, residential address, and active mobile number for SMS hearing notifications.',
              'Aadhaar number is stored using irreversible SHA-256 cryptographic hashing to ensure strict DPDP Act 2023 compliance.',
            ],
            tips: 'Keep your Aadhaar-linked mobile phone active to receive one-time passwords (OTP) during login and submission.',
          },
          {
            stepNumber: 2,
            title: 'Plot Selection & Landowner Schedule Particulars',
            description:
              'Select the gazetted acquisition project and specify the acquired land plots from the official village land schedule.',
            bullets: [
              'Select the Project Area (e.g., Sonepur Bazari, Rajmahal, Kenda) and notified Mouza name.',
              'Enter the JL (Jurisdiction List) Number, Khatian / Jamabandi Number, and Survey Plot Number.',
              'Enter Total Plot Acreage and your Verified Owned Share Acreage (up to 4 decimal places).',
              'For joint tenancy or undivided co-sharer land, enter your individual legal share percentage.',
            ],
            tips: 'Double-check plot numbers against your latest Record of Rights (Parcha / Khatian) before proceeding.',
          },
          {
            stepNumber: 3,
            title: 'AES-256 Encrypted Bank Account Linking',
            description:
              'Provide the bank account details where compensation awards will be disbursed via Direct Benefit Transfer (DBT/PFMS).',
            bullets: [
              'Bank account must be in the claimant’s own name matching the PAN card.',
              'Provide Bank Name, Branch Name, 11-digit IFSC code, and full Account Number.',
              'Upload a clear scanned copy of a Cancelled Cheque or Bank Passbook first page displaying account holder name, account number, and IFSC.',
              'All bank credentials are encrypted at rest with hardware-grade AES-256-GCM encryption.',
            ],
            tips: 'Joint accounts with non-claimant third parties are strictly prohibited by CIL financial rules.',
          },
          {
            stepNumber: 4,
            title: 'Mandatory Document Uploads & Statutory Declaration',
            description:
              'Upload certified copies of title documents, identity proofs, and execute the statutory declaration under penalty of perjury.',
            bullets: [
              'Certified Record of Rights (RoR / Khatian / Porcha) issued by the District Land & Land Reforms Officer (DL&LRO) / Circle Officer.',
              'Recent passport-size color photograph of the landowner/claimant.',
              'Self-attested PAN card and photo ID proof.',
              'Legal Heirship / Succession Certificate (if claiming on behalf of a deceased recorded tenant).',
              'Click "Submit Form-I Claim" to freeze your entry and initiate the 21-day public notice window.',
            ],
            tips: 'Accepted formats: PDF, JPG, PNG under 10 MB per document. Ensure scanned copies are clear and legible.',
          },
        ],
      },
      {
        id: 'plot-selection',
        title: '3. Plot Schedule, Mouza & Share Determination',
        badge: 'Survey Rules',
        lead: 'Accurate share determination is paramount. Compensation is apportioned strictly according to the legally registered share in the Record of Rights.',
        paragraphs: [
          'Under CBA Act rules, the total plot area gazetted under Section 9 is immutable. When you claim an owned share, the portal automatically cross-checks against the Claims Share Register to verify that total claimed shares do not exceed the gazetted plot area.',
          'If a plot has multiple co-sharers (joint khewat/jamabandi), each co-sharer must file a Form-I claim for their respective share, or provide a registered family partition deed / mutual consent decree.',
        ],
        tables: [
          {
            caption: 'Example of Land Share Apportionment on a 1.5000-Acre Plot',
            headers: ['Co-Sharer Name', 'Relationship', 'Share Fraction', 'Claimable Acreage', 'Status'],
            rows: [
              ['Ramesh Chandra Soren', 'Self (Elder Brother)', '1/2 Share (50%)', '0.7500 Acres', 'Eligible for Claim'],
              ['Suresh Chandra Soren', 'Brother (Co-sharer)', '1/2 Share (50%)', '0.7500 Acres', 'Eligible for Claim'],
              ['Total Gazetted Plot', 'Khatian No. 142, Plot 305', '1/1 Share (100%)', '1.5000 Acres', 'Golden Invariant Balanced'],
            ],
          },
        ],
      },
      {
        id: 'bank-linking',
        title: '4. AES-256 Encrypted Bank Account Linking',
        badge: 'DBT Security',
        lead: 'To eliminate middleman exploitation, all statutory compensation payments are executed exclusively through the Public Financial Management System (PFMS) / RBI Direct Benefit Transfer.',
        paragraphs: [
          'The claimant bank account details are verified automatically with the PFMS bank validation gateway. The account holder name must match the name on the PAN and Aadhaar identity proof.',
          'Under the COALRR Maker-Checker governance rule, any subsequent request to alter bank account details requires physical verification before the Area Land Acquisition Officer and dual authorization by the General Manager (L&RE).',
        ],
      },
      {
        id: 'mandatory-documents',
        title: '5. Mandatory Document Checklist',
        badge: 'Checklist',
        lead: 'Ensure you have the following documents scanned and ready before starting the Form-I submission wizard.',
        tables: [
          {
            caption: 'Statutory Document Requirements for Form-I Claims',
            headers: ['Document Name', 'Issuing Authority', 'Mandatory / Conditional', 'Purpose'],
            rows: [
              ['Record of Rights (RoR / Parcha)', 'DL&LRO / Revenue Circle Officer', 'Mandatory for All', 'Proof of recorded landownership'],
              ['Recent Passport Photograph', 'Self (Recent Color Photo)', 'Mandatory for All', 'Biometric claimant identification'],
              ['PAN Card Copy', 'Income Tax Department of India', 'Mandatory for All', 'Tax compliance & BR-1 quota validation'],
              ['Cancelled Cheque / Passbook Copy', 'Scheduled Commercial Bank', 'Mandatory for All', 'PFMS direct benefit transfer linking'],
              ['Legal Heirship / Succession Certificate', 'Competent Court / Sub-Divisional Magistrate', 'Conditional (Deceased Owner)', 'Establishes title of legal successors'],
              ['Registered Partition Deed', 'Sub-Registrar Office', 'Conditional (Divided Land)', 'Proof of demarcated physical shares'],
            ],
          },
        ],
      },
      {
        id: 'transparency-window',
        title: '6. 21-Day Public Notice & Transparency Window',
        badge: 'Transparency',
        lead: 'In accordance with statutory natural justice principles, every submitted Form-I claim enters a mandatory 21-day public notice window.',
        paragraphs: [
          'During these 21 calendar days, a public summary of the claim (claimant name, village, mouza, plot number, and claimed acreage) is published on the Citizen Portal Public Notice Board and displayed physically at the local Gram Panchayat office and Colliery General Manager office.',
          'Any co-sharer, family member, or neighboring landholder may submit a written objection or file an online objection under Section 8 of the CBA Act 1957. If no valid objection is sustained by the 21st day, the claim advances to technical scrutiny.',
        ],
      },
      {
        id: 'scrutiny-process',
        title: '7. Scrutiny, Joint Measurement & Verification',
        badge: 'Field Survey',
        lead: 'Following the transparency window, the Area Land & Revenue team conducts technical scrutiny and on-site joint measurement.',
        steps: [
          {
            stepNumber: 'A',
            title: 'Revenue Record Scrutiny',
            description:
              'The Colliery Revenue Inspector and Surveyor verify submitted Khatians against official District Revenue Records and Government Gazette Notification schedules.',
          },
          {
            stepNumber: 'B',
            title: 'On-Site Joint Measurement',
            description:
              'A field survey team consisting of the Colliery Surveyor, Amin, and the claimant visits the plot to demarcate physical boundaries, verify land classification (dani, baid, homestead), and assess standing crops or structures.',
          },
          {
            stepNumber: 'C',
            title: 'Joint Verification Certificate Execution',
            description:
              'A Joint Measurement Sheet (JMS) is signed on-site by the claimant and the ECL survey officers, certifying the exact surveyed acreage and physical condition.',
          },
        ],
      },
      {
        id: 'acknowledgment-slip',
        title: '8. Downloading Official Form-I Acknowledgment Slip',
        badge: 'Official Receipt',
        lead: 'Once submitted, you can immediately download the official Form-I Acknowledgment Slip directly from your dashboard.',
        paragraphs: [
          'The Form-I Acknowledgment Slip is an official statutory receipt featuring:',
          '• Official Eastern Coalfields Limited / Ministry of Coal header.',
          '• Unique alphanumeric Claim Code and precise submission timestamp.',
          '• Tamper-proof high-density QR code for instant field verification by ECL revenue officers.',
          '• Itemized schedule of claimed survey plots, mouza names, and acreage.',
          '• Next hearing and document scrutiny schedule instructions.',
        ],
        callout: {
          type: 'success',
          title: 'Preserve Your Acknowledgment Slip',
          message:
            'Print this slip and bring it along with your original documents during the physical scrutiny hearing at the Colliery Area Land Office.',
        },
      },
      {
        id: 'faq',
        title: '9. Frequently Asked Questions (FAQ)',
        badge: 'FAQ',
        faq: [
          {
            question: 'What happens if my name in the Khatian differs slightly from my Aadhaar/PAN?',
            answer:
              'You must upload an Affidavit sworn before a First Class Judicial Magistrate or Notary Public certifying that both names belong to the same individual, along with a certification from the local Village Pradhan / Revenue Inspector.',
          },
          {
            question: 'Can I submit a claim if the original recorded landholder has passed away?',
            answer:
              'Yes. In case of the recorded tenant’s demise, the surviving legal heirs must upload the official Death Certificate and a Legal Heirship / Succession Certificate issued by the competent Court or Revenue Authority (SDM/Tahasildar).',
          },
          {
            question: 'How do I check the current status of my submitted Form-I claim?',
            answer:
              'Log in to the Citizen Portal with your Aadhaar/PAN OTP. Your active claims and their exact lifecycle stage (Submitted, 21-Day Transparency Window, Scrutiny, Approved, or Payment Order) are displayed on your personal dashboard.',
          },
        ],
      },
    ],
  },

  'employment-nomination': {
    id: 'employment-nomination',
    slug: 'employment-nomination',
    title: 'Form-A & Form-V Landloser Employment Nomination & Pooling Manual',
    shortTitle: 'Employment Nomination',
    applicationCode: 'M03-APP2',
    badge: 'CIL R&R Policy 2012 Certified',
    statutoryRef: 'Clauses 4.1 & 4.2 of CIL R&R Policy 2012, BR-1, BR-2, BR-10 & BR-56 Invariants',
    readTimeMinutes: 10,
    iconName: 'Briefcase',
    targetAudience: 'Landlosers, Nominees, Co-Sharers, and Colliery Witnesses',
    description:
      'Comprehensive statutory guide for executing Form-A nomination deeds, pooling fractional land shares to achieve the mandatory 2.0000-acre threshold, submitting Form-V candidate bio-data, and navigating the 8-Gate employment approval workflow.',
    quickHighlights: [
      { label: 'Minimum Acreage', value: '2.0000 Acres (BR-10)' },
      { label: 'Rule Limit', value: 'One Job Per PAN (BR-1)' },
      { label: 'Irreversible Choice', value: 'XOR Burn: Money or Job (BR-2)' },
      { label: 'Execution Protocol', value: 'Multi-Landowner Deeds (BR-56)' },
    ],
    statutoryWarning: {
      lawAct: 'CIL R&R Policy 2012 Clauses 4.1 & 4.2',
      title: 'Irreversible XOR Burn & Multi-Subsidiary PAN Quota Lock',
      type: 'alert',
      content:
        'Under Business Rule BR-1 (One Job per PAN) and BR-2 (XOR Burn), opting for an employment nomination permanently extinguishes and burns the right to claim monetary compensation in lieu of employment for the contributed plots. Once a candidate is appointed under this quota, their PAN number is permanently locked across all Coal India Limited subsidiaries (ECL, BCCL, CCL, WCL, SECL, MCL, NCL, CMPDIL). Nominees and contributing landowners cannot apply for another employment slot under any circumstances.',
    },
    tableOfContents: [
      { id: 'statutory-quota', title: '1. The 2.0000-Acre Employment Quota Rule (BR-10)' },
      { id: 'fractional-pooling', title: '2. Pooling Fractional Plots Across Multiple Co-Sharers' },
      { id: 'nominee-eligibility', title: '3. Nominee Eligibility Criteria & Permitted Relationships' },
      { id: 'form-a-execution', title: '4. Multi-Landowner Separate Form-A Deeds Protocol (BR-56)' },
      { id: 'form-v-biodata', title: '5. Form-V Candidate Bio-Data & Form-VI Family Undertaking' },
      { id: 'eight-gate-review', title: '6. The 8-Gate Scrutiny & Approval Workflow' },
      { id: 'medical-police', title: '7. Category-I Medical Board & Police Verification' },
      { id: 'appointment-order', title: '8. Downloading Official Appointment Order & Joining' },
      { id: 'faq', title: '9. Frequently Asked Questions (FAQ)' },
    ],
    sections: [
      {
        id: 'statutory-quota',
        title: '1. The 2.0000-Acre Employment Quota Rule (BR-10)',
        badge: 'Statutory Invariant',
        lead: 'Under Clause 4.1 of the Coal India Limited Rehabilitation & Resettlement Policy 2012, provision of permanent employment in the company is governed by strict acreage benchmarks.',
        paragraphs: [
          'For land acquired under the CBA Act 1957, one permanent employment slot is admissible for every 2.0000 acres of non-irrigated land (or 1.0000 acre of perennial irrigated / homestead land as notified by the Government).',
          'In COALRR, this statutory rule is enforced at the database level as Invariant BR-10: No nomination pool can be sanctioned or approved unless the verified aggregate acreage is strictly greater than or equal to 2.0000 acres ($A \\ge 2.0000$).',
          'Under Business Rule BR-1 (One Job Per PAN), no citizen may receive more than one employment appointment across all Coal India Limited subsidiaries.',
          'Under Business Rule BR-2 (Irreversible XOR Burn), contributing land towards employment nomination permanently burns and extinguishes any claim to monetary compensation in lieu of employment for those plots.',
        ],
        callout: {
          type: 'warning',
          title: 'Precision Calculation Requirement',
          message:
            'Acreage calculations are evaluated to 4 decimal places. A contribution of 1.9999 acres is rejected by the system until fractional pooling reaches exactly 2.0000 acres.',
        },
      },
      {
        id: 'fractional-pooling',
        title: '2. Pooling Fractional Plots Across Multiple Co-Sharers',
        badge: 'Pooling Rules',
        lead: 'Small and marginal landholders whose individual holdings are less than 2.0000 acres may legally pool their fractional land shares to sponsor a single nominee.',
        paragraphs: [
          'Multiple co-sharers or family members holding land within the same coal acquisition project may combine their individual title shares. When the sum of their shares reaches 2.0000 acres, they may collectively execute nomination in favor of one mutually agreed candidate.',
          'All contributing co-sharers must be recorded landholders or certified legal heirs in the notified project schedule.',
        ],
        tables: [
          {
            caption: 'Illustration of Fractional Land Pooling Reaching 2.0000-Acre Threshold',
            headers: ['Contributing Landowner', 'Relationship', 'Mouza & Plot No.', 'Contributed Acreage', 'Running Total'],
            rows: [
              ['Anil Kumar Hansda', 'Father (Lead Owner)', 'Bahula, Plot 210', '0.8500 Acres', '0.8500 Acres'],
              ['Sunil Kumar Hansda', 'Paternal Uncle', 'Bahula, Plot 210', '0.6500 Acres', '1.5000 Acres'],
              ['Malati Hansda', 'Paternal Aunt', 'Bahula, Plot 215', '0.5000 Acres', '2.0000 Acres (Threshold Met)'],
            ],
          },
        ],
      },
      {
        id: 'nominee-eligibility',
        title: '3. Nominee Eligibility Criteria & Permitted Relationships',
        badge: 'Eligibility',
        lead: 'Only specific legal family members of the contributing landholders are eligible for employment nomination under CIL R&R Policy 2012 Clause 4.2.',
        steps: [
          {
            stepNumber: '1',
            title: 'Permitted Relationships',
            description: 'The nominated candidate must be one of the following:',
            bullets: [
              'The landloser themselves (Self).',
              'Legitimate Son (biological son of any contributing landholder).',
              'Unmarried Daughter (biological unmarried daughter of any contributing landholder).',
              'Legally Adopted Son or Daughter, provided a registered adoption deed was executed before the Section 4 notification.',
              'In exceptional cases where no direct son/daughter exists, dependent son-in-law or brother residing permanently with the family, subject to AGM and Board approval.',
            ],
          },
          {
            stepNumber: '2',
            title: 'Age & Educational Criteria',
            description:
              'The candidate must be at least 18 years of age and not have completed 35 years of age on the date of nomination (age relaxations apply for SC/ST candidates as per Government of India guidelines).',
          },
          {
            stepNumber: '3',
            title: 'Medical Fitness Standard',
            description:
              'Must be certified medically fit for underground/opencast coal mining operations in Category-I Medical Examination by the ECL Medical Board.',
          },
        ],
      },
      {
        id: 'form-a-execution',
        title: '4. Multi-Landowner Separate Form-A Deeds Protocol (BR-56)',
        badge: 'BR-56 Protocol',
        lead: 'To eliminate coercion and joint affidavit disputes, COALRR enforces Business Rule BR-56: Every contributing landowner executes an individual, standalone Form-A Deed of Nomination.',
        paragraphs: [
          'Under the old offline system, joint affidavits signed by multiple co-sharers caused widespread litigation when one co-sharer later disputed their signature. Under BR-56:',
          '1. Each contributing landowner receives a personalized Form-A Deed explicitly printing their exact contributed acreage and plot details.',
          '2. The landowner signs the deed in the presence of the nominee and TWO (2) official Colliery Witnesses (Colliery Surveyor and Personnel Officer).',
          '3. Each separate signed Form-A deed is uploaded individually to the portal with witness employee numbers and stamps.',
        ],
        callout: {
          type: 'alert',
          title: 'Colliery Witness Requirement',
          message:
            'Both witnesses must be active regular employees of Eastern Coalfields Limited who physically verify the landowner identity and witness the signing ceremony.',
        },
      },
      {
        id: 'form-v-biodata',
        title: '5. Form-V Candidate Bio-Data & Form-VI Family Undertaking',
        badge: 'Bio-Data',
        lead: 'The nominated candidate must submit Form-V bio-data and the mandatory Form-VI family maintenance undertaking.',
        paragraphs: [
          '• Form-V Bio-Data: Full name, date of birth, educational qualification certificates (Class 8/10/12 pass certificate or ITI), caste certificate, Aadhaar, PAN, and 4 passport photographs.',
          '• Form-VI Family Maintenance Undertaking: A solemn affidavit executed on non-judicial stamp paper wherein the candidate undertakes to maintain all contributing landowners and their dependent family members throughout their employment tenure.',
        ],
      },
      {
        id: 'eight-gate-review',
        title: '6. The 8-Gate Scrutiny & Approval Workflow',
        badge: '8-Gate Process',
        lead: 'To maintain absolute integrity, every employment nomination passes through 8 sequential statutory gates before an appointment order is issued.',
        tables: [
          {
            caption: 'COALRR 8-Gate Employment Nomination Lifecycle',
            headers: ['Gate', 'Scrutiny Stage', 'Responsible Authority', 'Statutory Objective'],
            rows: [
              ['Gate 1', 'Plot Quota & Record Verification', 'Colliery Surveyor & Amin', 'Validates contributed plots against gazette schedule'],
              ['Gate 2', 'Title & Share Audit', 'Area Revenue Inspector / L&RE', 'Ensures clear title and checks for duplicate claims'],
              ['Gate 3', 'Colliery Witness Verification', 'Area Personnel Manager', 'Audits witness signatures and Form-A authenticity'],
              ['Gate 4', 'Area GM Recommendation', 'Area General Manager (AGM)', 'Formally recommends proposal to Headquarters'],
              ['Gate 5', '21-Day Website Notice Freeze', 'Citizen Portal Public Notice', 'Mandatory 21-day public objection window'],
              ['Gate 6', 'HQ Screening Committee Approval', 'GM (L&RE) & HQ Screening Committee', 'Statutory compliance audit against CIL Policy'],
              ['Gate 7', 'Medical Board & Police Verification', 'ECL Medical Board & District Police', 'Category-I fitness and character verification'],
              ['Gate 8', 'Formal Appointment Order Issue', 'Director (Personnel) / GM (P/Rect)', 'Official appointment order and colliery posting'],
            ],
          },
        ],
      },
      {
        id: 'medical-police',
        title: '7. Category-I Medical Board & Police Verification',
        badge: 'Medical & Police',
        lead: 'Upon clearance of Gate 6, the candidate receives formal call letters for Category-I Medical Examination and District Police Verification.',
        paragraphs: [
          '• Category-I Medical Examination: Conducted at ECL Central Hospital (Sanctoria / Kalla). Evaluates physical fitness, vision, audiometry, chest X-ray, and cardiovascular health for underground/opencast mining standards.',
          '• District Police Verification: Special Branch of District Police conducts character and antecedent verification to ensure no criminal record exists.',
        ],
      },
      {
        id: 'appointment-order',
        title: '8. Downloading Official Appointment Order & Joining',
        badge: 'Appointment',
        lead: 'Following successful medical and police verification, the formal Appointment Order is issued and available for download in the portal.',
        paragraphs: [
          'The appointment order specifies the colliery posting, designation (e.g., General Mazdoor Category-I), reporting officer, joining date, and initial basic pay structure as per the National Coal Wage Agreement (NCWA).',
          'Candidates must report to the General Manager Office of the assigned Area with all original certificates, appointment letter, and 6 passport photographs within 30 days of issuance.',
        ],
      },
      {
        id: 'faq',
        title: '9. Frequently Asked Questions (FAQ)',
        badge: 'FAQ',
        faq: [
          {
            question: 'Can land from two different acquisition projects be pooled together for one job?',
            answer:
              'No. Pooling is strictly permitted only among plots acquired under the same Land Acquisition Project and notified Mouza group under CBA Act 1957.',
          },
          {
            question: 'What happens if a contributing landowner withdraws their consent during the process?',
            answer:
              'If a landowner withdraws consent before Gate 5 clearance, the pool becomes invalid unless replacement land of equal acreage within the same project is substituted. Consent cannot be withdrawn after Gate 6 approval.',
          },
          {
            question: 'Is married daughter eligible for employment nomination?',
            answer:
              'Under CIL R&R Policy 2012, unmarried daughters are eligible. A married daughter may be considered only if she is completely dependent on the landloser family and approved by the Corporate Board under special relaxation clauses.',
          },
        ],
      },
    ],
  },

  'paf-census': {
    id: 'paf-census',
    slug: 'paf-census',
    title: 'Project Affected Family (PAF) Census & Digital Card Manual',
    shortTitle: 'PAF Census & Card',
    applicationCode: 'M03-APP3',
    badge: 'National R&R Policy Compliant',
    statutoryRef: 'National Policy on Rehabilitation & Resettlement & CIL R&R Policy 2012',
    readTimeMinutes: 7,
    iconName: 'Users',
    targetAudience: 'Project Affected Families, Displaced Householders, and Community Leaders',
    description:
      'Official manual for reviewing demographic records, managing the family member roster, inspecting surveyed homestead structures, verifying bank accounts for displacement allowances, and generating the verified CR-80 Digital PAF Identity Card with QR code.',
    quickHighlights: [
      { label: 'Card Format', value: 'CR-80 Digital Identity Card' },
      { label: 'Family Unit', value: 'Head of Family + Dependents' },
      { label: 'Allowances', value: 'Resettlement & Subsistence' },
      { label: 'Verification', value: 'Joint Baseline Survey' },
    ],
    statutoryWarning: {
      lawAct: 'National R&R Policy & CIL R&R Policy 2012',
      title: 'Baseline Cut-off Date & Demarcation Rule',
      type: 'info',
      content:
        'All demographic records, family structures, and immovable asset claims are verified strictly with reference to the statutory cut-off date (the date of publication of Section 4 notification under CBA Act 1957). Structures erected or family members added after the cut-off date are not entitled to rehabilitation benefits or resettlement plot allotment.',
    },
    tableOfContents: [
      { id: 'paf-definition', title: '1. Definition of Project Affected Family (PAF)' },
      { id: 'demographics', title: '2. Demographics & Special Category Protections' },
      { id: 'family-roster', title: '3. Managing the Family Roster & Dependents' },
      { id: 'structure-assets', title: '4. Surveyed Homestead Structures & Immovable Assets' },
      { id: 'displacement-package', title: '5. R&R Resettlement Package & Bank Verification' },
      { id: 'digital-paf-card', title: '6. Generating & Printing the CR-80 Digital PAF Card' },
      { id: 'faq', title: '7. Frequently Asked Questions (FAQ)' },
    ],
    sections: [
      {
        id: 'paf-definition',
        title: '1. Definition of Project Affected Family (PAF)',
        badge: 'Definitions',
        lead: 'A Project Affected Family (PAF) is defined under the National R&R Policy and CIL R&R Policy 2012 as any family whose homestead, agricultural land, or primary source of livelihood has been acquired for coal mining operations.',
        paragraphs: [
          'A family unit comprises: Head of Family (HoF), legally married spouse, minor children, dependent parents, and unmarried daughters.',
          'Major sons (adult unmarried or married sons residing in a separate cooking unit on the date of Section 4 notification) who were residing in the acquired homestead are recognized as separate family units entitled to individual rehabilitation assistance where approved by the State Government / SLAO.',
        ],
      },
      {
        id: 'demographics',
        title: '2. Demographics & Special Category Protections',
        badge: 'Social Protection',
        lead: 'The portal records social category classifications (General, OBC, SC, ST) with mandatory certificate verification.',
        paragraphs: [
          'Under statutory guidelines, Scheduled Tribe (ST) families displaced from notified scheduled areas receive special statutory protections: an additional 25% one-time rehabilitation grant and priority allocation of agricultural and residential land in resettlement colonies.',
        ],
      },
      {
        id: 'family-roster',
        title: '3. Managing the Family Roster & Dependents',
        badge: 'Roster Management',
        lead: 'The Head of Family must review and keep the family roster updated to ensure all legitimate dependents receive medical, education, and community welfare entitlements.',
        steps: [
          {
            stepNumber: 1,
            title: 'Verify Head of Family (HoF) Particulars',
            description:
              'Check name, Aadhaar last-4, PAN, and voter photo identity number for the registered Family Head.',
          },
          {
            stepNumber: 2,
            title: 'Inspect Dependent Family Members',
            description:
              'Verify listed family members, their relationship to HoF, gender, date of birth, and marital status.',
          },
          {
            stepNumber: 3,
            title: 'Submit Corrections or Additions',
            description:
              'If a legitimate dependent is missing or misspelled, submit an online correction request with birth certificates or marriage registration proof for Area R&R Officer review.',
          },
        ],
      },
      {
        id: 'structure-assets',
        title: '4. Surveyed Homestead Structures & Immovable Assets',
        badge: 'Asset Valuation',
        lead: 'Before physical relocation, an on-site joint baseline survey records all homestead buildings and immovable fixtures.',
        tables: [
          {
            caption: 'Immovable Asset Survey Categories Recorded in PAF Dossier',
            headers: ['Asset Type', 'Measurement Unit', 'Assessment Authority', 'Compensation Formula'],
            rows: [
              ['Pucca / Semi-Pucca Residential House', 'Plinth Area (Sq. Meters)', 'ECL Civil Engineering & PWD', 'CPWD Schedule of Rates without depreciation deduction'],
              ['Katcha / Mud-Thatched Dwelling', 'Plinth Area (Sq. Meters)', 'ECL Civil Engineering', 'Approved rural replacement cost scale'],
              ['Drinking Water Tubewell / Masonry Well', 'Per Well Unit + Depth', 'Public Health Engineering (PHE)', 'Standard replacement installation cost'],
              ['Fruit-Bearing & Timber Trees', 'Girth & Age Classification', 'District Forest & Horticulture Officer', 'Capitalized economic yield formula'],
              ['Boundary Wall / Cattle Shed / Gate', 'Linear Meters / Sq. Meters', 'ECL Civil Engineering', 'Actual material and labor replacement value'],
            ],
          },
        ],
      },
      {
        id: 'displacement-package',
        title: '5. R&R Resettlement Package & Bank Verification',
        badge: 'Resettlement Benefits',
        lead: 'Displaced families are entitled to a comprehensive resettlement and rehabilitation package under CIL Policy.',
        paragraphs: [
          '• Resettlement Colony Plot: Allocation of a developed residential plot (minimum 100 sq. meters in rural areas / 50 sq. meters in urban periphery) with roads, piped drinking water, electricity, school, and dispensary.',
          '• House Construction Grant: In lieu of a colony plot, a one-time lump-sum grant for self-construction.',
          '• Subsistence Allowance: Monthly subsistence grant for 12 months from the date of physical displacement.',
          '• Shifting Allowance: Transportation and shifting grant to move domestic belongings and cattle.',
        ],
      },
      {
        id: 'digital-paf-card',
        title: '6. Generating & Printing the CR-80 Digital PAF Card',
        badge: 'Digital ID Card',
        lead: 'Once census verification is complete, the family receives an official CR-80 format Digital PAF Identity Card.',
        paragraphs: [
          'The CR-80 Digital Card conforms to standard credit-card / PVC identity specifications (85.60 mm × 53.98 mm) and features:',
          '• Unique Family Code (e.g., PAF-ECL-2026-0042) and Village/Mouza tag.',
          '• Color photograph of the Head of Family.',
          '• Total verified family member count and social category.',
          '• Tamper-proof 2D QR Code containing a cryptographically signed verification payload for instant offline authentication by welfare and medical staff.',
          '• Direct print button on the portal formatted for PVC card printers or paper lamination.',
        ],
      },
      {
        id: 'faq',
        title: '7. Frequently Asked Questions (FAQ)',
        badge: 'FAQ',
        faq: [
          {
            question: 'Can I add a newborn child or newlywed daughter-in-law to the PAF card?',
            answer:
              'Yes. You can submit an online addition request under the PAF Roster section by attaching the child’s birth certificate or marriage registration certificate.',
          },
          {
            question: 'Is the CR-80 PAF Card mandatory for receiving R&R grants?',
            answer:
              'Yes. The CR-80 Digital PAF Card is the primary statutory identity document required during physical displacement, resettlement colony plot allocation, and community welfare benefits.',
          },
        ],
      },
    ],
  },

  'compensation-tracking': {
    id: 'compensation-tracking',
    slug: 'compensation-tracking',
    title: 'Compensation Award, Share Apportionment & Payment Tracking Manual',
    shortTitle: 'Compensation Tracking',
    applicationCode: 'M03-APP4',
    badge: 'Section 11 CBA Act 1957',
    statutoryRef: 'Section 11 CBA Act 1957, RFCTLARR Act 2013 First Schedule Principles',
    readTimeMinutes: 9,
    iconName: 'CreditCard',
    targetAudience: 'Claimants, Financial Guardians, and Banking Beneficiaries',
    description:
      'Detailed statutory guide explaining the components of your compensation award (Market Value, 100% Solatium, 12% Additional Compensation), the Share Register Golden Invariant (B + C = T), and tracking the 4-stage DBT payment lifecycle from assessment to bank credit.',
    quickHighlights: [
      { label: 'Solatium', value: '100% on Land & Assets' },
      { label: 'Additional Comp', value: '12% per Annum' },
      { label: 'Share Invariant', value: 'B + C ≡ T (Balance Invariant)' },
      { label: 'Disbursement', value: 'Direct Benefit Transfer (PFMS)' },
    ],
    statutoryWarning: {
      lawAct: 'Section 11, CBA Act 1957',
      title: 'Statutory Compensation Finality & Bank Account Anti-Diversion Rule',
      type: 'warning',
      content:
        'Compensation awards determined under Section 11 are public statutory funds. Any attempt to divert compensation into unauthorized third-party accounts or submit fraudulent share claims is subject to immediate recovery under the Public Demands Recovery Act and criminal prosecution. Bank account alterations are governed by strict Maker-Checker verification.',
    },
    tableOfContents: [
      { id: 'award-components', title: '1. Components of the Statutory Compensation Award' },
      { id: 'golden-invariant', title: '2. The Share Register Golden Invariant (B + C ≡ T)' },
      { id: 'four-stages', title: '3. 4-Stage Payment Lifecycle from Assessment to DBT' },
      { id: 'maker-checker', title: '4. Bank Account Verification & Maker-Checker Protocol' },
      { id: 'tracking-dashboard', title: '5. Using the Compensation Tracking Dashboard' },
      { id: 'faq', title: '6. Frequently Asked Questions (FAQ)' },
    ],
    sections: [
      {
        id: 'award-components',
        title: '1. Components of the Statutory Compensation Award',
        badge: 'Award Breakdown',
        lead: 'Compensation for acquired land and assets is computed strictly in accordance with statutory mandates.',
        tables: [
          {
            caption: 'Statutory Breakdown of Land Acquisition Compensation Award',
            headers: ['Component', 'Percentage / Formula', 'Statutory Authority', 'Description'],
            rows: [
              ['Basic Market Value (BMV)', 'Market Rate × Acquired Area', 'District Collector / SLAO', 'Base valuation derived from registered sale deeds and circle rates'],
              ['Statutory Solatium', '100% of Basic Market Value', 'RFCTLARR First Schedule', 'Mandatory 100% solatium for compulsory acquisition of land & structures'],
              ['Additional Compensation', '12% per annum on Market Value', 'Section 11 CBA Act 1957', 'Calculated from date of Section 4 notification to date of vesting/award'],
              ['Structure & Building Valuation', 'CPWD Schedule of Rates', 'ECL Civil Engineering', 'Full replacement cost of residential & commercial buildings'],
              ['Trees & Standing Crops', 'Forest / Horticulture Valuation', 'District Agricultural Officers', 'Timber valuation plus capitalized fruit yield'],
            ],
          },
        ],
      },
      {
        id: 'golden-invariant',
        title: '2. The Share Register Golden Invariant (B + C ≡ T)',
        badge: 'Mathematical Invariant',
        lead: 'To protect landowners against unauthorized dilution or duplicate claims, COALRR enforces the Golden Share Invariant.',
        paragraphs: [
          'For every acquired survey plot, the sum of Disbursed / Claimed Acreage ($B$) plus Remaining Balance Acreage ($C$) must at all times identically equal the Total Gazetted Acquired Acreage ($T$):',
          '$$B + C \\equiv T$$',
          'This cryptographic invariant prevents phantom land additions, double payouts, and clerical over-allocations across all tenures.',
        ],
      },
      {
        id: 'four-stages',
        title: '3. 4-Stage Payment Lifecycle from Assessment to DBT',
        badge: 'Payment Lifecycle',
        lead: 'Your compensation proceeds through 4 transparent, auditable stages.',
        steps: [
          {
            stepNumber: 1,
            title: 'Stage 1: Assessment & Award Calculation',
            description:
              'The Area Land Acquisition Committee verifies land title, applies circle rates and solatium, and calculates the gross award per co-sharer.',
          },
          {
            stepNumber: 2,
            title: 'Stage 2: HQ Financial Sanction',
            description:
              'The General Manager (L&RE) and Director (Finance) audit the calculation sheet and release financial sanction orders from corporate treasury.',
          },
          {
            stepNumber: 3,
            title: 'Stage 3: Payment Order Generation (e-Bill)',
            description:
              'An electronic payment voucher is generated and transmitted to the Public Financial Management System (PFMS) gateway.',
          },
          {
            stepNumber: 4,
            title: 'Stage 4: Direct Benefit Transfer (DBT Credit)',
            description:
              'Funds are credited directly into your verified bank account via RBI NEFT/RTGS. An SMS notification with transaction UTR is dispatched immediately.',
          },
        ],
      },
      {
        id: 'maker-checker',
        title: '4. Bank Account Verification & Maker-Checker Protocol',
        badge: 'Security Protocol',
        lead: 'Preventing unauthorized diversion of public compensation funds is guaranteed by dual-level verification.',
        paragraphs: [
          'Under the Maker-Checker protocol, any change to a claimant’s bank account details must be initiated by the Colliery Revenue Clerk (Maker), backed by a physical cancelled cheque and biometric authentication, and independently approved by the Area Manager (L&RE) (Checker).',
        ],
      },
      {
        id: 'tracking-dashboard',
        title: '5. Using the Compensation Tracking Dashboard',
        badge: 'Dashboard Guide',
        lead: 'Track every rupee of your compensation award in real time from your citizen dashboard.',
        paragraphs: [
          'The Compensation Tracking tab displays:',
          '• Itemized breakdown of gross compensation, solatium, 12% additional compensation, and statutory TDS (if applicable).',
          '• Real-time status progress bar (Assessment → Sanctioned → Payment Order → Credited).',
          '• Bank transaction UTR number and credit timestamp for completed disbursements.',
          '• Downloadable Form-16A / TDS Certificates for annual income tax filing.',
        ],
      },
      {
        id: 'faq',
        title: '6. Frequently Asked Questions (FAQ)',
        badge: 'FAQ',
        faq: [
          {
            question: 'Is income tax deducted at source (TDS) on agricultural land compensation?',
            answer:
              'Under Section 96 of the RFCTLARR Act 2013 and Section 10(37) of the Income Tax Act 1961, compensation awarded for compulsory acquisition of agricultural land is completely exempt from income tax and capital gains tax. No TDS is deducted.',
          },
          {
            question: 'How long does it take for funds to reflect in my bank account after sanction?',
            answer:
              'Once financial sanction is approved at Stage 2, PFMS payment orders are generated within 3 to 5 business days, and funds typically credit via DBT within 24 to 48 banking hours.',
          },
        ],
      },
    ],
  },

  'grievances-objections': {
    id: 'grievances-objections',
    slug: 'grievances-objections',
    title: '21-Day Public Notices & Grievance Redressal Manual',
    shortTitle: 'Grievances & Objections',
    applicationCode: 'M03-APP5',
    badge: 'Statutory Redressal',
    statutoryRef: 'Sections 8, 14 & 17 of CBA Act 1957 & CPGRAMS Guidelines',
    readTimeMinutes: 7,
    iconName: 'HelpCircle',
    targetAudience: 'Aggrieved Landholders, Objectors, Co-Sharers, and Public Citizens',
    description:
      'Official manual detailing the 21-day public notice objection period, grounds for filing statutory objections under Section 8 of the CBA Act 1957, dispute adjudication by the Tribunal / Special Land Acquisition Officer, and citizen grievance escalation channels.',
    quickHighlights: [
      { label: 'Objection Window', value: '21 Calendar Days' },
      { label: 'Statutory Ground', value: 'Section 8 of CBA Act 1957' },
      { label: 'Tribunal Referral', value: 'Sections 14 & 17 Dispute Court' },
      { label: 'Toll-Free Helpline', value: '1800-345-6500' },
    ],
    statutoryWarning: {
      lawAct: 'Sections 8, 14 & 17, CBA Act 1957',
      title: 'Time-Barred Objections Notice & Dispute Tribunal Jurisdiction',
      type: 'warning',
      content:
        'Objections against published Form-III acquisition notices, land schedules, or Form-I claims must be lodged within 21 calendar days of publication. Objections submitted after the statutory 21-day window are time-barred by law. Unresolved title disputes between competing co-sharers are referred to the Special Land Acquisition Tribunal under Section 14/17 of CBA Act 1957, with the compensation amount deposited into the civil court registry.',
    },
    tableOfContents: [
      { id: 'public-notices', title: '1. The 21-Day Public Notice Transparency Window' },
      { id: 'filing-objections', title: '2. Grounds & Procedure for Filing Section 8 Objections' },
      { id: 'tribunal-adjudication', title: '3. Adjudication by Dispute Tribunal & SLAO' },
      { id: 'grievance-channels', title: '4. Citizen Grievance Escalation Channels' },
      { id: 'helpline-darbar', title: '5. Toll-Free Helpline & Weekly Citizen Darbar' },
      { id: 'faq', title: '6. Frequently Asked Questions (FAQ)' },
    ],
    sections: [
      {
        id: 'public-notices',
        title: '1. The 21-Day Public Notice Transparency Window',
        badge: 'Transparency',
        lead: 'Statutory fairness requires that every acquisition proposal and claim schedule be open for public review.',
        paragraphs: [
          'Under CBA Act rules, upon gazetting or submission of Form-I claims, a mandatory 21-day public notice window begins.',
          'Notice summaries are published online on the Citizen Portal Public Notice Board and physically displayed at:',
          '1. Notice Board of the concerned Gram Panchayat Bhavan.',
          '2. Office of the Block Development Officer (BDO) / Tahasildar.',
          '3. Office of the Colliery General Manager / Area Land Office.',
        ],
      },
      {
        id: 'filing-objections',
        title: '2. Grounds & Procedure for Filing Section 8 Objections',
        badge: 'Section 8 Objections',
        lead: 'Any person having an interest in the acquired land or disputing the published particulars may file a formal objection.',
        steps: [
          {
            stepNumber: 'Ground A',
            title: 'Title & Ownership Contests',
            description:
              'Disputes where a claimant has filed an unauthorized claim over land belonging to another person or joint co-sharers without partition.',
          },
          {
            stepNumber: 'Ground B',
            title: 'Acreage & Boundary Discrepancies',
            description:
              'Objections where the surveyed plot area or claimant’s specified share differs from the physical holding or latest Record of Rights.',
          },
          {
            stepNumber: 'Ground C',
            title: 'Employment Nomination Disputes',
            description:
              'Where a co-sharer has nominated a candidate without obtaining the legal written consent of all contributing landowners.',
          },
          {
            stepNumber: 'Ground D',
            title: 'Valuation & Classification Errors',
            description:
              'Where fertile irrigated land (dani/bahal) has been mistakenly classified as uncultivated barren land or structure values were omitted.',
          },
        ],
      },
      {
        id: 'tribunal-adjudication',
        title: '3. Adjudication by Dispute Tribunal & SLAO',
        badge: 'Tribunal Procedure',
        lead: 'All valid objections are heard by the Special Land Acquisition Officer (SLAO) / Competent Authority.',
        paragraphs: [
          'The Competent Authority issues formal summon notices to both parties specifying the hearing date, venue, and required original documents.',
          'If a title dispute involves complex civil heirship or pending civil litigation, the Competent Authority refers the matter to the Special Land Acquisition Tribunal under Section 14 and deposits the disputed compensation into the Court registry under Section 17, allowing mining operations to proceed without prejudice.',
        ],
      },
      {
        id: 'grievance-channels',
        title: '4. Citizen Grievance Escalation Channels',
        badge: 'Escalation Channels',
        lead: 'Multiple convenient channels are available for lodging general grievances, delays, or service complaints.',
        tables: [
          {
            caption: 'ECL Citizen Redressal & Escalation Framework',
            headers: ['Level', 'Channel / Platform', 'Authority', 'Turnaround Time (TAT)'],
            rows: [
              ['Level 1', 'Online Citizen Portal Grievance', 'Colliery Nodal Land Officer', '7 Working Days'],
              ['Level 2', 'Toll-Free Helpline (1800-345-6500)', 'ECL Central Grievance Cell', '3 Working Days'],
              ['Level 3', 'Area Citizen Darbar (Weekly Hearing)', 'Area General Manager (AGM)', 'Every Wednesday 10:00 AM'],
              ['Level 4', 'CPGRAMS (pgportal.gov.in)', 'Ministry of Coal / CIL HQ', '30 Calendar Days'],
            ],
          },
        ],
      },
      {
        id: 'helpline-darbar',
        title: '5. Toll-Free Helpline & Weekly Citizen Darbar',
        badge: 'Direct Assistance',
        lead: 'Get personal assistance from dedicated land revenue officers.',
        paragraphs: [
          '• Toll-Free Helpline: Call 1800-345-6500 (Toll-Free) Monday through Saturday from 09:30 AM to 05:30 PM IST. Dedicated multi-lingual operators assist in Bengali, Hindi, and English.',
          '• Weekly Citizen Darbar: Held every Wednesday from 10:00 AM to 01:00 PM at all Colliery Area General Manager Offices. Landlosers and PAF members can meet senior revenue and personnel officers without prior appointment.',
        ],
      },
      {
        id: 'faq',
        title: '6. Frequently Asked Questions (FAQ)',
        badge: 'FAQ',
        faq: [
          {
            question: 'Can I withdraw an objection after filing it?',
            answer:
              'Yes. If parties reach a mutual family settlement, the objector may file a formal withdrawal petition accompanied by an affidavit before the Competent Authority.',
          },
          {
            question: 'How do I track my grievance registered through the helpline?',
            answer:
              'Whenever a grievance is registered, an SMS containing a unique Grievance Tracking Number (e.g., GRV-2026-1049) is sent to your registered mobile. You can view its real-time resolution remarks on the portal.',
          },
        ],
      },
    ],
  },
}

export function getAllCitizenManuals(): CitizenManualItem[] {
  return Object.values(CITIZEN_MANUALS)
}

export function getCitizenManualBySlug(slug: string): CitizenManualItem | undefined {
  if (slug in CITIZEN_MANUALS) {
    return CITIZEN_MANUALS[slug as CitizenManualSlug]
  }
  return undefined
}

export function isValidManualSlug(slug: string): slug is CitizenManualSlug {
  return slug in CITIZEN_MANUALS
}

