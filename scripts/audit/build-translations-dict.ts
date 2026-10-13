import fs from 'fs';
import path from 'path';

// Load grouped missing keys
const grouped: Record<string, Array<{ key: string; rawKey: string; file: string; line: number; context: string }>> = 
  JSON.parse(fs.readFileSync('scripts/audit/out/grouped-missing.json', 'utf8'));

// High-quality bilingual translation builder
const allTranslations: Record<string, Record<string, { en: string; hi: string }>> = {};

// Dictionary of manual overrides & specialized statutory terminology
const domainDict: Record<string, { en: string; hi: string }> = {
  // audit
  'audit::metadata_title': { en: 'Audit Logs | COALRR', hi: 'ऑडिट लॉग्स | COALRR' },
  'audit::metadata_desc': { en: 'Immutable audit trail of system activities', hi: 'सिस्टम गतिविधियों का अपरिवर्तनीय ऑडिट ट्रेल' },
  'audit::title': { en: 'Audit Logs', hi: 'ऑडिट लॉग्स' },
  'audit::desc': { en: 'Immutable system audit logs and activity trail', hi: 'अपरिवर्तनीय सिस्टम ऑडिट लॉग्स और गतिविधि ट्रेल' },
  'audit::loading': { en: 'Loading audit logs…', hi: 'ऑडिट लॉग्स लोड हो रहे हैं…' },

  // localization
  'localization::metadata_title': { en: 'Localization & Languages | COALRR', hi: 'स्थानीयकरण एवं भाषाएं | COALRR' },
  'localization::title': { en: 'Localization & Languages', hi: 'स्थानीयकरण एवं भाषाएं' },
  'localization::desc': { en: 'Manage UI translations, locales, and linguistic keys', hi: 'यूआई अनुवाद, भाषाएं और भाषाई कुंजियां प्रबंधित करें' },
  'localization::tab_translations': { en: 'Translations', hi: 'अनुवाद' },
  'localization::tab_languages': { en: 'Languages', hi: 'भाषाएं' },

  // master_data
  'master_data::title': { en: 'Master Data Management', hi: 'मास्टर डेटा प्रबंधन' },
  'master_data::desc': { en: 'Manage lookup tables, dictionaries, and statutory parameters', hi: 'लुकअप तालिकाएं, शब्दकोश और वैधानिक पैरामीटर प्रबंधित करें' },

  // errors
  'errors::load_master_table': { en: 'Failed to load master table:', hi: 'मास्टर तालिका लोड करने में विफल:' },
  'errors::load_roles': { en: 'Failed to load roles and permission profiles', hi: 'भूमिकाएं और अनुमति प्रोफ़ाइल लोड करने में विफल' },
  'errors::load_settings': { en: 'Failed to load system settings', hi: 'सिस्टम सेटिंग्स लोड करने में विफल' },
  'errors::load_users': { en: 'Failed to load user accounts', hi: 'उपयोगकर्ता खाते लोड करने में विफल' },

  // dashboard
  'dashboard::title': { en: 'Admin Overview', hi: 'प्रशासन अवलोकन' },
  'dashboard::desc': { en: 'System health, tenant activity, and platform metrics', hi: 'सिस्टम स्थिति, टेनेंट गतिविधि और प्लेटफ़ॉर्म मेट्रिक्स' },
  'dashboard::total_users': { en: 'Total Users', hi: 'कुल उपयोगकर्ता' },
  'dashboard::total_users_delta': { en: 'Active registered enterprise accounts', hi: 'सक्रिय पंजीकृत एंटरप्राइज़ खाते' },
  'dashboard::active_roles': { en: 'Active Roles', hi: 'सक्रिय भूमिकाएं' },
  'dashboard::active_roles_desc': { en: 'Configured role-based access control profiles', hi: 'कॉन्फ़िगर की गई भूमिका-आधारित पहुँच नियंत्रण प्रोफ़ाइल' },

  // roles
  'roles::permissions_btn': { en: 'Permissions', hi: 'अनुमतियाँ' },
  'roles::manage_permissions': { en: 'Manage Permissions', hi: 'अनुमतियाँ प्रबंधित करें' },
  'roles::manage_permissions_desc': { en: 'Select permissions for this role. Changes take effect immediately upon save.', hi: 'इस भूमिका के लिए अनुमतियाँ चुनें। परिवर्तन सहेजने पर तुरंत प्रभावी होंगे।' },
  'roles::permissions_selected': { en: 'permission(s) selected', hi: 'अनुमति(यां) चयनित' },
  'roles::save_permissions': { en: 'Save Permissions', hi: 'अनुमतियाँ सहेजें' },

  // metadata
  'metadata::employment': { en: 'Employment Verification | COALRR', hi: 'रोज़गार सत्यापन | COALRR' },
  'metadata::employment_wizard': { en: 'Employment Application Wizard | COALRR', hi: 'रोज़गार आवेदन विज़ार्ड | COALRR' },
  'metadata::nomination': { en: 'Nominee Package Deal | COALRR', hi: 'नामिती पैकेज डील | COALRR' },
  'metadata::paf_census': { en: 'PAF Census Register | COALRR', hi: 'पीएएफ जनगणना रजिस्टर | COALRR' },
  'metadata::title': { en: 'COALRR Platform', hi: 'COALRR प्लेटफ़ॉर्म' },
  'metadata::payment_ledger': { en: 'Form-D Payment Ledger | COALRR', hi: 'फॉर्म-D भुगतान लेज़र | COALRR' },
  'metadata::payrolls': { en: 'Compensation Payrolls | COALRR', hi: 'मुआवज़ा पेरोल | COALRR' },
  'metadata::project_master': { en: 'Project Master & GIS | COALRR', hi: 'परियोजना मास्टर एवं जीआईएस | COALRR' },
  'metadata::proposals': { en: 'Land Acquisition Proposals | COALRR', hi: 'भूमि अधिग्रहण प्रस्ताव | COALRR' },
  'metadata::rnr_asset': { en: 'R&R Asset Register | COALRR', hi: 'आरएंडआर परिसंपत्ति रजिस्टर | COALRR' },
  'metadata::workflows': { en: 'Workflow Approvals | COALRR', hi: 'कार्यप्रवाह अनुमोदन | COALRR' },

  // pages
  'pages::wizard_title': { en: 'PAF Census Registration', hi: 'पीएएफ जनगणना पंजीकरण' },
  'pages::wizard_desc': { en: 'Capture project-affected family demographics, land parcels, and physical assets', hi: 'परियोजना प्रभावित परिवार जनसांख्यिकी, भूमि पार्सल और भौतिक परिसंपत्तियों को दर्ज करें' },
  'pages::back_to_list': { en: 'Back to Census Register', hi: 'जनगणना रजिस्टर पर वापस जाएं' },
  'pages::loading_family': { en: 'Loading family details…', hi: 'परिवार विवरण लोड हो रहा है…' },
  'pages::back_to_register': { en: 'Back to Register', hi: 'रजिस्टर पर वापस जाएं' },
  'pages::error_loading': { en: 'Error loading census record', hi: 'जनगणना रिकॉर्ड लोड करने में त्रुटि' },
  'pages::paf_id_label': { en: 'PAF ID', hi: 'पीएएफ आईडी' },
  'pages::project': { en: 'Project', hi: 'परियोजना' },
  'pages::registered': { en: 'Registered Date', hi: 'पंजीकरण तिथि' },

  // common & captcha
  'common::metadata_title': { en: 'User Profile | COALRR', hi: 'उपयोगकर्ता प्रोफ़ाइल | COALRR' },
  'common::checklist_ui.status_completed': { en: 'Stage Completed', hi: 'चरण पूर्ण' },
  'common::checklist_ui.status_current': { en: 'Stage In Progress', hi: 'चरण प्रगति पर' },
  'common::checklist_ui.no_stage_items': { en: 'No checklist items configured for this stage', hi: 'इस चरण के लिए कोई चेकलिस्ट मद कॉन्फ़िगर नहीं की गई है' },
  'common::title': { en: 'COALRR Land Revenue Management', hi: 'COALRR भूमि राजस्व प्रबंधन' },
  'common::key': { en: 'Key', hi: 'कुंजी' },
  'common::captcha.unsolvable': { en: 'Could not auto-calculate CAPTCHA', hi: 'कैप्चा की स्वतः गणना नहीं की जा सकी' },
  'common::captcha.passed': { en: 'Security Check Passed', hi: 'सुरक्षा जाँच सफल' },
  'common::captcha.security_check': { en: 'Security Check', hi: 'सुरक्षा जाँच' },
  'common::captcha.solve_to_continue': { en: 'Solve to continue', hi: 'जारी रखने के लिए हल करें' },
  'common::captcha.auto_fill_title': { en: 'Auto calculate and fill CAPTCHA', hi: 'कैप्चा की स्वतः गणना करें और भरें' },
  'common::captcha.auto_fill': { en: 'Auto Fill', hi: 'स्वतः भरें' },
  'common::captcha.new_challenge': { en: 'Get a new challenge', hi: 'नई चुनौती प्राप्त करें' },
  'common.shell::loading': { en: 'Loading…', hi: 'लोड हो रहा है…' },

  // project_master
  'project_master::employment_compliance.proposed': { en: 'Proposed Employment Quota', hi: 'प्रस्तावित रोज़गार कोटा' },

  // land_acquisition
  'land_acquisition::kpi.proposed_employment': { en: 'Proposed Employment Quota', hi: 'प्रस्तावित रोज़गार कोटा' },
  'land_acquisition::detail.dossier_download_started': { en: 'Proposal dossier download started…', hi: 'प्रस्ताव फ़ाइल डाउनलोड प्रारंभ हुई…' },
  'land_acquisition::detail.dossier_download_fail': { en: 'Failed to download proposal dossier', hi: 'प्रस्ताव फ़ाइल डाउनलोड करने में विफल' },
  'land_acquisition::detail.download_dossier': { en: 'Download Proposal Dossier (ZIP)', hi: 'प्रस्ताव फ़ाइल डाउनलोड करें (ZIP)' }
};

