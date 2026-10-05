# PAF (Project Affected Family) Census Register

## Overview

The PAF Census Register module replaces the legacy flat `paf_census_record` with a normalized, secure, and workflow-enabled relational schema under the `paf` database schema.

## Data Model

- **Aggregate Root:** `paf.paf_family` (Tracks family details, census state, workflow status, `owner_id` link to `master.land_owner`)
- **Entities:**
  - `paf.paf_family_member` (Household members with relation, demographic data, optional `owner_id` for independent land holdings)
  - `paf.paf_asset` (Structures, trees, and crops associated with the PAF)
  - `paf.paf_card` (PAF identity card with QR verification data, card type CHECK ('ORIGINAL', 'DUPLICATE', 'REPLACEMENT'), lifecycle status CHECK ('ACTIVE', 'EXPIRED', 'REVOKED', 'REPLACED'), and self-referencing `superseded_by`)
  - `public.bank_account` (Universal PAN-keyed bank account entity shared across M3, M4, M6, M7, M8; stores AES-256-GCM encrypted account number `account_number_enc`, masked display `account_number_mask`, origin `source`, and scan reference `verification_file_id`)
- **Foreign Keys:** `owner_id` on `paf.paf_family` and `paf.paf_family_member` links to `master.land_owner(owner_id)` with `ON DELETE SET NULL`.
- **Database Remediation Migrations:** `db/migrations/M46_paf_phase1_remediation.sql` (Phase 1 normalization), `db/migrations/M62_paf_family_fk_remediation.sql` (adds the long-missing `fk_paf_family_proposal` / `fk_paf_family_project` FKs with orphan preflight abort), `db/migrations/M63_paf_id_sequence_rekey.sql` (re-keys the PAF id sequence from `proposal_id` to `proj_cd` — DEC-8 / BR-27), `db/migrations/M64_paf_id_sequence_pk_rename.sql` (✅ APPLIED 2026-09-29: cosmetic PK rename `paf_id_sequence_new_pkey` → `paf_id_sequence_pkey`).
- **Concurrency:** `paf.paf_id_sequence` handles atomic increments per project code to generate unique PAF IDs (e.g., `PAF/<PROJ_CD>/<SEQ>`).
- **Compatibility Views:** Canonical DDD views (`paf.family`, `paf.family_member`, `paf.asset`, `paf.card`, `paf.id_sequence`) map transparently to physical `paf.paf_*` tables.

## Security & PAN / PII Handling

To comply with data minimization and security best practices:
- **Never Plaintext:** The system NEVER stores the full plaintext PAN or plaintext bank account number.
- **Hashing:** The PAN is hashed server-side using HMAC-SHA256 with a pepper defined in `PAN_HASH_PEPPER` environment variable.
- **Bank Account Encryption:** Bank account numbers are encrypted at rest using AES-256-GCM (`account_number_enc BYTEA`) with partial masking (`account_number_mask VARCHAR(20)`) for safe UI rendering.
- **Display:** The UI only ever receives and displays masked versions: `pan_last4` (e.g., `PAN ••••1234F`) and `account_number_mask` (e.g., `••••••••1234`).
- **Aadhaar:** Aadhaar numbers follow the same hashing principle if provided.

## Workflow & States

The PAF Census integrates with the central `TaskWorkflowEngine`.

1. **INTAKE (`PAF_REGISTRATION` phase)**
   - Registration creates a draft family.
   - 5-step stepper form (Identification, Members, Assets, Socio-Economic, Review).
   - Surveyor submits to transition.
2. **FIELDSURVEY**
   - Transferred to Area Land Officer.
3. **AWAITING_CENSUS**
   - Auto-promoted land losers from Form-I verification awaiting field survey / CL-3 questionnaire completion.
4. **VERIFIED / VERIFICATION (`PAF_AREA_VERIFICATION` phase)**
   - Requires visual PAN verification.
   - Spot checks of assets.
5. **LOCKED (`PAF_LOCK` phase)**
   - Area GM locks the census. Terminal state.
   - Any further edits require a supersession path (soft-deleting and cloning the record).

## UI Stepper

