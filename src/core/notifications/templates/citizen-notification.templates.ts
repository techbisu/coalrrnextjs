import { CitizenNotificationChannel } from '@/domain/interfaces/ICitizenNotificationService'
import { roundToBankers, formatINR } from '@/lib/utils/formatters'
import { TemplateEngine } from '@/core/notifications/services/TemplateEngine'
import {
  EmailLayoutOptions,
  wrapInEmailLayout,
  renderEmailLayout,
  renderEmailText,
} from './email-layout.template'

export { wrapInEmailLayout, renderEmailLayout, renderEmailText }
export type { EmailLayoutOptions }

export interface ChannelTemplateContent {
  sms?: {
    en: string
    hi: string
  }
  whatsapp?: {
    en: string
    hi: string
  }
  email?: {
    en: { subject: string; body: string }
    hi: { subject: string; body: string }
  }
}

export const CITIZEN_EVENTS = {
  CLAIM_SUBMITTED: 'CLAIM_SUBMITTED',
  CLAIM_TITLE_CLEARED: 'CLAIM_TITLE_CLEARED',
  COMPENSATION_AWARD_PUBLISHED: 'COMPENSATION_AWARD_PUBLISHED',
  AWARD_PUBLISHED: 'AWARD_PUBLISHED', // Alias
  DISBURSEMENT_RELEASED: 'DISBURSEMENT_RELEASED',
  DISBURSEMENT_SETTLED: 'DISBURSEMENT_SETTLED',
  DISBURSEMENT_COMPLETED: 'DISBURSEMENT_COMPLETED', // Alias
  NOMINATION_SUBMITTED: 'NOMINATION_SUBMITTED',
  NOMINEE_APPOINTED: 'NOMINEE_APPOINTED',
  EMPLOYMENT_APPOINTED: 'EMPLOYMENT_APPOINTED', // Alias
  employmentAppointed: 'employmentAppointed', // Alias
} as const