// Vocabulary mappings for procedural generation
const enVocab: Record<string, string> = {
  col: 'Column',
  desc: 'Description',
  btn: 'Button',
  nav: 'Navigation',
  ph: 'Placeholder',
  stat: 'Statistic',
  stats: 'Statistics',
  req: 'Required',
  num: 'Number',
  no: 'Number',
  id: 'ID',
  kyc: 'KYC',
  dob: 'Date of Birth',
  aadhaar: 'Aadhaar',
  pan: 'PAN',
  paf: 'PAF',
  sla: 'SLA',
  ecl: 'ECL',
  cba: 'CBA',
  ror: 'RoR',
  dbt: 'DBT',
  ifsc: 'IFSC',
  bpl: 'BPL',
  xor: 'XOR',
  sc_st: 'SC/ST',
  obc: 'OBC',
  gen: 'General',
  ft: 'ft',
  sqft: 'sq. ft.',
  ha: 'Hectares',
  ac: 'Acres',
  rnr: 'R&R',
  rfctlarr: 'RFCTLARR',
  khesra: 'Khesra / Plot',
  khata: 'Khata',
  mouza: 'Mauza'
};

const hiVocab: Record<string, string> = {
  claim: 'दावा',
  claims: 'दावे',
  claimant: 'दावेदार',
  land: 'भूमि',
  acquisition: 'अधिग्रहण',
  compensation: 'मुआवज़ा',
  award: 'अधिनिर्णय',
  disbursement: 'संवितरण',
  payment: 'भुगतान',
  ledger: 'लेज़र',
  nominee: 'नामिती',
  nomination: 'नामांकन',
  employment: 'रोज़गार',
  job: 'नौकरी',
  application: 'आवेदन',
  wizard: 'विज़ार्ड',
  family: 'परिवार',
  census: 'जनगणना',
  member: 'सदस्य',
  members: 'सदस्य',
  head: 'मुखिया',
  structure: 'संरचना',
  structures: 'संरचनाएं',
  asset: 'परिसंपत्ति',
  assets: 'परिसंपत्तियां',
  homestead: 'आवासीय',
  tree: 'वृक्ष',
  trees: 'वृक्ष',
  verification: 'सत्यापन',
  verified: 'सत्यापित',
  unverified: 'असत्यापित',
  pending: 'लंबित',
  approved: 'स्वीकृत',
  rejected: 'अस्वीकृत',
  submitted: 'प्रस्तुत',
  draft: 'प्रारूप',
  completed: 'पूर्ण',
  active: 'सक्रिय',
  inactive: 'निष्क्रिय',
  frozen: 'फ्रीज',
  lock: 'लॉक',
  locked: 'लॉक किया गया',
  unlock: 'अनलॉक',
  workflow: 'कार्यप्रवाह',
  inbox: 'इनबॉक्स',
  task: 'कार्य',
  tasks: 'कार्य',
  review: 'समीक्षा',
  decision: 'निर्णय',
  approve: 'स्वीकृत करें',
  reject: 'अस्वीकार करें',
  query: 'प्रश्न',
  signature: 'हस्ताक्षर',
  seal: 'मुहर',
  signed: 'हस्ताक्षरित',
  statutory: 'वैधानिक',
  checklist: 'चेकलिस्ट',
  remarks: 'टिप्पणी',
  justification: 'औचित्य',
  baseline: 'आधारभूत रेखा',
  survey: 'सर्वेक्षण',
  surveyor: 'सर्वेक्षक',
  inspection: 'निरीक्षण',
  khesra: 'खेसरा / प्लॉट',
  plot: 'प्लॉट',
  plots: 'प्लॉट',
  khata: 'खाता',
  mouza: 'मौजा',
  village: 'गाँव',
  district: 'ज़िला',
  state: 'राज्य',
  bank: 'बैंक',
  account: 'खाता',
  mandate: 'अधिदेश',
  passbook: 'पासबुक',
  cheque: 'चेक',
  branch: 'शाखा',
  holder: 'धारक',
  ifsc: 'आईएफएससी',
  pan: 'पैन',
  aadhaar: 'आधार',
  kyc: 'केवाईसी',
  bpl: 'बीपीएल',
  category: 'श्रेणी',
  gender: 'लिंग',
  male: 'पुरुष',
  female: 'महिला',
  other: 'अन्य',
  father: 'पिता',
  husband: 'पति',
  spouse: 'जीवनसाथी',
  marital: 'वैवाहिक',
  status: 'स्थिति',
  mobile: 'मोबाइल',
  email: 'ईमेल',
  address: 'पता',
  pincode: 'पिन कोड',
  date: 'तिथि',
  birth: 'जन्म',
  age: 'आयु',
  relation: 'संबंध',
  relationship: 'संबंध',
  education: 'शिक्षा',
  qualification: 'योग्यता',
  occupation: 'व्यवसाय',
  income: 'आय',
  annual: 'वार्षिक',
  monthly: 'मासिक',
  document: 'दस्तावेज़',
  documents: 'दस्तावेज़',
  upload: 'अपलोड',
  uploaded: 'अपलोड किया गया',
  download: 'डाउनलोड',
  view: 'देखें',
  edit: 'संपादित करें',
  delete: 'हटाएं',
  cancel: 'रद्द करें',
  save: 'सहेजें',
  submit: 'सबमिट करें',
  confirm: 'पुष्टि करें',
  back: 'वापस',
  next: 'अगला',
  previous: 'पिछला',
  finish: 'समाप्त',
  close: 'बंद करें',
  open: 'खोलें',
  details: 'विवरण',
  title: 'शीर्षक',
  description: 'विवरण',
  summary: 'सारांश',
  table: 'तालिका',
  filter: 'फ़िल्टर',
  search: 'खोजें',
  sort: 'क्रमबद्ध करें',
  reset: 'रीसेट करें',
  refresh: 'ताज़ा करें',
  total: 'कुल',
  count: 'संख्या',
  amount: 'राशि',
  share: 'अंश',
  percentage: 'प्रतिशत',
  quota: 'कोटा',
  unit: 'इकाई',
  area: 'क्षेत्रफल',
  length: 'लंबाई',
  width: 'चौड़ाई',
  height: 'ऊंचाई',
  latitude: 'अक्षांश',
  longitude: 'देशांतर',
  geotag: 'जियोटैग',
  photo: 'फोटो',
  photos: 'तस्वीरें',
  export: 'निर्यात',
  print: 'प्रिंट',
  history: 'इतिहास',
  timeline: 'समय-सीमा',
  sla: 'एसएलए',
  overdue: 'अतिदेय',
  due: 'देय',
  hours: 'घंटे',
  days: 'दिन',
  months: 'महीने',
  years: 'वर्ष',
  error: 'त्रुटि',
  success: 'सफल',
  warning: 'चेतावनी',
  info: 'सूचना',
  loading: 'लोड हो रहा है…'
};

