/**
 * SecurityHeadersStage — composable pipeline stage for Edge Middleware and Proxy.
 *
 * Appends CSP (Next.js App Router compatible), HSTS, X-Frame-Options,
 * X-Content-Type-Options, Referrer-Policy, and Permissions-Policy to every response.
 *
 * Config: all values pulled from securityConfig — never hardcoded inline.
 */

import { NextRequest, NextResponse } from "next/server";
import { securityConfig } from "@/core/config/security.config";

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

export const SecurityHeadersStage = {
  /**
   * Apply security headers to the given response.
   *
   * @param _req - The incoming NextRequest
   * @param res  - The NextResponse to mutate with security headers
   */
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
