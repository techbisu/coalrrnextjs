# User Management, RBAC & Organizational Scope Module

Manages user identity, authentication, session tokens, multi-tenant organization isolation, Enterprise RBAC permissions, and dynamic organizational scope filtering (`user_org_scope`).

---

## Architecture

- **Authorization Service:** `AuthorizationService` (`src/core/authorization/services/AuthorizationService.ts`) — single source of truth for permission checks.
- **User Scope Service:** `UserScopeService` (`src/core/authorization/services/UserScopeService.ts`) — resolves organizational scope (`HQ`, `AREA`, `UNIT`) and generates Prisma `where` filtering criteria.
- **Repository:** `PrismaUserRepository` (`src/infrastructure/persistence/repositories/PrismaUserRepository.ts`) — handles persistence for `user` and `user_org_scope`.
- **DI Container Wiring:** Registered via `Container.authorizationService`, `Container.userScopeService`, and `Container.userRepository`.
- **API Endpoints:** `src/app/api/users/`, `src/app/api/auth/`

---

## Database Schema & Models

| Model | Schema | Primary Key | Purpose |
| :--- | :--- | :--- | :--- |
| **`public.user`** | `public` | `id` (Autoincrement) | Central user identity (email, mobile, name, designation, password hash, tenant ID, active status). |
| **`user_org_scope`** | `public` | `id` (CUID) | Organizational scope mapping (`scope_level`: `HQ`/`AREA`/`UNIT`, `area_cd`, `mine_cd`, `effective_from`, `effective_to`). |
| **`master.Tenant`** | `master` | `tenant_id` | Corporate multi-tenant master entity (e.g., ECL, CIL). |
| **`public.auth_session`**| `public` | `id` | Active user session token storage with expiration. |
| **`public.otp_session`** | `public` | `id` | Two-factor authentication & OTP verification sessions. |

---

## Organizational Scope Enforcement (`user_org_scope`)

User visibility and operational permissions are dynamically scoped via `UserScopeService.scopeToWhere(scope, 'area_cd', 'mine_cd')`:

```
   ┌─────────────────────────────────────────────────────────────┐
   │                         user_org_scope                      │
   └──────────────────────────────┬──────────────────────────────┘
                                  │
         ┌────────────────────────┼────────────────────────┐
         ▼                        ▼                        ▼
   Scope Level: HQ        Scope Level: AREA        Scope Level: UNIT
   ──────────────────     ───────────────────      ──────────────────
   Company-Wide           Area-Wide                Mine-Specific
   All Areas & Mines      Filtered by area_cd      Filtered by mine_cd
```

1. **`HQ` Level**: Users (e.g. GM LRE, GM Planning) have full company-wide visibility across all areas and mine units.
2. **`AREA` Level**: Users (e.g. Area General Manager, Area Land Officer) can view and act on proposals across all colliery units under their assigned `area_cd`.
3. **`UNIT` Level**: Users (e.g. Unit Surveyor, Colliery Manager) are restricted to proposals belonging to their assigned `mine_cd` or proposals specifically forwarded to their mine as a target recipient (`pr_scheme_ref_no` / `adjacent_mine_ids`).

---

## Canonical 20 Enterprise Roles (`prisma/seed/role.seed.ts`)

The system defines 20 canonical statutory roles configured in `prisma/seed/role.seed.ts` across 4 organizational tiers and external claimants:

| Tier | Role Name (`role.name`) | Display Label | Primary Responsibilities & Key Permissions |
| :--- | :--- | :--- | :--- |
| **Unit** | `'Land Clerk'` | Land Clerk / Revenue Inspector | Prepares land records, tenancy certificates, and Form-VII schedules (`form_vii.sign.purchasing_land_clerk`, `proposal.create`, `proposal.edit`) |
| **Unit** | `'Surveyor'` | Unit Surveyor | Physical land demarcation, boundary checks, survey certifications (`form_xvi.sign.surveyor`, `form_vii.sign.purchasing_survey_officer`) |
| **Unit** | `'Colliery Manager'` | Colliery / Project Manager | Certifies 5-point compliance on Form-XVI, Form-VII reconciliation, possession sign-off (`form_xvi.sign.manager`, `possession.sign_manager`) |
| **Unit** | `'Project Agent'` | Project / Colliery Agent | Unit-level executive authority; endorses Form-XVI and Form-VII for transmission to Area (`form_xvi.sign.agent`, `proposal.approve`) |
| **Unit** | `'Unit Officer'` | Unit Officer (Surveyor / Nodal) | Legacy composite unit role with surveying, clerk, and submission capabilities |
| **Unit** | `'Deo'` | Data Entry Operator (DEO) | Data entry and view-only operational access across modules (`baseViewPerms`) |
| **Area** | `'Area Land Officer'` | Area Land Dealing Officer (ALDO) | 13-year search vetting, Form-VII review, and Form-XXII title clearance (`form_xxii.sign.area_land_officer`, `form_vii.sign.purchasing_area_land_officer`) |
| **Area** | `'Area Land Cell Member'` | Area Land Cell Committee Member | Multi-disciplinary committee clearance on Form-XXII (`form_xxii.sign.area_land_cell_member`) |
| **Area** | `'Area General Manager'` | Area General Manager (AGM) | Head of Area Office; approves Form-VII cross-colliery reconciliation and Form-XXII area vetting (`form_xxii.sign.area_gm`, `form_vii.sign.purchasing_area_gm`) |
| **Area** | `'Area Finance Manager'` | Area Finance Manager (AFM) | Reviews/approves disbursement orders, reconciles RTGS scrolls, manages annuity and ledger (`disbursement.approve_finance`, `disbursement.reconcile`) |
| **Area** | `'Area Officer'` | Area Officer (ALDO / Reviewer) | Legacy composite area role with area land vetting and recommendation permissions |
| **HQ** | `'Land Officer LRE'` | Land Officer (L&RE HQ) | HQ Land & Revenue executive; reviews acquisition proposals, compensation files, and gazette drafts (`hqApproverPerms`) |
| **HQ** | `'GM LRE'` | General Manager (Land & Revenue HQ) | HQ head of Land & Revenue; sanctions land proposals, Form-XXII vetting, and compensation awards |
| **HQ** | `'GM Planning'` | General Manager (Planning HQ) | HQ head of Project Planning; evaluates Conceptual Reports, PR Schemes, baseline limits, and GIS bounds |
| **HQ** | `'GM Finance'` | General Manager (Finance HQ) | HQ head of Finance; sanctions financial concurrence (Form-XXIII), acquisition budgets, and disbursement funds |
| **HQ** | `'GM Safety'` | General Manager (Safety HQ) | HQ head of Safety & Mine Conservation; provides mine boundary safety clearance and DGMS compliance |
| **Board / Apex** | `'Director'` | Director / CMD | Apex corporate authority; approves Board Deviations, Section 11 final sanctions, and high-value awards. Holds operational authority across all business modules, but **does NOT hold the `'*'` wildcard** |
| **Board / Apex** | `'Super Administrator'` | System Super Administrator | Full administrative control over all modules, workflows, configurations, and user assignments. **Sole role holding the `'*'` wildcard** |
| **External** | `'Citizen'` | Citizen / Landowner Nominee | Public claimant portal access for Form-A pooling, Form-V employment tracking, and personal pool inspection (`citizen.formA.submit`, `pool.view.own`) |

