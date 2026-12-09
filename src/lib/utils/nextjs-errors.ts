/**
 * Next.js App Router internal control-flow error detection and rethrow helpers.
 *
 * Calling `cookies()`, `headers()`, `redirect()`, or `notFound()` inside a
 * `try/catch` or `.catch(...)` during `next build` / RSC rendering throws
 * internal Next.js control-flow errors (such as `DYNAMIC_SERVER_USAGE`,
 * `NEXT_REDIRECT`, `NEXT_HTTP_ERROR_FALLBACK`, etc.). Catching and swallowing
 * them prevents Next.js from marking the route as dynamic and produces false
 * session-resolution failure warnings in build logs.
 */

const NEXT_EXACT_DIGESTS = new Set([
  'DYNAMIC_SERVER_USAGE',
  'NEXT_NOT_FOUND',
  'NEXT_REDIRECT',
  'NEXT_HTTP_ERROR_FALLBACK',
  'BAILOUT_TO_CLIENT_SIDE_RENDERING',
  'NEXT_POSTPONE',
  'HANGING_PROMISE_REJECTION',
  'PRERENDER_INTERRUPTED',
])

const NEXT_DIGEST_PREFIXES = [
  'NEXT_REDIRECT;',
  'NEXT_HTTP_ERROR_FALLBACK;',
]

const NEXT_POSTPONE_SYMBOL = Symbol.for('react.postpone')

function hasDigestMatch(digest: unknown): boolean {
  if (typeof digest !== 'string') return false
  if (NEXT_EXACT_DIGESTS.has(digest)) return true
  return NEXT_DIGEST_PREFIXES.some((prefix) => digest.startsWith(prefix))
}

/**
 * Returns true if `err` (or any chained `cause`) is a Next.js `DYNAMIC_SERVER_USAGE` error.
 */
export function isDynamicServerError(err: unknown, seen: Set<unknown> = new Set()): boolean {
  if (typeof err !== 'object' || err === null || seen.has(err)) return false
  seen.add(err)

  const record = err as { digest?: unknown; cause?: unknown }
  if (record.digest === 'DYNAMIC_SERVER_USAGE') return true

  if ('cause' in record && record.cause !== undefined) {
    return isDynamicServerError(record.cause, seen)
  }

  return false
}

/**
 * Returns true if `err` (or any chained `cause`) is any Next.js internal
 * dynamic-rendering or router control-flow error (e.g. `DYNAMIC_SERVER_USAGE`,
 * `NEXT_REDIRECT`, `NEXT_NOT_FOUND`, `NEXT_HTTP_ERROR_FALLBACK`, postpone).
 */
export function isNextControlFlowError(err: unknown, seen: Set<unknown> = new Set()): boolean {
  if (typeof err !== 'object' || err === null || seen.has(err)) return false
  seen.add(err)

  const record = err as { $$typeof?: unknown; digest?: unknown; cause?: unknown }
  if (record.$$typeof === NEXT_POSTPONE_SYMBOL) return true
  if (hasDigestMatch(record.digest)) return true

  if ('cause' in record && record.cause !== undefined) {
    return isNextControlFlowError(record.cause, seen)
  }

  return false
}

/**
 * Re-throws `err` untouched when it is a Next.js dynamic-rendering or router
 * control-flow error so catch blocks only handle genuine runtime failures.
 */
export function rethrowIfNextControlFlowError(err: unknown): void {
  if (isNextControlFlowError(err)) {
    throw err
  }
}
