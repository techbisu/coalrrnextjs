// COALRR UI Component Library — barrel export (spec §1.1.1)
export { SectionCard } from './SectionCard'
export type { SectionCardProps } from './SectionCard'

export { CollapsibleSectionCard } from './CollapsibleSectionCard'
export type { CollapsibleSectionCardProps } from './CollapsibleSectionCard'

export { StatTile } from './StatTile'
export type { StatTileProps, Accent } from './StatTile'

export { StateBadge, DEFAULT_STATE_META } from './StateBadge'
export type { StateBadgeProps, StateMeta } from './StateBadge'

export { DataTable } from './DataTable'
export type { Column, DataTableProps } from './DataTable'

export { WizardShell } from './WizardShell'
export type { WizardStep, StepState, WizardShellProps } from './WizardShell'

export { SmartChecklist } from './SmartChecklist'
export type { ChecklistItem, ChecklistItemStatus, SmartChecklistProps } from './SmartChecklist'

export { ApprovalPanel } from './ApprovalPanel'
export { PartialAreaInputDialog } from './PartialAreaInputDialog'
export type { PartialAreaInputDialogProps } from './PartialAreaInputDialog'

export { ManualMilestonePanel, useMilestoneDefinitions } from './ManualMilestonePanel'
export type { Milestone, ManualMilestonePanelProps, MilestoneDefinition } from './ManualMilestonePanel'

export { LimitCheckPanel } from './LimitCheckPanel'
export type { LimitDetails, LimitCheckPanelProps } from './LimitCheckPanel'
export type { ReviewTaskView, AvailableTransition, ApprovalPanelProps } from './ApprovalPanel'

export { MathPreviewPanel } from './MathPreviewPanel'
export type { MathPreviewResultLike, MathPreviewPanelProps } from './MathPreviewPanel'

export { StatusTimeline } from './StatusTimeline'
export type { TimelineNode, StatusTimelineProps } from './StatusTimeline'

export { FilterBar } from './FilterBar'
export type { FilterBarProps } from './FilterBar'

export { SignaturePad } from './SignaturePad'
export type { SignaturePadProps } from './SignaturePad'

export { GISMapViewer } from './GISMapViewer'
export type { PlotFeature, GISMapViewerProps } from './GISMapViewer'

export { NotificationBell } from './NotificationBell'
export type { Notification, NotificationType, NotificationBellProps } from './NotificationBell'

export { DocumentUploader, DocumentUploader as GlobalFileUploader } from './DocumentUploader'
export type { UploadedDoc, DocumentUploaderProps, DocumentUploaderProps as GlobalFileUploaderProps } from './DocumentUploader'

export { CitizenFileUploader } from './CitizenFileUploader'
export type { CitizenFileUploaderProps } from './CitizenFileUploader'

export { MasterLookup } from './MasterLookup'
export type { MasterLookupProps } from './MasterLookup'

export { DocumentWorkspaceModal } from './DocumentWorkspaceModal'

export { WorkflowTimelineFeed } from './WorkflowTimelineFeed'
export type { WorkflowTimelineFeedProps } from './WorkflowTimelineFeed'

export { WorkflowActionBar } from './workflow/WorkflowActionBar'
export type { WorkflowActionBarProps } from './workflow/WorkflowActionBar'

export { WorkflowActionCommandCenter } from './workflow/WorkflowActionCommandCenter'
export type { WorkflowActionCommandCenterProps } from './workflow/WorkflowActionCommandCenter'


export { ProcessActionCenter } from './ProcessActionCenter'
export type { ProcessActionCenterProps } from './ProcessActionCenter'

export { UnifiedWorkflowTimeline as LegacyUnifiedWorkflowTimeline } from './UnifiedWorkflowTimeline'
export type { UnifiedWorkflowTimelineProps as LegacyUnifiedWorkflowTimelineProps, StageStep } from './UnifiedWorkflowTimeline'

export { SectionSkeleton } from './SectionSkeleton'

export * from './selects'

export { EntityFileManagerModal, EntityFileManagerTrigger } from './file-manager'
export type { EntityFileManagerModalProps, EntityFileManagerTriggerProps, EntityFile } from './file-manager'

