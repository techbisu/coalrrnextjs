/**
 * SecurityHeadersStage — composable pipeline stage for Edge Middleware and Proxy.
 *
 * Appends CSP (Next.js App Router compatible), HSTS, X-Frame-Options,
 * X-Content-Type-Options, Referrer-Policy, and Permissions-Policy to every response.
 *
 * Clickjacking Protection:
 * - Specific blob viewer route (/documents/viewer) allows same-origin framing:
 *   frame-ancestors 'self', frame-src 'self' blob:, X-Frame-Options: SAMEORIGIN.
 * - Other document / download routes allow same-origin framing without blob:
 *   frame-ancestors 'self', frame-src 'self', X-Frame-Options: SAMEORIGIN.
 * - All other standard application routes enforce strict anti-framing defaults:
 *   frame-ancestors 'none', frame-src 'self', X-Frame-Options: DENY.
 *   (Hosting pages can embed same-origin file previews, but cannot be framed themselves,
 *   and blob: iframes remain strictly forbidden outside the dedicated viewer).
 *
 * Config: all values pulled from securityConfig — never hardcoded inline.
 */

import { NextRequest, NextResponse } from "next/server";
import { securityConfig } from "@/core/config/security.config";

<<<<<<< HEAD
// Base CSP directives strictly compatible with Next.js App Router
const CSP_DIRECTIVES = [
  // "default-src 'self'",
  // "base-uri 'self'",
  // "object-src 'none'",
  // "frame-ancestors 'none'",
  // "script-src 'self' 'unsafe-eval' 'unsafe-inline'",
  // "style-src 'self' 'unsafe-inline'",
  // "img-src 'self' data: blob:",
  // "font-src 'self' data:",
  // "connect-src 'self'",
].join("; ");
=======
/**
 * Check if the given pathname corresponds to the specific viewer route requiring blob: in frame-src.
 */
export function isBlobViewerRoute(pathname: string): boolean {
  if (!pathname) return false

  const normalized = pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname

  return securityConfig.headers.blobViewerRoutes.some(
    (route) => normalized === route || normalized.startsWith(`${route}/`)
  )
}

/**
 * Check if the given pathname corresponds to a document route or file stream endpoint
 * that allows same-origin framing (frame-src 'self', frame-ancestors 'self') WITHOUT blob:.
 */
export function isDocumentRoute(pathname: string): boolean {
  if (!pathname) return false

  const normalized = pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname

  // 1. Configured document routes/prefixes (e.g. /documents, /document-workspace)
  const isConfiguredRoute = securityConfig.headers.documentRoutes.some(
    (route) => normalized === route || normalized.startsWith(`${route}/`)
  )
  if (isConfiguredRoute) return true

  // 2. Document workspace and document engine API preview/workspace endpoints
  if (
    normalized === '/document-workspace' ||
    normalized.startsWith('/document-workspace/') ||
    normalized.startsWith('/api/document-engine') ||
    /^\/api\/proposals\/[^/]+\/documents(\/.*)?$/.test(normalized)
  ) {
    return true
  }

  // 3. File and claim download/preview endpoints embedded in viewer iframes
  if (
    /^\/api\/files\/[^/]+\/download(\/.*)?$/.test(normalized) ||
    /^\/api\/claims\/[^/]+\/download(\/.*)?$/.test(normalized) ||
    /^\/api\/claims\/[^/]+\/download-form-a(\/.*)?$/.test(normalized) ||
    normalized.endsWith('/preview') ||
    normalized.endsWith('/download')
  ) {
    return true
  }

  return false
}

/**
 * Check if the given pathname corresponds to a document viewer or preview/download stream route.
 */
export function isDocumentViewerRoute(pathname: string): boolean {
  return isBlobViewerRoute(pathname) || isDocumentRoute(pathname)
}

function buildCspDirectives(framingMode: 'strict' | 'document' | 'blobViewer'): string {
  const framing =
    framingMode === 'blobViewer'
      ? securityConfig.headers.framing.documentViewer
      : framingMode === 'document'
        ? securityConfig.headers.framing.document
        : securityConfig.headers.framing.strict

  return [
    "default-src 'self'",
    "base-uri 'self'",
    `object-src ${framing.objectSrc}`,
    `frame-ancestors ${framing.frameAncestors}`,
    `frame-src ${framing.frameSrc}`,
    "script-src 'self' 'unsafe-eval' 'unsafe-inline'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://*.tile.openstreetmap.org https://tile.openstreetmap.org https://unpkg.com",
    "font-src 'self' data:",
    "connect-src 'self'",
  ].join('; ')
}

const STRICT_CSP = buildCspDirectives('strict')
const DOCUMENT_CSP = buildCspDirectives('document')
const BLOB_VIEWER_CSP = buildCspDirectives('blobViewer')
>>>>>>> origin/biswajit

export const SecurityHeadersStage = {
  /**
   * Apply security headers to the given response.
   *
   * @param req - The incoming NextRequest
   * @param res - The NextResponse to mutate with security headers
   */
<<<<<<< HEAD
  apply(_req: NextRequest, res: NextResponse): NextResponse {
    const cfg = securityConfig.headers;

    // Allow same-origin framing for document preview & PDF iframes
    res.headers.set("Content-Security-Policy", "frame-ancestors 'self'");
    res.headers.set("X-Frame-Options", "SAMEORIGIN");
    res.headers.set("X-Content-Type-Options", "nosniff");
    res.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
    res.headers.set(
      "Permissions-Policy",
      "camera=(), microphone=(), geolocation=(self)",
    );
=======
  apply(req: NextRequest, res: NextResponse): NextResponse {
    const cfg = securityConfig.headers
    const pathname = req?.nextUrl?.pathname ?? (req?.url ? new URL(req.url).pathname : '/')

    let framing: (typeof cfg.framing)[keyof typeof cfg.framing] = cfg.framing.strict
    let csp = STRICT_CSP

    if (isBlobViewerRoute(pathname)) {
      framing = cfg.framing.documentViewer
      csp = BLOB_VIEWER_CSP
    } else if (isDocumentRoute(pathname)) {
      framing = cfg.framing.document
      csp = DOCUMENT_CSP
    }

    res.headers.set('Content-Security-Policy', csp)
    res.headers.set('X-Frame-Options', framing.xFrameOptions)
    res.headers.set('X-Content-Type-Options', 'nosniff')
    res.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin')
    res.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(self)')
>>>>>>> origin/biswajit

    // HSTS header: applied in production or if configured
    const isProd = process.env.NODE_ENV === "production";
    if (isProd || cfg.hstsMaxAgeSeconds > 0) {
      res.headers.set(
        "Strict-Transport-Security",
        `max-age=${cfg.hstsMaxAgeSeconds}; includeSubDomains; preload`,
      );
    }

    // Strip server fingerprinting headers
    res.headers.delete("X-Powered-By");
    res.headers.delete("Server");

    return res;
  },
};
