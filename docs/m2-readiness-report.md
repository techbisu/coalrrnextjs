# M2 (Land Acquisition) Production-Readiness Report

**Date:** 2026-10-01 · **Mission:** Verify M2 production-ready end-to-end; fix confirmed gaps under repo rules; complete the flexible forward/return system (TransitionRouter + AUTO/SUGGEST/OVERRIDE + route-preview + UI).

## Verdict

> **PRODUCTION-READY — conditional.** All three full statutory walks pass green end-to-end (creation → AdministrativeApproval → gazette/deed → terminal) with zero 403 gaps, zero silent no-ops, zero fabricated values, zero hand-picked recipients. T3 negatives are green. **Condition:** migrations **M66/M67 must be manually executed as SQL** before production rollout — the walks verified green via the seed mirror (`prisma/seed/m2_walk.seed.ts`), which covers the walk world but is not the migration of record.

---

## 1. DoD Walk Evidence (`scripts/walks/m2-walk.ts`)

| Walk | Mode | Result | Terminal proof |
|---|---|---|---|
| CBA | 1 | **40/40 GREEN** | spine `APPROVED`, instance `COMPLETED` (CR2-b) |
| DP (deed chain) | 6 | **26/26 GREEN** | `Published` → `APPROVED`, instance `COMPLETED` |
| RFCTLARR | 2 | **26/26 GREEN** | explicit Sec19Published→MutationPending→Published tail → `APPROVED` |
| T3 negatives | — | **14/14 GREEN** | N1/N2/N4/N5/N6 each hit their intended gate |
| **Full run (`--mode=all`)** | — | **97/97 GREEN** | cleanup verified per proposal |

Walk discipline (CR3): EDX bypass/mock flags pre-asserted unset; gazettes recorded via the **real production route** `POST /api/edx/exchanges` (`edx.record`); dossier populated through the real checklist + document-upload channels before apex entry.

