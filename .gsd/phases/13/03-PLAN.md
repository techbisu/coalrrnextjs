---
phase: 13
plan: "03"
wave: 2
depends_on:
  - "13.01"
  - "13.02"
files_modified:
  - src/shared/components/coalrr/claims/FormISubmissionSuccessDialog.tsx
  - src/app/citizen/CitizenDashboard.tsx
  - src/shared/components/coalrr/employment/NomineeSubmissionSuccessDialog.tsx
  - src/app/citizen/components/NomineeDashboardView.tsx
autonomous: true
user_setup: []

must_haves:
  truths:
    - "FormISubmissionSuccessDialog displays a dedicated 'Download Acknowledgment Receipt (PDF)' button enabling direct download of the official Form-I claim receipt."
    - "CitizenDashboard claim table renders an 'Acknowledgment' download action for submitted Form-I claims."
    - "NomineeSubmissionSuccessDialog displays a dedicated 'Download Acknowledgment Slip (PDF)' button enabling direct download of the official nomination intake receipt."
    - "NomineeDashboardView displays a direct download button for the Nomination Acknowledgment Slip in the candidate workspace."
  artifacts:
    - "src/shared/components/coalrr/claims/FormISubmissionSuccessDialog.tsx with acknowledgment download button."
    - "src/app/citizen/CitizenDashboard.tsx with claim table acknowledgment action."
    - "src/shared/components/coalrr/employment/NomineeSubmissionSuccessDialog.tsx with acknowledgment download button."
    - "src/app/citizen/components/NomineeDashboardView.tsx with candidate workspace acknowledgment download button."
---

# Plan 13.03: Citizen UI Integration — Download Acknowledgment Actions in Post-Submission Modals & Citizen Dashboards

<objective>
Wire the newly implemented Form-I and Form-V/VI acknowledgment receipt download endpoints directly into the citizen-facing user interface.

Provide intuitive, celebratory, and persistent download access:
1. Immediately upon submission in the post-submission success dialogs (`FormISubmissionSuccessDialog.tsx` and `NomineeSubmissionSuccessDialog.tsx`).
2. Persistently throughout the intake lifecycle in the main citizen dashboards (`CitizenDashboard.tsx` for land claims and `NomineeDashboardView.tsx` for nominee employment applications).
</objective>

<context>
Load for context:
- src/shared/components/coalrr/claims/FormISubmissionSuccessDialog.tsx
- src/app/citizen/CitizenDashboard.tsx
- src/shared/components/coalrr/employment/NomineeSubmissionSuccessDialog.tsx
- src/app/citizen/components/NomineeDashboardView.tsx
- src/localization/hooks/useAppTranslation.ts
</context>

<tasks>

<task type="auto">
  <name>Integrate Form-I Acknowledgment Download in Post-Submission Dialog & Dashboard Table</name>
  <files>
    src/shared/components/coalrr/claims/FormISubmissionSuccessDialog.tsx
    src/app/citizen/CitizenDashboard.tsx
  </files>
  <action>
    1. In `src/shared/components/coalrr/claims/FormISubmissionSuccessDialog.tsx`:
       - Add a function to download the acknowledgment receipt:
         ```ts
         const handleDownloadAcknowledgment = (e: React.MouseEvent) => {
           e.stopPropagation();
           if (!claim?.id) return;
           window.open(`/api/claims/${encodeURIComponent(claim.id)}/acknowledgment`, '_blank');
         };
         ```
       - Add an action button in the Action Buttons section (above or alongside `onProceedToUpload`):
         ```tsx
         <Button
           type="button"
           variant="outline"
           onClick={handleDownloadAcknowledgment}
           className="w-full h-9 text-xs font-semibold border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 gap-2 cursor-pointer shadow-xs"
         >
           <FileText className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
           <span>{t("success_dialog.btn_download_ack", "Download Acknowledgment Receipt (PDF)")}</span>
         </Button>
         ```
    2. In `src/app/citizen/CitizenDashboard.tsx`:
       - In the `DataTable` columns under `actions` (around lines 1160-1230), add an acknowledgment download button for submitted claims:
         ```tsx
         <a
           href={`/api/claims/${r.id}/acknowledgment`}
           target="_blank"
           rel="noopener noreferrer"
           className="flex items-center gap-1 h-7 px-2 text-[11px] border border-blue-600 text-blue-700 hover:bg-blue-50 dark:text-blue-300 dark:border-blue-700 dark:hover:bg-blue-950/40 shadow-2xs font-semibold rounded-md cursor-pointer"
           title={t('actions.download_ack', 'Download Acknowledgment Receipt')}
         >
           <FileText className="h-3 w-3" /> {t('actions.ack_slip', 'Acknowledgment Slip')}
         </a>
         ```
    AVOID: Breaking existing upload or view actions; ensure `window.open` or anchor tags carry `rel="noopener noreferrer"`.
    USE: `useAppTranslation` with descriptive English fallbacks.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    FormISubmissionSuccessDialog and CitizenDashboard cleanly render the acknowledgment receipt download button and link to /api/claims/[id]/acknowledgment.
  </done>