export const CITIZEN_NOTIFICATION_TEMPLATES: Record<string, ChannelTemplateContent> = {
  CLAIM_SUBMITTED: {
    sms: {
      en: 'ECL Land Acquisition: Dear {{citizen_name}}, your claim {{tracking_reference}} for Mouza {{mouza_name}}, Plot {{plot_no}} has been submitted successfully. Track status at coalrr.ecl.gov.in.',
      hi: 'ईसीएल भूमि अधिग्रहण: प्रिय {{citizen_name}}, मौजा {{mouza_name}}, प्लॉट {{plot_no}} हेतु आपका दावा {{tracking_reference}} सफलतापूर्वक दर्ज हो गया है। स्थिति देखें: coalrr.ecl.gov.in',
    },
    whatsapp: {
      en: '*ECL Land Acquisition Portal*\n\nDear {{citizen_name}},\n\nYour land claim has been successfully submitted.\n• *Tracking Reference*: {{tracking_reference}}\n• *Mouza*: {{mouza_name}}\n• *Plot*: {{plot_no}}\n\nYou can track the progress of your scrutiny at: https://coalrr.ecl.gov.in\n\n_Eastern Coalfields Limited - Land & Revenue Department_',
      hi: '*ईसीएल भूमि अधिग्रहण पोर्टल*\n\nप्रिय {{citizen_name}},\n\nआपका भूमि दावा सफलतापूर्वक दर्ज कर लिया गया है।\n• *ट्रैकिंग संदर्भ*: {{tracking_reference}}\n• *मौजा*: {{mouza_name}}\n• *प्लॉट*: {{plot_no}}\n\nआप अपनी दावा स्थिति यहाँ देख सकते हैं: https://coalrr.ecl.gov.in\n\n_ईस्टर्न कोलफील्ड्स लिमिटेड - भूमि एवं राजस्व विभाग_',
    },
    email: {
      en: {
        subject: 'Confirmation: Form-I Land Claim {{tracking_reference}} Submitted',
        body: 'Dear {{citizen_name}},\n\nYour Form-I land acquisition claim has been received.\n\nClaim Reference: {{tracking_reference}}\nMouza: {{mouza_name}}\nPlot Number: {{plot_no}}\n\nOur revenue team is currently verifying the records. You will receive further notifications at each stage of scrutiny.\n\nRegards,\nEastern Coalfields Limited (CIL)',
      },
      hi: {
        subject: 'पुष्टि: फॉर्म-I भूमि दावा {{tracking_reference}} दर्ज किया गया',
        body: 'प्रिय {{citizen_name}},\n\nआपका फॉर्म-I भूमि अधिग्रहण दावा प्राप्त हो गया है।\n\nदावा संदर्भ: {{tracking_reference}}\nमौजा: {{mouza_name}}\nप्लॉट संख्या: {{plot_no}}\n\nराजस्व अभिलेखों का सत्यापन किया जा रहा है। जांच के प्रत्येक चरण पर आपको सूचित किया जाएगा।\n\nसादर,\nईस्टर्न कोलफील्ड्स लिमिटेड (कोल इंडिया)',
      },
    },
  },

  CLAIM_TITLE_CLEARED: {
    sms: {
      en: 'ECL Land Acquisition: Dear {{citizen_name}}, title scrutiny for Claim {{tracking_reference}} is CLEARED by the Land Advisory Committee. Compensation assessment initiated.',
      hi: 'ईसीएल भूमि अधिग्रहण: प्रिय {{citizen_name}}, दावा {{tracking_reference}} हेतु आपका स्वामित्व सत्यापन स्वीकृत हो गया है। मुआवजा निर्धारण प्रक्रिया शुरू हो गई है।',
    },
    whatsapp: {
      en: '*ECL Land Acquisition - Scrutiny Cleared*\n\nDear {{citizen_name}},\n\nWe are pleased to inform you that your title verification for Claim *{{tracking_reference}}* has been *CLEARED* by the Competent Authority.\n\n• *Next Step*: Statutory Compensation Assessment\n• *Portal*: https://coalrr.ecl.gov.in\n\n_Eastern Coalfields Limited_',
      hi: '*ईसीएल भूमि अधिग्रहण - स्वामित्व स्वीकृत*\n\nप्रिय {{citizen_name}},\n\nसक्षम प्राधिकारी द्वारा आपके दावा *{{tracking_reference}}* का स्वामित्व सत्यापन *स्वीकृत* कर लिया गया है।\n\n• *अगला चरण*: वैधानिक मुआवजा निर्धारण\n• *पोर्टल*: https://coalrr.ecl.gov.in\n\n_ईस्टर्न कोलफील्ड्स लिमिटेड_',
    },
    email: {
      en: {
        subject: 'Title Scrutiny Cleared for Claim {{tracking_reference}}',
        body: 'Dear {{citizen_name}},\n\nYour land claim title scrutiny for Claim {{tracking_reference}} has been approved by the Land Advisory Committee.\n\nYour claim is now eligible for statutory compensation assessment under the CBA (A&D) Act / RFCTLARR Act.\n\nRegards,\nEastern Coalfields Limited',
      },
      hi: {
        subject: 'दावा {{tracking_reference}} हेतु स्वामित्व सत्यापन स्वीकृत',
        body: 'प्रिय {{citizen_name}},\n\nआपके दावा {{tracking_reference}} के लिए भूमि सलाहकार समिति द्वारा स्वामित्व सत्यापन स्वीकृत कर लिया गया है।\n\nसादर,\nईस्टर्न कोलफील्ड्स लिमिटेड',
      },
    },
  },

  COMPENSATION_AWARD_PUBLISHED: {
    sms: {
      en: 'ECL Statutory Notice: Dear {{citizen_name}}, compensation award of {{formatted_amount}} has been determined under CBA/LA Act for Proposal {{proposal_ref}}. 60-day statutory notice active.',
      hi: 'ईसीएल वैधानिक सूचना: प्रिय {{citizen_name}}, प्रस्ताव {{proposal_ref}} हेतु सीबीए/एलए अधिनियम के तहत {{formatted_amount}} का मुआवजा निर्धारित किया गया है। 60 दिन की वैधानिक दावा खिड़की सक्रिय है।',
    },
    whatsapp: {
      en: '*ECL Statutory Compensation Award Published*\n\nDear {{citizen_name}},\n\nA compensation award of *{{formatted_amount}}* has been determined and published for Proposal *{{proposal_ref}}*.\n\n• *Statutory Award*: {{formatted_amount}}\n• *Statutory Objection Window*: 60 Days\n• *Notice*: Please inspect the award schedule on the Citizen Portal.\n\nPortal: https://coalrr.ecl.gov.in\n_Eastern Coalfields Limited_',
      hi: '*ईसीएल वैधानिक मुआवजा अधिनिर्णय प्रकाशित*\n\nप्रिय {{citizen_name}},\n\nप्रस्ताव *{{proposal_ref}}* हेतु *{{formatted_amount}}* का मुआवजा अधिनिर्णय अनुमोदित और प्रकाशित कर दिया गया है।\n\n• *वैधानिक मुआवजा*: {{formatted_amount}}\n• *आपत्ति / दावा खिड़की*: 60 दिन\n• *सूचना*: कृपया सिटिजन पोर्टल पर अधिनिर्णय सूची देखें।\n\nपोर्टल: https://coalrr.ecl.gov.in\n_ईस्टर्न कोलफील्ड्स लिमिटेड_',
    },
    email: {
      en: {
        subject: 'Statutory Notice: Compensation Award Published for Proposal {{proposal_ref}}',
        body: 'Dear {{citizen_name}},\n\nThe Competent Authority has officially published the Compensation Award Schedule for Proposal {{proposal_ref}}.\n\nDetermined Compensation: {{formatted_amount}}\nStatutory Inspection Window: 60 Days from publication.\n\nYou may log in to the Citizen Portal to view the breakdown and submit bank details for disbursement.\n\nRegards,\nEastern Coalfields Limited',
      },
      hi: {
        subject: 'वैधानिक सूचना: प्रस्ताव {{proposal_ref}} हेतु मुआवजा अधिनिर्णय प्रकाशित',
        body: 'प्रिय {{citizen_name}},\n\nसक्षम प्राधिकारी द्वारा प्रस्ताव {{proposal_ref}} हेतु मुआवजा अधिनिर्णय अनुसूची प्रकाशित कर दी गई है।\n\nनिर्धारित मुआवजा: {{formatted_amount}}\nवैधानिक दावा अवधि: 60 दिन\n\nसादर,\nईस्टर्न कोलफील्ड्स लिमिटेड',
      },
    },
  },

  DISBURSEMENT_RELEASED: {
    sms: {
      en: 'ECL Finance: Dear {{citizen_name}}, payment of {{formatted_amount}} (Order: {{order_no}}) has been transmitted via RTGS to your bank account. UTR confirmation to follow.',
      hi: 'ईसीएल वित्त: प्रिय {{citizen_name}}, {{formatted_amount}} का भुगतान (आदेश: {{order_no}}) आपके बैंक खाते में आरटीजीएस द्वारा प्रेषित किया गया है। यूटीआर सूचना जल्द प्राप्त होगी।',
    },
    whatsapp: {
      en: '*ECL Finance - Payment Transmission Advisory*\n\nDear {{citizen_name}},\n\nYour compensation payment of *{{formatted_amount}}* (Order: {{order_no}}) has been transmitted via RTGS/NEFT to your registered bank account.\n\nBank transfer settlement is in process.\n_Eastern Coalfields Limited_',
      hi: '*ईसीएल वित्त - भुगतान प्रेषण सूचना*\n\nप्रिय {{citizen_name}},\n\nआपके पंजीकृत बैंक खाते में आरटीजीएस/नेफ्ट द्वारा *{{formatted_amount}}* का मुआवजा भुगतान (आदेश: {{order_no}}) प्रेषित कर दिया गया है।\n\n_ईस्टर्न कोलफील्ड्स लिमिटेड_',
    },
    email: {
      en: {
        subject: 'Payment Transmission Advisory: Order {{order_no}}',
        body: 'Dear {{citizen_name}},\n\nYour compensation payment of {{formatted_amount}} under Payment Order {{order_no}} has been submitted for interbank transmission via RTGS/NEFT.\n\nSettlement confirmation will be notified upon receipt of the UTR number.\n\nRegards,\nFinance & Accounts Department\nEastern Coalfields Limited',
      },
      hi: {
        subject: 'भुगतान प्रेषण सूचना: आदेश {{order_no}}',
        body: 'प्रिय {{citizen_name}},\n\nभुगतान आदेश {{order_no}} के तहत {{formatted_amount}} का मुआवजा भुगतान आरटीजीएस द्वारा प्रेषित किया गया है।\n\nसादर,\nवित्त विभाग, ईस्टर्न कोलफील्ड्स लिमिटेड',
      },
    },
  },

  DISBURSEMENT_SETTLED: {
    sms: {
      en: 'ECL Finance: Dear {{citizen_name}}, payment of {{formatted_amount}} is CREDITED via RTGS (UTR: {{utr_number}}). Reference Order: {{order_no}}.',
      hi: 'ईसीएल वित्त: प्रिय {{citizen_name}}, आरटीजीएस द्वारा {{formatted_amount}} आपके बैंक खाते में जमा कर दी गई है (यूटीआर: {{utr_number}})। आदेश: {{order_no}}।',
    },
    whatsapp: {
      en: '*ECL Finance - Payment Credit Confirmation*\n\nDear {{citizen_name}},\n\nPayment of *{{formatted_amount}}* has been successfully *CREDITED* to your bank account.\n\n• *Amount*: {{formatted_amount}}\n• *UTR Reference*: {{utr_number}}\n• *Payment Order*: {{order_no}}\n\nDownload your Form-D receipt from: https://coalrr.ecl.gov.in\n_Eastern Coalfields Limited_',
      hi: '*ईसीएल वित्त - भुगतान जमा रसीद*\n\nप्रिय {{citizen_name}},\n\n*{{formatted_amount}}* की राशि आपके बैंक खाते में सफलतापूर्वक *जमा* कर दी गई है।\n\n• *राशि*: {{formatted_amount}}\n• *यूटीआर संख्या*: {{utr_number}}\n• *भुगतान आदेश*: {{order_no}}\n\nफॉर्म-डी रसीद यहाँ से डाउनलोड करें: https://coalrr.ecl.gov.in\n_ईस्टर्न कोलफील्ड्स लिमिटेड_',
    },
    email: {
      en: {
        subject: 'Payment Settled: RTGS Credit Confirmation (UTR: {{utr_number}})',
        body: 'Dear {{citizen_name}},\n\nWe confirm that your statutory land compensation of {{formatted_amount}} has been credited to your bank account.\n\nPayment Order: {{order_no}}\nUTR Number: {{utr_number}}\n\nYou can download the formal Form-D Payment Ledger Receipt from the Citizen Portal.\n\nRegards,\nEastern Coalfields Limited',
      },
      hi: {
        subject: 'भुगतान पूर्ण: आरटीजीएस जमा पुष्टि (यूटीआर: {{utr_number}})',
        body: 'प्रिय {{citizen_name}},\n\nआपके बैंक खाते में {{formatted_amount}} का मुआवजा भुगतान जमा कर दिया गया है।\n\nआदेश संख्या: {{order_no}}\nयूटीआर संख्या: {{utr_number}}\n\nफॉर्म-डी रसीद सिटिजन पोर्टल से डाउनलोड की जा सकती है।\n\nसादर,\nईस्टर्न कोलफील्ड्स लिमिटेड',
      },
    },
  },

  NOMINATION_SUBMITTED: {
    sms: {
      en: 'ECL Employment: Dear {{citizen_name}}, nomination of {{nominee_name}} for Nominee Pool {{pool_id}} has been received for verification under ECL R&R Policy.',
      hi: 'ईसीएल रोजगार: प्रिय {{citizen_name}}, ईसीएल पुनर्वास नीति के अंतर्गत पूल {{pool_id}} हेतु {{nominee_name}} का नामांकन सत्यापन के लिए प्राप्त हुआ है।',
    },
    whatsapp: {
      en: '*ECL Employment Nomination Acknowledged*\n\nDear {{citizen_name}},\n\nForm-A statutory nomination has been submitted:\n• *Nominee*: {{nominee_name}}\n• *Pool ID*: {{pool_id}}\n\nApplication is under scrutiny by Area Employment Screening Committee.\n_Eastern Coalfields Limited_',
      hi: '*ईसीएल रोजगार नामांकन प्राप्ति सूचना*\n\nप्रिय {{citizen_name}},\n\nफॉर्म-ए वैधानिक नामांकन दर्ज कर लिया गया है:\n• *नामांकित व्यक्ति*: {{nominee_name}}\n• *पूल संख्या*: {{pool_id}}\n\nक्षेत्रीय रोजगार स्क्रीनिंग समिति द्वारा आवेदन की जांच की जा रही है।\n_ईस्टर्न कोलफील्ड्स लिमिटेड_',
    },
    email: {
      en: {
        subject: 'Form-A Nomination Received for Pool {{pool_id}}',
        body: 'Dear {{citizen_name}},\n\nThe statutory Form-A nomination of {{nominee_name}} for Nominee Pool {{pool_id}} has been received and logged in the employment pool registry.\n\nVerification of land entitlement and eligibility is underway.\n\nRegards,\nPersonnel & Industrial Relations Department\nEastern Coalfields Limited',
      },
      hi: {
        subject: 'पूल {{pool_id}} हेतु फॉर्म-ए नामांकन प्राप्त',
        body: 'प्रिय {{citizen_name}},\n\nपूल {{pool_id}} हेतु {{nominee_name}} का फॉर्म-ए नामांकन प्राप्त हो गया है।\n\nसादर,\nईस्टर्न कोलफील्ड्स लिमिटेड',
      },
    },
  },

  NOMINEE_APPOINTED: {
    sms: {
      en: 'ECL Employment: Congratulations {{nominee_name}}, statutory appointment order {{appointment_order_no}} issued under Land Loser Quota for Colliery {{colliery_name}}.',
      hi: 'ईसीएल रोजगार: बधाई {{nominee_name}}, कोलियरी {{colliery_name}} हेतु भूमि दाता कोटा के तहत नियुक्ति आदेश {{appointment_order_no}} जारी किया गया है।',
    },
    whatsapp: {
      en: '*ECL Employment - Appointment Order Issued*\n\nCongratulations *{{nominee_name}}*!\n\nStatutory Appointment Order has been issued under the Land Loser Employment Quota:\n• *Appointment Order*: {{appointment_order_no}}\n• *Colliery / Unit*: {{colliery_name}}\n\nPlease report to Colliery Personnel Office with original documents.\n_Eastern Coalfields Limited_',
      hi: '*ईसीएल रोजगार - नियुक्ति आदेश जारी*\n\nबधाई *{{nominee_name}}*!\n\nभूमि दाता रोजगार कोटा के अंतर्गत वैधानिक नियुक्ति आदेश जारी कर दिया गया है:\n• *नियुक्ति आदेश संख्या*: {{appointment_order_no}}\n• *कोलियरी / इकाई*: {{colliery_name}}\n\nकृपया मूल दस्तावेजों के साथ कोलियरी कार्मिक कार्यालय में उपस्थित हों।\n_ईस्टर्न कोलफील्ड्स लिमिटेड_',
    },
    email: {
      en: {
        subject: 'Statutory Employment Appointment Order Issued (Order: {{appointment_order_no}})',
        body: 'Dear {{nominee_name}},\n\nWe are pleased to inform you that Appointment Order {{appointment_order_no}} has been sanctioned under the Land Loser Employment Scheme for Colliery {{colliery_name}}.\n\nPlease report to the Office of the General Manager / Colliery Personnel Manager with your original identity and land title certificates.\n\nRegards,\nEastern Coalfields Limited (CIL)',
      },
      hi: {
        subject: 'वैधानिक रोजगार नियुक्ति आदेश जारी (आदेश: {{appointment_order_no}})',
        body: 'प्रिय {{nominee_name}},\n\nकोलियरी {{colliery_name}} हेतु नियुक्ति आदेश {{appointment_order_no}} जारी कर दिया गया है।\n\nसादर,\nईस्टर्न कोलफील्ड्स लिमिटेड',
      },
    },
  },
}