> [!IMPORTANT]
> **Privilege Invariant A2 (Wildcard Separation)**:
> In accordance with RBAC invariant A2, **`Super Administrator` is the SOLE role holding the `'*'` wildcard permission**.
> `Director` holds broad operational authority across all domain modules, but does NOT hold `'*'` and is explicitly excluded from `'role.manage'`, strictly enforcing separation of duties between corporate business governance and system RBAC administration.

---

## Standard Test User Accounts (`prisma/seed/user.seed.ts`)

| Email | Role Code | Scope Level | Scope Assignment |
| :--- | :--- | :--- | :--- |
| `clerk@coalrr.gov.in` | `land_clerk` | `UNIT` | `mine_cd: 'MINE001'`, `area_cd: 'AREA01'` |
| `unit@coalrr.gov.in` | `surveyor` | `UNIT` | `mine_cd: 'MINE001'`, `area_cd: 'AREA01'` |
| `manager@coalrr.gov.in`| `colliery_manager` | `UNIT` | `mine_cd: 'MINE001'`, `area_cd: 'AREA01'` |
| `agent@coalrr.gov.in` | `project_agent` | `UNIT` | `mine_cd: 'MINE001'`, `area_cd: 'AREA01'` |
| `area@coalrr.gov.in` | `area_land_officer` | `AREA` | `area_cd: 'AREA01'` |
| `areagm@coalrr.gov.in`| `area_gm` | `AREA` | `area_cd: 'AREA01'` |
| `gm.lre@coalrr.gov.in`| `gm_lre` | `HQ` | Company-wide |
| `gm.planning@coalrr.gov.in`| `gm_planning` | `HQ` | Company-wide |
| `gm.finance@coalrr.gov.in`| `gm_finance` | `HQ` | Company-wide |
| `gm.safety@coalrr.gov.in`| `gm_safety` | `HQ` | Company-wide |
| `admin@coalrr.gov.in` | `super_admin` | `HQ` | Company-wide |
| *(CMD / Board / Directors)* | *(Offline Apex)* | *N/A* | *Offline statutory authority — zero interactive login accounts (sanctions recorded via Milestones)* |

---

## API Endpoints

| Method | Route | Permission | Description |
| :--- | :--- | :--- | :--- |
| GET | `/api/users` | `user.view` | List users under active scope |
| POST | `/api/users` | `user.create` | Create new user account & scope |
| GET | `/api/users/[id]` | `user.view` | Get user details and scope breakdown |
| PATCH | `/api/users/[id]` | `user.edit` | Update user profile & designation |
| POST | `/api/users/[id]/scope` | `user.scope_edit` | Assign or update `user_org_scope` |
| POST | `/api/auth/login` | Public | Authenticate user & issue session token |
| POST | `/api/auth/logout` | Authenticated | Revoke session token |

---

## Security & Audit Logging

- **Server-Side Authorization**: Every API route and Server Action enforces authorization via `authorizeApi(permissionKey)`. Client-side UI checks are strictly UX indicators.
- **Password Hashes**: Password hashes are re-computed and refreshed in the database on every successful login to ensure salts and algorithms remain up-to-date.
- **Session Tokens**: Stored exclusively in `httpOnly + secure + sameSite` cookies.
- **Audit Logging**: User scope assignments, role updates, authentication events, and sensitive data access write structured entries to `public.audit_log` with actor `user_id`, timestamps, and before/after values.

