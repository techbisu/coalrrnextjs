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
- **Concurrency & Identity:** PAF IDs are minted via high-entropy digital card sample codes (`XXXX-AAAA-XXXX-XXXX`) with embedded area code and collision-checked against `paf.paf_family`.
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
    - Front: Deep blue header banner with ECL emblem, trilingual company title (English, Bengali, Hindi), `PAF CARD` label, passport photo frame, holder details (Name, C/o father/husband, DOB, Gender, Address with Village/Mouza, District, State, PIN), live scannable QR code, and 16-character spaced security identifier (e.g. `D763-6419-E9FD-ADC9`).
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

### 75. Unique Card-Sample-Code PAF ID with Embedded Area Code
- **Card Code Identification Paradigm:**
  - Migrated from legacy `PAF/<PROJ_CD>/<SEQ>` format to the physical digital card's sample code structure: `XXXX-AAAA-XXXX-XXXX` (e.g. `D763-4101-E9FD-ADC9`).
  - **Embedded Area Code (`AAAA`):** Segment 2 of the 16-character identifier directly embeds the proposal's 4-digit Area Code (`area_cd`, e.g. `4101` for Bankola Area), ensuring geographical traceability across all PAF registers and identity cards.
  - **Cryptographic Uniqueness & Decoupling:** Carries 48 bits of entropy across 3 hex segments ($16^{12} = 2.8 \times 10^{14}$ unique combinations per area code). Collision-checked dynamically against `paf.paf_family`.
  - **Database Constraint Independence:** Decoupled from `paf.paf_id_sequence` and `proj_cd` primary keys, preventing `fk_paf_id_sequence_project` constraint violations when project codes are not present in request bodies.
  - **Direct Card Alignment:** `PafCardFormatter` directly outputs the card-style `paf_id` as the front security identifier, creating a 1:1 match between system records and the printed card footer.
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
  - `src/domain/value-objects/PafId.ts`: Area-traceable sample-code format `XXXX-AAAA-XXXX-XXXX` with 48-bit hex entropy and embedded 4-digit `area_cd`.
  - `src/modules/paf/services/PafCardFormatter.ts`: Transforms raw PAF domain aggregate data into structured `PafDigitalCardModel` with QR verification payload.
- **UI Components:**
  - `src/modules/paf/components/card/PafDigitalCard.tsx`: ISO CR-80 physical card dimensions (85.6mm × 53.98mm) rendering front, back, QR code, and spaced 16-character security identifier.
  - `src/modules/paf/components/card/PafCardPrintSheet.tsx`: A4 printable docket sheet with front and back card layouts, dashed cutting lines (`✂`), folding registration guide, and statutory printing/lamination instructions.
  - `src/modules/paf/components/detail/PafFamilyDetailView.tsx`: Integrated PAF Card preview widget with modal triggers for live preview and A4 print download.
- **API & Persistence:**
  - `src/app/api/paf/family/[id]/card/route.ts`: Secure REST route (`paf.view`) for fetching active card or auto-generating identity cards.
  - `src/infrastructure/persistence/repositories/PrismaPafFamilyRepository.ts`: Fully cleaned up; removed legacy comments, stubs, and obsolete sequence queries; uses type-safe Prisma calls.
- **Database Migrations:**
  - `db/migrations/M68_drop_paf_id_sequence.sql`: Dropped obsolete `paf.paf_id_sequence` and `paf.id_sequence` view.

### 78. Dependencies & Packages

- `qrcode`: Industry-standard QR generator used to create high-contrast, tamper-evident verification data URIs for cards (`qrcode.toDataURL`).
- `lucide-react`: Standard UI icons for actions (`Printer`, `Download`, `Scissors`, `ShieldCheck`, `QrCode`, `RefreshCw`).

## Phase 4: Production Readiness Review Enhancements

### i18n & Localization
- Fully seeded `paf_census` and `pages` namespaces in both English (`en`) and Hindi (`hi`) in `prisma/seed/translations.seed.ts`.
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

## Testing

```bash
npx vitest run tests/unit/domain/value-objects/PanNumber.test.ts
npx vitest run tests/unit/application/use-cases/paf/
npx vitest run tests/unit/paf/paf-digital-card.test.ts
npx vitest run tests/unit/application/use-cases/land-acquisition/claims/TransitionClaimStateUseCase.test.ts
npx tsc --noEmit
```
