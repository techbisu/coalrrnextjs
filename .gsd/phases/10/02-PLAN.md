---
phase: 10
plan: "02"
wave: 2
depends_on: ["01"]
files_modified:
  - src/shared/schemas/employment-application.schema.ts
  - src/application/use-cases/employment/ApplyEmploymentUseCase.ts
  - src/app/api/citizen/employment/apply/route.ts
autonomous: true
user_setup: []

must_haves:
  truths:
    - "Citizen candidate can submit their official Employment Application (Form-V & Form-VI) only when nominee pool has reached THRESHOLD_MET and apply_button_unlocked === true."
    - "Mandatory Separate Citizen Account for Nominees: Every candidate (whether a PAF family member or an outside person) MUST register their own separate Citizen Portal account. The application can ONLY be submitted by the nominee logged in with their own citizen session (citizen.pan_hash === pool.nominee_pan_hash). Contributing landowners or PAF heads are strictly forbidden from submitting on behalf of the nominee."
    - "Application intake strictly enforces single job per PAN lifetime invariant (BR-1) and validates candidate PAN hash against pool nominee_pan_hash."
    - "Application creation atomically allocates statutory application code EMP/<projCd>/<seq> and sets initial submitted state to SUBMITTED."
  artifacts:
    - "src/shared/schemas/employment-application.schema.ts defining CitizenEmploymentApplySchema with comprehensive Form-V bio-data, Form-VI declarations, and ECL employee witnesses."
    - "src/application/use-cases/employment/ApplyEmploymentUseCase.ts validating threshold, identity, and lifetime single-job gates before persisting application."
    - "src/app/api/citizen/employment/apply/route.ts citizen-authenticated route validating via getCurrentCitizen() and safeParse."
---

# Plan 10.02: Citizen-Authenticated Employment Application API & Verification Gating

<objective>
Implement the citizen-authenticated Employment Application intake pipeline. Once contributing landowners pool $\ge 2.0000$ acres and the database trigger unlocks the nomination pool (`status = 'THRESHOLD_MET'`, `apply_button_unlocked = true`), the nominated citizen candidate must be empowered to complete and submit their official application directly through the Citizen Portal.

This plan establishes:
1. The shared Zod validation schemas (`FormVSchema`, `FormVISchema`, and `CitizenEmploymentApplySchema`) with strict typing and internationalized error translation keys.
2. The core Clean Architecture `ApplyEmploymentUseCase` orchestrating candidate identity verification, statutory threshold gating, single job per PAN (BR-1) anti-duplicate checks, and atomic code allocation (`EMP/<projCd>/<seq>`).
3. The citizen-authenticated endpoint `POST /api/citizen/employment/apply` enforcing zero-trust identity verification via `getCurrentCitizen()`.
</objective>

<context>
Load for context:
- docs/employment.md (Gate ①-⑧ statutory rules)
- docs/nominee-pool.md (pooling lifecycle and threshold transitions)
- .agent-memory/business-rules.md (BR-1 one job per PAN, BR-2 XOR burn, BR-19 FK identity)
- src/shared/schemas/employment-application.schema.ts
- src/application/use-cases/employment/ApplyEmploymentUseCase.ts
- src/infrastructure/persistence/repositories/PrismaEmploymentRepository.ts
- src/lib/citizen-auth.ts
- .agents/rules/validation.md
- .agents/rules/security.md
</context>

<tasks>

