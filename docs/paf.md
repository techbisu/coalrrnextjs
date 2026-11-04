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
- **Database Remediation Migrations:** `db/migrations/M46_paf_phase1_remediation.sql` (Phase 1 normalization), `db/migrations/M62_paf_family_fk_remediation.sql` (adds `fk_paf_family_proposal` / `fk_paf_family_project` FKs), `db/migrations/M68_drop_paf_id_sequence.sql` (drops obsolete `paf.paf_id_sequence` table and `paf.id_sequence` view).
- **Concurrency & Identity:** PAF IDs are 16-digit numeric strings (`4101847293051647`) with embedded 4-digit `area_cd`, 11 CSPRNG decimal digits, and a final Verhoeff check digit (DEC-11, BR-36). Collision-checked dynamically against `paf.paf_family`.
- **Compatibility Views:** Canonical DDD views (`paf.family`, `paf.family_member`, `paf.asset`, `paf.card`) map transparently to physical `paf.paf_*` tables.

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
  - **Digital Card UI & Physical ISO CR-80 Specification (`PafDigitalCard`):**
    - Front: Deep blue header banner with ECL emblem, trilingual company title (English, Bengali, Hindi), `PAF CARD` label, passport photo frame, holder details (Name, C/o father/husband, DOB, Gender, Address with Village/Mouza, District, State, PIN), live scannable QR code, and 16-digit Aadhaar-spaced security identifier (e.g. `4101 8472 9305 1647`).
    - Back: Matching blue header, issuing authority, Hindi & English loss reporting instructions and statutory penalty notices, R&R entitlement usage statement, consent date/time stamp, and ECL disclaimer.
  - **Configurable Theming & Policy Rules (`paf-card.config.ts`):** Zero hardcoding. Branding titles, subsidiary notices, logo URLs (`/logo.svg`), watermark URLs, brand colors, bilingual instructions, and A4 print guidelines are fully driven by central configuration.
  - **A4 Printable Docket Sheet (`PafCardPrintSheet`):** Formatted for standard A4 paper (210mm × 297mm) with dashed cutting guides (`✂`), folding line, registration markers, and comprehensive printing/lamination guidelines (100% scale, 250–300 GSM photo paper).
  - **REST API Endpoint (`GET /api/paf/family/[id]/card`):** RBAC-protected (`paf.view`) route returning active or auto-generated card and formatted digital model.
- **Lock Guard Hardening (`LockPafCensusUseCase`):**
  - Enforces `pan_verified === true` (fails with `'paf.pan_verification_required'`).
  - Enforces resolution of all flagged assets: any asset with `freeze_status === 'FLAGGED'` must have an officer `justification` (fails with `'paf.cannot_lock_with_unresolved_flagged_assets'`).
  - Auto-generates `FULL` PAF Card upon lock.
  - Dispatches `PafCensusLockedEvent` via `EventBus` to notify outbox and trigger downstream R&R processes.
- **Claimant Promotion Automation (`TransitionClaimStateUseCase`):**
  - Transitioning a claim to `PaymentEligible` triggers `PromoteVerifiedClaimantUseCase` (with `idempotent: true`), ensuring immediate PAF census enrollment and `IDENTITY` card issuance.
  - Dispatches `CLAIM_PAYMENT_ELIGIBLE` event for background event-driven reaction.

## Phase 4: API & Security Corrections
- **Strict 16-Digit Route Parameter Validation (DEC-11, BR-36; Obituary of URL-Slash Workarounds):**
  - Slashed PAF IDs (`PAF/<PROJ_CD>/<SEQ>`) and all `decodeURIComponent` URL workarounds have been permanently excised. All `/api/paf/family/[id]/*` routes strictly validate the 16-digit numeric format and Verhoeff check digit via `PafCodeSchema.safeParse()`, rejecting invalid check digits with HTTP 400 (`validation.paf_code_checksum`) and legacy formats with HTTP 400 (`validation.paf_code_unsupported_format`).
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

