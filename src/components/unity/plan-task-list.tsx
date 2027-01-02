"use client";

import React, { useState } from "react";
import {
  ArrowUpRight,
  Check,
  Clock,
  Pencil,
  Trash2,
  X,
} from "lucide-react";
import type { PlannedTask } from "@/types/unity";
import { formatDuration } from "@/lib/unity/schedule";
import { TRACK_BADGE_STYLE } from "@/components/unity/category-style";

interface PlanTaskListProps {
  tasks: PlannedTask[];
  emptyMessage?: string;
  onToggleTask?: (taskId: string) => void;
  onPromoteToTomorrow?: (taskId: string) => void;
  onUpdateTask?: (
    taskId: string,
    updates: { title?: string; durationMinutes?: number; slotLabel?: string },
  ) => void;
  onDeleteTask?: (taskId: string) => void;
  compact?: boolean;
}

export function PlanTaskList({
  tasks,
  emptyMessage = "No tasks scheduled yet.",
  onToggleTask,
  onPromoteToTomorrow,
  onUpdateTask,
  onDeleteTask,
  compact = false,
}: PlanTaskListProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState("");
  const [draftMinutes, setDraftMinutes] = useState("");
  const [draftSlot, setDraftSlot] = useState("");

  const startEditing = (task: PlannedTask) => {
    setEditingId(task.id);
    setDraftTitle(task.title);
    setDraftMinutes(String(task.durationMinutes));
    setDraftSlot(task.slotLabel ?? "");
  };

  const cancelEditing = () => {
    setEditingId(null);
    setDraftTitle("");
    setDraftMinutes("");
    setDraftSlot("");
  };

  const saveEdit = (task: PlannedTask) => {
    if (!onUpdateTask) return;
    const title = draftTitle.trim() || task.title;
    const parsedMins = Number(draftMinutes);
    const durationMinutes =
      Number.isFinite(parsedMins) && parsedMins >= 5
        ? Math.min(240, Math.round(parsedMins))
        : task.durationMinutes;
    onUpdateTask(task.id, {
      title,
      durationMinutes,
      slotLabel: draftSlot.trim(),
    });
    cancelEditing();
  };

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
        const isEditing = editingId === task.id;

        if (isEditing) {
          return (
            <li
              key={task.id}
              className="rounded-xl border border-teal-400/45 bg-slate-900/85 p-3 space-y-2.5"
            >
              <input
                type="text"
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") saveEdit(task);
                  if (e.key === "Escape") cancelEditing();
                }}
                aria-label="Task title"
                placeholder="Task title"
                className="w-full rounded-lg border border-slate-700 bg-slate-950/70 px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-teal-400/60 focus:outline-none"
                autoFocus
              />
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-1.5 text-[11px] text-slate-400">
                  <span>Min</span>
                  <input
                    type="number"
                    min={5}
                    max={240}
                    value={draftMinutes}
                    onChange={(e) => setDraftMinutes(e.target.value)}
                    aria-label="Duration in minutes"
                    className="w-16 rounded-lg border border-slate-700 bg-slate-950/70 px-2 py-1 text-xs font-mono text-slate-100 focus:border-teal-400/60 focus:outline-none"
                  />
                </label>
                <label className="flex min-w-0 flex-1 items-center gap-1.5 text-[11px] text-slate-400">
                  <span>Time</span>
                  <input
                    type="text"
                    value={draftSlot}
                    onChange={(e) => setDraftSlot(e.target.value)}
                    placeholder="e.g. 18:30–19:15"
                    aria-label="Time slot"
                    className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950/70 px-2 py-1 text-xs font-mono text-slate-100 placeholder:text-slate-500 focus:border-teal-400/60 focus:outline-none"
                  />
                </label>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => saveEdit(task)}
                    aria-label="Save task changes"
                    className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg bg-teal-500/25 px-2.5 text-[11px] font-medium text-teal-100 transition hover:bg-teal-500/35"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={cancelEditing}
                    aria-label="Cancel editing"
                    className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-slate-700 text-slate-400 transition hover:text-slate-100"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </li>
          );
        }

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
                className={`mt-0.5 flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-md border transition ${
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

            <div className="flex shrink-0 items-center gap-1">
              {onPromoteToTomorrow && (
                <button
                  type="button"
                  onClick={() => onPromoteToTomorrow(task.id)}
                  title="Pull into active Library plan"
                  className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg border border-slate-700/80 bg-slate-800/70 px-2 text-[11px] font-medium text-slate-200 transition hover:border-teal-400/50 hover:text-teal-200"
                >
                  <span>Pull in</span>
                  <ArrowUpRight className="h-3 w-3" />
                </button>
              )}
              {onUpdateTask && (
                <button
                  type="button"
                  onClick={() => startEditing(task)}
                  aria-label={`Edit ${task.title}`}
                  title="Edit task"
                  className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-slate-700/70 bg-slate-800/50 text-slate-300 transition hover:border-teal-400/50 hover:text-teal-200"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
              )}
              {onDeleteTask && (
                <button
                  type="button"
                  onClick={() => onDeleteTask(task.id)}
                  aria-label={`Delete ${task.title}`}
                  title="Delete task"
                  className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-slate-700/70 bg-slate-800/50 text-slate-400 transition hover:border-rose-400/50 hover:text-rose-200"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