// Canonical aliases for backward compatibility with existing domain event names
CITIZEN_NOTIFICATION_TEMPLATES.AWARD_PUBLISHED = CITIZEN_NOTIFICATION_TEMPLATES.COMPENSATION_AWARD_PUBLISHED
CITIZEN_NOTIFICATION_TEMPLATES.DISBURSEMENT_COMPLETED = CITIZEN_NOTIFICATION_TEMPLATES.DISBURSEMENT_SETTLED
CITIZEN_NOTIFICATION_TEMPLATES.EMPLOYMENT_APPOINTED = CITIZEN_NOTIFICATION_TEMPLATES.NOMINEE_APPOINTED
CITIZEN_NOTIFICATION_TEMPLATES.employmentAppointed = CITIZEN_NOTIFICATION_TEMPLATES.NOMINEE_APPOINTED

/**
 * Checks whether the given domain event name is a citizen-facing notification event.
 */
export function isCitizenEvent(eventName: string): boolean {
  if (!eventName) return false
  return Boolean(CITIZEN_NOTIFICATION_TEMPLATES[eventName])
}

/**
 * Normalizes and formats domain event data for citizen notification templates.
 * Enforces Banker's rounding on financial values and sets safe fallbacks.
 */
export function formatCitizenNotificationData(
  eventType: string,
  raw: Record<string, any> = {}
): Record<string, any> {
  const data = { ...raw }

  // 1. Citizen & Nominee Name Fallbacks
  const citizenName =
    data.citizen_name ||
    data.full_name ||
    data.claimant_name ||
    data.payee_name ||
    data.owner_name ||
    'Citizen'
  data.citizen_name = citizenName

  const nomineeName = data.nominee_name || data.candidate_name || citizenName
  data.nominee_name = nomineeName

  // 2. Reference & Code Fallbacks
  data.tracking_reference =
    data.tracking_reference ||
    data.claim_code ||
    data.claim_id ||
    data.reference_id ||
    data.id ||
    'REF-PENDING'

  data.mouza_name = data.mouza_name || data.mouza || 'Designated Mouza'
  data.plot_no = data.plot_no || data.plot_number || data.khatian_plot || 'N/A'
  data.proposal_ref = data.proposal_ref || data.proposal_id || data.proj_cd || 'PROPOSAL-ECL'
  data.order_no = data.order_no || data.order_id || data.payment_order_no || 'ORD-ECL'
  data.utr_number = data.utr_number || data.utr_ref || data.utr || 'UTR-PENDING'
  data.pool_id = data.pool_id || data.nominee_pool_id || 'POOL-01'
  data.colliery_name = data.colliery_name || data.unit_name || data.mine_name || 'ECL Colliery'
  data.appointment_order_no = data.appointment_order_no || data.order_ref || 'APT-ECL'

  // 3. Banker's-rounded currency formatting
  const rawAmount = data.amount ?? data.award_amount ?? data.disbursed_amount ?? data.gross_amount ?? data.net_amount
  if (rawAmount !== undefined && rawAmount !== null) {
    const rounded = roundToBankers(rawAmount, 2)
    data.amount_rounded = rounded
    data.formatted_amount = formatINR(rounded)
  } else if (!data.formatted_amount) {
    data.formatted_amount = '₹0.00'
  }

  return data
}