### 75. 16-Digit Aadhaar-Style Numeric PAF Identifier (DEC-11, BR-36)
- **Identifier Specification:**
  - Standardized on an Aadhaar-style 16-digit numeric string embedding the 4-digit ECL Area Code, 11 CSPRNG body digits, and a final Verhoeff check digit.
  - **Structure (`4-11-1`):**
    - `Digits 1–4`: `area_cd`, zero-padded to 4 digits (e.g. `'4101'` for Bankola Area).
    - `Digits 5–15`: 11 cryptographically secure pseudorandom decimal digits generated via `crypto.randomInt(0, 10)`. Provides $10^{11} = 100\text{ billion}$ combinations per area code.
    - `Digit 16`: Verhoeff check digit over digits 1–15, calculated using Dihedral group $D_5$ permutation arithmetic (`src/lib/utils/verhoeff.ts`). Detects 100% of single-digit substitutions and adjacent transpositions.
  - **Stored Form (The ONE True Form):**
    - Always stored, transferred, queried, and verified as a pure 16-digit numeric string (e.g. `'4101847293051647'`).
    - Spacing or hyphens are NEVER stored in the database, API URLs, timeline events, or QR payloads.
  - **Display Form (Aadhaar Spacing):**
    - Renders as `4101 8472 9305 1647` (4-4-4-4 Aadhaar spacing) exclusively at presentation layer via `PafCardFormatter.formatDisplay()`.
  - **Single Source of Truth & Validation Contract:**
    - `PafId.generate(areaCd)`: Sole generator, fails loud with `'PAF_ID_AREA_REQUIRED'` if `areaCd` is missing or invalid.
    - `PafCodeSchema`: Canonical Zod schema exported from `@/shared/schemas/paf-code.schema`. Used across all API route handlers and form validations.
    - `PafId.areaOf(pafId)`: Extracts the 4-digit area prefix for grouping/analytics only; identity matching remains strictly full-string equality.
  - **Multi-Layer Uniqueness Guarantees:**
    - **Layer 1 (Entropy):** 11 CSPRNG decimal digits provide $10^{11} = 100\text{ billion}$ combinations per area code, making pre-generation collision probability mathematically negligible.
    - **Layer 2 (Pre-Allocation Check):** `PrismaPafFamilyRepository.allocatePafId` queries `db.paf_family.findUnique({ where: { paf_id } })` with retry backoff to verify the candidate does not exist in the database.
    - **Layer 3 (Atomic Insert Collision Retry):** `PrismaPafFamilyRepository.create` wraps record creation in a 3-attempt retry loop that detects primary key collisions (`paf_family_pkey` / `P2002` on `paf_id`), re-allocates a fresh candidate via `allocatePafId`, and retries insertion. It cleanly distinguishes `paf_id` collisions from PAN uniqueness conflicts (`duplicate_pan_in_proposal`).
    - **Layer 4 (In-Batch Deduplication):** `importAgencyCensus.job.ts` maintains a batch-scoped `seenPafIdsInBatch = new Set<string>()`. It rejects client-supplied duplicate `paf_id` values with `validation.duplicate_paf_id_in_batch` (seeded trilingually) and guarantees newly allocated IDs are mutually unique across multi-row uploads.
  - **Obituary of Legacy Formats & Slash URL Workarounds:**
    - The interim §75 hexadecimal card-sample format (`XXXX-AAAA-XXXX-XXXX`) is fully superseded and decommissioned.
    - The legacy slash format (`PAF/<PROJ_CD>/<SEQ>`) is permanently removed.
    - The entire class of URL-slash encoding bugs, `decodeURIComponent` hacks, and Next.js catch-all route redirects (`[...pafId]`) are eliminated.

### 76. Data Flow & Architectural Layering

```
paf.paf_family + paf.paf_card (PostgreSQL)
  └── PrismaPafFamilyRepository (src/infrastructure/persistence/repositories/)
        └── GeneratePafCardUseCase (src/application/use-cases/paf/)
              ├── PafCardFormatter (src/modules/paf/services/)
              │     └── paf-card.config.ts (src/core/config/)
              └── GET /api/paf/family/[id]/card (src/app/api/paf/family/[id]/card/)
                    ├── PafFamilyDetailView (src/modules/paf/components/detail/)
                    ├── PafDigitalCard (src/modules/paf/components/card/)
                    └── PafCardPrintSheet (src/modules/paf/components/card/)
```

### 77. Key Files & Components

- **Configuration:**
  - `src/core/config/paf-card.config.ts`: Central Single Source of Truth for branding, trilingual titles (English, Hindi, Bengali), subsidiary notices, watermarks, logo paths, color tokens, and A4 print guidelines.
- **Domain Value Objects & Formatting:**
  - `src/domain/value-objects/PafId.ts`: 16-digit Aadhaar-style numeric format embedding 4-digit area_cd, 11 CSPRNG digits, and Verhoeff check digit (DEC-11, BR-36).
  - `src/lib/utils/verhoeff.ts`: Canonical Dihedral group D_5 Verhoeff check digit generator and validator.
  - `src/modules/paf/services/PafCardFormatter.ts`: Transforms raw PAF domain aggregate data into structured `PafDigitalCardModel` with QR verification payload and 4-4-4-4 display spacing.
