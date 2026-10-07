# M2 (Land Acquisition) Production-Readiness Report

**Date:** 2026-10-01 · **Mission:** Verify M2 production-ready end-to-end; fix confirmed gaps under repo rules; complete the flexible forward/return system (TransitionRouter + AUTO/SUGGEST/OVERRIDE + route-preview + UI).

## Verdict

> **PRODUCTION-READY — conditional.** All three full statutory walks pass green end-to-end (creation → AdministrativeApproval → gazette/deed → terminal) with zero 403 gaps, zero silent no-ops, zero fabricated values, zero hand-picked recipients. T3 negatives are green. **Condition: MET (2026-10-05).** Migrations M66/M67 were manually executed; both ran as idempotent no-ops over the identical pre-existing seed rows (grant + all 10 desks present to spec), their in-file assertions passed, and the full walk was re-run **97/97 green post-execution**. The seed-mirror caveat is closed. Additionally, the §2 PermissionCache staleness hazard is resolved (config-driven 60s TTL + gated admin invalidation endpoint + globalThis-pinned store — see docs/authorization.md, DEC-10).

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

**Root-cause note (bare-403 hunt):** the observed DP bare `{"error":"Forbidden"}` was the fallback chain exhausting on desks that pass the phase-role gate but fail `authorizeModuleApi` (`proposal.approve/edit` miss) — fixed by routing execution legs to their real desk holder. `PermissionCache` (15-min in-memory TTL) had no invalidation on direct DB grant writes (seeds/migrations bypass RoleService) — **RESOLVED 2026-10-05**: TTL is now config-driven (`PERMISSION_CACHE_TTL_S`, default 60s) and `POST /api/authorization/cache` (gated, zod-validated) invalidates per-user or all without a restart; the cache Map is globalThis-pinned so invalidation reaches every route bundle in Next dev. Live-verified both paths; see docs/authorization.md and DEC-10.

## 3. Verification Protocol (Agent-Memory Compliance)

| Check | Result |
|---|---|
| Unit suites (transition-router 8, transition-modes 10, dossier-seal 11, EdxOutcomeGuard + combined set) | **43/43 green** |
| Full walk run `--mode=all` | **97/97 green** |
| Schema memory regenerated (`generate-schema-memory.ts`) + freshness test | 8✓ / 1 skipped (133 tables; M56 adds partial-unique index `uq_workflow_task_phase_spawn` — SHA256 `c67d9305868612a2a770a3e47b46e080da1492f70c8ecf16d17f69b85ec18332`) |
| `tsc --noEmit` | **0 errors in M2-owned files.** 1 ambient error in another stream: `src/modules/document-engine/application/use-cases/StartDocumentWorkspaceUseCase.ts` (pdf-pipeline types, M65 companion work — not M2 scope) |
| DEC-9 recorded in `.agent-memory/decisions.md` | ✓ (dossier seal ratified, walk-verified) |
| DEC-10 recorded in `.agent-memory/decisions.md` | ✓ (PermissionCache staleness hazard resolved: config-driven 60s TTL + admin invalidation endpoint + globalThis-pinned store) |
| `db/migrations/README.md` registry updated | ✓ (M55–M57 + M66/M67 entries — flipped to ✅ APPLIED 2026-10-05 after manual execution + re-verification) |
| Migration-status CI gate (`tests/unit/migrations/migration-status-gate.test.ts`) | 8 structural ✓ / 2 skipped (no live DB); 16 live DB probes cross-check M50–M67 registry statuses against read-only catalog probes (see DEC-12) |

## 4. Outstanding Items (honest list)

