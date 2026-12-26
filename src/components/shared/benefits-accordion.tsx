"use client";

import * as React from "react";
import { BookOpen, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import type { RoutineBenefit } from "@/types/routine";

export interface BenefitsAccordionProps {
  benefits?: RoutineBenefit[];
  defaultOpen?: boolean;
  className?: string;
}

/**
 * Clean collapsible section displaying authorized, source-cited wellness benefits.
 */
export function BenefitsAccordion({
  benefits,
  defaultOpen = false,
  className,
}: BenefitsAccordionProps) {
  const [open, setOpen] = React.useState(defaultOpen);

  if (!benefits || benefits.length === 0) {
    return null;
  }

  return (
    <div
      className={cn(
        "rounded-xl border border-border-soft bg-canvas/80 overflow-hidden",
        className,
      )}
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="flex min-h-10 w-full cursor-pointer items-center justify-between gap-2 px-3 py-2 text-left text-xs font-medium text-sage-800 transition-colors hover:bg-sage-50/70"
      >
        <span className="inline-flex items-center gap-1.5">
          <BookOpen className="h-3.5 w-3.5 shrink-0 text-sage-600" />
          Benefits &amp; Source
        </span>
        <ChevronDown
          className={cn(
            "h-3.5 w-3.5 shrink-0 text-slate-muted transition-transform duration-200",
            open && "rotate-180",
          )}
        />
      </button>

      {open && (
        <ul className="space-y-2.5 border-t border-border-soft px-3 py-3 text-xs leading-relaxed text-slate-body">
          {benefits.map((item, index) => (
            <li key={`${item.source}-${index}`} className="space-y-0.5">
              <p>{item.text}</p>
              <p className="text-[11px] font-medium text-sage-700">
                Source: {item.source}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
