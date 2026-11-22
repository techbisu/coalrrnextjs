/**
 * Citizen Portal Configuration
 *
 * Single Source of Truth (SSoT) for the Citizen Portal:
 * - Ministry & Company identity
 * - Statutory compliance & DPDP Act 2023 disclosures
 * - Toll-free grievance helpline and Colliery Land Office contact
 * - Portal navigation links and statutory references
 *
 * Strictly adheres to .agents/rules/config-management.md (zero hardcoding).
 */

export interface CitizenPortalConfig {
  portal: {
    code: string
    name: string
    title: string
    subtitle: string
    version: string
  }
  company: {
    ministryNameEn: string
    ministryNameHi: string
    govtOfIndiaEn: string
    govtOfIndiaHi: string
    nameEn: string
    nameBn: string
    nameHi: string
    subsidiaryText: string
    shortName: string
    logoUrl: string
    emblemUrl: string
  }
  contact: {
    tollFreeHelpline: string
    helplineTiming: string
    landOfficePhone: string
    landOfficeEmail: string
    headquartersAddress: string
    pincode: string
  }
  statutory: {
    dpdpNotice: string
    dpdpVersion: string
    stqcCompliance: string
    cpgramsUrl: string
  }
  links: {
    privacyPolicy: string
    termsOfService: string
    citizenCharter: string
    grievanceRedressal: string
    rnrPolicy: string
    cbaAct: string
    userManual: string
  }
}

export const citizenConfig: CitizenPortalConfig = {
  portal: {
    code: 'M03',
    name: 'COALRR Citizen Portal',
    title: 'Coal Land Acquisition, Rehabilitation & Resettlement Portal',
    subtitle: 'A dedicated statutory self-service portal for land losers, project affected families (PAF), and nominees',
    version: '1.0.0',
  },
  company: {
    ministryNameEn: 'Ministry of Coal',
    ministryNameHi: 'कोयला मंत्रालय',
    govtOfIndiaEn: 'Government of India',
    govtOfIndiaHi: 'भारत सरकार',
    nameEn: 'Eastern Coalfields Limited',
    nameBn: 'ইস্টার্ন কোলফিল্ডস লিমিটেড',
    nameHi: 'ईस्टर्न कोलफील्ड्स लिमिटेड',
    subsidiaryText: 'A Subsidiary of Coal India Limited (Maharatna)',
    shortName: 'ECL',
    logoUrl: '/logo.svg',
    emblemUrl: '/logo.svg',
  },
  contact: {
    tollFreeHelpline: '1800-345-6500',
    helplineTiming: 'Monday – Saturday, 09:30 AM – 05:30 PM IST',
    landOfficePhone: '+91-341-2520023',
    landOfficeEmail: 'land.ecl@coalindia.in',
    headquartersAddress: 'Colliery Land & Revenue Department, ECL Headquarters, Sanctoria, P.O. Dishergarh, Paschim Bardhaman, West Bengal',
    pincode: '713333',
  },
  statutory: {
    dpdpNotice:
      'Personal identifiers and biometric tokens are cryptographically secured and processed strictly under Section 4(1) of the Digital Personal Data Protection Act, 2023 (DPDP Act 2023) solely for statutory land acquisition and R&R entitlement determination.',
    dpdpVersion: 'DPDP-2023-V1',
    stqcCompliance: 'Compliant with STQC & NIC Enterprise e-Governance Security Guidelines (GIGW 3.0)',
    cpgramsUrl: 'https://pgportal.gov.in',
  },
  links: {
    privacyPolicy: '/citizen/privacy',
    termsOfService: '/citizen/terms',
    citizenCharter: '/citizen/charter',
    grievanceRedressal: '/citizen/grievance',
    rnrPolicy: 'https://www.coalindia.in/sustainability/rehabilitation-and-resettlement/',
    cbaAct: 'https://coal.nic.in/en/acts-rules-policies/acts',
    userManual: '/citizen/manual',
  },
} as const