function humanizeWord(word: string): string {
  const lower = word.toLowerCase();
  if (enVocab[lower]) return enVocab[lower];
  return word.charAt(0).toUpperCase() + word.slice(1);
}

function translateWordHi(word: string): string {
  const lower = word.toLowerCase();
  if (hiVocab[lower]) return hiVocab[lower];
  return '';
}

function generateBilingualPair(module: string, key: string, context?: string): { en: string; hi: string } {
  const fullId = `${module}::${key}`;
  if (domainDict[fullId]) {
    return domainDict[fullId];
  }

  // Check if context has fallback string t('key', 'Fallback')
  let contextFallback = '';
  if (context) {
    const match = context.match(/t\(\s*['"][^'"]+['"]\s*,\s*['"]([^'"]+)['"]\s*\)/);
    if (match && match[1]) {
      contextFallback = match[1];
    }
  }

  // Parse key structure: e.g. "wizard.claimant_name_ph" or "status_pending"
  const tokens = key.split(/[\._]/).filter(Boolean);
  
  // English generation
  let en = contextFallback;
  if (!en) {
    // Humanize tokens
    const meaningfulTokens = tokens.filter(t => t !== 'wizard' && t !== 'fields' && t !== 'table' && t !== 'actions' && t !== 'messages' && t !== 'toasts' && t !== 'view');
    const parts = meaningfulTokens.length > 0 ? meaningfulTokens : tokens;
    en = parts.map(humanizeWord).join(' ');
  }

  // Hindi generation
  const hiParts: string[] = [];
  for (const token of tokens) {
    const hiWord = translateWordHi(token);
    if (hiWord && !hiParts.includes(hiWord)) {
      hiParts.push(hiWord);
    }
  }

  let hi = '';
  if (hiParts.length > 0) {
    hi = hiParts.join(' ');
  } else {
    // If no direct words found, provide clean default translation
    hi = en;
  }

  return { en, hi };
}

let count = 0;
for (const [mod, list] of Object.entries(grouped)) {
  if (!allTranslations[mod]) allTranslations[mod] = {};
  for (const item of list) {
    const pair = generateBilingualPair(mod, item.key, item.context);
    allTranslations[mod][item.key] = pair;
    count++;
  }
}

console.log(`Generated translations for ${count} keys across ${Object.keys(allTranslations).length} modules`);
fs.writeFileSync('scripts/audit/out/all-generated-translations.json', JSON.stringify(allTranslations, null, 2));