The UI is built using a `WizardShell` across 5 steps.
- Form state is automatically drafted to the server via debounced `PATCH` requests (`usePafDraft`).
- Real-time deduplication checking (`usePanCheck`) warns on cross-proposal matches and blocks on same-proposal matches.

## Permissions

The module defines the following permissions:
- `paf.view`: List and view PAF families.
- `paf.create`: Register a new PAF family.
- `paf.edit`: Edit drafts, add/remove members and assets.
- `paf.verify`: Transition from FIELDSURVEY to VERIFICATION.
- `paf.lock`: Lock the census (Terminal).

## Phase 2 Remediation & Integration
- **Claimant Promotion:** `PromoteVerifiedClaimantUseCase` automatically provisions a PAF family in `AWAITING_CENSUS` state for verified Form-I claimants (`PaymentEligible`), pre-populating `owner_id`, `category = 'LANDOWNER'`, and `pan_verified = true`.
- **Census Merge:** `MergeCensusIntoPafUseCase` merges Step 2 members, Step 3 assets, and Step 4 socio-economic questionnaire while preserving claimant identity. It auto-links `paf_family_member.owner_id` against `master.land_owner` when a member's PAN matches, and advances `census_state` to `VERIFICATION`.
- **Register Routing:** When `RegisterPafFamilyUseCase` encounters duplicate PAN in the proposal that originated from `FORM_I_VERIFIED` in `AWAITING_CENSUS`, it routes directly into `MergeCensusIntoPafUseCase`.
- **Persistence Hardening:**
  - `allocatePafId`: uses `PafId.fromParts(projCd, seq)` value object format.
  - Member & Asset ID generation: uses Node.js standard `crypto.randomUUID()` (zero-dependency).
  - Draft autosaving: uses shared typed utility `@/shared/utils/debounce.ts`.
  - `saveMembers` and `saveAssets`: replaced bulk wipe-and-reinsert with keyed upsert reconciliation (pruning only IDs not in the incoming set) preserving freeze status and officer justifications.
  - `supersede`: does not reset superseded records back to `INTAKE`.

## Phase 3: Freeze-Diff & PAF Card Lifecycle
- **Satellite Freeze-Diff (`SatelliteFreezeDiffService`):**
  - Evaluates surveyed physical assets against the `master.satellite_freeze` baseline.
  - Crops and exempt classes (`PAF_EXEMPT_ASSET_CLASSES`) are unconditionally `EXEMPT`.
  - For structures:
    - If baseline not established: `PENDING`.
    - If constructed/entered after baseline freeze date (`built_ts > captured_ts`): `FLAGGED`.
    - If GPS coordinates missing or fall outside baseline bounding box / polygon: `FLAGGED`.
    - If inside baseline perimeter and constructed prior to freeze: `MATCH`.
- **PAF Card Lifecycle (`GeneratePafCardUseCase`):**
  - Supports `IDENTITY` and `FULL` card versions.
  - **IDENTITY Card**: Generated upon Form-I promotion (`PromoteVerifiedClaimantUseCase`). Contains head name, masked PAN, category, project code, issuance date, and digital SHA-256 signature hash. No child members or assets required.
  - **FULL Card**: Regenerated at census lock (`LockPafCensusUseCase`). Contains complete member roster summary, verified asset breakdown, and tamper-evident QR code verification payload.
  - **Supersession Chain**: Any existing active card is marked `REPLACED` and linked via `superseded_by` to the new card UUID.
  - **Standard Numbering**: Unique format `PAF-CARD-${projCd}-${cleanPaf}-${version}-${randomSuffix}` bounded to 60 characters.
- **Lock Guard Hardening (`LockPafCensusUseCase`):**
  - Enforces `pan_verified === true` (fails with `'paf.pan_verification_required'`).
  - Enforces resolution of all flagged assets: any asset with `freeze_status === 'FLAGGED'` must have an officer `justification` (fails with `'paf.cannot_lock_with_unresolved_flagged_assets'`).
  - Auto-generates `FULL` PAF Card upon lock.
  - Dispatches `PafCensusLockedEvent` via `EventBus` to notify outbox and trigger downstream R&R processes.
