# Plan: Phase 4 — Admin Review & Approval Queue

**Milestone:** ECL Internal User Self-Registration & Administrative Approval Queue  
**Phase:** 4 (Admin Review & Approval Queue)  
**Status:** In Progress  

---

## Objective

Deliver administrative verification and approval workflows for unverified self-registered ECL personnel:
1. Extend `AdminUser` domain entity, `PrismaAdminUserRepository`, and `GetAdminUsersUseCase` to carry `employee_id` and `username`.
2. Implement server actions `approveUserRegistrationAction` and `rejectUserRegistrationAction` with authorization guards, transactional role attachment, audit logging, and cache invalidation.
3. Build `ApproveUserDialog.tsx` presenting candidate employee identity, inferred scope badge, posting location, default canonical role mapping, and approval/rejection triggers.
4. Integrate "Review & Approve" button and credentials display into `UserManagementView.tsx`.
5. Implement unit tests in `tests/unit/admin/UserApprovalQueue.test.ts` and verify with Vitest and TypeScript.

---

## Tasks

### Task 1: Domain & Repository Extension for Employee ID & Username
Extend `AdminUser` entity, `PrismaAdminUserRepository`, and `GetAdminUsersUseCase` to pass `employee_id` and `username`.

**Verify:**
`npx tsc --noEmit` compiles cleanly.

---

### Task 2: Server Actions for User Registration Approval & Rejection
Implement `approveUserRegistrationAction` and `rejectUserRegistrationAction` in `src/modules/admin/users/presentation/actions.ts`.

**Verify:**
`npx tsc --noEmit` compiles cleanly.

---

### Task 3: Interactive Review & Approve Dialog
Create `src/app/(dashboard)/admin/users/ApproveUserDialog.tsx` displaying candidate bio, scope badge, designation, posting area/mine, canonical role selection, and approve/reject actions.

**Verify:**
`npx tsc --noEmit` passes.

---

### Task 4: UserManagementView Integration
Update `src/app/(dashboard)/admin/users/UserManagementView.tsx` to render Employee ID and Username columns/badges and wire `ApproveUserDialog` into row actions and unverified view.

**Verify:**
`npx tsc --noEmit` passes.

---

### Task 5: Unit Testing & Verification
Write comprehensive unit tests in `tests/unit/admin/UserApprovalQueue.test.ts` covering approval, role assignment, rejection, and mapping. Run full test suite and TypeScript compiler.

**Verify:**
`npx vitest run tests/unit/admin/` passes 100%.  
`npx tsc --noEmit` passes 0 errors.
