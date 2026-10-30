import { env } from '@/core/config/env';

export const emailConfig = {
  host: env.SMTP_HOST,
  port: env.SMTP_PORT,
  user: env.SMTP_USER,
  pass: env.SMTP_PASS,
  fromAddress: env.SMTP_FROM,
  secure: env.SMTP_SECURE,
  appUrl: env.NEXT_PUBLIC_APP_URL || 'https://coalrr.ecl.gov.in',
  defaultLogoPath: '/assets/img/ecllogo_primary.png',
  companyNameEn: 'Eastern Coalfields Limited',
  companyNameHi: 'ईस्टर्न कोलफील्ड्स लिमिटेड',
  subsidiaryText: '(A Subsidiary of Coal India Limited)',
  portalTitle: 'Land Acquisition & R&R Portal (COALRR)',
  statutoryDisclaimer:
    'This site is designed by National Informatics Centre (NIC). Content, DATA, and Process owned and maintained by Eastern Coalfields Limited, a subsidiary of Coal India Limited.',
} as const;
