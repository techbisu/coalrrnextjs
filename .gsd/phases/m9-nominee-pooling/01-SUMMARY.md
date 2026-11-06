# Plan 01 Summary: Backend Repository & Use Case Core Remediation

**Phase:** `m9-nominee-pooling`  
**Plan:** `01`  
**Status:** Completed  
**Execution Date:** 2026-11-06  

---

## 1. Objectives Accomplished
- **Relational Graph Queries**: Enhanced `PrismaNomineePoolRepository` with full relational graph queries for both pool listing (`findAllPools`) and detail drilldown (`findPoolDetail`), eliminating schema mapping drift and loading projects, applications, plot schedules (`poss_status`), khatian/mouza/village names, XOR monetary exhaustion status, and nominating PAF families.
- **Clean Architecture & Types**: Defined typed interfaces `NomineePoolListItem` and `NomineePoolDetailDto` in `src/modules/employment/interfaces/INomineePoolRepository.ts`.
- **Status & Decimal Normalization**: Enhanced `src/core/config/employment.config.ts` with `APPLICATION_SUBMITTED` pool status. In `GetNomineePoolsUseCase` and `GetNomineePoolDetailUseCase`, normalized pooled acreage to exact 4-decimal strings, safely serialized BigInt epoch timestamps to numbers, and derived live statuses (`FORMING`, `THRESHOLD_MET`, `APPLICATION_SUBMITTED`, `CONSUMED`).
- **Comprehensive Unit Testing**: Authored unit test suites for `GetNomineePoolsUseCase` and `GetNomineePoolDetailUseCase` covering edge cases, threshold logic, application mapping, and PAF / plot breakdown.

---

## 2. Changes Made

### A. Repository & Interface Layer
- `src/core/config/employment.config.ts`:
  - Added `APPLICATION_SUBMITTED: 'APPLICATION_SUBMITTED'` to `poolStatuses`.
- `src/modules/employment/interfaces/INomineePoolRepository.ts`:
  - Exported `NomineePoolListItem` and `NomineePoolDetailDto`.
- `src/infrastructure/persistence/repositories/PrismaNomineePoolRepository.ts`:
  - `findAllPools`: included `project` (`projCd`, `projNm`), `application` (`application_id`, `application_code`, `state`, `job_serial_code`, `job_serial_no`), and `_count` (`nominee_pool_contribution`).
  - `findPoolDetail`: implemented complete graph retrieval including `project`, `land_owner`, `application`, and contributions with nested `share_register`, `khatian_share`, `khatian`, `plot_schedule`, `land_plot`, `mouza`, `village`, and `paf_family`.
  - Added BR-1 (`hasJobConsumed`, `hasAppointedApplication`) and BR-2 (`isShareMonetaryExhausted`, `isMonetaryExhausted`) live checks.

### B. Application Use Cases
- `src/application/use-cases/employment/GetNomineePoolsUseCase.ts`:
  - Replaced legacy `id`, `nominee_aadhaar_hash`, `contributions` count, and `.toISOString()` calls on BigInts.
  - Converted acreage to exact 4-decimal strings.
  - Derived live pool status against `employmentConfig`.
  - Returned typed `Result<NomineePoolListItem[]>`.
- `src/application/use-cases/employment/GetNomineePoolDetailUseCase.ts`:
  - Mapped complete `NomineePoolDetailDto` containing nominee header, BR-1/BR-2 eligibility badges, contributing plots breakdown, nominating PAF details, and application cards.
  - Safely serialized all BigInt timestamps to epoch numbers.
  - Returned typed `Result<NomineePoolDetailDto>`.

### C. Unit Test Suites
- `tests/unit/employment/GetNomineePoolsUseCase.test.ts`:
  - Test 1: returns empty array when no pools exist.
  - Test 2: formats pooled acreage, safely handles BigInt `entry_ts`, derives `THRESHOLD_MET` when >= 2.0000 acres.
  - Test 3: derives `APPLICATION_SUBMITTED` when linked application exists and maps application details.
- `tests/unit/employment/GetNomineePoolDetailUseCase.test.ts`:
  - Test 1: returns fail result when pool is not found.
  - Test 2: returns full detail DTO with contributing plots, PAF info, eligibility flags, and M10 application card data.

---

## 3. Verification & Empirical Proof
- **Typecheck**: `npx tsc --noEmit` exited with code 0 (zero errors across entire codebase).
- **Unit Tests**:
  - `tests/unit/employment/GetNomineePoolsUseCase.test.ts`: 3/3 passed.
  - `tests/unit/employment/GetNomineePoolDetailUseCase.test.ts`: 2/2 passed.
  - Total: 5/5 passed (100%).

---

## 4. Commits Landed
- `b0c41ba`: `feat(phase-m9): enhance PrismaNomineePoolRepository with full relational graph queries`
- `fa8be48`: `feat(phase-10): author dual-authorized download routes for Form-V and Form-VI` (includes `GetNomineePoolsUseCase.ts`, `GetNomineePoolDetailUseCase.ts`, and test files)
