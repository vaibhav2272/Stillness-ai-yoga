"use client";

import React from "react";
import { ArrowUpRight, Check, Clock } from "lucide-react";
import type { PlannedTask } from "@/types/unity";
import { formatDuration } from "@/lib/unity/schedule";
import { TRACK_BADGE_STYLE } from "@/components/unity/category-style";

interface PlanTaskListProps {
  tasks: PlannedTask[];
  emptyMessage?: string;
  onToggleTask?: (taskId: string) => void;
  onPromoteToTomorrow?: (taskId: string) => void;
  compact?: boolean;
}

export function PlanTaskList({
  tasks,
  emptyMessage = "No tasks scheduled yet.",
  onToggleTask,
  onPromoteToTomorrow,
  compact = false,
}: PlanTaskListProps) {
  if (tasks.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-slate-700/70 bg-slate-900/35 px-4 py-4 text-xs text-slate-400">
        {emptyMessage}
      </div>
    );
  }

  return (
    <ul className={compact ? "space-y-2" : "space-y-2.5"}>
      {tasks.map((task) => {
        const badge = TRACK_BADGE_STYLE[task.track] ?? TRACK_BADGE_STYLE.review;
        return (
          <li
            key={task.id}
            className={`group flex items-start gap-3 rounded-xl border transition ${
              compact ? "p-2.5" : "p-3.5"
            } ${
              task.completed
                ? "border-slate-800/80 bg-slate-900/30 opacity-70"
                : "border-slate-800/90 bg-slate-900/60 hover:border-slate-700/80"
            }`}
          >
            {onToggleTask ? (
              <button
                type="button"
                onClick={() => onToggleTask(task.id)}
                aria-label={task.completed ? "Mark incomplete" : "Mark complete"}
                className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition ${
                  task.completed
                    ? "bg-emerald-400/90 border-emerald-200 text-slate-950"
                    : "border-slate-600 bg-slate-950/40 text-transparent hover:border-emerald-400/60"
                }`}
              >
                <Check className="h-3 w-3 stroke-[3]" />
              </button>
            ) : (
              <div className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-500" />
            )}

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`text-sm font-medium ${
                    task.completed ? "line-through text-slate-400" : "text-slate-100"
                  }`}
                >
                  {task.title}
                </span>
                <span
                  className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium ${badge.className}`}
                >
                  {badge.label}
                </span>
              </div>

              {task.reason && (
                <p className="mt-1 text-xs leading-relaxed text-slate-400">
                  {task.reason}
                </p>
              )}

              <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[11px] text-slate-400 font-mono">
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3 w-3 text-slate-500" />
                  {formatDuration(task.durationMinutes)}
                </span>
                {task.slotLabel && (
                  <span className="text-slate-300/80">{task.slotLabel}</span>
                )}
              </div>
            </div>

            {onPromoteToTomorrow && (
              <button
                type="button"
                onClick={() => onPromoteToTomorrow(task.id)}
                title="Pull into active Library plan"
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-700/80 bg-slate-800/70 px-2.5 py-1 text-[11px] font-medium text-slate-200 transition hover:border-teal-400/50 hover:text-teal-200"
              >
                <span>Pull in</span>
                <ArrowUpRight className="h-3 w-3" />
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
