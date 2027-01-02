"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BatteryLow,
  BatteryMedium,
  BatteryFull,
  BookOpen,
  Check,
  CheckCircle2,
  Loader2,
  Lock,
  MoonStar,
  Sparkles,
  Sun,
} from "lucide-react";
import type { EnergyLevel } from "@/types/unity";
import { useStillness } from "@/context/unity-context";
import { formatDuration, formatFriendlyDate, getDateKeyOffset } from "@/lib/unity/schedule";
import { PlanTaskList } from "@/components/unity/plan-task-list";

const REFLECTION_CHIPS = [
  "Tired after college lab",
  "Got stuck on Symbolic Logic",
  "3h morning meditation felt heavy",
  "Calm deep focus in Library",
  "CSE topics clicked quickly",
  "Protected 8h sleep cleanly",
];

export default function NightCheckInPage() {
  const pathname = usePathname();
  const homeHref = pathname.startsWith("/user/unity") ? "/user/unity" : "/";
  const {
    state,
    hydrated,
    todayKey,
    todaySchedule,
    todayLog,
    queuedTopics,
    aiLoading,
    aiError,
    toggleBlockComplete,
    replanWithAI,
  } = useStillness();

  const [draftEnergy, setDraftEnergy] = useState<EnergyLevel | null>(null);
  const [draftNote, setDraftNote] = useState<string | null>(null);
  const [draftCarryover, setDraftCarryover] = useState<string | null>(null);
  const [draftBookTitle, setDraftBookTitle] = useState<string | null>(null);
  const [draftBookPages, setDraftBookPages] = useState<number | null>(null);
  const [justCompleted, setJustCompleted] = useState(false);

  const energy = draftEnergy ?? todayLog.energy;
  const note = draftNote ?? todayLog.note;
  const carryoverText = draftCarryover ?? todayLog.carryoverTasks.join("\n");
  const bookTitle =
    draftBookTitle ?? (todayLog.bookReading.title || state.settings.currentBookTitle);
  const bookPages = draftBookPages ?? todayLog.bookReading.pagesRead;

  const setEnergy = (val: EnergyLevel) => setDraftEnergy(val);
  const setNote = (val: string | ((prev: string) => string)) =>
    setDraftNote((prev) => {
      const base = prev ?? todayLog.note;
      return typeof val === "function" ? val(base) : val;
    });
  const setCarryoverText = (val: string) => setDraftCarryover(val);
  const setBookTitle = (val: string) => setDraftBookTitle(val);
  const setBookPages = (val: number) => setDraftBookPages(val);

  const appendChip = (chip: string) => {
    setNote((prev) => {
      if (!prev.trim()) return chip;
      if (prev.toLowerCase().includes(chip.toLowerCase())) return prev;
      return `${prev.trim()}. ${chip}`;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setJustCompleted(false);
    const plan = await replanWithAI({
      targetDate: getDateKeyOffset(todayKey, 1),
      todayEnergy: energy,
      todayNote: note,
      carryoverText,
      todayBookTitle: bookTitle,
      todayBookPages: bookPages,
      markCheckInComplete: true,
    });
    if (plan) {
      setJustCompleted(true);
    }
  };

  const activePlan = state.latestPlan;
  const tomorrowKey = getDateKeyOffset(todayKey, 1);

  if (!hydrated) {
    return <div className="h-96 rounded-2xl bg-slate-800/40 animate-pulse" />;
  }

  return (
    <div className="space-y-6">
      <header className="space-y-1.5">
        <div className="inline-flex items-center gap-2 text-xs font-medium text-amber-300/90">
          <MoonStar className="h-3.5 w-3.5" />
          <span>5-Minute Ritual · {formatFriendlyDate(todayKey)}</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-50">
          Night Check-In & Sleep Lock
        </h1>
        <p className="text-sm text-slate-400 max-w-2xl">
          Close the day honestly without judgment. Unity reads the last 7 days, keeps your
          8h sleep strictly locked at{" "}
          <span className="font-mono text-indigo-200">{state.settings.bedtime}</span>, and
          shapes tomorrow&apos;s Library session.
        </p>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-7 space-y-5 rounded-2xl border border-slate-800/90 bg-slate-900/60 p-5 sm:p-6"
        >
          {/* 1. Routine Blocks Recap */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-100">
                1. Routine Completed vs. Missed
              </h2>
              <span className="text-[11px] text-slate-400">
                Tap to toggle honestly
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {todaySchedule.blocks
                .filter((b) => !b.offToday)
                .map((block) => {
                  const done = Boolean(todayLog.completedBlocks[block.id]);
                  return (
                    <button
                      key={block.id}
                      type="button"
                      onClick={() => toggleBlockComplete(block.id)}
                      className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs transition ${
                        done
                          ? "border-teal-400/35 bg-teal-500/10 text-teal-100"
                          : "border-slate-800 bg-slate-950/45 text-slate-400 hover:border-slate-600"
                      }`}
                    >
                      <span
                        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                          done
                            ? "border-teal-200 bg-teal-400 text-slate-950"
                            : "border-slate-600 bg-transparent text-transparent"
                        }`}
                      >
                        <Check className="h-2.5 w-2.5 stroke-[3]" />
                      </span>
                      <span className="truncate">{block.title}</span>
                    </button>
                  );
                })}
            </div>
          </div>

          {/* 2. Energy / Fatigue Rating */}
          <div className="space-y-2.5">
            <h2 className="text-sm font-semibold text-slate-100">
              2. Energy / Fatigue Level
            </h2>
            <div className="grid grid-cols-3 gap-2.5">
              {(
                [
                  {
                    value: "low",
                    label: "Low",
                    desc: "Gentle tomorrow",
                    icon: BatteryLow,
                    active:
                      "border-rose-400/40 bg-rose-500/12 text-rose-100",
                  },
                  {
                    value: "medium",
                    label: "Medium",
                    desc: "Steady pace",
                    icon: BatteryMedium,
                    active:
                      "border-amber-300/40 bg-amber-500/12 text-amber-100",
                  },
                  {
                    value: "high",
                    label: "High",
                    desc: "Deep clarity",
                    icon: BatteryFull,
                    active:
                      "border-emerald-400/40 bg-emerald-500/12 text-emerald-100",
                  },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                const selected = energy === item.value;
                return (
                  <button
                    key={item.value}
                    type="button"
                    onClick={() => setEnergy(item.value)}
                    className={`rounded-xl border p-3 text-left transition ${
                      selected
                        ? item.active
                        : "border-slate-800 bg-slate-950/45 text-slate-400 hover:border-slate-600"
                    }`}
                  >
                    <Icon className="h-4 w-4 mb-1.5" />
                    <div className="text-sm font-semibold">{item.label}</div>
                    <div className="text-[11px] opacity-75">{item.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Short Free-Text Note */}
          <div className="space-y-2.5">
            <h2 className="text-sm font-semibold text-slate-100">
              3. Context Note for Unity
            </h2>
            <textarea
              rows={3}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder='e.g., "Tired after college lab, got stuck on Symbolic Logic quantifiers..."'
              className="w-full rounded-xl border border-slate-700/80 bg-slate-950/60 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-teal-400/60 focus:outline-none"
            />
            <div className="flex flex-wrap gap-1.5">
              {REFLECTION_CHIPS.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => appendChip(chip)}
                  className="rounded-full border border-slate-700/80 bg-slate-800/50 px-2.5 py-1 text-[11px] text-slate-300 transition hover:border-teal-400/40 hover:text-teal-200"
                >
                  + {chip}
                </button>
              ))}
            </div>
          </div>

          {/* 4. Book Reading Progress */}
          <div className="space-y-2.5">
            <h2 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-rose-300" />
              4. Book Reading Progress
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input
                type="text"
                value={bookTitle}
                onChange={(e) => setBookTitle(e.target.value)}
                placeholder="Book title"
                className="sm:col-span-2 rounded-xl border border-slate-700/80 bg-slate-950/60 px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-rose-400/50 focus:outline-none"
              />
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={0}
                  max={500}
                  value={bookPages}
                  onChange={(e) => setBookPages(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full rounded-xl border border-slate-700/80 bg-slate-950/60 px-3 py-2 text-sm font-mono text-slate-100 focus:border-rose-400/50 focus:outline-none"
                />
                <span className="text-xs text-slate-400 shrink-0">pages</span>
              </div>
            </div>
          </div>

          {/* 5. Remaining / Carryover Tasks */}
          <div className="space-y-2.5">
            <h2 className="text-sm font-semibold text-slate-100">
              5. Remaining / Carryover Work
            </h2>
            <textarea
              rows={2}
              value={carryoverText}
              onChange={(e) => setCarryoverText(e.target.value)}
              placeholder="One per line — e.g. Finish Compiler Design LL(1) table, Revise Kant categories..."
              className="w-full rounded-xl border border-slate-700/80 bg-slate-950/60 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-emerald-400/60 focus:outline-none"
            />
            {queuedTopics.length > 0 && (
              <p className="text-[11px] text-emerald-300/85">
                + {queuedTopics.length} queued syllabus topic
                {queuedTopics.length === 1 ? "" : "s"} will also be sent automatically.
              </p>
            )}
          </div>

          {/* Sleep Lock Reassurance & Submit */}
          <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-slate-800">
            <div className="inline-flex items-center gap-2 text-xs text-indigo-200/90">
              <Lock className="h-3.5 w-3.5 text-indigo-300" />
              <span>
                8h Sleep Lock active ({state.settings.bedtime}–{todaySchedule.wakeTime})
              </span>
            </div>
            <button
              type="submit"
              disabled={aiLoading}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-teal-300/40 bg-teal-400/20 px-5 py-2.5 text-sm font-semibold text-teal-50 transition hover:bg-teal-400/30 disabled:opacity-60"
            >
              {aiLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="h-4 w-4" />
              )}
              <span>
                {aiLoading ? "Adapting tomorrow..." : "Complete Check-In & Replan"}
              </span>
            </button>
          </div>

          {aiError && <p className="text-xs text-rose-300">{aiError}</p>}
        </form>

        {/* Right: Adaptive Plan Output */}
        <aside className="lg:col-span-5 space-y-5">
          {justCompleted && (
            <div className="rounded-2xl border border-emerald-400/30 bg-emerald-500/10 p-4 flex items-start gap-3">
              <CheckCircle2 className="h-5 w-5 text-emerald-300 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="text-sm font-semibold text-emerald-100">
                  Check-in saved · Ready for 8h sleep
                </div>
                <p className="text-xs text-emerald-100/80">
                  Tomorrow ({formatFriendlyDate(tomorrowKey)}) is planned inside your open
                  Library window. You can step away from screens now.
                </p>
                <Link
                  href={homeHref}
                  className="inline-block pt-1 text-xs font-medium text-emerald-200 underline underline-offset-4 hover:text-white"
                >
                  View Today timeline
                </Link>
              </div>
            </div>
          )}

          <div className="rounded-2xl border border-slate-800/90 bg-slate-900/60 p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-teal-300" />
                Unity&apos;s Plan for Tomorrow
              </h2>
              {activePlan && (
                <span className="rounded-full border border-slate-700 bg-slate-800/80 px-2 py-0.5 text-[10px] font-mono text-slate-300">
                  {activePlan.source === "gemini" ? "Gemini" : "Rule-based"}
                </span>
              )}
            </div>

            {activePlan ? (
              <>
                <p className="rounded-xl border border-teal-400/20 bg-teal-500/[0.06] p-3.5 text-xs leading-relaxed text-slate-200">
                  {activePlan.coachNote}
                </p>

                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-slate-400">
                    <span>Slotted Library Tasks</span>
                    <span className="font-mono text-slate-300">
                      {formatDuration(
                        activePlan.tomorrowPlan.reduce(
                          (s, t) => s + t.durationMinutes,
                          0
                        )
                      )}
                    </span>
                  </div>
                  <PlanTaskList tasks={activePlan.tomorrowPlan} compact />
                </div>

                <div className="space-y-2 pt-2 border-t border-slate-800">
                  <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-amber-200/90">
                    <Sun className="h-3.5 w-3.5 text-amber-300" />
                    <span>Sunday Overflow Queue ({activePlan.sundayQueue.length})</span>
                  </div>
                  <PlanTaskList
                    tasks={activePlan.sundayQueue}
                    compact
                    emptyMessage="Everything fits tomorrow with room to breathe."
                  />
                </div>
              </>
            ) : (
              <p className="text-xs text-slate-400 leading-relaxed">
                Submit tonight&apos;s reflection to receive a calm coach note, a time-boxed
                Library study list, and a Sunday overflow queue.
              </p>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
