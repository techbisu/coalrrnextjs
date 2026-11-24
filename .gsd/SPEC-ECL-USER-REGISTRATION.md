# SPEC: Public ECL Employee Registration & Verification System

> **Status**: `PROPOSED - PENDING USER CONFIRMATION`  
> **Module**: IAM / Identity & Access Management (`src/modules/admin/users/`, `src/app/register/ecl/`)  
> **Key Architectural Invariants**: ADR DEC-3 (Realm Separation), ADR DEC-56 (HQ Scope Boundary: L&RE Department Only), ADR DEC-6 (Universal Naming Identity)

---

## 1. Vision & Core Objectives
To enable operational Eastern Coalfields Limited (ECL) officers to self-register their official enterprise accounts via a public registration portal (`/register/ecl`), while enforcing:
1. **Multi-Factor Contact Verification**: Real-time 6-digit OTP verification for both official email and mobile number.
2. **Designation-Driven Scope Inference**: Automatic mapping of designation to `UNIT` (Area + Colliery required), `AREA` (Area required), or `HQ` (Corporate L&RE per DEC-56).
3. **Anti-Bot Defense**: SVG/Math Cryptographic CAPTCHA challenge via existing Clean Architecture `src/modules/captcha`.
4. **Strict Administrative Approval Gate**: Accounts are registered in an unverified/inactive state (`is_active = false`, `verified_at = null`). Authentication is strictly blocked until an authorized Administrator reviews employee credentials, assigns canonical roles, and approves the account in `UserManagementView.tsx`.

---

## 2. Requirements & Boundary Rules

### User Input Fields:
1. `name`: Full Name (2–100 characters).
2. `employee_id`: ECL / Coal India EIS / Staff Number (unique alphanumeric).
3. `designation`: Dropdown populated strictly from operational Unit, Area, and HQ L&RE designations.
4. `email`: Official email address + mandatory OTP verification.
5. `mobile`: 10-digit mobile number + mandatory OTP verification.
6. `username`: Unique username (3–32 alphanumeric chars).
7. `password` & `confirm_password`: Secure password matching enterprise standards (min 8 chars, mixed case, number, special character).
8. `area_cd`: Selected posting Area from `master.area` (mandatory for `UNIT` and `AREA` scopes; null for `HQ`).
9. `mine_cd`: Selected Colliery / Mine from `master.mine` (mandatory for `UNIT` scope; null for `AREA` and `HQ`).
10. `captcha_id` & `captcha_solution`: Cryptographic anti-bot challenge solution.

### Strict Non-Negotiable Invariants:
- **ADR DEC-56 Invariant**: Apex corporate authorities (CMD, Corporate Board, Functional Directors) are strictly **OFFLINE**. They must never appear in registration dropdowns or interactive software user accounts.
- **DEC-3 Realm Separation**: Citizen portal accounts reside in `citizen.account` and are authenticated via PAN + mobile. ECL internal users reside in `public.user` and are authenticated via email/username + password + optional internal OTP.
- **Unverified Status Gate**: No self-registered user can log in without prior administrator verification (`verified_at !== null` and `is_active === true`).

---

## 3. Scope Inference Specification

```
Designation Selected
       │
       ├─► [Unit Surveyor, Surveyor, Colliery Manager, Project Agent, Land Clerk, Rev. Inspector, Unit DEO, Unit Officer]
       │       │
       │       └─► ScopeLevel = 'UNIT' ──► Requires 'area_cd' AND 'mine_cd'
       │
       ├─► [Area Land Officer, Area Land Cell Member, Area General Manager, Area Finance Manager, Area Revenue Officer]
       │       │
       │       └─► ScopeLevel = 'AREA' ──► Requires 'area_cd'; 'mine_cd' = NULL
       │
       └─► [Land Officer LRE, General Manager (L&RE), GM LRE]
               │
               └─► ScopeLevel = 'HQ'   ──► Corporate Level; 'area_cd' = NULL; 'mine_cd' = NULL
```

---

## 4. Database Schema Migration (`M96`)

Author `db/migrations/M96_add_employee_id_and_username_to_user.sql`:
```sql
ALTER TABLE public.user 
  ADD COLUMN IF NOT EXISTS employee_id VARCHAR(32) UNIQUE,
  ADD COLUMN IF NOT EXISTS username VARCHAR(64) UNIQUE;

CREATE INDEX IF NOT EXISTS idx_user_employee_id ON public.user(employee_id);
CREATE INDEX IF NOT EXISTS idx_user_username ON public.user(username);
```

---

## 5. Endpoints & API Contract

1. `POST /api/auth/register/send-otp`:
   - Request: `{ contact: string, type: 'email' | 'mobile', captchaToken?: string }`
   - Response: `{ success: true, sessionId: string, devOtp?: string, message: string }`
2. `POST /api/auth/register/verify-otp`:
   - Request: `{ sessionId: string, otp: string }`
   - Response: `{ success: true, verified: true, token: string }`
3. `POST /api/auth/register/ecl`:
   - Request: `EclRegistrationInput` (validated via Zod)
   - Performs:
     1. Validate CAPTCHA (`ValidateCaptchaUseCase`).
     2. Verify email & mobile OTP tokens.
     3. Check unique constraints (`email`, `mobile`, `employee_id`, `username`).
     4. Hash password with bcrypt (cost: 12).
     5. Atomic transaction: create `public.user` (`is_active: false`, `verified_at: null`) and `public.user_org_scope`.
   - Response: `{ success: true, message: 'Registration submitted. Account is pending administrator verification.' }`
4. `POST /api/auth/login`:
   - Enforce authentication gate:
     ```ts
     if (user.verifiedAt === null || !user.isActive) {
       return badRequest('Your account registration is pending administrative review. You cannot log in until verified and assigned roles by an administrator.');
     }
     ```
5. `POST /api/admin/users/[id]/approve`:
   - Sets `is_active: true`, `verified_at: new Date()`, and assigns selected canonical roles (`model_has_role`).
6. `POST /api/admin/users/[id]/reject`:
   - Sets `is_active: false`, records rejection reason, and audits rejection.
