import * as React from "react";
import { cn } from "@/lib/utils";

export type BadgeTone = "sage" | "slate" | "pending" | "rejected" | "admin";

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
}

const toneClasses: Record<BadgeTone, string> = {
  sage: "bg-sage-100 text-sage-700 border-sage-200",
  slate: "bg-surface-muted text-slate-body border-border-soft",
  pending:
    "bg-status-pending-bg text-status-pending-fg border-status-pending-border",
  rejected:
    "bg-status-rejected-bg text-status-rejected-fg border-status-rejected-border",
  admin:
    "bg-status-admin-bg text-status-admin-fg border-status-admin-border",
};

export function Badge({ className, tone = "slate", ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap",
        toneClasses[tone],
        className,
      )}
      {...props}
    />
  );
}