<task type="auto">
  <name>Author Shared Zod Validation Schemas for Candidate Intake</name>
  <files>
    src/shared/schemas/employment-application.schema.ts
  </files>
  <action>
    1. Update `src/shared/schemas/employment-application.schema.ts` following `.agents/rules/validation.md`:
       - Use `.strict()` on all schemas to reject unexpected fields.
       - Use translation keys for error messages (`validation.required`, `validation.invalid_pan`, `validation.invalid_phone`, `validation.invalid_date`, `validation.declaration_required`, etc.).
       - Enhance `FormVSchema`:
         - `nominee_name`: required string, trimmed.
         - `nominee_father_name`: required string, trimmed.
         - `nominee_gender`: enum `['M', 'F', 'T']`.
         - `nominee_dob`: regex `YYYY-MM-DD`.
         - `nominee_category`: enum or string (`General`, `SC`, `ST`, `OBC`).
         - `nominee_education`: required string (e.g. `Matriculation`, `10+2`, `Graduate`).
         - `technical_skills`: optional string.
         - `work_experience`: optional string.
         - `identification_mark_1`: required string.
         - `identification_mark_2`: optional string.
         - `voter_epic`: optional string with format validation.
         - `nominee_pan`: required canonical PAN format (`[A-Z]{5}[0-9]{4}[A-Z]{1}`).
         - `nominee_address`: required string.
         - `nominee_phone`: required 10-digit Indian mobile number (`PHONE_REGEX`).
         - `marital_status`: enum `['Single', 'Married', 'Divorced', 'Widowed']`.
         - `relative_ecl_employee`: optional object `{ name: string, designation: string, colliery: string, relationship: string }` or null.
       - Enhance `FormVISchema`:
         - `relationship_with_landloser`: required string (describing family relationship).
         - `never_employed_declaration`: boolean, must be true.
         - `xor_acknowledgment`: boolean, must be true (acknowledging no cash compensation in lieu of employment on contributed shares).
         - `witness_1`: optional/required object for ECL permanent employee `{ name: string, designation: string, um_no: string, place_of_posting: string }`.
         - `witness_2`: optional/required object for ECL permanent employee `{ name: string, designation: string, um_no: string, place_of_posting: string }`.
       - Create `CitizenEmploymentApplySchema`:
         - `pool_id`: string (UUID).
         - `form_v`: `FormVSchema`.
         - `form_vi`: `FormVISchema`.
       - Export types: `FormVInput`, `FormVIInput`, `CitizenEmploymentApplyInput`.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    `src/shared/schemas/employment-application.schema.ts` provides complete, strict Zod schemas with translation keys and clean TypeScript types.
  </done>
</task>

<task type="auto">
  <name>Author ApplyEmploymentUseCase with Statutory Gate Validations</name>
  <files>
    src/application/use-cases/employment/ApplyEmploymentUseCase.ts
  </files>
  <action>
    1. Refactor `src/application/use-cases/employment/ApplyEmploymentUseCase.ts`:
       - Define strong DTO interfaces:
         ```ts
         export interface ApplyEmploymentDTO {
           pool_id: string
           actor_id: string
           citizen_pan?: string
           is_citizen_submission?: boolean
           form_v_data: FormVInput
           form_vi_data: FormVIInput
         }
         ```
       - Implement execution logic:
         a. Lookup `employment.nominee_pool` by `pool_id` with `nominee_pool_contribution`.
         b. Validate pool existence: fail if not found with error code `POOL_NOT_FOUND`.
         c. Validate pool status and threshold:
            - Must satisfy `pool.status === 'THRESHOLD_MET'` and `pool.apply_button_unlocked === true` (or `Number(pool.pooled_acreage) >= 2.0000`). If not met, fail with `POOL_THRESHOLD_NOT_MET`.
         d. Verify Candidate Identity:
            - If `is_citizen_submission === true`, verify candidate's PAN hash matches `pool.nominee_pan_hash`. Fail with `UNAUTHORIZED_NOMINEE_IDENTITY` on mismatch.
         e. Single Job per PAN Gate (BR-1):
            - Query `employment.application` for any existing record with the same `nominee_pan_hash` having state in `['APPOINTED', 'JOB_SERIAL_LOCKED']` or already active in scrutiny/medical.
            - If already appointed, fail with `SINGLE_JOB_PER_PAN_VIOLATION` (BR-1).
         f. Upsert `employment.application`:
            - Check if application already exists for this `pool_id`.
            - If it exists, update its `form_v_data`, `form_vi_data`, `nominee_*` columns, and set `state = 'SUBMITTED'`.
            - If it does not exist:
              - Allocate application code `EMP/<projCd>/<seq>` using `employment.allocate_application_code` (or fallback generator).
              - Create `employment.application` with state `'SUBMITTED'`.
         g. Update `employment.nominee_pool`:
            - Mark pool status as `'APPLICATION_SUBMITTED'` or keep linked to application.
         h. Emit audit log / timeline event recording candidate submission.
         i. Return `Result.ok(application)`.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    `ApplyEmploymentUseCase.ts` validates statutory invariants, prevents duplicate jobs per PAN, and persists candidate application data.
  </done>
