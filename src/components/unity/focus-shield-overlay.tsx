"use client";

import React, { useEffect, useMemo, useState } from "react";
import { ArrowRight, Clock, Lock, ShieldCheck, Sparkles, Wind } from "lucide-react";
import { useStillness } from "@/context/unity-context";
import { formatDuration } from "@/lib/unity/schedule";
import { getRemainingLibraryMinutes, pickFocusShieldTasks } from "@/lib/unity/unity";
import { TRACK_BADGE_STYLE } from "@/components/unity/category-style";

export function FocusShieldOverlay() {
  const {
    state,
    todaySchedule,
    queuedTopics,
    focusShieldOpen,
    closeFocusShield,
    openUnity,
    speakWithUnity,
  } = useStillness();

  const [selectedApp, setSelectedApp] = useState<string | null>(null);

  useEffect(() => {
    if (!focusShieldOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeFocusShield();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [focusShieldOpen, closeFocusShield]);

  const { minutesLeft, inLibraryWindow } = useMemo(
    () =>
      getRemainingLibraryMinutes(
        todaySchedule.libraryStart,
        todaySchedule.libraryEnd,
        todaySchedule.libraryWindowMinutes
      ),
    [todaySchedule.libraryStart, todaySchedule.libraryEnd, todaySchedule.libraryWindowMinutes]
  );

  const recommendedTasks = useMemo(
    () =>
      pickFocusShieldTasks(
        state.latestPlan?.tomorrowPlan ?? [],
        queuedTopics,
        minutesLeft,
        state.settings.currentBookTitle
      ),
    [state.latestPlan, queuedTopics, minutesLeft, state.settings.currentBookTitle]
  );

  if (!focusShieldOpen) return null;

  const handleReturn = () => {
    setSelectedApp(null);
    closeFocusShield();
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-[#070b14]/95 p-4 sm:p-6 backdrop-blur-2xl"
      role="dialog"
      aria-modal="true"
      aria-label="Unity Focus Shield"
    >
      {/* Calm radial ambience */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute left-1/2 top-1/3 -translate-x-1/2 -translate-y-1/2 h-[34rem] w-[34rem] rounded-full bg-indigo-500/10 blur-3xl" />
        <div className="absolute left-1/2 bottom-10 -translate-x-1/2 h-64 w-96 rounded-full bg-teal-500/10 blur-3xl" />
      </div>

      <div className="relative w-full max-w-2xl rounded-3xl border border-slate-700/70 bg-slate-900/80 p-6 sm:p-10 shadow-2xl space-y-7">
        {/* Unity Identity & Calm Breath Cue */}
        <div className="flex flex-col items-center text-center space-y-4">
          <div className="flex h-16 w-16 items-center justify-center rounded-full border border-teal-300/35 bg-gradient-to-br from-indigo-500/20 to-teal-400/20 shadow-inner">
            <Wind className="h-7 w-7 text-teal-200 animate-pulse" />
          </div>

          <div className="inline-flex items-center gap-1.5 rounded-full border border-teal-400/25 bg-teal-500/10 px-3 py-1 text-[11px] font-medium text-teal-200">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>Unity Focus Shield</span>
          </div>

          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-50 max-w-xl leading-snug">
            Pause—here are your remaining tasks you can do right now instead
          </h1>

          <p className="text-xs sm:text-sm text-slate-400 max-w-md">
            Take one slow breath.{" "}
            {inLibraryWindow
              ? `You still have ${formatDuration(minutesLeft)} open inside your Library window.`
              : `Your open focus window has ~${formatDuration(minutesLeft)} ready when you return.`}{" "}
            No guilt — just step gently back into one small anchor.
          </p>
        </div>

        {/* Distracting App Chips */}
        {state.settings.distractingApps.length > 0 && (
          <div className="space-y-2 text-center">
            <div className="text-[11px] uppercase tracking-wider text-slate-500">
              Stepping back from?
            </div>
            <div className="flex flex-wrap justify-center gap-1.5">
              {state.settings.distractingApps.map((app) => {
                const active = selectedApp === app;
                return (
                  <button
                    key={app}
                    type="button"
                    onClick={() => {
                      setSelectedApp(active ? null : app);
                      if (!active) {
                        speakWithUnity(
                          `Closing ${app} is a calm choice, sir. Pick one small task below.`
                        );
                      }
                    }}
                    className={`rounded-full border px-3 py-1 text-xs transition ${
                      active
                        ? "border-rose-300/45 bg-rose-500/15 text-rose-100"
                        : "border-slate-700/80 bg-slate-950/50 text-slate-400 hover:border-slate-500 hover:text-slate-200"
                    }`}
                  >
                    {app}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* 1–2 Tasks That Fit Remaining Minutes */}
        <div className="space-y-3">
          {recommendedTasks.map((task) => {
            const badge = TRACK_BADGE_STYLE[task.track] ?? TRACK_BADGE_STYLE.review;
            return (
              <div
                key={task.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-emerald-400/20 bg-slate-950/65 p-4 sm:p-5"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${badge.className}`}
                    >
                      {badge.label}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] font-mono text-slate-300">
                      <Clock className="h-3 w-3 text-emerald-300" />
                      {formatDuration(task.durationMinutes)}
                    </span>
                  </div>
                  <div className="text-base font-semibold text-slate-50">
                    {task.title}
                  </div>
                  {task.reason && (
                    <p className="text-xs text-slate-400">{task.reason}</p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleReturn}
                  className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-4 py-2 text-xs font-semibold text-emerald-100 hover:bg-emerald-500/25 transition"
                >
                  <span>Start This</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>

        {/* Actions */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2 border-t border-slate-800/80">
          <button
            type="button"
            onClick={() => openUnity("disruption", "later")}
            className="inline-flex items-center gap-1.5 text-xs text-amber-200/85 hover:text-amber-100 transition"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Something came up? Ask Unity to reschedule</span>
          </button>

          <div className="flex items-center gap-3">
            <span className="hidden sm:inline-flex items-center gap-1 text-[11px] text-indigo-200/75">
              <Lock className="h-3 w-3" />
              8h sleep protected
            </span>
            <button
              type="button"
              onClick={handleReturn}
              className="rounded-xl bg-teal-400/90 px-6 py-2.5 text-sm font-semibold text-slate-950 hover:bg-teal-300 transition shadow-sm"
            >
              Return to Task
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
