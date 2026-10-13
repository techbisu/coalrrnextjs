import { env } from '@/core/config/env';
 
export const emailConfig = {
  host: env.SMTP_HOST,
  port: env.SMTP_PORT,
  user: env.SMTP_USER,
  pass: env.SMTP_PASS,
  fromAddress: env.SMTP_FROM,
  secure: env.SMTP_SECURE,
} as const;

