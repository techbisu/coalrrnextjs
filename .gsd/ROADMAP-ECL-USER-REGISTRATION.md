# ROADMAP: Public ECL Employee Registration & Verification

> **Project Milestone**: ECL Internal User Self-Registration & Administrative Approval Queue  
> **Status**: `PROPOSED - PENDING USER CONFIRMATION`

---

## Phase Overview & Wave Assignments

| Phase | Title | Deliverables | Verification Gates |
| :--- | :--- | :--- | :--- |
| **Phase 1** | Schema Migration & Constants | • SQL migration `M96_add_employee_id_and_username_to_user.sql`<br>• Update `prisma/schema.prisma`<br>• Run `generate-schema-memory.ts`<br>• Export `DESIGNATION_SCOPE_MAP` in config | • `tests/unit/memory/schema-memory-fresh.test.ts`<br>• `npx tsc --noEmit` |
| **Phase 2** | Backend Services & Dual OTP APIs | • Shared Zod schema: `ecl-registration.schema.ts`<br>• `POST /api/auth/register/send-otp`<br>• `POST /api/auth/register/verify-otp`<br>• `POST /api/auth/register/ecl` Use Case & Route<br>• Login gate update in `POST /api/auth/login` | • `tests/unit/auth/EclRegistrationBackend.test.ts`<br>• 100% rejection of inactive/unverified users on login |
| **Phase 3** | Public Registration UI (`/register/ecl`) | • Step 1: Employee Identity & Designation with live Scope Inference badge<br>• Cascading Area & Mine selectors (`AreaSelect`, `MineSelect`)<br>• Step 2: Email & Mobile OTP verification cards with cooldowns & Dev OTP indicators<br>• Step 3: Username, Password, and `<Captcha />` integration<br>• Step 4: Submission confirmation & Ticket receipt screen<br>• Link from `AuthView.tsx` under ECL Official Portal tab | • Component rendering & responsive tests<br>• Browser verification<br>• ✅ Completed (`5ccb8d19`) |
| **Phase 4** | Admin Review & Approval Queue | • Update `UserManagementView.tsx` "Unverified" tab with Pending Registration details<br>• Create `ApproveUserDialog.tsx` with role assignment checkboxes<br>• Server action `approveUserRegistrationAction` & `rejectUserRegistrationAction`<br>• Invalidation of queries & toast feedback | • `tests/unit/admin/UserApprovalQueue.test.ts` |
| **Phase 5** | End-to-End Verification & Manual Test Suite | • Automated E2E test suite covering full lifecycle: Registration -> Unverified Login Block -> Admin Review -> Role Assignment -> Successful Login<br>• Detailed step-by-step Manual Testing Guide | • `npx vitest run tests/unit/auth/`<br>• Zero TypeScript compilation errors |