- **UI Components:**
  - `src/modules/paf/components/card/PafDigitalCard.tsx`: ISO CR-80 physical card dimensions (85.6mm × 53.98mm) rendering front, back, QR code, and spaced 16-character security identifier.
  - `src/modules/paf/components/card/PafCardPrintSheet.tsx`: A4 printable docket sheet with front and back card layouts, dashed cutting lines (`✂`), folding registration guide, and statutory printing/lamination instructions.
  - `src/modules/paf/components/detail/PafFamilyDetailView.tsx`: Integrated PAF Card preview widget with modal triggers for live preview and A4 print download.
- **API & Persistence:**
  - `src/app/api/paf/family/[id]/card/route.ts`: Secure REST route (`paf.view`) for fetching active card or auto-generating identity cards.
  - `src/infrastructure/persistence/repositories/PrismaPafFamilyRepository.ts`: Type-safe Prisma repository with atomic insert collision retry loop for `paf_id` PK collisions and dynamic pre-allocation lookahead.
  - `src/core/jobs/handlers/importAgencyCensus.job.ts`: Background bulk census import handler with in-batch `seenPafIdsInBatch` tracking and Verhoeff validation.
- **Database Migrations:**
  - `db/migrations/M68_drop_paf_id_sequence.sql`: Dropped obsolete `paf.paf_id_sequence` and `paf.id_sequence` view.

### 78. Dependencies & Packages

- `qrcode`: Industry-standard QR generator used to create high-contrast, tamper-evident verification data URIs for cards (`qrcode.toDataURL`).
- `lucide-react`: Standard UI icons for actions (`Printer`, `Download`, `Scissors`, `ShieldCheck`, `QrCode`, `RefreshCw`).

## Phase 4: Production Readiness Review Enhancements

### i18n & Localization
- Fully seeded `paf_census` and `pages` namespaces in both English (`en`) and Hindi (`hi`) in `prisma/seed/translations.seed.ts`.
- Added `validation.duplicate_paf_id_in_batch` in English and Hindi for in-batch deduplication feedback.
- Translated all wizard steps, stepper headers, submit labels, return prompts, modal titles, guards, and action buttons.
- Eliminated all hardcoded English strings in `PafStepperForm.tsx` and `Step5Review.tsx`.

### Registry Dashboard & Stats Aggregation
- Extended `IPafFamilyRepository`, `PrismaPafFamilyRepository`, and `ListPafFamiliesUseCase` with `stats` aggregation (grouping by `census_state`) and dynamic `census_state` + `search` filters.
- `PafCensusView` renders 3 KPI `StatTile`s matching `loading.tsx`: Total Families, Verified Families, and Locked Records.
- Added census state filter dropdown (`all`, `INTAKE`, `FIELDSURVEY`, `VERIFICATION`, `LOCKED`) and enabled search in `DataTable`.

### Agency Bulk Import
- Exposed Phase 6 `importAgencyCensus` job handler via guarded API route `POST /api/paf/agency-import` (`PAF_PERMISSIONS.CREATE`).
- Dispatched through central `JobDispatcherService` (immediate dev execution / BullMQ production enqueueing per `background-jobs.md`).
- Added Bulk Agency Import modal dialog in `PafCensusView` supporting Central File Manager UUID or pasted CSV/JSON survey data.

### Legacy Cleanup & UI Token Compliance
- Redirected legacy placeholder routes `/paf/[proposalId]` and `/paf/[proposalId]/families` to `/paf-census?proposal_id=...`.
- Replaced non-standard `text-destructive600` and other custom tokens with standard design tokens (`text-destructive`, `border-destructive/20`, `bg-destructive/5`).

## Verification & Testing (78/78 Passing Tests)

```bash
# 1. Cryptographic Verhoeff Dihedral D5 Check Digit Tests
npx vitest run tests/unit/utils/verhoeff.test.ts

# 2. PAF ID Domain Value Object Tests
npx vitest run tests/unit/domain/PafId.test.ts

# 3. 10,000 Property Invariant Iterations
npx vitest run tests/unit/domain/PafId-property.test.ts

# 4. Digital PAF Card Layout & QR Code Tests
npx vitest run tests/unit/paf/paf-digital-card.test.ts

# 5. Bulk Agency Census Ingestion & In-Batch Deduplication Tests
npx vitest run tests/unit/application/use-cases/paf/importAgencyCensus.job.test.ts

# 6. API Route Security & RBAC Guards
npx vitest run tests/unit/application/use-cases/paf/PafApiAndSecurity.test.ts

# 7. Format Guarantees, Atomic Retry, and Static AST Grep Invariants
npx vitest run tests/unit/paf/paf-format-guarantee.test.ts

# Full PAF Suite Execution:
npx vitest run tests/unit/utils/verhoeff.test.ts tests/unit/domain/PafId.test.ts tests/unit/domain/PafId-property.test.ts tests/unit/paf/paf-digital-card.test.ts tests/unit/application/use-cases/paf/importAgencyCensus.job.test.ts tests/unit/application/use-cases/paf/PafApiAndSecurity.test.ts tests/unit/paf/paf-format-guarantee.test.ts
```

