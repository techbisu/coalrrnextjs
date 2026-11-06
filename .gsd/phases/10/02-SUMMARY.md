# Phase 10 Plan 02 Summary: Citizen-Authenticated Employment Application API & Verification Gating

## 1. Executive Summary

Executed Wave 2 of Phase 10 (Plan 10.02), establishing the citizen-authenticated Employment Application intake pipeline. Once contributing landowners pool $\ge 2.0000$ acres and the database trigger unlocks the nomination pool (`status = 'THRESHOLD_MET'`, `apply_button_unlocked = true`), the nominated citizen candidate is empowered to complete and submit their official application directly through the Citizen Portal.

This wave strictly implements the **Mandatory Separate Citizen Account for Nominees**:
- An application can **ONLY** be submitted by the nominated candidate logged into their **own registered citizen account** (`citizen.pan_hash === pool.nominee_pan_hash`).
- Contributing landowners or PAF heads are strictly forbidden from submitting on behalf of the candidate.
- Supports both PAF member nominees (with auto-population from `paf_family_member`) and outsider nominees (with auto-population from `citizen.citizen_profile`).
- Enforces statutory Single Job per PAN (**BR-1**).

---

## 2. Key Changes & Implemented Artifacts

### 2.1 Shared Zod Schemas (`src/shared/schemas/employment-application.schema.ts`)
- Configured `.strict()` on all schemas to reject unexpected fields per `.agents/rules/validation.md`.
- Uses internationalized translation keys (`validation.required`, `validation.invalid_pan`, `validation.invalid_phone`, `validation.invalid_date`, etc.).
- Defined:
  - `FormVSchema`: Comprehensive nominee bio-data, father/husband name, DOB, category, education, technical skills, marks of identification, voter EPIC, canonical PAN (`[A-Z]{5}[0-9]{4}[A-Z]{1}`), contact address, phone, and ECL relative info.
  - `FormVISchema`: Relationship to landloser(s), statutory affirmations (never employed in CIL, XOR cash compensation waiver), and permanent ECL employee witnesses (Witness 1 & Witness 2).
  - `CitizenEmploymentApplySchema`: Combines `pool_id`, `form_v`, and `form_vi`.

### 2.2 Core Application Use Case (`src/application/use-cases/employment/ApplyEmploymentUseCase.ts`)
- Orchestrates candidate application submission adhering to Clean Architecture.
- Enforces statutory validation gates:
  1. **Pool Existence & Threshold Status**: Validates `status === 'THRESHOLD_MET'` and `apply_button_unlocked === true` (or `Number(pooled_acreage) >= 2.0000`). Fails with `POOL_THRESHOLD_NOT_MET` if unfulfilled.
  2. **Mandatory Candidate Self-Authentication Guard**: If submitted by a citizen, verifies `IdentityCryptoService.hashPAN(citizen_pan) === pool.nominee_pan_hash`. Fails with `UNAUTHORIZED_NOMINEE_IDENTITY` if a PAF head or anyone else attempts to submit.
  3. **Single Job per PAN Invariant (BR-1)**: Enforces that the nominee PAN has never been appointed to any job in CIL or any subsidiary.
  4. **Atomic Code Allocation**: Generates statutory reference `EMP/<projCd>/<seq>` via atomic allocation.
  5. **Atomic Persistence**: Upserts `employment.application` with state `'SUBMITTED'`, updates nominee pool state, and records timeline audit events.

### 2.3 Citizen Application Intake Route (`src/app/api/citizen/employment/apply/route.ts`)
- **`GET` Request (Auto-Population & Candidate Pre-Fill)**:
  - Authenticates via `getCurrentCitizen()`.
  - Verifies candidate identity: checks `citizen.pan_hash === pool.nominee_pan_hash`.
  - Distinguishes PAF member nominees from outsider nominees:
    - If PAF member: auto-populates father's name, DOB, gender, category, and address from `paf_family_member`.
    - If outsider nominee: auto-populates verified personal details from `citizen.citizen_profile`.
  - Returns locked, read-only verified candidate PAN and contributing plot schedule summary.
- **`POST` Request (Submit Application)**:
  - Authenticates via `getCurrentCitizen()`.
  - Parses payload with `CitizenEmploymentApplySchema.safeParse()`.
  - Verifies candidate PAN matches session citizen identity.
  - Resolves `ApplyEmploymentUseCase` from `Container.applyEmploymentUseCase`.
  - Returns `200 OK` with `{ success: true, application: result.value }`.

---

## 3. Verification & Compliance
- **Unit Tests**:
  - `tests/unit/citizen/employment-apply-route.test.ts`: **10 / 10 passed (100%)**
  - `tests/unit/application/use-cases/employment/ApplyEmploymentUseCase.test.ts`: **7 / 7 passed (100%)**
- **Type Check**: `npx tsc --noEmit` passed with **0 errors**.
- **Rules Compliance**:
  - `validation.md`: Strict Zod validation on client & server, one shared schema, translation keys.
  - `security.md`: Zero-trust identity check on server, no reliance on client claims, canonical auth guards.
  - `architecture.md`: DDD UseCase pattern, zero raw SQL outside repositories, DI resolution via `Container`.