1. ~~M66/M67 manual SQL execution~~ — **DONE 2026-10-05**: executed manually (data-only, no schema pull needed); DB re-probed (grant present, 0 bare groups, BR-23 closure holds) and the full walk re-run **97/97 green**.
2. ~~M55/M56/M57~~ — **DONE 2026-10-05**: executed manually; DB verification confirmed (M55: 0 triple-dupes, canonical phases present; M56: 0 PENDING task dupe groups, terminal alignment correct, `uq_workflow_task_phase_spawn` index exists; M57: `TASK_COMPLETED` = 13); full walk re-run **97/97 green**; schema memory regenerated (SHA256 `c67d9305868612a2a770a3e47b46e080da1492f70c8ecf16d17f69b85ec18332`); freshness test 8✓/1 skipped.
3. **Ambient tsc error** in the document-engine stream (listed above) — owned by the M65 workstream, not M2.
4. **M59 is ✅ APPLIED** (verified live 2026-09-29 by the M2 readiness mission: 0 NULL `required_permission` on `workflow_transitions`, 0 NULL `workflow_state_code` on `process_step_group`, `master.checklist` dropped, 12 Title Case roles in step definitions, milestones partitioned to `_CBA`/`_DP`/`_RFCTLARR`, signature states canonicalized, M59 assertion block passed). **M58/M60/M61 remain ⏳ pending (awaiting manual execution)** — review before manual execution per the AGENTS.md SQL delivery protocol:

   - **M58** (`M58_workflow_states_administrative_approved_insert.sql`) — Rewritten 2026-09-29 before first execution: live-FSM probes proved the original INSERT design wrong (all 3 machines already have `AdministrativeApproval` as a live graph node). The rewritten file flips `is_terminal=true` on the 3 canonical rows (CBA/DP/RFCTLARR), pre-asserts outbound transitions exist in all 3 machines (CR2-a), asserts ZERO misspelled `AdministrativeApproved` rows (CR2-c naming clause), and is fail-visible. `ConfigCacheService.getTerminalStates()` will close the gate after the 5-min TTL or dev restart. Idempotent; **no schema pull needed** (flags only).

   - **M60** (`M60_transition_permissions_and_chain_alignment.sql`) — Seeds 5 permissions (`proposal.submit`, `payroll.forward`, `payroll.return`, `proposal.reassign`, `edx.record`) + grant matrix (submit→unit desks; return→area+HQ+apex desks + unit recall paths; escalate→AreaGM/GMLRE/Director; reassign→Super Administrator ONLY per BR-15; payroll.forward→mirrors live `payroll.approve` holders; payroll.return→HQ reject-holders + finance; edx.record→clerk/area/HQ recording desks for the production EDX record route). Realigns CBA_AREA_VERIFICATION linear chain to HQ (Board is a side-loop via `cba_escalate_to_board`, not the linear successor); fixes 3 dangling `required_for_transition` refs (DP/RFCTLARR_CMD_APPROVAL → `AdministrativeApproval`; Section11Hq → `Published` terminal). Assertions: all `required_permission` values resolve ∧ ≥1 role grant, reassign exclusivity, 0 dangling refs, 0 misspelled literals. **CR1 coupling note**: application-level enforcement in `TaskWorkflowEngine` + `/api/workflow/transition` lands in the same change cycle — enforcement without grants would 403 every forward. Idempotent; **no schema column change** (db pull is a no-op safety step).

   - **M61** (`M61_resolver_disposition_manual_upload.sql`) — Converts 8 active `generated_document` checklist rules with no verified resolver (FORM_IV/IX/XI stub resolvers [3]; ENQUIRY_REPORT + 4 CBA_SECTION_DRAFT_* with no resolver registered [5] = 8) to visible `document` manual-upload items. Gates stay mandatory (never weakened), display_order preserved, title suffixed with "(manual upload — generated form awaiting resolver)", original `template_code` preserved in `input_schema.original` for the owning document-engine stream to reactivate when real resolvers land. CI guard `tests/unit/config/resolver-disposition.test.ts` asserts every active `generated_document` rule resolves non-empty (green after this migration). Idempotent; **no schema pull needed** (catalog table update only).

5. **Migration-status CI gate** — New test `tests/unit/migrations/migration-status-gate.test.ts` cross-checks the `db/migrations/README.md` numbering-registry statuses against read-only DB probes (SELECT / information_schema / pg_catalog only). 16 live probes cover M50–M67 with evidence strings; structural tests (registry parsing, M-number uniqueness, file-existence, status recognition) always run. Skipped cleanly in CI without a live `DATABASE_URL`. See DEC-12.

## 5. Files Touched (final phase)

- `src/app/api/workflow/transition/route.ts` — M59-aware chain lookup + terminal 400 boundary.
- `scripts/walks/m2-walk.ts` — landofficer persona, DP/RF topology + populate ordering, N3/N5/N6 probe discipline.
- `tests/unit/workflow/transition-modes.test.ts` — db mock aligned to the two-step `usersForDesk` contract.
- `db/migrations/M66_unit_surveyor_tier_grant.sql`, `db/migrations/M67_execution_desk_definitions.sql` — renumbered from M62/M63 (registry collision caught: those numbers were taken by the applied PAF stream).
- `prisma/seed/m2_walk.seed.ts` — comment references updated to M66/M67.
- `db/migrations/README.md` — M66/M67 registry rows; M61 rule-count corrected (7→8 to match SQL IN-list + assertion A1).
- `.agent-memory/decisions.md` — DEC-9 + DEC-10 appended; DEC-12 appended.
- `tests/unit/migrations/migration-status-gate.test.ts` — new migration-status CI gate: 8 structural tests + 16 live DB probes cross-checking README registry against read-only catalog probes (see DEC-12).
- `docs/m2.md` — §5 API rows (transition, route-preview, edx/exchanges) + new §5.1 Dossier Seal section.

**Translations:** no user-facing UI strings were added in this phase (route/harness/test/migration/doc work only) — no i18n updates required; stated per the documentation rule.
