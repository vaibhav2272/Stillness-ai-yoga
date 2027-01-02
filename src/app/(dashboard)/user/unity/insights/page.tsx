"use client";

import React, { useMemo } from "react";
import {
  BookOpen,
  Database,
  Flame,
  LineChart,
  Lock,
  Moon,
  Sparkles,
  Trash2,
  Wind,
} from "lucide-react";
import type { BlockId, TrackId } from "@/types/unity";
import { useStillness } from "@/context/unity-context";
import { TRACK_META } from "@/lib/unity/defaults";
import { analyzeRecentLogs } from "@/lib/unity/scheduler";
import { TRACK_COLOR_BAR } from "@/components/unity/category-style";

const KEY_BLOCKS: Array<{ id: BlockId; label: string }> = [
  { id: "sleep", label: "Sleep (8h Lock)" },
  { id: "meditation", label: "Meditation" },
  { id: "exercise", label: "Exercise / Yoga" },
  { id: "library", label: "Library Session" },
  { id: "meal-1", label: "Meal 1" },
  { id: "meal-2", label: "Meal 2" },
  { id: "night-checkin", label: "Night Check-In" },
];

export default function InsightsPage() {
  const {
    state,
    hydrated,
    todayKey,
    todaySchedule,
    streaks,
    queuedTopics,
    loadSampleLogs,
    clearLogs,
  } = useStillness();

  const sortedLogs = useMemo(
    () => [...state.logs].sort((a, b) => b.date.localeCompare(a.date)),
    [state.logs]
  );

  const last7 = useMemo(() => sortedLogs.slice(0, 7).reverse(), [sortedLogs]);

  const analysis = useMemo(() => {
    return analyzeRecentLogs({
      targetDate: todayKey,
      targetDayMode: todaySchedule.dayMode,
      libraryWindowMinutes: todaySchedule.libraryWindowMinutes,
      libraryStart: todaySchedule.libraryStart,
      libraryEnd: todaySchedule.libraryEnd,
      settings: state.settings,
      recentLogs: state.logs,
      subjects: state.subjects,
      queuedTopics,
      carryoverText: "",
    });
  }, [queuedTopics, state.logs, state.settings, state.subjects, todayKey, todaySchedule]);

  const totalBookPages = useMemo(
    () => state.logs.reduce((sum, l) => sum + (l.bookReading?.pagesRead || 0), 0),
    [state.logs]
  );

  const blockAdherence = useMemo(() => {
    const windowLogs = last7;
    return KEY_BLOCKS.map((kb) => {
      if (windowLogs.length === 0) return { ...kb, done: 0, total: 0, pct: 0 };
      const done = windowLogs.filter((l) => Boolean(l.completedBlocks[kb.id])).length;
      return {
        ...kb,
        done,
        total: windowLogs.length,
        pct: Math.round((done / windowLogs.length) * 100),
      };
    });
  }, [last7]);

  const detectedPatterns = useMemo(() => {
    const items: string[] = [];
    if (analysis.logCount === 0) {
      return [
        "Log your first Night Check-In (or load the 7-day sample logs below) to see AI pattern detection in action.",
      ];
    }
    if (analysis.weekday3hMisses >= 2) {
      items.push(
        `3h weekday meditation was missed ${analysis.weekday3hMisses} times — the AI recommends Split AM/PM or lowering to 2h on college days.`
      );
    } else if (analysis.medRate >= 0.8) {
      items.push(
        `Strong stillness rhythm: ${Math.round(analysis.medRate * 100)}% meditation adherence across the last ${analysis.logCount} logged days.`
      );
    }
    if (analysis.fatigueSignal) {
      items.push(
        "Fatigue cues detected (low energy ratings or tired/lab notes). Tomorrow's Library block softens instead of cutting 8h sleep."
      );
    }
    if (analysis.stuckSignal) {
      items.push(
        "Friction notes detected around difficult concepts (e.g., Symbolic Logic). AI allocates shorter, focused blocks with calm buffers."
      );
    }
    if (analysis.trackStats.cse.pct - analysis.trackStats.philosophy.pct >= 0.1) {
      items.push(
        "CSE topics are moving ahead of Philosophy (XH-C4). AI rebalances extra Library minutes toward Philosophy."
      );
    }
    if (analysis.avgBookPages > 0) {
      items.push(
        `Consistent evening reading pace: averaging ${analysis.avgBookPages} pages/day.`
      );
    }
    return items.length > 0
      ? items
      : ["Steady rhythm detected — no stressful imbalances across the last 7 days."];
  }, [analysis]);

  if (!hydrated) {
    return <div className="h-96 rounded-2xl bg-slate-800/40 animate-pulse" />;
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-2 text-xs font-medium text-teal-300/90">
            <LineChart className="h-3.5 w-3.5" />
            <span>Rolling 7–14 Day Behavior & Context Log</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-50">
            Insights & Stillness Streaks
          </h1>
          <p className="text-sm text-slate-400 max-w-2xl">
            See the exact patterns Unity learns from — without noisy charts or guilt.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadSampleLogs}
            className="inline-flex items-center gap-1.5 rounded-xl border border-teal-400/30 bg-teal-500/12 px-3 py-1.5 text-xs font-medium text-teal-100 hover:bg-teal-500/20 transition"
          >
            <Database className="h-3.5 w-3.5" />
            <span>Load 7-day sample logs</span>
          </button>
          {state.logs.length > 0 && (
            <button
              type="button"
              onClick={clearLogs}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/60 px-3 py-1.5 text-xs font-medium text-slate-400 hover:border-rose-400/40 hover:text-rose-200 transition"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Clear logs</span>
            </button>
          )}
        </div>
      </header>

      {/* Streak Cards */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-indigo-400/20 bg-indigo-500/[0.08] p-4">
          <div className="flex items-center justify-between text-xs text-indigo-200/85">
            <span>Sleep Streak</span>
            <Moon className="h-4 w-4 text-indigo-300" />
          </div>
          <div className="mt-2 text-2xl font-semibold text-indigo-50 font-mono">
            {streaks.sleepStreak}d
          </div>
          <div className="mt-1 inline-flex items-center gap-1 text-[11px] text-indigo-200/65">
            <Lock className="h-2.5 w-2.5" />
            Strict 8h protected
          </div>
        </div>

        <div className="rounded-2xl border border-teal-400/20 bg-teal-500/[0.07] p-4">
          <div className="flex items-center justify-between text-xs text-teal-200/85">
            <span>Meditation Streak</span>
            <Wind className="h-4 w-4 text-amber-300/90" />
          </div>
          <div className="mt-2 text-2xl font-semibold text-teal-50 font-mono">
            {streaks.meditationStreak}d
          </div>
          <div className="mt-1 text-[11px] text-teal-200/65">
            {Math.round(analysis.medRate * 100)}% last 7-day rate
          </div>
        </div>

        <div className="rounded-2xl border border-emerald-400/20 bg-emerald-500/[0.06] p-4">
          <div className="flex items-center justify-between text-xs text-emerald-200/85">
            <span>Library Streak</span>
            <Flame className="h-4 w-4 text-emerald-300" />
          </div>
          <div className="mt-2 text-2xl font-semibold text-emerald-50 font-mono">
            {streaks.libraryStreak}d
          </div>
          <div className="mt-1 text-[11px] text-emerald-200/65">
            Check-in streak: {streaks.checkInStreak}d
          </div>
        </div>

        <div className="rounded-2xl border border-rose-400/20 bg-rose-500/[0.07] p-4">
          <div className="flex items-center justify-between text-xs text-rose-200/85">
            <span>Pages Read</span>
            <BookOpen className="h-4 w-4 text-rose-300" />
          </div>
          <div className="mt-2 text-2xl font-semibold text-rose-50 font-mono">
            {totalBookPages}
          </div>
          <div className="mt-1 text-[11px] text-rose-200/65">
            Avg {analysis.avgBookPages} pages/day
          </div>
        </div>
      </section>

      {/* AI-Detected Patterns + Track Balance */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-7 rounded-2xl border border-slate-800/90 bg-slate-900/60 p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-teal-300" />
            Patterns Unity Detected (Last 7 Days)
          </h2>
          <ul className="space-y-2">
            {detectedPatterns.map((p, idx) => (
              <li
                key={idx}
                className="rounded-xl border border-slate-800 bg-slate-950/45 px-3.5 py-2.5 text-xs leading-relaxed text-slate-200"
              >
                {p}
              </li>
            ))}
          </ul>

          {/* 7-Day Energy Rhythm */}
          <div className="pt-3 border-t border-slate-800 space-y-2.5">
            <div className="text-xs font-medium text-slate-300">
              7-Day Energy Rhythm
            </div>
            {last7.length === 0 ? (
              <p className="text-xs text-slate-500">No check-in energy logs yet.</p>
            ) : (
              <div className="grid grid-cols-7 gap-2">
                {last7.map((log) => {
                  const barHeight =
                    log.energy === "high"
                      ? "h-16 bg-emerald-400/75"
                      : log.energy === "medium"
                        ? "h-10 bg-amber-300/70"
                        : "h-5 bg-rose-400/70";
                  return (
                    <div
                      key={log.date}
                      title={`${log.date}: ${log.energy} energy — ${log.note || "No note"}`}
                      className="flex flex-col items-center gap-1.5"
                    >
                      <div className="flex h-16 w-full items-end justify-center rounded-lg bg-slate-950/60 border border-slate-800/80 p-1">
                        <div className={`w-full rounded-md transition-all ${barHeight}`} />
                      </div>
                      <span className="text-[10px] font-mono text-slate-400">
                        {log.date.slice(5)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        <section className="lg:col-span-5 rounded-2xl border border-slate-800/90 bg-slate-900/60 p-5 space-y-5">
          <div className="space-y-3">
            <h2 className="text-sm font-semibold text-slate-100">
              Syllabus Track Balance
            </h2>
            {(["cse", "philosophy", "gov"] as TrackId[]).map((trackId) => {
              const stat = analysis.trackStats[trackId];
              const pct = Math.round(stat.pct * 100);
              return (
                <div key={trackId} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-200">
                      {TRACK_META[trackId].shortLabel}
                    </span>
                    <span className="font-mono text-slate-400">
                      {stat.done}/{stat.total} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                    <div
                      className={`h-full rounded-full transition-all ${TRACK_COLOR_BAR[trackId]}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="space-y-2.5 pt-3 border-t border-slate-800">
            <h2 className="text-sm font-semibold text-slate-100">
              Routine Adherence (Last 7 Logs)
            </h2>
            {blockAdherence.map((item) => (
              <div key={item.id} className="flex items-center gap-3 text-xs">
                <span className="w-28 shrink-0 text-slate-400 truncate">
                  {item.label}
                </span>
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="h-full rounded-full bg-teal-400/80"
                    style={{ width: `${item.pct}%` }}
                  />
                </div>
                <span className="w-10 text-right font-mono text-slate-300">
                  {item.total > 0 ? `${item.pct}%` : "—"}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Rolling Log History */}
      <section className="rounded-2xl border border-slate-800/90 bg-slate-900/60 p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-100">
            Behavior & Context Log History ({sortedLogs.length} days)
          </h2>
          <span className="text-[11px] text-slate-500">
            Latest 7 days sent to /api/ai-plan
          </span>
        </div>

        {sortedLogs.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-700/70 bg-slate-950/35 p-6 text-center space-y-2">
            <p className="text-sm text-slate-300">No behavior logs recorded yet.</p>
            <p className="text-xs text-slate-500">
              Complete a Night Check-In or click &ldquo;Load 7-day sample logs&rdquo; above
              to test how the AI adapts to fatigue, missed 3h meditation, and track speed.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-500">
                  <th className="py-2 pr-4">Date</th>
                  <th className="py-2 pr-4">Mode</th>
                  <th className="py-2 pr-4">Energy</th>
                  <th className="py-2 pr-4">Sleep / Med</th>
                  <th className="py-2 pr-4">Pages</th>
                  <th className="py-2">Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {sortedLogs.map((log) => (
                  <tr key={log.date} className="text-slate-300">
                    <td className="py-2.5 pr-4 font-mono whitespace-nowrap">
                      {log.date}
                    </td>
                    <td className="py-2.5 pr-4 whitespace-nowrap capitalize text-slate-400">
                      {log.dayMode}
                    </td>
                    <td className="py-2.5 pr-4 whitespace-nowrap">
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-medium capitalize ${
                          log.energy === "high"
                            ? "border-emerald-400/25 bg-emerald-500/10 text-emerald-200"
                            : log.energy === "low"
                              ? "border-rose-400/25 bg-rose-500/10 text-rose-200"
                              : "border-amber-300/25 bg-amber-500/10 text-amber-200"
                        }`}
                      >
                        {log.energy}
                      </span>
                    </td>
                    <td className="py-2.5 pr-4 font-mono whitespace-nowrap">
                      <span className={log.completedBlocks.sleep ? "text-indigo-300" : "text-slate-500"}>
                        8h {log.completedBlocks.sleep ? "✓" : "·"}
                      </span>{" "}
                      /{" "}
                      <span
                        className={
                          log.completedBlocks.meditation
                            ? "text-teal-300"
                            : "text-amber-300/80"
                        }
                      >
                        {Math.round((log.meditationMinutesPlanned / 60) * 10) / 10}h{" "}
                        {log.completedBlocks.meditation ? "✓" : "×"}
                      </span>
                    </td>
                    <td className="py-2.5 pr-4 font-mono text-rose-200/85">
                      {log.bookReading?.pagesRead || 0}p
                    </td>
                    <td className="py-2.5 text-slate-400 max-w-md truncate">
                      {log.note || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