Negative-proof inventory (each observed live on the 400/403 boundary):
- **Seal refuse** — empty dossier at apex entry: 400 `SealDossier: zero whitelist artifacts … refusing to seal an empty dossier (BR-21)`.
- **EDX gate** — forward blocked pre-record: 400 `statutory exchange "STATE_LA_APPLICATION" requires status "RECORDED"…` (also proves the guard's MICRO-group→MACRO-state resolution in production).
- **Blocking-task gate** — 400 `1 blocking task(s) are still PENDING`.
- **Phase-role gate** — 403 `cannot act on phase … Required role(s): …` (N1 wrong-area).
- **Skip-ahead** — 400 (no FSM row; desk-qualified actor, so the FSM/task validation produced it, not the phase gate).
- **Deprecated recipient picking** — 400 `target_user_id is deprecated…` (N4).
- **Suggest outside computed set** — 400 `mode=suggest rejected: user(s) 999999 are not in the computed recipient set…` (N5, Section 4.6).
- **Override without authority** — 403 `override requires permission 'proposal.reassign' … Assignment never grants authority` (N6; actor passes phase + transition-permission gates, so the 403 is specifically the override gate).
- **Apex role guard** — director/cmd/board cannot perform digital transitions (paper sanctions recorded by vetting/nodal officers).

## 2. Production Defects Found by the Walks — All Fixed

1. **`workflow_code` NULL on creation** → 500 on first forward. `initProposalWorkflow` now derives and persists `resolveWorkflowCode(MODULE_CODES.LAND_SCHEDULE, acq_mode_id)`.
2. **TransitionRouter user query invalid against real Prisma** — polymorphic `model_has_role` has no user back-relation; scope relation is `user_org_scopes` (plural). `usersForDesk` rewritten as a two-step query (role holders → scope-filtered users). Unit suites updated to the real contract.
3. **'Unit Surveyor' held no `tier.*` permissions (BR-23)** → router threw, blocking CBA_CROSS_COLLIERY and DP/RF preparation. Fixed by **M66** (`tier.unit_office` grant + assertions), mirrored in the walk seed.
4. **10 execution-leg groups had no step definitions (BR-21)** → every post-sanction forward threw `target group 'X' has no step definitions with required_role`. Fixed by **M67** (one `Land Officer LRE` REVIEW desk per group + assertions), mirrored in the walk seed.
5. **EdxOutcomeGuard inert at group hops** — keyed on MACRO states but called with MICRO group codes. Now resolves group → `workflow_state_code` via `process_step_group` before requirement lookup.
6. **Seal triggers** — CBA apex is `AdministrativeApproval` (no CmdSanctionPending on the CBA spine). `SEAL_TRIGGER_STATES` extended accordingly (idempotent for DP/RF, which seal earlier).
7. **M59 state-code chain targets broke `'forward'` after execution-leg hops** (DP-10 500) — the route's chain lookup matched `group_code = current_phase` only, while the unified spine stores **state codes** as `required_for_transition` (`NegotiationInProgress → RateFinalized`). Route now resolves by group_code first, then by `workflow_state_code`; a `forward` that survives both lookups (terminal phase / no chain) is a clean **400**, never a router 500.
8. **Harness gaps** — missing `landofficer.lre` persona (the real `Land Officer LRE` desk holder); dossier-populate ordering (must precede the apex-entering forward); N3 probe now drains desk tasks so the observed 400 is specifically the EDX gate; T3 negatives re-aimed at desk-qualified actors (gmplanning) so each hits its intended gate.

**Root-cause note (bare-403 hunt):** the observed DP bare `{"error":"Forbidden"}` was the fallback chain exhausting on desks that pass the phase-role gate but fail `authorizeModuleApi` (`proposal.approve/edit` miss) — fixed by routing execution legs to their real desk holder. `PermissionCache` (15-min in-memory TTL) has no invalidation on direct DB grant writes (seeds/migrations bypass RoleService) — a known dev-loop hazard, documented here; production grant writes go through `RoleService`, which invalidates.

## 3. Verification Protocol (Agent-Memory Compliance)

| Check | Result |
|---|---|
| Unit suites (transition-router 8, transition-modes 10, dossier-seal 11, EdxOutcomeGuard + combined set) | **43/43 green** |
| Full walk run `--mode=all` | **97/97 green** |
| Schema memory regenerated (`generate-schema-memory.ts`) + freshness test | 8✓ / 1 skipped (133 tables; data-only migrations → no structural change) |
| `tsc --noEmit` | **0 errors in M2-owned files.** 1 ambient error in another stream: `src/modules/document-engine/application/use-cases/StartDocumentWorkspaceUseCase.ts` (pdf-pipeline types, M65 companion work — not M2 scope) |
| DEC-9 recorded in `.agent-memory/decisions.md` | ✓ (dossier seal ratified, walk-verified) |
| `db/migrations/README.md` registry updated | ✓ (M66/M67 entries with honest pending status) |

## 4. Outstanding Items (honest list)

1. **M66/M67 manual SQL execution** (user, per SQL delivery protocol). Data-only (permission grant + step definitions) — **no DDL**, so `npx prisma db pull && npx prisma generate` is *unnecessary* after execution. Until then, fresh non-seeded environments lack the Unit Surveyor tier grant and execution desks.
2. **M55/M56/M57** remain awaiting manual execution (pre-existing M2 backlog, registered in the README with their paired code fixes).
3. **Ambient tsc error** in the document-engine stream (listed above) — owned by the M65 workstream, not M2.
4. M58/M59/M60/M61 are executed and verified live; M60's 5 permissions + grant matrix confirmed via probes.

## 5. Files Touched (final phase)

- `src/app/api/workflow/transition/route.ts` — M59-aware chain lookup + terminal 400 boundary.
- `scripts/walks/m2-walk.ts` — landofficer persona, DP/RF topology + populate ordering, N3/N5/N6 probe discipline.
- `tests/unit/workflow/transition-modes.test.ts` — db mock aligned to the two-step `usersForDesk` contract.
- `db/migrations/M66_unit_surveyor_tier_grant.sql`, `db/migrations/M67_execution_desk_definitions.sql` — renumbered from M62/M63 (registry collision caught: those numbers were taken by the applied PAF stream).
- `prisma/seed/m2_walk.seed.ts` — comment references updated to M66/M67.
- `db/migrations/README.md` — M66/M67 registry rows.
- `.agent-memory/decisions.md` — DEC-9 appended.
- `docs/m2.md` — §5 API rows (transition, route-preview, edx/exchanges) + new §5.1 Dossier Seal section.

**Translations:** no user-facing UI strings were added in this phase (route/harness/test/migration/doc work only) — no i18n updates required; stated per the documentation rule.