/**
 * Retrieves the compiled or raw template for a given event, channel, and locale.
 */
export function getCitizenTemplate(
  eventType: string,
  channel: CitizenNotificationChannel,
  lang: 'en' | 'hi' = 'en'
): string | { subject: string; body: string } | null {
  const eventConfig = CITIZEN_NOTIFICATION_TEMPLATES[eventType]
  if (!eventConfig) return null

  if (channel === 'SMS') {
    return eventConfig.sms?.[lang] || eventConfig.sms?.en || null
  }
  if (channel === 'WHATSAPP') {
    return eventConfig.whatsapp?.[lang] || eventConfig.whatsapp?.en || null
  }
  if (channel === 'EMAIL') {
    return eventConfig.email?.[lang] || eventConfig.email?.en || null
  }
  return null
}

/**
 * Compiles and renders a citizen notification event as an official ECL HTML email.
 * Includes header with ECL logo, personalized greeting, OTP/action buttons, and statutory NIC/ECL footer.
 */
export function renderCitizenEmailNotification(
  eventType: string,
  rawPayload: Record<string, any> = {},
  lang: 'en' | 'hi' = 'en',
  layoutOverrides: Partial<EmailLayoutOptions> = {}
): { subject: string; html: string; text: string } | null {
  const template = getCitizenTemplate(eventType, 'EMAIL', lang)
  if (!template || typeof template === 'string') return null

  const formattedData = formatCitizenNotificationData(eventType, rawPayload)
  const subject = TemplateEngine.compile(template.subject, formattedData)
  const rawBody = TemplateEngine.compile(template.body, formattedData)

  const wrapped = wrapInEmailLayout({
    title: subject,
    recipientName: formattedData.citizen_name,
    messageHtml: rawBody,
    referenceId: formattedData.tracking_reference,
    actionLink: rawPayload.action_url
      ? {
          label: rawPayload.action_label || 'View Claim Portal',
          url: rawPayload.action_url,
        }
      : undefined,
    otp: rawPayload.otp,
    ...layoutOverrides,
  })

  return {
    subject,
    html: wrapped.html,
    text: wrapped.text,
  }
}