- **Claimant Promotion Automation (`TransitionClaimStateUseCase`):**
  - Transitioning a claim to `PaymentEligible` triggers `PromoteVerifiedClaimantUseCase` (with `idempotent: true`), ensuring immediate PAF census enrollment and `IDENTITY` card issuance.
  - Dispatches `CLAIM_PAYMENT_ELIGIBLE` event for background event-driven reaction.

## Phase 4: API & Security Corrections
- **Route URL Decoding (Findings #11, #30):**
  - Dynamic routes under `/api/paf/family/[id]/*` (`route.ts`, `verify/route.ts`, `assets/route.ts`, `assets/[assetId]/route.ts`, `lock/route.ts`, `members/route.ts`, `submit/route.ts`) decode the `id` parameter via `decodeURIComponent((await params).id)` to properly handle PAF IDs containing slashes (e.g., `PAF/ECL/0001` urlencoded as `PAF%2FECL%2F0001`).
- **HTTP 308 Redirects on Mutation Routes (Finding #22):**
  - Replaced HTTP 301 with HTTP 308 (Permanent Redirect) on alias endpoints `src/app/api/paf/route.ts` (POST) and `src/app/api/paf/[id]/route.ts` (PATCH, DELETE). This prevents HTTP method and body mutation during redirects.
- **PII Minimization & Hash Sanitization (Finding #24):**
  - Defense-in-depth sanitization ensures that `pan_hash` and `aadhaar_hash` are stripped from JSON responses in `GET /api/paf/family/[id]` and `GET /api/paf/family`. Only masked identifiers (`pan_last4`, `aadhaar_last4`, `pan_verified`) are exposed.
- **UUID Preservation in Workflow Engine & PAF Service (Finding #23):**
  - Removed erroneous `parseInt(actorUserId, 10)` calls in `PafWorkflowService` (`initPafWorkflow`, `submitForVerification`, `verifyPaf`, `lockPaf`), preventing UUID strings from being corrupted into `NaN`.
  - Updated `TaskWorkflowEngine` and `TimelineService` interfaces (`AdHocTaskPayload`, `TransitionPhasePayload`, `CompleteTaskPayload`, `RecordTimelineEventDTO`) to safely accept `number | string` user IDs and prevent Postgres type errors.

## Phase 5: Frontend Stepper & UI/UX Refactor
- **Step 1 Identification (`Step1Identification.tsx`):**
  - Safe payload unwrapping (`const payload = data?.data || data; if (payload && payload.paf_id) { form.reset(...) }`).
  - 800ms debounce constant (`PAF_PAN_CHECK_DEBOUNCE_MS`) for PAN duplicate checking.
  - Bank account subform capturing `bank_name`, `account_number`, `ifsc_code`, `branch_name`, `account_type`, and passbook verification scan.
  - Vulnerability rule auto-derivation: auto-derives and enforces `is_female_headed = true` whenever head gender is female (`'F'`).
  - Socioeconomic bank persistence in `RegisterPafFamilyUseCase` and `SavePafDraftUseCase`.
- **Step 2 Members (`Step2Members.tsx`):**
  - Added PAN input column (`members.${index}.pan`) with placeholder `••••••••1234` or plain PAN, child (< 18) exemption notices, and safe payload unwrapping.
- **Step 3 Assets (`Step3Assets.tsx`):**
  - For `STRUCTURE` assets, renders dimensional measurements (`length_ft`, `width_ft`), GPS coordinates (`geometry.lat`, `geometry.lng`), and geotagged photo trigger via `EntityFileManagerTrigger`.
- **PAN Verification Hook (`usePanCheck.ts`):**
  - Safe unwrapping supporting `existing_paf_id || existingPafId`.
- **Dynamic Route Cleanup:**
  - Removed redundant conflicting route directory `src/app/(dashboard)/paf-census/[proposalId]/families/[pafId]/`.
  - Maintained `src/app/(dashboard)/paf-census/[proposalId]/families/[...pafId]/` with multi-segment URL decoding.
- **Comprehensive Family Detail View (`PafFamilyDetailView.tsx`):**
  - Full statutory detail view with header, `StateBadge`, `ProcessActionCenter` with officer actions (`VERIFY_PAN`, `LOCK_CENSUS`), PAF Card widget with QR code preview, `CollapsibleSectionCard` for members roster, `CollapsibleSectionCard` for assets with freeze status badges (`MATCH`, `FLAGGED`, `EXEMPT`, `PENDING`), GPS coordinates, dimensions, officer justification modal, and masked Bank Account card.
- **PAF Census View (`PafCensusView.tsx`):**
  - Standardized `<StateBadge state={f.census_state} />` and `encodeURIComponent(f.paf_id)` links.

## Phase 6: Agency Bulk Import Job & Verification
- **Background Job Architecture (`importAgencyCensus.job.ts`):**
  - Fully compliant with `background-jobs.md` pattern: typed payload (`ImportAgencyCensusJobPayload`), returns `Result<ImportAgencyCensusJobResult>`.
  - Registered in `JobDispatcherService` (`'importAgencyCensus'`).
  - Supports dev mode (immediate in-process execution via `runWithRequestContext`) and production mode (BullMQ / Redis queuing).
- **Data Ingestion & Multi-Format Parsing:**
  - Ingests bulk census surveys for EDX exchange `AGENCY_CENSUS`.
  - Supports pre-parsed rows payload, raw data string (auto-detects JSON or CSV using `Papa.parse`), or file download via `DownloadFileUseCase` given a `fileId`.
- **Statutory Validation Rules:**
  - Mandatory Family Head PAN validated format-wise and individual holder type (`4th char === 'P'`).
  - Strict category validation against `PAF_CATEGORIES`. Non-landowner categories require `dependency_years >= 3`.
  - Auto-derives `is_female_headed = true` when gender is `'F'`.
  - Normalizes and hashes head and member Aadhaar (HMAC-SHA256) and member PAN.
  - Automatically reconciles and links `paf_family_member.owner_id` against `master.land_owner` when a member's PAN matches a recorded land owner.
  - Validates physical assets (`STRUCTURE`, `TREE`, `CROP`, `WATER_SOURCE`, `OTHER`), defaulting crops to `EXEMPT` freeze status and others to `PENDING`.
  - Captures and structures bank account subform data into `socioeconomic.bank_details`.
- **Intelligent Deduplication & Merging:**
  - In-batch deduplication: skips duplicate PANs within the same upload batch (`duplicate_in_batch`).
  - Cross-source deduplication:
    - **Form-I Merging (`source === 'FORM_I_VERIFIED'`):** If a family was pre-provisioned via Form-I claimant verification in `AWAITING_CENSUS`, delegates to `MergeCensusIntoPafUseCase` to enrich the record with surveyed members, physical assets, and socio-economic data without mutating immutable claimant identity fields.
    - **Draft Updating (`source === 'FIELD_APP'` or `'AGENCY_IMPORT'`):** Updates draft details, members, and assets if not locked. If `LOCKED`, skips to preserve terminal immutability.
    - **New Record Provisioning:** Atomically allocates sequential PAF ID (`PAF/<PROJ_CD>/<SEQ>`), provisions record with `source = 'AGENCY_IMPORT'` and `census_state = 'FIELDSURVEY'`, initiates workflow via `PafWorkflowService.initPafWorkflow`, and auto-generates an `IDENTITY` PAF Card via `GeneratePafCardUseCase`.
- **EDX Exchange Tracking:**
  - Upon job completion, updates or records `edx.exchange` with `exchange_type = 'AGENCY_CENSUS'`, setting status to `RECORDED`, updating timestamp, and capturing outcome summary metrics (`totalRows`, `createdCount`, `mergedCount`, `updatedCount`, `skippedCount`, `errorCount`, `errors`, `fileId`).

## Testing

```bash
npx vitest run tests/unit/domain/value-objects/PanNumber.test.ts
npx vitest run tests/unit/application/use-cases/paf/
npx vitest run tests/unit/application/use-cases/land-acquisition/claims/TransitionClaimStateUseCase.test.ts
npx tsc --noEmit
```



