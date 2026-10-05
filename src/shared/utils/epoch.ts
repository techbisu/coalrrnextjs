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