---
phase: 12
plan: "01"
wave: 1
depends_on: []
files_modified:
  - src/shared/components/coalrr/employment/NomineeSubmissionSuccessDialog.tsx
  - src/app/citizen/components/NomineeApplicationWizardModal.tsx
  - src/app/citizen/components/NomineeDashboardView.tsx
autonomous: true
user_setup: []

must_haves:
  truths:
    - "Citizen candidate submitting Form-V application via NomineeApplicationWizardModal sees celebratory NomineeSubmissionSuccessDialog instead of an abrupt close."
    - "NomineeSubmissionSuccessDialog displays Application Reference Code with quick-copy, Nominee Name, Pooled Acreage, Colliery Project, Status Badge, and 4-step statutory action guide."
    - "Action buttons provide direct pre-filled Form-V and Form-VI PDF downloads and one-click navigation to the Statutory Document Center."
    - "Submitting the wizard updates NomineeDashboardView state seamlessly without requiring a full browser refresh."
  artifacts:
    - "src/shared/components/coalrr/employment/NomineeSubmissionSuccessDialog.tsx created with Form-I parity."
    - "src/app/citizen/components/NomineeApplicationWizardModal.tsx wired to launch NomineeSubmissionSuccessDialog upon successful submission."
    - "src/app/citizen/components/NomineeDashboardView.tsx wired to receive newly submitted application and trigger document upload modal."
---

# Plan 12.01: Post-Submission Success Dialog & Form-V Manual Sign Flow (Parity with Form-I)

<objective>
Implement the celebratory post-submission modal `NomineeSubmissionSuccessDialog.tsx` modeled directly after `FormISubmissionSuccessDialog.tsx`, providing full UX parity between land claims and employment applications. Wire the dialog into `NomineeApplicationWizardModal.tsx` and `NomineeDashboardView.tsx` so that upon successful submission (`POST /api/citizen/employment/apply`), instead of abruptly closing with only a toast message, this celebratory dialog launches, displaying the newly issued Application Code (`APP-EMP-...` or `EMP/...`), candidate bio details, pooled acreage, colliery project, status badge, and the mandatory 4-step statutory action guide (Download Form-V/VI -> Print -> Affix wet-ink signatures & obtain 2 ECL witness signatures -> Upload signed scans). Action buttons enable direct PDF downloads and one-click navigation to the Statutory Document Center with Form-V preselected.
</objective>

<context>
Load for context:
- src/shared/components/coalrr/claims/FormISubmissionSuccessDialog.tsx (Reference implementation)
- src/app/citizen/components/NomineeApplicationWizardModal.tsx
- src/app/citizen/components/NomineeDashboardView.tsx
- src/app/citizen/components/NomineeDocumentCenterModal.tsx
- docs/sop/forms/FORM-V (Application of Nominee for employment against land)_checked.md
- docs/sop/forms/FORM-VI (Self Declaration Form)_checked.md
</context>

<tasks>

<task type="auto">
  <name>Create NomineeSubmissionSuccessDialog Component</name>
  <files>
    src/shared/components/coalrr/employment/NomineeSubmissionSuccessDialog.tsx
  </files>
  <action>
    Create `src/shared/components/coalrr/employment/NomineeSubmissionSuccessDialog.tsx` modeled directly after `FormISubmissionSuccessDialog.tsx`:
    1. Define props interface:
       ```ts
       export interface NomineeSubmissionSuccessDialogProps {
         open: boolean
         onClose: () => void
         application: {
           application_id: string
           application_code: string
           nominee_name: string
           pooled_acreage?: number | string
           project_name?: string
           state?: string
           pool_id?: string
         } | null
         onProceedToUpload: (application: any) => void
       }
       ```
    2. Header Banner:
       - Use gradient `bg-gradient-to-br from-purple-600 via-indigo-600 to-purple-700` with subtle blur circles.
       - Hero icon: `CheckCircle2` inside a rounded white/20 badge.
       - Statutory badge: `Coal India R&R Policy 2012 §164.04 (Form-V & Form-VI Intake)`.
       - Title: `Form-V Employment Application Submitted!`
       - Description: `Your application has been officially recorded in the ECL Land Loser Employment repository.`
    3. Application Reference Card:
       - Display `application_code` in bold mono font with a quick-copy button using `navigator.clipboard.writeText` and a 2-second checkmark icon state.
       - Status badge: `SUBMITTED` (in purple/indigo outline styling).
       - Grid displaying Nominee Candidate Name, Colliery Project name, and Pooled Acreage (`${formatFixedNumber(Number(pooled_acreage), 4)} Acres`).
    4. 4-Step Statutory Action Guide:
       - Step 1 (Download): `Pre-filled Form-V & Form-VI (PDF generated via DocxEngine)`
       - Step 2 (Print): `Print on legal bond paper`
       - Step 3 (Wet-Ink Sign): `Candidate physical signature + 2 Permanent ECL Colliery Employee Witnesses (with UM numbers & official stamp)`
       - Step 4 (Upload): `Upload signed scans in Statutory Document Center`
    5. Action Buttons:
       - Quick download buttons: "Download Pre-filled Form-V (PDF)" and "Download Pre-filled Form-VI (PDF)" invoking `window.open('/api/employment/documents/download-form-v?pool_id=...', '_blank')` and `download-form-vi`.
       - Primary action: "Proceed to Upload Workspace" (`onProceedToUpload`) which transitions directly to document upload.
       - Secondary action: "Go to Dashboard (Upload Later)" (`onClose`).

    USE: `useAppTranslation('employment')` for i18n support with clean English default fallbacks.
    USE: `formatFixedNumber` from `@/lib/utils/formatters` for acreage formatting.
    AVOID: Hardcoded magic strings without translation keys.
    AVOID: Breaking modal scroll on mobile screens; use `max-h-[90vh] overflow-y-auto`.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    `NomineeSubmissionSuccessDialog.tsx` exists and compiles without TypeScript errors.
  </done>
