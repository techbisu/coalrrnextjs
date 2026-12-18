"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { SectionCard } from "@/shared/components/coalrr";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { DocumentUploader, type UploadedDoc } from "@/shared/components/coalrr";
import { Badge } from "@/shared/components/ui/badge";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/shared/components/ui/collapsible";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  Calendar,
  Stethoscope,
  FileText,
  CheckCircle2,
  XCircle,
  Clock,
  AlertCircle,
  Loader2,
  Save,
  Lock,
} from "lucide-react";
import { useAppTranslation } from "@/localization/hooks/useAppTranslation";
import {
  CHECKABLE_ENTITY_TYPES,
  MODULE_CODES,
} from "@/core/config/module-codes.config";
import { employmentConfig } from "@/core/config/employment.config";

interface MedicalBoardPanelProps {
  applicationId: string;
  currentState: string;
  readOnly?: boolean;
  onUpdate?: () => void;
}

interface MedicalBoardData {
  hospital_name?: string;
  hospital_address?: string;
  exam_date?: string;
  reporting_time?: string;
  fitness_standard?: string;
  board_schedule_note?: string;
  slip_ref_no?: string;
  medical_status?: "SCHEDULED" | "FIT" | "UNFIT" | "DEFERRED" | "PENDING";
  form_o_doc_id?: string;
  board_members?: string[];
  restrictions?: string;
  assigned_by?: string;
  assigned_ts?: number;
}

interface ScheduleForm {
  hospital_name: string;
  hospital_address: string;
  exam_date: string;
  reporting_time: string;
  fitness_standard: string;
  board_schedule_note: string;
  slip_ref_no: string;
}

const MB = employmentConfig.medicalBoard;
const STATUSES = MB.statuses;

const STATUS_CONFIG = {
  [STATUSES.SCHEDULED]: {
    label: "Scheduled",
    color:
      "bg-info-50 text-info-700 border-info-300 dark:bg-info-950/40 dark:text-info-300",
    icon: Calendar,
  },
  [STATUSES.FIT]: {
    label: "Fit",
    color:
      "bg-success-50 text-success-700 border-success-300 dark:bg-success-950/40 dark:text-success-300",
    icon: CheckCircle2,
  },
  [STATUSES.UNFIT]: {
    label: "Unfit",
    color:
      "bg-destructive-50 text-destructive-700 border-destructive-300 dark:bg-destructive-950/40 dark:text-destructive-300",
    icon: XCircle,
  },
  [STATUSES.DEFERRED]: {
    label: "Deferred",
    color:
      "bg-warning-50 text-warning-700 border-warning-300 dark:bg-warning-950/40 dark:text-warning-300",
    icon: AlertCircle,
  },
  [STATUSES.PENDING]: {
    label: "Not Scheduled",
    color: "bg-muted text-muted-foreground border-border",
    icon: Clock,
  },
} as const;

function findHospitalAddress(name: string): string {
  return MB.hospitals.find((h) => h.name === name)?.address || "";
}

function buildScheduleForm(medicalBoard: MedicalBoardData): ScheduleForm {
  const hospitalName = medicalBoard.hospital_name || MB.hospitals[0].name;
  return {
    hospital_name: hospitalName,
    hospital_address:
      medicalBoard.hospital_address || findHospitalAddress(hospitalName),
    exam_date: medicalBoard.exam_date || "",
    reporting_time: medicalBoard.reporting_time || "",
    fitness_standard:
      medicalBoard.fitness_standard || MB.fitnessStandards[0].value,
    board_schedule_note: medicalBoard.board_schedule_note || "",
    slip_ref_no: medicalBoard.slip_ref_no || "",
  };
}

