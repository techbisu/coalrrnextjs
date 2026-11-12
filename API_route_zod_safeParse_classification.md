API Route Zod safeParse Classification
=======================================

Total routes: 228
Routes with safeParse already: 74 (32.5%)
Routes without safeParse: 154 (67.5%)

Breakdown by HTTP method:
- GET: 131 routes (read-only / health / logout — exempt from safeParse requirement)
- POST: 80 routes (mutation/data-bearing — require assessment)
- PATCH: 9 routes (all already have safeParse)
- DELETE: 5 routes (all already have safeParse)

Exempt from safeParse (GET/health/logout/read-only, no JSON body):
- 92 GET routes without safeParse are read-only list/lookup endpoints
- Health check, logout, and similar endpoints with no user-supplied structured payload

Require safeParse (POST mutation routes without it, 49 routes):
These 49 POST routes need ZodSchema.safeParse() + Ok/Fail response pattern:

1. Auth mutation routes (7): auth/forget-password, auth/login, auth/register,
   auth/resend-otp, auth/reset-password, auth/verify-otp
   (citizen/auth/login, citizen/auth/logout are similar auth endpoints)

2. Claim mutation routes (6): claims/[id]/approve-claim,
   claims/[id]/certify-plot, claims/[id]/possession-notice,
   claims/publish-form-iii

3. Disbursement mutation routes (6): disbursement/annuity-sweep,
   disbursement/annuity-transfer, disbursement/batches-release,
   disbursement/batches-settle, disbursement/orders-approve,
   disbursement/orders-convergence

4. Employment mutation routes (2): employment/[id]/appoint,
   employment/apply

5. Files mutation route (1): files/link

6. Proposal mutation routes (6): proposals/[id]/board-approve,
   proposals/[id]/checklist/[requirementId],
   proposals/[id]/form-xxii, proposals/[id]/plots/lock,
   proposals/generate-ref

7. RNR payroll mutation routes (2): rnr-payrolls/[id]/populate-lines,
   rnr-payrolls/[id]/vulnerability

8. Possession mutation routes (2): possession/encroachments/[id]/notice,
   possession/encroachments/[id]/resolve

9. Org user transfer (1): org/users/[id]/transfer

10. Schedule item mutation (1): schedules/[id]/items

11. Workflow repair (1): workflow/snapshot/[moduleCode]/[entityType]/[entityId]/repair

Routes already validated (74 with safeParse): These routes already use
ZodSchema.safeParse() plus the Ok/Fail response pattern and do not need
modification.

Priority order for safeParse addition:
1. Claim mutation routes (claims/) — highest risk, BR-43 contract test coverage
2. Disbursement mutation routes (disbursement/) — financial data integrity
3. Proposal mutation routes (proposals/) — workflow-critical state changes
4. RNR payroll mutation routes (rnr-payrolls/) — payroll materialization
5. Possession mutation routes (possession/) — encroachment/resolution
6. Employment mutation routes (employment/) — user appointment/apply
7. Remaining mutation routes (files/link, org transfer, schedule items, workflow repair)