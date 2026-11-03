"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

export interface PassportPhotoFrameProps {
  photoDocId?: string | null;
  name?: string | null;
  className?: string;
  size?: "sm" | "md" | "lg";
  label?: string;
}

export function PassportPhotoFrame({
  photoDocId,
  name,
  className,
  size = "md",
  label = "Passport Photo",
}: PassportPhotoFrameProps) {
  const [src, setSrc] = React.useState<string>(
    photoDocId ? `/api/files/${photoDocId}/download` : ""
  );
  const [retriedAlt, setRetriedAlt] = React.useState(false);
  const [hasError, setHasError] = React.useState(!photoDocId);

  React.useEffect(() => {
    setSrc(photoDocId ? `/api/files/${photoDocId}/download` : "");
    setRetriedAlt(false);
    setHasError(!photoDocId);
  }, [photoDocId]);

  const handleError = () => {
    if (!retriedAlt && photoDocId) {
      setRetriedAlt(true);
      setSrc(`/api/files/${photoDocId}`);
    } else {
      setHasError(true);
    }
  };

  const initial = (name?.trim()?.[0] || "U").toUpperCase();

  const dimensions =
    size === "sm"
      ? "h-20 w-16"
      : size === "lg"
      ? "h-32 w-28"
      : "h-28 w-24";

  return (
    <div
      className={cn(
        "shrink-0 flex flex-col items-center justify-center p-2 rounded-lg border bg-muted/20 text-center space-y-1 select-none",
        className
      )}
    >
      {photoDocId && !hasError ? (
        <img
          src={src}
          alt={name ? `${name} Photo` : "Land Loser Photo"}
          className={cn(
            dimensions,
            "object-cover rounded-md border border-slate-300 dark:border-slate-700 shadow-2xs bg-slate-100 dark:bg-slate-800"
          )}
          onError={handleError}
        />
      ) : (
        <div
          className={cn(
            dimensions,
            "rounded-md border-2 border-dashed border-slate-300 dark:border-slate-700 flex flex-col items-center justify-center bg-slate-50 dark:bg-slate-900/50 text-slate-400 gap-1.5"
          )}
        >
          <div className="w-9 h-9 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700 flex items-center justify-center text-xs font-bold shadow-2xs">
            {initial}
          </div>
          <span className="text-[10px] font-semibold text-center px-1 text-muted-foreground">
            {photoDocId ? "Photo Load Fail" : "No Photo"}
          </span>
        </div>
      )}
      {label && (
        <span className="text-[9px] text-muted-foreground font-medium block">
          {label}
        </span>
      )}
    </div>
  );
}
