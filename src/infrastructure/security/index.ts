export {
  RateLimiter,
  // tier instances
  apiRateLimiter,       // @deprecated — use tier-specific limiters
  unauthRateLimiter,
  citizenRateLimiter,
  enterpriseRateLimiter,
  authRateLimiter,
  uploadRateLimiter,
  // utilities
  getClientIdentifier,
  // types
  type RateLimitTier,
  type RateLimitResult,
} from './RateLimiter'
export { SecurityHeadersStage, HostValidationStage, CsrfValidationStage } from './stages'