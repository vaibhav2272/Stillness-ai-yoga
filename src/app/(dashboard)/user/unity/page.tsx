"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  AlertCircle,
  BookOpen,
  CalendarDays,
  Check,
  ChevronRight,
  Clock,
  Footprints,
  GraduationCap,
  Loader2,
  Lock,
  Moon,
  MoonStar,
  RefreshCw,
  ShowerHead,
  Sparkles,
  Sun,
  Utensils,
  Wind,
  Dumbbell,
} from "lucide-react";
import type { BlockId, DayMode } from "@/types/unity";
import { useStillness } from "@/context/unity-context";
import { formatDuration, formatFriendlyDate, getDateKeyOffset } from "@/lib/unity/schedule";
import { CATEGORY_STYLE, TRACK_BADGE_STYLE } from "@/components/unity/category-style";
import { PlanTaskList } from "@/components/unity/plan-task-list";

function BlockIcon({ id, className }: { id: BlockId; className?: string }) {
  switch (id) {
    case "sleep":
      return <Moon className={className} />;
    case "bath-1":
    case "bath-2":
      return <ShowerHead className={className} />;
    case "exercise":
      return <Dumbbell className={className} />;
    case "meditation":
      return <Wind className={className} />;
    case "meal-1":
    case "meal-2":
      return <Utensils className={className} />;
    case "college":
      return <GraduationCap className={className} />;
    case "commute-library":
    case "commute-home":
      return <Footprints className={className} />;
    case "library":
      return <BookOpen className={className} />;
    case "night-checkin":
      return <MoonStar className={className} />;
  }
}