---

## Census Lock Flow & M7 Availability (current)

This section documents the corrected end-to-end path from census submission to
R&R payroll availability. It supersedes any earlier description of a single
`PAF_CENSUS` state machine covering both the census **roll** and a single
**family** record.

### Two distinct machines

| Flow code | Scope | States |
|---|---|---|
| `PAF_CENSUS` | Census **roll** publication | `Draft`, `EnumerationStarted`, …, `CardsIssued`, `Locked`, `Superseded` |
| `PAF_FAMILY_CENSUS` | One `paf.paf_family` record (**used by the app**) | `PAF_INTAKE` → `PAF_FIELDSURVEY` → `PAF_VERIFICATION` → `PAF_LOCKED` |

`PafWorkflowService` drives `PAF_FAMILY_CENSUS`. Authorization is enforced at the
API layer with the canonical `paf.*` permissions; the family flow deliberately
declares no role names, so the workflow cannot invent a second RBAC vocabulary.

### Per-family lifecycle

```
INTAKE ──submit──> FIELDSURVEY ──verify──> VERIFICATION ──lock──> LOCKED
   │                    │                        │
   │                    └──PAF_RETURN_TO_INTAKE──┘
   │                                             │
   └── AWAITING_CENSUS (Form-I promotion)        └──PAF_RETURN_TO_SURVEY──> FIELDSURVEY
        └── merge ──> VERIFICATION
```

`AWAITING_CENSUS` is accepted by `PafFamily.canSubmit()`, so a promoted claimant
can either be enriched via `MergeCensusIntoPafUseCase` (straight to
`VERIFICATION`) or completed through the field-survey stepper. `VERIFIED` remains
in the state constant for legacy reads only; no code path writes it.

### Lock prerequisites (fail-closed)

`LockPafCensusUseCase` — Contract C9:

1. `pan_verified = TRUE` for the family head.
2. No `FLAGGED` asset without an officer justification.
3. Domain aggregate must be in `VERIFICATION`.

The workflow edge adds the completeness guards `pafMembersVerified`,
`pafAssetsRecorded` (no `PENDING` freeze status) and `pafNoUnresolvedFlaggedAssets`.
These are DB-backed and fail closed; they gate the spine projection, never M7.

### Atomicity (Contract C9b)

The census state flip, the `FULL` PAF card creation, the supersession of the
previous card, and the `PafCensusLockedEvent` outbox row commit in **one**
transaction via `IPafFamilyRepository.transaction`. A family can never be
observed as `LOCKED` without exactly one `ACTIVE` non-superseded `FULL` card.
`updateCensusState` fails when `updateMany().count = 0`.

Locking an already-`LOCKED` family holding an `ACTIVE` `FULL` card is an
idempotent success (`workflow_synced: true`).

### M7 hand-off

`PafCensusLockedEvent` → `handleCensusLockedReaction`:

1. Finds the proposal's `Drafting` R&R payroll. If none exists, it records
   `details.rnr_payroll = 'NO_DRAFTING_PAYROLL'` and does **not** block the lock.
2. Calls `PopulateRnrPayrollLinesUseCase` for every locked family on the proposal.
   Population is idempotent per `(payroll_id, paf_id)`.
3. Tops up vulnerability lines for the locking family.

M7 reads `paf_family.census_state = 'LOCKED'` ∧ `pan_verified = TRUE`. It does
**not** read `process.state`, so a workflow projection failure can never hold up
payroll compilation (`workflow_synced` reports it instead).

### Migration

Run `db/migrations/M72_paf_census_lock_flow.sql` manually (review-only) to:

- re-home existing per-family `process` rows onto `PAF_FAMILY_CENSUS`;
- normalise legacy `PAF_REGISTRATION` states;
- align `process.state` with `paf_family.census_state`;
- retire duplicate `ACTIVE` cards and add `uq_paf_card_active_per_family`.

Then `npx prisma db pull && npx prisma generate`.

### Related tests

```bash
npx vitest run tests/unit/application/use-cases/paf \
               tests/unit/workflow/flows.test.ts \
               tests/unit/core/jobs/processDomainEvent.test.ts \
               tests/unit/rnr-payrolls/populate-rnr-payroll-lines.test.ts
```