export function MedicalBoardPanel({
  applicationId,
  currentState,
  readOnly = false,
  onUpdate,
}: MedicalBoardPanelProps) {
  const t = useAppTranslation("employment");
  const queryClient = useQueryClient();

  const { data: medicalBoardResponse } = useQuery({
    queryKey: ["medical-board", applicationId],
    queryFn: async () => {
      const res = await fetch(`/api/employment/${applicationId}/medical-board`);
      if (!res.ok) return null;
      return res.json();
    },
    enabled: Boolean(applicationId),
  });

  const medicalBoard: MedicalBoardData =
    (medicalBoardResponse?.data?.medical_board as MedicalBoardData) || {};
  const currentStatus = medicalBoard.medical_status || STATUSES.PENDING;
  const statusConfig =
    STATUS_CONFIG[currentStatus as keyof typeof STATUS_CONFIG] ||
    STATUS_CONFIG[STATUSES.PENDING];
  const hasCertificate = !!medicalBoard.form_o_doc_id;
  const hasSavedSchedule =
    !!medicalBoard.exam_date || currentStatus !== STATUSES.PENDING;
  const [scheduleOpen, setScheduleOpen] = React.useState(!hasSavedSchedule);
  React.useEffect(() => {
    if (hasSavedSchedule) setScheduleOpen(false);
  }, [hasSavedSchedule]);

  const canEdit =
    !readOnly &&
    (MB.editableStates as readonly string[]).includes(currentState);

  const [schedule, setSchedule] = React.useState<ScheduleForm>(() =>
    buildScheduleForm(medicalBoard),
  );
  const [restrictions, setRestrictions] = React.useState(
    medicalBoard.restrictions || "",
  );
  const [boardMembers, setBoardMembers] = React.useState(
    (medicalBoard.board_members || []).join(", "),
  );

  React.useEffect(() => {
    setSchedule(buildScheduleForm(medicalBoard));
    setRestrictions(medicalBoard.restrictions || "");
    setBoardMembers((medicalBoard.board_members || []).join(", "));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [applicationId, medicalBoardResponse]);

  const invalidate = () => {
    queryClient.invalidateQueries({
      queryKey: ["medical-board", applicationId],
    });
    queryClient.invalidateQueries({ queryKey: ["employment"] });
    queryClient.invalidateQueries({
      queryKey: ["employment-gates", applicationId],
    });
    queryClient.invalidateQueries({
      queryKey: [
        "milestones",
        CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
        applicationId,
      ],
    });
    onUpdate?.();
  };

  const updateMutation = useMutation({
    mutationFn: async (data: Partial<MedicalBoardData>) => {
      const res = await fetch(
        `/api/employment/${applicationId}/medical-board`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        },
      );
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(
          err.error || err.message || "Failed to update medical board",
        );
      }
      return res.json();
    },
    onSuccess: () => {
      toast.success("Medical board details saved");
      invalidate();
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const handleCertificateUpload = async (docs: UploadedDoc | UploadedDoc[]) => {
    const doc = Array.isArray(docs) ? docs[0] : docs;
    if (!doc?.id) return;
    try {
      await updateMutation.mutateAsync({ form_o_doc_id: doc.id });
    } catch {
      // Toast already shown by mutation onError
    }
  };

  const validateSchedule = (): boolean => {
    const missing: string[] = MB.requiredScheduleFields.filter(
      (field) => !String(schedule[field] || "").trim(),
    );
    if (
      schedule.hospital_name === MB.otherHospitalValue &&
      !schedule.hospital_address.trim()
    ) {
      missing.push("hospital_address");
    }
    if (missing.length > 0) {
      toast.error(`Fill required schedule fields: ${missing.join(", ")}`);
      return false;
    }
    return true;
  };

  const handleSaveSchedule = () => {
    if (!validateSchedule()) return;
    updateMutation.mutate({ ...schedule });
  };

  const handleMarkScheduled = () => {
    if (!validateSchedule()) return;
    updateMutation.mutate({ ...schedule, medical_status: STATUSES.SCHEDULED });
  };

  const resultPayload = (): Partial<MedicalBoardData> => ({
    restrictions: restrictions.trim(),
    board_members: boardMembers
      .split(",")
      .map((member) => member.trim())
      .filter(Boolean),
  });

  const handleSaveResultDetails = () => {
    updateMutation.mutate(resultPayload());
  };

  const handleStatusChange = (status: MedicalBoardData["medical_status"]) => {
    if (!status) return;
    updateMutation.mutate({ ...resultPayload(), medical_status: status });
  };

  return (
    <SectionCard
      title="Medical Board & Fitness Status"
      icon={Stethoscope}
      description="Schedule, track, and record medical board examination results."
    >
      <div className="rounded-xl border p-4 space-y-4">
        {readOnly && (
          <div
            role="status"
            data-testid="medical-board-readonly-banner"
            className="flex items-center gap-2 rounded-lg border border-warning/30 bg-warning-soft text-warning-soft-foreground p-3 text-xs font-medium"
          >
            <Lock className="h-4 w-4 shrink-0" />
            <span>
              {t(
                "medical_board_locked_readonly",
                "Medical Board schedule and results are locked in read-only mode while the application is frozen or finalized.",
              )}
            </span>
          </div>
        )}

        {/* Status Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div
              className={cn(
                "flex h-12 w-12 items-center justify-center rounded-xl",
                statusConfig.color,
              )}
            >
              <statusConfig.icon className="h-6 w-6" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-foreground">
                Medical Status
              </h3>
              <p className="text-sm text-muted-foreground">
                {statusConfig.label}
              </p>
            </div>
          </div>
          <Badge
            variant="outline"
            className={cn("text-xs font-semibold", statusConfig.color)}
          >
            <statusConfig.icon className="h-3 w-3 mr-1" />
            {statusConfig.label}
          </Badge>
        </div>

        {/* Scheduling Section */}
        <Collapsible
          open={scheduleOpen}
          onOpenChange={setScheduleOpen}
          className="rounded-xl border border-border/60 bg-muted/20 p-4 space-y-4"
        >
          <CollapsibleTrigger asChild>
            <button
              type="button"
              className="flex w-full items-center justify-between text-left"
            >
              <h4 className="text-xs font-bold text-foreground flex items-center gap-2">
                <Calendar className="h-4 w-4 text-brand" />
                Board Scheduling
              </h4>
              <span className="text-xs text-muted-foreground">
                {scheduleOpen ? "Hide" : "Show"}
              </span>
            </button>
          </CollapsibleTrigger>
          <CollapsibleContent className="space-y-4 pt-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label className="text-xs font-medium text-muted-foreground">
                  Hospital
                </Label>
                <Select
                  value={schedule.hospital_name}
                  onValueChange={(v) => {
                    const address = findHospitalAddress(v);
                    setSchedule((prev) => ({
                      ...prev,
                      hospital_name: v,
                      hospital_address: address || prev.hospital_address,
                    }));
                  }}
                  disabled={!canEdit}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select Hospital" />
                  </SelectTrigger>
                  <SelectContent>
                    {MB.hospitals.map((h) => (
                      <SelectItem key={h.name} value={h.name}>
                        {h.name}
                      </SelectItem>
                    ))}
                    <SelectItem value={MB.otherHospitalValue}>Other</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {schedule.hospital_name === MB.otherHospitalValue && (
                <div>
                  <Label className="text-xs font-medium text-muted-foreground">
                    Hospital Address
                  </Label>
                  <Input
                    value={schedule.hospital_address}
                    onChange={(e) =>
                      setSchedule((prev) => ({
                        ...prev,
                        hospital_address: e.target.value,
                      }))
                    }
                    disabled={!canEdit}
                    placeholder="Enter hospital address"
                    className="h-9 text-xs"
                  />
                </div>
              )}

              <div>
                <Label className="text-xs font-medium text-muted-foreground">
                  Examination Date
                </Label>
                <Input
                  type="date"
                  value={schedule.exam_date}
                  onChange={(e) =>
                    setSchedule((prev) => ({
                      ...prev,
                      exam_date: e.target.value,
                    }))
                  }
                  disabled={!canEdit}
                  className="h-9 text-xs"
                />
              </div>

              <div>
                <Label className="text-xs font-medium text-muted-foreground">
                  Reporting Time
                </Label>
                <Input
                  type="time"
                  value={schedule.reporting_time}
                  onChange={(e) =>
                    setSchedule((prev) => ({
                      ...prev,
                      reporting_time: e.target.value,
                    }))
                  }
                  disabled={!canEdit}
                  className="h-9 text-xs"
                />
              </div>

              <div>
                <Label className="text-xs font-medium text-muted-foreground">
                  Fitness Standard
                </Label>
                <Select
                  value={schedule.fitness_standard}
                  onValueChange={(v) =>
                    setSchedule((prev) => ({ ...prev, fitness_standard: v }))
                  }
                  disabled={!canEdit}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select Standard" />
                  </SelectTrigger>
                  <SelectContent>
                    {MB.fitnessStandards.map((s) => (
                      <SelectItem key={s.value} value={s.value}>
                        {s.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="sm:col-span-2">
                <Label className="text-xs font-medium text-muted-foreground">
                  Board Schedule Note
                </Label>
                <Input
                  value={schedule.board_schedule_note}
                  onChange={(e) =>
                    setSchedule((prev) => ({
                      ...prev,
                      board_schedule_note: e.target.value,
                    }))
                  }
                  disabled={!canEdit}
                  placeholder="e.g., Tuesdays & Thursdays (09:00 AM)"
                  className="h-9 text-xs"
                />
              </div>

              <div className="sm:col-span-2">
                <Label className="text-xs font-medium text-muted-foreground">
                  Call Slip Reference No.
                </Label>
                <Input
                  value={schedule.slip_ref_no}
                  onChange={(e) =>
                    setSchedule((prev) => ({
                      ...prev,
                      slip_ref_no: e.target.value,
                    }))
                  }
                  disabled={!canEdit}
                  placeholder="e.g., MED-2024-001"
                  className="h-9 text-xs"
                />
              </div>
            </div>

            {canEdit && (
              <div className="pt-2 border-t border-border/50 flex flex-col sm:flex-row gap-2">
                <Button
                  variant="outline"
                  className="w-full sm:w-auto gap-2"
                  onClick={handleSaveSchedule}
                  disabled={updateMutation.isPending}
                >
                  {updateMutation.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4" />
                  )}
                  Save Schedule
                </Button>
                <Button
                  variant={
                    medicalBoard.medical_status === STATUSES.SCHEDULED
                      ? "secondary"
                      : "default"
                  }
                  className="w-full sm:w-auto gap-2"
                  onClick={handleMarkScheduled}
                  disabled={updateMutation.isPending}
                >
                  <Calendar className="h-4 w-4" />
                  {medicalBoard.medical_status === STATUSES.SCHEDULED
                    ? "Scheduled"
                    : "Mark as Scheduled"}
                </Button>
              </div>
            )}
          </CollapsibleContent>
        </Collapsible>

        {/* Medical Fitness Certificate Upload Section */}
        {hasSavedSchedule && (
          <div className="rounded-xl border border-border/60 bg-muted/20 p-4 space-y-4">
            <h4 className="text-xs font-bold text-foreground flex items-center gap-2">
              <FileText className="h-4 w-4 text-success-600" />
              Medical Fitness Certificate
            </h4>
            <p className="text-xs text-muted-foreground">
              Upload the scanned Medical Fitness Certificate signed by the
              Medical Board. The upload only stores the document. Record the
              result below.
            </p>

            <div className="space-y-3">
              <DocumentUploader
                checklist_item_key={MB.certificate.checklistItemKey}
                label={MB.certificate.label}
                mode="single"
                entity_type={CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION}
                entity_id={applicationId}
                module={MODULE_CODES.EMPLOYMENT_APP}
                tag={MB.certificate.tag}
                tags={[...MB.certificate.tags]}
                accept=".pdf"
                maxSizeMb={MB.certificate.maxSizeMb}
                fileId={medicalBoard.form_o_doc_id || undefined}
                disabled={!canEdit || updateMutation.isPending}
                onChange={handleCertificateUpload}
              />

              {hasCertificate && (
                <div className="rounded-lg border border-success-300 bg-success-50/50 p-3 dark:bg-success-950/30 dark:border-success-800">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="h-5 w-5 text-success-600" />
                      <span className="font-medium text-success-800 dark:text-success-200">
                        Medical Fitness Certificate Uploaded
                      </span>
                    </div>
                    <Badge variant="success" className="text-xs">
                      Attached
                    </Badge>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Medical Result Section */}
        {hasSavedSchedule && (
          <div className="rounded-xl border border-border/60 bg-muted/20 p-4 space-y-4">
            <h4 className="text-xs font-bold text-foreground flex items-center gap-2">
              <Stethoscope className="h-4 w-4 text-brand" />
              Medical Board Result
            </h4>

            <div className="grid grid-cols-3 gap-3">
              {(
                [STATUSES.FIT, STATUSES.UNFIT, STATUSES.DEFERRED] as const
              ).map((status) => {
                const config = STATUS_CONFIG[status];
                const isActive = currentStatus === status;
                return (
                  <Button
                    key={status}
                    variant={isActive ? "default" : "outline"}
                    className={cn("h-10 gap-2", config.color)}
                    onClick={() => handleStatusChange(status)}
                    disabled={!canEdit || updateMutation.isPending}
                  >
                    <config.icon className="h-4 w-4" />
                    {config.label}
                  </Button>
                );
              })}
            </div>

            <div>
              <Label className="text-xs font-medium text-muted-foreground">
                Restrictions / Remarks
              </Label>
              <Input
                value={restrictions}
                onChange={(e) => setRestrictions(e.target.value)}
                disabled={!canEdit}
                placeholder="e.g., Surface duties only, No underground work"
                className="h-9 text-xs"
              />
            </div>

            <div>
              <Label className="text-xs font-medium text-muted-foreground">
                Board Members
              </Label>
              <Input
                value={boardMembers}
                onChange={(e) => setBoardMembers(e.target.value)}
                disabled={!canEdit}
                placeholder="Dr. A, Dr. B, Dr. C"
                className="h-9 text-xs"
              />
            </div>

            {canEdit && (
              <div className="flex justify-end">
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-2"
                  onClick={handleSaveResultDetails}
                  disabled={updateMutation.isPending}
                >
                  {updateMutation.isPending ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  Save Result Details
                </Button>
              </div>
            )}
          </div>
        )}

      </div>
    </SectionCard>
  );
}
