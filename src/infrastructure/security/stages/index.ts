/**
 * Security pipeline stages for proxy.ts.
 * Each stage is a pure, composable function object that takes a NextRequest
 * and returns either { ok: true } (continue) or { ok: false, response } (short-circuit).
 */
export { SecurityHeadersStage, isDocumentViewerRoute, isDocumentRoute, isBlobViewerRoute } from './SecurityHeadersStage'
export { HostValidationStage } from './HostValidationStage'
export {
  CsrfValidationStage,
  isDevLoopback,
  isSameOrigin,
  isValidOrigin,
  DEV_LOOPBACK_ORIGIN_REGEX,
  getAllowedOrigins,
} from './CsrfValidationStage'
