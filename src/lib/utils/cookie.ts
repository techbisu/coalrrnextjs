export interface CookieRequestLike {
  headers?: { get(name: string): string | null }
  nextUrl?: { protocol?: string }
}

function cleanCookieEnvFlag(val: string | undefined): string {
  return typeof val === 'string' ? val.trim().replace(/^["']|["']$/g, '').trim() : ''
}

/**
 * Determines whether auth/session cookies should carry the `Secure` attribute.
 * Supports explicit overrides (`COOKIE_SECURE`, `ALLOW_HTTP_COOKIES`), per-request
 * protocol detection (`x-forwarded-proto` for HTTPS ngrok vs `http://localhost`),
 * and `NEXT_PUBLIC_APP_URL` / `APP_URL` fallback.
 */
export function isCookieSecure(reqOrProto?: CookieRequestLike | string | null): boolean {
  const cookieSecure = cleanCookieEnvFlag(process.env.COOKIE_SECURE).toLowerCase()
  if (cookieSecure === 'true' || cookieSecure === '1') return true
  if (cookieSecure === 'false' || cookieSecure === '0') return false

  const allowHttp = cleanCookieEnvFlag(process.env.ALLOW_HTTP_COOKIES).toLowerCase()
  if (allowHttp === 'true' || allowHttp === '1') return false

  let proto: string | null = null
  if (typeof reqOrProto === 'string') {
    proto = reqOrProto
  } else if (reqOrProto) {
    proto =
      reqOrProto.headers?.get?.('x-forwarded-proto') ??
      reqOrProto.nextUrl?.protocol ??
      null
  }

  if (proto) {
    const normalizedProto = proto.split(',')[0].trim().replace(/:$/, '').toLowerCase()
    if (normalizedProto === 'https') return true
    if (normalizedProto === 'http') return false
  }

  const appUrl = cleanCookieEnvFlag(process.env.NEXT_PUBLIC_APP_URL ?? process.env.APP_URL)
  if (appUrl.startsWith('http://') && !appUrl.includes('https://')) {
    return false
  }

  return process.env.NODE_ENV === 'production'
}