</task>

<task type="auto">
  <name>Wire Success Dialog into Wizard and Dashboard Views</name>
  <files>
    src/app/citizen/components/NomineeApplicationWizardModal.tsx
    src/app/citizen/components/NomineeDashboardView.tsx
  </files>
  <action>
    1. In `NomineeApplicationWizardModal.tsx`:
       - Import `NomineeSubmissionSuccessDialog` from `@/shared/components/coalrr/employment/NomineeSubmissionSuccessDialog`.
       - Add state: `const [submittedApp, setSubmittedApp] = useState<any | null>(null)` and `const [showSuccessDialog, setShowSuccessDialog] = useState(false)`.
       - In `onSubmit`:
         Upon receiving `res.ok && resData.success` from `POST /api/citizen/employment/apply`:
         Construct the application summary payload:
         ```ts
         const createdApp = resData.application || {
           application_id: resData.application_id || resData.application?.application_id,
           application_code: resData.application_code || resData.application?.application_code,
           nominee_name: values.form_v.nominee_name,
           pooled_acreage: prefillMeta?.pooled_acreage,
           project_name: prefillMeta?.project_name,
           state: 'SUBMITTED',
           pool_id: effectivePoolId,
         }
         setSubmittedApp(createdApp)
         setShowSuccessDialog(true)
         ```
         Do NOT immediately close the wizard or show only a generic toast.
       - Render `<NomineeSubmissionSuccessDialog>`:
         - `open={showSuccessDialog}`
         - `application={submittedApp}`
         - `onClose={() => { setShowSuccessDialog(false); onOpenChange(false); onSuccess?.(submittedApp) }}`
         - `onProceedToUpload={(app) => { setShowSuccessDialog(false); onOpenChange(false); onSuccess?.(app) }}`
       - Update `NomineeApplicationWizardModalProps` to type `onSuccess?: (app?: any) => void`.

    2. In `NomineeDashboardView.tsx`:
       - Update the `onSuccess` handler on `NomineeApplicationWizardModal`:
         ```tsx
         onSuccess={(submittedApp) => {
           setIsApplicationWizardOpen(false)
           onRefresh?.()
           if (submittedApp?.application_id || submittedApp?.application_code) {
             setIsDocumentCenterOpen(true)
           }
         }}
         ```
       - Ensure `NomineeDocumentCenterModal` receives `applicationId={activeApp?.application_id || activePool?.applications?.[0]?.application_id || submittedApp?.application_id}` so the document center opens with the new application context pre-selected.

    USE: Controlled modal transitions to prevent flickering or double backdrops.
    AVOID: Forcing a full window reload (`window.location.reload()`); update state reactively via `onRefresh?.()`.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    Wizard modal displays `NomineeSubmissionSuccessDialog` on submission, and clicking "Proceed to Upload Workspace" opens `NomineeDocumentCenterModal` with refreshed application context.
  </done>
</task>

</tasks>

<verification>
After all tasks, verify:
- [ ] `src/shared/components/coalrr/employment/NomineeSubmissionSuccessDialog.tsx` exists and compiles cleanly.
- [ ] `NomineeApplicationWizardModal.tsx` launches `NomineeSubmissionSuccessDialog` upon successful `POST /api/citizen/employment/apply`.
- [ ] `NomineeDashboardView.tsx` refreshes application state and transitions to `NomineeDocumentCenterModal`.
- [ ] `npx tsc --noEmit` exits with 0 errors.
</verification>

<success_criteria>
- [ ] All tasks verified passing.
- [ ] Must-haves confirmed.
- [ ] Parity with Form-I submission dialog achieved for Form-V nominee employment workflow.
</success_criteria>
