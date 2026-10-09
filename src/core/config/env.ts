import { z } from 'zod'

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.string().url().optional(),
  // Prisma 7 driver-adapter connection pool — consumed by src/core/config/database.config.ts
  DATABASE_POOL_MAX: z.string().optional(),
  DATABASE_CONNECT_TIMEOUT_MS: z.string().optional(),
  DATABASE_IDLE_TIMEOUT_MS: z.string().optional(),
  DEBUG_PRISMA: z.string().optional(),
  REDIS_URL: z.string().url().optional(),
  UPLOAD_MAX_SIZE_MB: z.string().optional().transform(v => v ? parseInt(v, 10) : 10),
  UPLOAD_MAX_FILES: z.string().optional().transform(v => v ? parseInt(v, 10) : 10),
  STORAGE_PROVIDER: z.enum(['LOCAL', 'S3']).default('LOCAL'),
  ENABLE_VIRUS_SCAN: z.string().optional().transform(v => v === 'true'),
  CLAMAV_HOST: z.string().default('127.0.0.1'),
  CLAMAV_PORT: z.string().optional().transform(v => v ? parseInt(v, 10) : 3310),
  
  // Global Toggles
  GLOBAL_OTP_ENABLED: z.string().optional().transform(v => v !== 'false'),
  NEXT_PUBLIC_APP_URL: z.string().default('http://localhost:3000'),
  
  // Email Variables
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.string().optional(),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  SMTP_FROM: z.string().optional(),
  SMTP_SECURE: z.string().optional(),

  // SMS Variables
  SMS_DEFAULT_PROVIDER: z.string().optional(),
  GOV_SMS_URL: z.string().optional(),
  GOV_SMS_USERNAME: z.string().optional(),
  GOV_SMS_PIN: z.string().optional(),
  GOV_OTP_USERNAME: z.string().optional(),
  GOV_OTP_PIN: z.string().optional(),
  GOV_SMS_SIGNATURE: z.string().optional(),
  GOV_DLT_ENTITY_ID: z.string().optional(),
  GOV_DLT_TEMPLATE_ID: z.string().optional(),
  GOV_DLT_TEMPLATE_MSG: z.string().optional(),
  
  // Notification General
  NOTIFICATION_MAX_RETRIES: z.string().optional(),
  NOTIFICATION_RETRY_BACKOFF_MS: z.string().optional(),

  // PII Hashing Peppers (PAF Census — PAN & Aadhaar)
  // Required in production; dev falls back to a fixed warning placeholder.
  PAN_HASH_PEPPER: z.string().min(32).optional(),
  AADHAAR_HASH_PEPPER: z.string().min(32).optional(),
})

// Sanitize env values (strips surrounding quotes and CRLF from container --env-file)
const sanitizedEnv = Object.fromEntries(
  Object.entries(process.env).map(([k, v]) => [
    k,
    typeof v === 'string' ? v.trim().replace(/^["']|["']$/g, '').trim() : v,
  ])
)

// Validate env vars
const parsedEnv = envSchema.safeParse(sanitizedEnv)

if (!parsedEnv.success) {
  console.error('❌ Invalid environment variables:', parsedEnv.error.format())
  throw new Error('Invalid environment variables')
}

export const env = parsedEnv.data
