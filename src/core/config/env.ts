import { z } from 'zod'

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  APP_ENV: z.enum(['development', 'test', 'staging', 'production']).optional(),
  DATABASE_URL: z.string().url().optional(),
  // Prisma 7 driver-adapter connection pool — consumed by src/core/config/database.config.ts
  DATABASE_POOL_MAX: z.string().optional(),
  DATABASE_CONNECT_TIMEOUT_MS: z.string().optional(),
  DATABASE_IDLE_TIMEOUT_MS: z.string().optional(),
  DEBUG_PRISMA: z.string().optional(),
  REDIS_URL: z.string().url().optional(),
  NEXT_PHASE: z.string().optional(),
  CONFIG_CACHE_TTL_MS: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    z.coerce.number().int().positive().default(300_000)
  ),
  CONFIG_CACHE_L1_MAX_ENTRIES: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    z.coerce.number().int().positive().default(500)
  ),
  REDIS_CONNECT_TIMEOUT_MS: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    z.coerce.number().int().positive().default(2_000)
  ),
  REDIS_MAX_RETRIES_PER_REQUEST: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    z.coerce.number().int().nonnegative().default(1)
  ),
  REDIS_FAILURE_COOLDOWN_MS: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    z.coerce.number().int().positive().default(30_000)
  ),
  REDIS_LOG_THROTTLE_MS: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    z.coerce.number().int().positive().default(60_000)
  ),
  DOCUMENT_GENERATION_LEASE_DURATION_MS: z.coerce.number().int().positive().default(120_000),
  DOCUMENT_GENERATION_LEASE_RENEW_INTERVAL_MS: z.coerce.number().int().positive().default(30_000),
  BULLMQ_LOCK_DURATION_MS: z.coerce.number().int().positive().default(30_000),
  BULLMQ_LOCK_RENEW_TIME_MS: z.coerce.number().int().positive().default(15_000),
  BULLMQ_STALLED_INTERVAL_MS: z.coerce.number().int().positive().default(30_000),
  UPLOAD_MAX_SIZE_MB: z.string().optional().transform(v => v ? parseInt(v, 10) : 10),
  UPLOAD_MAX_FILES: z.string().optional().transform(v => v ? parseInt(v, 10) : 10),
  STORAGE_PROVIDER: z.enum(['LOCAL', 'S3']).default('LOCAL'),
  ENABLE_VIRUS_SCAN: z.string().optional().transform(v => v === 'true'),
  CLAMAV_HOST: z.string().default('127.0.0.1'),
  CLAMAV_PORT: z.string().optional().transform(v => v ? parseInt(v, 10) : 3310),

  // Global Toggles
  GLOBAL_OTP_ENABLED: z.string().optional().transform(v => {
    if (v === undefined || v === null || v === '') return true
    const lower = v.trim().toLowerCase()
    return lower !== 'false' && lower !== '0' && lower !== 'off' && lower !== 'no'
  }),
  DISABLE_OTP: z.string().optional().transform(v => {
    if (!v) return false
    const lower = v.trim().toLowerCase()
    return lower === 'true' || lower === '1' || lower === 'yes' || lower === 'on'
  }),
  NEXT_PUBLIC_DISABLE_OTP: z.string().optional().transform(v => {
    if (!v) return false
    const lower = v.trim().toLowerCase()
    return lower === 'true' || lower === '1' || lower === 'yes' || lower === 'on'
  }),
  ALLOW_TEST_OTP_EXPOSURE: z.string().default('true').transform(v => v === 'true' || v === '1'),
  NEXT_PUBLIC_APP_URL: z.string().default('http://localhost:3000'),

  // Email Variables
  SMTP_HOST: z.string().default('localhost'),
  SMTP_PORT: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    z.coerce.number().int().nonnegative().default(587)
  ),
  SMTP_USER: z.string().default(''),
  SMTP_PASS: z.string().default(''),
  SMTP_FROM: z.string().default('noreply@coalrr.com'),
  SMTP_SECURE: z.string().optional().transform(v => v === 'true'),

  // SMS Variables
  SMS_DEFAULT_PROVIDER: z.string().default('gov'),
  GOV_SMS_URL: z.string().default('https://smsgw.sms.gov.in/failsafe/MLink'),
  GOV_SMS_USERNAME: z.string().default(''),
  GOV_SMS_PIN: z.string().default(''),
  GOV_OTP_USERNAME: z.string().default(''),
  GOV_OTP_PIN: z.string().default(''),
  GOV_SMS_SIGNATURE: z.string().default(''),
  GOV_DLT_ENTITY_ID: z.string().default(''),
  GOV_DLT_TEMPLATE_ID: z.string().default(''),
  GOV_DLT_TEMPLATE_MSG: z.string().default(''),

  // Notification General
  NOTIFICATION_MAX_RETRIES: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    z.coerce.number().int().nonnegative().default(3)
  ),
  NOTIFICATION_RETRY_BACKOFF_MS: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    z.coerce.number().int().nonnegative().default(5000)
  ),

  // PII Hashing Peppers & Cryptography Secrets (IdentityCryptoService & PAF Census)
  // Required in production (32+ chars); dev falls back gracefully with warnings.
  ENCRYPTION_SECRET: z.string().min(32).optional(),
  PAN_HASH_SECRET: z.string().min(32).optional(),
  PAN_HASH_PEPPER: z.string().min(32).optional(),
  AADHAAR_HASH_PEPPER: z.string().min(32).optional(),

  // Cron, File Token & Dev Endpoint Flags
  CRON_SECRET: z.string().optional(),
  FILE_TOKEN_SECRET: z.string().optional(),
  ENABLE_DEV_ENDPOINTS: z.string().optional().transform(v => v === 'true'),

  // Security Headers — space-separated allowed CSP frame-ancestors origins
  CSP_FRAME_ANCESTORS: z.string().optional(),
})

// Sanitize env values (strips surrounding quotes and CRLF from container --env-file)
export function sanitizeEnvValue<T>(val: T): T {
  return (typeof val === 'string' ? val.trim().replace(/^["']|["']$/g, '').trim() : val) as T
}

const sanitizedEnv = Object.fromEntries(
  Object.entries(process.env).map(([k, v]) => [k, sanitizeEnvValue(v)])
)

// Validate env vars
const parsedEnv = envSchema.safeParse(sanitizedEnv)

if (!parsedEnv.success) {
  console.error('❌ Invalid environment variables:', parsedEnv.error.format())
  throw new Error('Invalid environment variables')
}

export const env = parsedEnv.data