export default function TodayPage() {
  const pathname = usePathname();
  const unityBase = pathname.startsWith("/user/unity") ? "/user/unity" : "/unity";
  const {
    state,
    hydrated,
    todayKey,
    activeDayMode,
    isAutoSunday,
    isManualOverride,
    todaySchedule,
    todayLog,
    streaks,
    queuedTopics,
    aiLoading,
    aiError,
    geminiStatus,
    updateSettings,
    setManualDayMode,
    toggleBlockComplete,
    updateBookReading,
    togglePlannedTaskComplete,
    moveSundayTaskToTomorrow,
    replanWithAI,
    openUnity,
    openFocusShield,
  } = useStillness();

  const [replanFeedback, setReplanFeedback] = useState<string | null>(null);

  const completedCount = todaySchedule.blocks.filter((b) =>
    b.offToday ? false : Boolean(todayLog.completedBlocks[b.id])
  ).length;
  const activeBlockCount = todaySchedule.blocks.filter((b) => !b.offToday).length;
  const progressPct =
    activeBlockCount > 0 ? Math.round((completedCount / activeBlockCount) * 100) : 0;

  const handleReplan = async () => {
    setReplanFeedback(null);
    const plan = await replanWithAI({
      targetDate: activeDayMode === "sunday" ? todayKey : getDateKeyOffset(todayKey, 1),
    });
    if (plan) {
      setReplanFeedback(
        plan.source === "gemini"
          ? "Updated with live Gemini adaptive planning."
          : "Updated with calm rule-based adaptive scheduler."
      );
    }
  };

  const applySuggestedMeditation = () => {
    const sug = state.latestPlan?.suggestedMeditation;
    if (!sug) return;
    updateSettings({
      ...(sug.minutes ? { meditationMinutes: sug.minutes } : {}),
      ...(sug.mode ? { meditationMode: sug.mode } : {}),
    });
  };

  const setDayModeChoice = (choice: "auto" | DayMode) => {
    setManualDayMode(choice === "auto" ? null : choice);
  };

  const activePlan = state.latestPlan;

  if (!hydrated) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-24 rounded-2xl bg-slate-800/40" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-24 rounded-2xl bg-slate-800/40" />
          ))}
        </div>
        <div className="h-96 rounded-2xl bg-slate-800/40" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Calm Header & Day-Mode Switcher */}
      <section className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-2 text-xs font-medium text-teal-300/90">
            <CalendarDays className="h-3.5 w-3.5" />
            <span>{formatFriendlyDate(todayKey)}</span>
            <span className="text-slate-600">·</span>
            <span className="text-slate-400">
              {isManualOverride
                ? "Manual mode override"
                : isAutoSunday
                  ? "Auto-detected Sunday"
                  : "Auto-detected Mon–Sat"}
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-50">
            Protect stillness first, then study deeply.
          </h1>
          <p className="text-sm text-slate-400 max-w-2xl">
            Your exact 12-block daily rhythm — 8h sleep locked, meals, baths & commutes
            protected, and the open Library window adapted to your last 7 days.
          </p>
        </div>

        {/* Auto / College / Sunday Toggle */}
        <div className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-800 bg-slate-900/70 p-1 self-start lg:self-auto">
          {(
            [
              { key: "auto", label: "Auto" },
              { key: "college", label: "College Day" },
              { key: "sunday", label: "Sunday Open" },
            ] as const
          ).map((opt) => {
            const selected =
              opt.key === "auto"
                ? !isManualOverride
                : isManualOverride && activeDayMode === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => setDayModeChoice(opt.key)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  selected
                    ? opt.key === "sunday" || (opt.key === "auto" && activeDayMode === "sunday")
                      ? "bg-teal-500/20 text-teal-100 border border-teal-400/30"
                      : "bg-slate-800 text-slate-50 border border-slate-700"
                    : "text-slate-400 hover:text-slate-200 border border-transparent"
                }`}
              >
                {opt.key === "sunday" ? (
                  <Sun className="h-3.5 w-3.5 text-amber-300" />
                ) : opt.key === "college" ? (
                  <GraduationCap className="h-3.5 w-3.5 text-slate-300" />
                ) : null}
                {opt.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* Key Anchor Stats */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-indigo-400/20 bg-indigo-500/[0.08] p-4">
          <div className="flex items-center justify-between text-xs text-indigo-200/80">
            <span>Sleep Lock</span>
            <Lock className="h-3.5 w-3.5 text-indigo-300" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-xl font-semibold text-indigo-100">8h strict</span>
            <span className="text-xs font-mono text-indigo-200/70">
              {state.settings.bedtime}–{todaySchedule.wakeTime}
            </span>
          </div>
          <div className="mt-1 text-[11px] text-indigo-200/65">
            Streak: {streaks.sleepStreak} day{streaks.sleepStreak === 1 ? "" : "s"}
          </div>
        </div>

        <div className="rounded-2xl border border-teal-400/20 bg-teal-500/[0.07] p-4">
          <div className="flex items-center justify-between text-xs text-teal-200/85">
            <span>Meditation</span>
            <Wind className="h-3.5 w-3.5 text-amber-300/90" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-xl font-semibold text-teal-50">
              {formatDuration(state.settings.meditationMinutes)}
            </span>
            <span className="text-xs text-teal-200/75 capitalize">
              {state.settings.meditationMode === "split" ? "Split AM/PM" : "Single AM"}
            </span>
          </div>
          <div className="mt-1 text-[11px] text-teal-200/65">
            Streak: {streaks.meditationStreak} day{streaks.meditationStreak === 1 ? "" : "s"}
          </div>
        </div>

        <div className="rounded-2xl border border-emerald-400/20 bg-emerald-500/[0.06] p-4">
          <div className="flex items-center justify-between text-xs text-emerald-200/85">
            <span>Library Window</span>
            <BookOpen className="h-3.5 w-3.5 text-emerald-300" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-xl font-semibold text-emerald-50">
              {formatDuration(todaySchedule.libraryWindowMinutes)}
            </span>
            <span className="text-xs font-mono text-emerald-200/70">
              {todaySchedule.libraryStart}–{todaySchedule.libraryEnd}
            </span>
          </div>
          <div className="mt-1 text-[11px] text-emerald-200/65">
            {formatDuration(todaySchedule.totalStudyMinutes)} study ·{" "}
            {formatDuration(todaySchedule.totalBookMinutes)} book
          </div>
        </div>

        <div className="rounded-2xl border border-slate-700/60 bg-slate-900/60 p-4">
          <div className="flex items-center justify-between text-xs text-slate-300">
            <span>Today&apos;s Rhythm</span>
            <span className="font-mono text-slate-400">
              {completedCount}/{activeBlockCount}
            </span>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-xl font-semibold text-slate-50">{progressPct}%</span>
            <span className="text-xs text-slate-400">
              {todayLog.bookReading.pagesRead} pages read
            </span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full rounded-full bg-gradient-to-r from-indigo-400 via-teal-400 to-emerald-400 transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      </section>

      {/* AI Coach Banner */}
      <section className="rounded-2xl border border-slate-800/90 bg-slate-900/65 p-4 sm:p-5 backdrop-blur-sm">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="space-y-2 min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-teal-400/25 bg-teal-500/10 px-2.5 py-0.5 text-[11px] font-medium text-teal-200">
                <Sparkles className="h-3 w-3" />
                Unity Briefing
              </span>
              {activePlan ? (
                <span className="rounded-full border border-slate-700 bg-slate-800/80 px-2 py-0.5 text-[10px] font-mono text-slate-300">
                  {activePlan.source === "gemini"
                    ? `Gemini · ${activePlan.modelUsed ?? "live"}`
                    : "Unity rule-based engine"}
                </span>
              ) : (
                <span className="rounded-full border border-slate-700/80 bg-slate-800/50 px-2 py-0.5 text-[10px] text-slate-400">
                  {geminiStatus?.configured
                    ? "Gemini key ready"
                    : "Smart fallback active (add GEMINI_API_KEY anytime)"}
                </span>
              )}
              <span className="inline-flex items-center gap-1 text-[10px] text-indigo-300/90">
                <Lock className="h-2.5 w-2.5" />
                8h sleep never reduced
              </span>
            </div>

            <p className="text-sm leading-relaxed text-slate-200">
              {activePlan
                ? activePlan.coachNote
                : 'Open your Morning Briefing with Unity (or say "Unity" when wake-word listening is on) to confirm today\'s Library tasks while keeping your 8h sleep locked.'}
            </p>

            {activePlan && activePlan.adjustments.length > 0 && (
              <ul className="flex flex-wrap gap-1.5 pt-1">
                {activePlan.adjustments.map((adj, idx) => (
                  <li
                    key={idx}
                    className="rounded-lg border border-slate-800 bg-slate-950/50 px-2.5 py-1 text-[11px] text-slate-300"
                  >
                    {adj}
                  </li>
                ))}
              </ul>
            )}

            {activePlan?.suggestedMeditation && (
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/25 bg-amber-500/[0.07] px-3 py-2">
                <p className="text-xs text-amber-100/90">
                  <span className="font-semibold">Stillness suggestion:</span>{" "}
                  {activePlan.suggestedMeditation.reason}
                </p>
                <button
                  type="button"
                  onClick={applySuggestedMeditation}
                  className="rounded-lg border border-amber-300/35 bg-amber-400/15 px-2.5 py-1 text-[11px] font-medium text-amber-100 transition hover:bg-amber-400/25"
                >
                  Apply suggestion
                </button>
              </div>
            )}

            {aiError && (
              <div className="flex items-center gap-1.5 text-xs text-rose-300">
                <AlertCircle className="h-3.5 w-3.5" />
                {aiError}
              </div>
            )}
            {replanFeedback && !aiError && (
              <div className="text-xs text-teal-300/90">{replanFeedback}</div>
            )}
          </div>

          <div className="flex flex-wrap sm:flex-col items-center sm:items-end gap-2 shrink-0">
            <button
              type="button"
              onClick={() => openUnity("briefing", "morning")}
              className="inline-flex items-center gap-2 rounded-xl border border-teal-300/40 bg-teal-500/20 px-4 py-2 text-xs font-semibold text-teal-50 transition hover:bg-teal-500/30"
            >
              <Sparkles className="h-3.5 w-3.5 text-teal-200" />
              <span>Morning Briefing</span>
            </button>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => openUnity("disruption", "later")}
                className="rounded-xl border border-amber-300/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-medium text-amber-100 hover:bg-amber-500/20 transition"
              >
                Something Came Up
              </button>
              <button
                type="button"
                onClick={openFocusShield}
                className="rounded-xl border border-rose-400/25 bg-rose-500/10 px-2.5 py-1.5 text-[11px] font-medium text-rose-200 hover:bg-rose-500/20 transition"
              >
                Distracted
              </button>
            </div>
            <button
              type="button"
              onClick={handleReplan}
              disabled={aiLoading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-800/60 px-3 py-1.5 text-[11px] font-medium text-slate-300 transition hover:text-slate-50 hover:border-slate-600 disabled:opacity-60"
            >
              {aiLoading ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <RefreshCw className="h-3 w-3" />
              )}
              <span>{aiLoading ? "Replanning..." : "Replan with Unity"}</span>
            </button>
          </div>
        </div>
      </section>

      {/* Main Split: 12-Block Exact Timeline + Sunday Overflow Side Rail */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <section className="xl:col-span-8 space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Non-Negotiable Daily Sequence (1–12)
            </h2>
            <span className="text-[11px] text-slate-500">
              Click checkbox as you complete each anchor
            </span>
          </div>

          <ol className="space-y-2.5">
            {todaySchedule.blocks.map((block) => {
              const style = CATEGORY_STYLE[block.category];
              const isDone = Boolean(todayLog.completedBlocks[block.id]);

              return (
                <li
                  key={block.id}
                  className={`relative overflow-hidden rounded-2xl border transition ${
                    block.offToday
                      ? "bg-slate-900/30 border-slate-800/70 opacity-65"
                      : isDone
                        ? style.cardDone
                        : style.card
                  }`}
                >
                  {/* Vertical category accent */}
                  <div
                    className={`absolute left-0 top-0 bottom-0 w-1 ${
                      block.offToday ? "bg-slate-700/60" : style.accentBar
                    }`}
                  />

                  <div className="p-4 pl-5 space-y-3">
                    <div className="flex items-start gap-3.5">
                      {/* Completion toggle */}
                      <button
                        type="button"
                        disabled={block.offToday}
                        onClick={() => toggleBlockComplete(block.id)}
                        aria-label={`Mark ${block.title} as ${isDone ? "incomplete" : "complete"}`}
                        className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border transition ${
                          block.offToday
                            ? "border-slate-700/60 bg-slate-900/60 cursor-not-allowed text-slate-600"
                            : isDone
                              ? style.checkActive
                              : "border-slate-600/80 bg-slate-950/40 text-transparent hover:border-slate-400"
                        }`}
                      >
                        <Check className="h-3.5 w-3.5 stroke-[3]" />
                      </button>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-[11px] text-slate-500">
                              {String(block.order).padStart(2, "0")}
                            </span>
                            <BlockIcon
                              id={block.id}
                              className={`h-4 w-4 ${
                                block.category === "sleep"
                                  ? "text-indigo-300"
                                  : block.category === "meditation"
                                    ? "text-teal-300"
                                    : block.category === "syllabus"
                                      ? "text-emerald-300"
                                      : block.category === "checkin"
                                        ? "text-amber-300"
                                        : "text-slate-400"
                              }`}
                            />
                            <h3
                              className={`text-sm sm:text-[15px] font-semibold ${
                                isDone && !block.offToday
                                  ? "text-slate-300 line-through decoration-slate-500/70"
                                  : "text-slate-50"
                              }`}
                            >
                              {block.title}
                            </h3>

                            {block.locked && !block.offToday && (
                              <span
                                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium ${style.badge}`}
                              >
                                <Lock className="h-2.5 w-2.5" />
                                {block.id === "sleep" ? "Strict 8h Lock" : "Fixed"}
                              </span>
                            )}

                            {block.offToday && (
                              <span className="rounded-full border border-teal-400/25 bg-teal-500/10 px-2 py-0.5 text-[10px] font-medium text-teal-200">
                                OFF · Sunday Open Day
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-2 font-mono text-xs text-slate-300 shrink-0">
                            {!block.offToday && (
                              <>
                                <span>
                                  {block.startTime}–{block.endTime}
                                </span>
                                <span className="rounded-md bg-slate-950/50 px-1.5 py-0.5 text-[11px] text-slate-400 border border-slate-800">
                                  {formatDuration(block.durationMinutes)}
                                </span>
                              </>
                            )}
                            {block.offToday && (
                              <span className="text-slate-500">0m</span>
                            )}
                          </div>
                        </div>

                        <p className="mt-1 text-xs text-slate-400">{block.subtitle}</p>

                        {/* Gentle time-math hint if single 3h meditation exceeds 08:00 anchor */}
                        {block.note && (
                          <div className="mt-2 flex items-start gap-1.5 rounded-lg border border-amber-400/20 bg-amber-500/[0.07] px-2.5 py-1.5 text-[11px] text-amber-200/90">
                            <Clock className="h-3.5 w-3.5 shrink-0 mt-0.5 text-amber-300" />
                            <span>{block.note}</span>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Inline Controls for Exercise (10–30m) */}
                    {block.id === "exercise" && (
                      <div className="pl-9 flex flex-wrap items-center gap-2">
                        <span className="text-[11px] text-slate-400">Duration:</span>
                        {[10, 15, 20, 25, 30].map((mins) => (
                          <button
                            key={mins}
                            type="button"
                            onClick={() => updateSettings({ exerciseMinutes: mins })}
                            className={`rounded-lg px-2.5 py-1 text-[11px] font-medium font-mono border transition ${
                              state.settings.exerciseMinutes === mins
                                ? "bg-slate-200 text-slate-950 border-slate-100"
                                : "bg-slate-950/40 text-slate-300 border-slate-700/80 hover:border-slate-500"
                            }`}
                          >
                            {mins}m
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Inline Controls for Meditation (2–3h + Single / Split AM/PM) */}
                    {block.id === "meditation" && (
                      <div className="pl-9 space-y-2">
                        <div className="flex flex-wrap items-center gap-3">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[11px] text-slate-400">Total:</span>
                            {[
                              { mins: 120, label: "2h" },
                              { mins: 150, label: "2.5h" },
                              { mins: 180, label: "3h" },
                            ].map((opt) => (
                              <button
                                key={opt.mins}
                                type="button"
                                onClick={() =>
                                  updateSettings({ meditationMinutes: opt.mins })
                                }
                                className={`rounded-lg px-2.5 py-1 text-[11px] font-medium font-mono border transition ${
                                  state.settings.meditationMinutes === opt.mins
                                    ? "bg-teal-400/90 text-slate-950 border-teal-200"
                                    : "bg-slate-950/40 text-teal-100/80 border-teal-400/20 hover:border-teal-400/50"
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>

                          <div className="flex items-center gap-1 rounded-lg border border-teal-400/20 bg-slate-950/45 p-0.5">
                            <button
                              type="button"
                              onClick={() => updateSettings({ meditationMode: "single" })}
                              className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                                state.settings.meditationMode === "single"
                                  ? "bg-teal-500/25 text-teal-100"
                                  : "text-slate-400 hover:text-slate-200"
                              }`}
                            >
                              Single Morning
                            </button>
                            <button
                              type="button"
                              onClick={() => updateSettings({ meditationMode: "split" })}
                              className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                                state.settings.meditationMode === "split"
                                  ? "bg-amber-400/20 text-amber-100"
                                  : "text-slate-400 hover:text-slate-200"
                              }`}
                            >
                              Split AM/PM
                            </button>
                          </div>
                        </div>

                        {block.splitDetail && (
                          <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-teal-200/85">
                            <span className="rounded-md border border-teal-400/25 bg-teal-500/10 px-2 py-0.5">
                              AM {block.splitDetail.amStart}–{block.splitDetail.amEnd} (
                              {formatDuration(block.splitDetail.amMinutes)})
                            </span>
                            <span className="rounded-md border border-amber-400/25 bg-amber-500/10 px-2 py-0.5 text-amber-100">
                              PM {block.splitDetail.pmStart}–{block.splitDetail.pmEnd} (
                              {formatDuration(block.splitDetail.pmMinutes)})
                            </span>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Inline Controls for Meal 1 (25–30m) */}
                    {block.id === "meal-1" && (
                      <div className="pl-9 flex flex-wrap items-center gap-2">
                        <span className="text-[11px] text-slate-400">Duration:</span>
                        {[25, 30].map((mins) => (
                          <button
                            key={mins}
                            type="button"
                            onClick={() => updateSettings({ meal1Minutes: mins })}
                            className={`rounded-lg px-2.5 py-1 text-[11px] font-medium font-mono border transition ${
                              state.settings.meal1Minutes === mins
                                ? "bg-slate-200 text-slate-950 border-slate-100"
                                : "bg-slate-950/40 text-slate-300 border-slate-700/80 hover:border-slate-500"
                            }`}
                          >
                            {mins}m
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Embedded Adaptive Plan + Book Reading inside Library Session */}
                    {block.id === "library" && (
                      <div className="pl-0 sm:pl-9 pt-1 space-y-4">
                        {/* Slotted AI Tasks */}
                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300/90">
                              Slotted Study Plan ({formatDuration(todaySchedule.libraryWindowMinutes)} window)
                            </span>
                            <Link
                              href={`${unityBase}/syllabus`}
                              className="text-[11px] text-emerald-300/80 hover:text-emerald-200 transition"
                            >
                              Queue from Syllabus →
                            </Link>
                          </div>

                          <PlanTaskList
                            tasks={activePlan?.tomorrowPlan ?? []}
                            compact
                            onToggleTask={togglePlannedTaskComplete}
                            emptyMessage="No adaptive tasks slotted yet. Click 'Replan with AI' above to fill this Library window cleanly."
                          />
                        </div>

                        {/* Warm Rose Book Reading Card */}
                        <div className="rounded-xl border border-rose-400/20 bg-rose-500/[0.07] p-3.5 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 text-xs font-semibold text-rose-200">
                              <BookOpen className="h-3.5 w-3.5 text-rose-300" />
                              <span>Book Reading Window</span>
                            </div>
                            <span className="text-[11px] font-mono text-rose-200/80">
                              Target {state.settings.dailyBookPagesTarget} pages ·{" "}
                              {formatDuration(todaySchedule.totalBookMinutes)}
                            </span>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <input
                              type="text"
                              value={todayLog.bookReading.title}
                              onChange={(e) =>
                                updateBookReading(
                                  e.target.value,
                                  todayLog.bookReading.pagesRead
                                )
                              }
                              placeholder="Current book title"
                              className="sm:col-span-2 rounded-lg border border-rose-400/20 bg-slate-950/50 px-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-rose-300/60 focus:outline-none"
                            />
                            <div className="flex items-center gap-1.5">
                              <input
                                type="number"
                                min={0}
                                max={500}
                                value={todayLog.bookReading.pagesRead}
                                onChange={(e) =>
                                  updateBookReading(
                                    todayLog.bookReading.title,
                                    Number(e.target.value)
                                  )
                                }
                                className="w-full rounded-lg border border-rose-400/20 bg-slate-950/50 px-2.5 py-1.5 text-xs font-mono text-slate-100 focus:border-rose-300/60 focus:outline-none"
                              />
                              <span className="text-[11px] text-rose-200/80 shrink-0">
                                pages
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Quick Link inside Night Check-In */}
                    {block.id === "night-checkin" && (
                      <div className="pl-9">
                        <Link
                          href={`${unityBase}/check-in`}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300/30 bg-amber-400/10 px-3 py-1.5 text-xs font-medium text-amber-100 transition hover:bg-amber-400/20"
                        >
                          <MoonStar className="h-3.5 w-3.5" />
                          <span>
                            {todayLog.checkInCompleted
                              ? "Review tonight's check-in"
                              : "Start 5m Night Check-In"}
                          </span>
                          <ChevronRight className="h-3.5 w-3.5" />
                        </Link>
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        </section>

        {/* Right Rail: Queued Syllabus Topics + Sunday Overflow Queue */}
        <aside className="xl:col-span-4 space-y-5 xl:sticky xl:top-24">
          {/* Queued from Syllabus */}
          <div className="rounded-2xl border border-emerald-400/15 bg-slate-900/60 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-slate-100">
                  Queued for Library
                </h2>
                <p className="text-[11px] text-slate-400">
                  Fed directly into /api/ai-plan
                </p>
              </div>
              <Link
                href={`${unityBase}/syllabus`}
                className="rounded-lg border border-emerald-400/25 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-200 hover:bg-emerald-500/20 transition"
              >
                Open Syllabus
              </Link>
            </div>

            {queuedTopics.length === 0 ? (
              <p className="text-xs text-slate-400 rounded-xl border border-dashed border-slate-700/70 bg-slate-950/30 p-3">
                No topics queued yet. Open Syllabus and click{" "}
                <span className="text-emerald-300 font-medium">Queue for Library</span>{" "}
                on any topic.
              </p>
            ) : (
              <ul className="space-y-2">
                {queuedTopics.map((qt) => {
                  const badge = TRACK_BADGE_STYLE[qt.trackId];
                  return (
                    <li
                      key={qt.id}
                      className="rounded-xl border border-slate-800 bg-slate-950/45 p-2.5 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${badge.className}`}
                        >
                          {qt.subjectName}
                        </span>
                      </div>
                      <p className="text-xs text-slate-200 leading-snug">{qt.title}</p>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Sunday Overflow Queue */}
          <div className="rounded-2xl border border-slate-800/90 bg-slate-900/60 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-slate-100 flex items-center gap-1.5">
                  <Sun className="h-4 w-4 text-amber-300" />
                  Sunday Overflow Queue
                </h2>
                <p className="text-[11px] text-slate-400">
                  Parked here so weekdays stay calm
                </p>
              </div>
              <span className="rounded-full bg-slate-800 border border-slate-700 px-2 py-0.5 text-[11px] font-mono text-slate-300">
                {activePlan?.sundayQueue.length ?? 0}
              </span>
            </div>

            <PlanTaskList
              tasks={activePlan?.sundayQueue ?? []}
              compact
              onPromoteToTomorrow={moveSundayTaskToTomorrow}
              emptyMessage="Nothing overflowing yet. Whenever a College Day is tight, AI moves extra tasks gently into Sunday."
            />
          </div>

          {/* Quick Color Legend */}
          <div className="rounded-2xl border border-slate-800/70 bg-slate-900/40 p-4 space-y-2.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Stillness Palette
            </div>
            <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-400">
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-indigo-400" />
                <span>Sleep (8h Lock)</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-teal-400" />
                <span>Meditation</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
                <span>9+ CGPA / Syllabus</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-rose-400" />
                <span>Book Reading</span>
              </div>
              <div className="flex items-center gap-2 col-span-2">
                <span className="h-2.5 w-2.5 rounded-full bg-slate-400" />
                <span>College, Baths, Meals & Commutes</span>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
