/**
 * Canonical epoch-SECONDS writer for all `*_ts` BigInt audit columns (CR2).
 *
 * Every `entry_ts` / `updt_ts` / `*_ts` BigInt column in this database stores
 * EPOCH SECONDS — the DB defaults are `date_part('epoch', now())` (seconds)
 * and every reader (annexure ledgers, timeline renderers, audit queries)
 * interprets the values as seconds. Writing `BigInt(Date.now())` stores
 * MILLISECONDS: a 1000x corruption that shifts rows to the year ~57000 and
 * silently breaks every window/expiry/threshold comparison downstream.
 *
 * ALWAYS use `nowEpoch()` for timestamp writes. The ESLint rule
 * `no-restricted-syntax` bans `BigInt(Date.now())` outright — the only
 * sanctioned non-`nowEpoch()` survivor is the `aprvCd` business-key generator
 * in PrismaProjectRepository (inline eslint-disable with justification).
 *
 * See `.agents/rules/database.md` and `.agent-memory/decisions.md` (DEC-7).
 */
export function nowEpoch(): bigint {
  const ms = Date.now()
  return BigInt(Math.floor(ms / 1000))
}

/**
 * Safely parses any timestamp representation (BigInt, number, string, or Date)
 * into milliseconds since Unix epoch (number), or null if nullish/invalid.
 * Handles both seconds-based and milliseconds-based numeric/BigInt inputs.
 */
export function parseTimestamp(ts: unknown): number | null {
  if (ts == null || ts === '') return null
  if (typeof ts === 'bigint') {
    const n = Number(ts)
    if (isNaN(n)) return null
    if (n === 0) return 0
    return n > 1e11 ? n : n * 1000
  }
  if (typeof ts === 'number') {
    if (isNaN(ts)) return null
    if (ts === 0) return 0
    return ts > 1e11 ? ts : ts * 1000
  }
  if (ts instanceof Date) {
    const t = ts.getTime()
    return isNaN(t) ? null : t
  }
  if (typeof ts === 'string') {
    const trimmed = ts.trim()
    if (!trimmed) return null
    const n = Number(trimmed)
    if (!isNaN(n)) {
      if (n === 0) return 0
      return n > 1e11 ? n : n * 1000
    }
    const d = new Date(trimmed).getTime()
    return isNaN(d) ? null : d
  }
  return null
}

export const toEpochMs = parseTimestamp