</task>

<task type="auto">
  <name>Integrate Form-V Nominee Acknowledgment Download in Success Dialog & Dashboard View</name>
  <files>
    src/shared/components/coalrr/employment/NomineeSubmissionSuccessDialog.tsx
    src/app/citizen/components/NomineeDashboardView.tsx
  </files>
  <action>
    1. In `src/shared/components/coalrr/employment/NomineeSubmissionSuccessDialog.tsx`:
       - Add a function to download the nominee acknowledgment receipt:
         ```ts
         const handleDownloadAcknowledgment = () => {
           const targetId = application?.application_id || application?.pool_id || "";
           if (!targetId) {
             toast.error(t("success_dialog.missing_target", "Cannot download: Missing application reference"));
             return;
           }
           const url = `/api/employment/documents/download-acknowledgment?application_id=${encodeURIComponent(targetId)}&pool_id=${encodeURIComponent(application?.pool_id || '')}`;
           window.open(url, "_blank");
         };
         ```
       - Add a prominent button in the Quick Download section or preceding the primary action button:
         ```tsx
         <Button
           type="button"
           variant="outline"
           onClick={handleDownloadAcknowledgment}
           className="w-full h-9 text-xs font-semibold border-purple-300 dark:border-purple-800 text-purple-900 dark:text-purple-200 hover:bg-purple-50 dark:hover:bg-purple-950/40 gap-2 cursor-pointer shadow-xs mb-1"
         >
           <FileText className="h-4 w-4 text-purple-600 dark:text-purple-400" />
           <span>{t("success_dialog.btn_download_ack", "Download Acknowledgment Slip (PDF)")}</span>
         </Button>
         ```
    2. In `src/app/citizen/components/NomineeDashboardView.tsx`:
       - In Candidate Hero Card (or Action Card 1 / Action Bar where `activeApp` exists), add a download button:
         ```tsx
         {activeApp && (
           <Button asChild variant="outline" size="sm" className="h-8 text-xs gap-1.5 cursor-pointer border-purple-300 text-purple-700 hover:bg-purple-50 dark:border-purple-800 dark:text-purple-300">
             <a
               href={`/api/employment/documents/download-acknowledgment?application_id=${encodeURIComponent(activeApp.application_id || activeApp.id)}&pool_id=${encodeURIComponent(activePool?.pool_id || activeApp.pool_id || '')}`}
               target="_blank"
               rel="noopener noreferrer"
             >
               <FileText className="h-3.5 w-3.5 text-purple-600" /> Download Acknowledgment Slip (PDF)
             </a>
           </Button>
         )}
         ```
    AVOID: Broken queries when `activeApp` is null or `activePool` has not yet submitted an application.
    USE: Safe query parameter serialization with `encodeURIComponent`.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    NomineeSubmissionSuccessDialog and NomineeDashboardView render the acknowledgment slip download action and link cleanly to /api/employment/documents/download-acknowledgment.
  </done>
</task>

</tasks>

<verification>
After all tasks complete, verify:
- [ ] `FormISubmissionSuccessDialog.tsx` displays "Download Acknowledgment Receipt (PDF)".
- [ ] `CitizenDashboard.tsx` DataTable displays Acknowledgment Slip action.
- [ ] `NomineeSubmissionSuccessDialog.tsx` displays "Download Acknowledgment Slip (PDF)".
- [ ] `NomineeDashboardView.tsx` displays Nomination Acknowledgment Slip button.
- [ ] `npx tsc --noEmit` reports 0 errors.
</verification>

<success_criteria>
- [ ] Citizen can download official acknowledgment receipt immediately upon Form-I claim submission.
- [ ] Citizen candidate can download official nomination acknowledgment slip immediately upon Form-V application submission.
- [ ] Both dashboards offer persistent re-download of acknowledgment slips.
</success_criteria>