export { UserInfoBadge } from './UserInfoBadge'
export type { UserInfoBadgeProps } from './UserInfoBadge'

export { StepTrackingPanel } from './StepTrackingPanel'
export type { StepTrackingPanelProps, StepItem } from './StepTrackingPanel'

export { ForwardDialog } from './ForwardDialog'
export type { ForwardDialogProps, RecipientOption } from './ForwardDialog'

export { ReturnDialog } from './ReturnDialog'
export type { ReturnDialogProps } from './ReturnDialog'

export { ReviewDecisionDialog } from './ReviewDecisionDialog'
export type { ReviewDecisionDialogProps } from './ReviewDecisionDialog'

export { SignatureConfirmationDialog } from './SignatureConfirmationDialog'
export type { SignatureConfirmationDialogProps } from './SignatureConfirmationDialog'

export { ChecklistActionDrawer } from './ChecklistActionDrawer'
export type { ChecklistActionDrawerProps } from './ChecklistActionDrawer'

export { DownloadDossierButton } from './dossier/DownloadDossierButton'
export type { DownloadDossierButtonProps } from './dossier/DownloadDossierButton'

export { UnifiedRoutingActionDialog } from './workflow/UnifiedRoutingActionDialog'
export type { UnifiedRoutingActionDialogProps } from './workflow/UnifiedRoutingActionDialog'

export { RoutingHistoryDrawer } from './workflow/RoutingHistoryDrawer'
export type { RoutingHistoryDrawerProps } from './workflow/RoutingHistoryDrawer'

export { ReExecuteRouteDialog } from './workflow/ReExecuteRouteDialog'
export type { ReExecuteRouteDialogProps } from './workflow/ReExecuteRouteDialog'

export { ReviewAdvisoryTaskCard } from './workflow/ReviewAdvisoryTaskCard'
export type { ReviewAdvisoryTaskCardProps } from './workflow/ReviewAdvisoryTaskCard'

export { SectionStatusCards } from '@/modules/land-acquisition/components/sections/SectionStatusCards'
export type { SectionStatusCardsProps } from '@/modules/land-acquisition/components/sections/SectionStatusCards'

export { WorkflowConfigViewer } from './workflow/WorkflowConfigViewer'
export { UnifiedWorkflowTimeline } from './workflow/UnifiedWorkflowTimeline'
export type { UnifiedWorkflowTimelineProps } from './workflow/UnifiedWorkflowTimeline'
export { ReadinessStatusCard } from './workflow/ReadinessStatusCard'
export type { ReadinessStatusCardProps } from './workflow/ReadinessStatusCard'

export { StatutoryDeclarationDialog } from './proposals/StatutoryDeclarationDialog'
export type { StatutoryDeclarationDialogProps } from './proposals/StatutoryDeclarationDialog'

export { UniversalDataTable } from './UniversalDataTable';
export type { UniversalColumn, UniversalDataTableProps } from './UniversalDataTable';

export { VerticalPhaseTimeline } from './workflow/VerticalPhaseTimeline'
export type { VerticalPhaseTimelineProps } from './workflow/VerticalPhaseTimeline'

export {
  GenericWorkflowHeroHeader,
  GenericWorkflowKpiStrip,
  GenericWorkflowActionCenter,
  GenericWorkflowWorkspace,
} from './workflow'
export type {
  GenericWorkflowHeroHeaderProps,
  GenericWorkflowKpiStripProps,
  WorkflowKpiTileConfig,
  GenericWorkflowActionCenterProps,
  GenericWorkflowWorkspaceProps,
  WorkflowWorkspaceTab,
  BreadcrumbItem,
  AdditionalWorkflowAction,
} from './workflow'

export { PoliceStationSelect } from './selects/PoliceStationSelect'
export type { PoliceStationSelectProps } from './selects/PoliceStationSelect'

export { NomineeSubmissionSuccessDialog } from './employment/NomineeSubmissionSuccessDialog'
export type { NomineeSubmissionSuccessDialogProps } from './employment/NomineeSubmissionSuccessDialog'