</task>

<task type="auto">
  <name>Author Citizen Employment Application Route (GET prefill & POST submit)</name>
  <files>
    src/app/api/citizen/employment/apply/route.ts
  </files>
  <action>
    1. Create `src/app/api/citizen/employment/apply/route.ts`:
       - Handle `GET` request (Auto-populate Candidate Profile for Form-V):
         - Authenticate citizen candidate via `getCurrentCitizen()`. Return 401 if unauthenticated.
         - Read query param `pool_id`.
         - Auto-population resolution:
           a. If PAF itself is Nominee: Pre-populate from PAF family member profile / PAF record (Candidate Name, Father/Husband Name, DOB, Gender, Category, Address, Phone, PAN).
           b. If Fresh Nominee Citizen: Pre-populate verified personal details from citizen account/registration (Verified PAN, Full Name, Phone, Email, Address, DOB if present).
           c. If an existing `employment.application` exists for this pool, merge with saved `form_v_data` / `form_vi_data`.
         - Return `{ success: true, prefill_data: {...}, is_paf: boolean }`.
       - Handle `POST` request.
       - Authenticate citizen candidate using `const citizen = await getCurrentCitizen()`. Return 401 if null or unauthenticated.
       - Parse request body using `CitizenEmploymentApplySchema.safeParse(body)`. Return 400 with zod validation errors if parse fails.
       - Verify citizen credentials:
         - Calculate candidate PAN hash using `IdentityCryptoService.hashPAN(citizen.pan_number || citizen.id)`.
         - Ensure citizen PAN hash matches `body.form_v.nominee_pan`.
       - Instantiate or resolve `ApplyEmploymentUseCase` from DI container (`Container.applyEmploymentUseCase` or instantiate with repository).
       - Execute use case with payload:
         ```ts
         const result = await applyEmploymentUseCase.execute({
           pool_id: data.pool_id,
           actor_id: citizen.id || citizen.pan_number || 'CITIZEN_CANDIDATE',
           citizen_pan: citizen.pan_number,
           is_citizen_submission: true,
           form_v_data: data.form_v,
           form_vi_data: data.form_vi,
         })
         ```
       - Return HTTP 200 with `{ success: true, application: result.value }` on success, or HTTP 400/422 with `{ error: result.error }` on failure.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    Route `POST /api/citizen/employment/apply` provides a secure, validated intake endpoint for citizen candidates.
  </done>
</task>

</tasks>

<verification>
After all tasks complete:
- [ ] Zod schema `CitizenEmploymentApplySchema` enforces strict field rules with translation keys.
- [ ] `ApplyEmploymentUseCase` guards threshold requirement ($\ge 2.0000$ acres) and single job per PAN (BR-1).
- [ ] Route `POST /api/citizen/employment/apply` rejects unauthenticated requests and validates body payloads with `safeParse`.
- [ ] `npx tsc --noEmit` reports zero compilation errors.
</verification>

<success_criteria>
- [ ] Citizen application intake backend fully operational.
- [ ] Zero regressions across existing employment application flows.
- [ ] Strict compliance with validation, security, and DDD repository rules.
</success_criteria>
