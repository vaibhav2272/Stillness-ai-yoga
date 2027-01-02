"use client";

import React, { useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Lock,
  Mic,
  MicOff,
  Plus,
  RotateCcw,
  Settings as SettingsIcon,
  ShieldAlert,
  Sparkles,
  Upload,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import type { BalanceFocus } from "@/types/unity";
import { useStillness } from "@/context/unity-context";
import { formatDuration, formatMinutesToTime, parseTimeToMinutes } from "@/lib/unity/schedule";
import { lockUnityAccess } from "@/components/unity/unity-access-gate";

export default function SettingsPage() {
  const {
    state,
    hydrated,
    geminiStatus,
    speechSupported,
    wakeWordStatus,
    toggleUnityWakeWord,
    toggleUnityVoiceMuted,
    openUnity,
    openFocusShield,
    addDistractingApp,
    removeDistractingApp,
    updateSettings,
    exportBackupJson,
    importBackupJson,
    resetAllData,
  } = useStillness();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [newAppInput, setNewAppInput] = useState("");
  const [backupMessage, setBackupMessage] = useState<{
    type: "ok" | "error";
    text: string;
  } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const wakePreview = formatMinutesToTime(
    parseTimeToMinutes(state.settings.bedtime) + 480
  );

  const handleExport = () => {
    const json = exportBackupJson();
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const stamp = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `stillness-os-backup-${stamp}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setBackupMessage({ type: "ok", text: `Exported backup JSON (${stamp}).` });
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const result = importBackupJson(text);
      if (result.ok) {
        setBackupMessage({
          type: "ok",
          text: `Restored backup from ${file.name} (8h sleep lock preserved).`,
        });
      } else {
        setBackupMessage({
          type: "error",
          text: result.error || "Could not import backup.",
        });
      }
    } catch {
      setBackupMessage({ type: "error", text: "Failed to read file." });
    } finally {
      e.target.value = "";
    }
  };

  if (!hydrated) {
    return <div className="h-96 rounded-2xl bg-slate-800/40 animate-pulse" />;
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <header className="space-y-1.5">
        <div className="inline-flex items-center gap-2 text-xs font-medium text-slate-300">
          <SettingsIcon className="h-3.5 w-3.5 text-teal-300" />
          <span>Local-first Configuration & Backup</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-50">
          Settings
        </h1>
        <p className="text-sm text-slate-400">
          Customize your bedtime, stillness duration, college hours, and export/import a
          complete JSON backup anytime.
        </p>
      </header>

      {/* Unity Voice & Wake Word */}
      <section className="rounded-2xl border border-teal-400/25 bg-teal-500/[0.06] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-teal-100 flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-teal-300" />
              Unity Assistant & Wake Word
            </h2>
            <p className="text-xs text-teal-100/70 mt-0.5">
              When this tab is open and hears &ldquo;Unity&rdquo;, Unity opens her calm
              Quick Pop-Up and greets you with a gentle voice briefing.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => lockUnityAccess()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-1.5 text-xs font-medium text-slate-300 hover:border-amber-300/40 hover:text-amber-100 transition"
            >
              <Lock className="h-3.5 w-3.5" />
              <span>Lock Unity</span>
            </button>
            <button
              type="button"
              onClick={() => openUnity("briefing", "morning")}
              className="rounded-xl border border-teal-300/35 bg-teal-500/20 px-3 py-1.5 text-xs font-semibold text-teal-50 hover:bg-teal-500/30 transition"
            >
              Preview Unity Pop-Up
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {/* Wake word toggle */}
          <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/50 p-3.5">
            <div className="space-y-0.5">
              <div className="text-xs font-semibold text-slate-100 flex items-center gap-1.5">
                {wakeWordStatus === "listening" ? (
                  <Mic className="h-3.5 w-3.5 text-teal-300 animate-pulse" />
                ) : (
                  <MicOff className="h-3.5 w-3.5 text-slate-400" />
                )}
                <span>Listen for &ldquo;Unity&rdquo;</span>
              </div>
              <div className="text-[11px] text-slate-400">
                {!speechSupported
                  ? "SpeechRecognition unsupported in this browser"
                  : wakeWordStatus === "listening"
                    ? "Active — say \"Unity\" anytime"
                    : wakeWordStatus === "error"
                      ? "Microphone permission blocked"
                      : "Paused (uses browser mic when enabled)"}
              </div>
            </div>
            <button
              type="button"
              disabled={!speechSupported}
              onClick={toggleUnityWakeWord}
              className={`rounded-full border px-3 py-1 text-[11px] font-semibold transition disabled:opacity-40 ${
                state.settings.unityWakeWordEnabled && speechSupported
                  ? "border-teal-300/50 bg-teal-400/25 text-teal-100"
                  : "border-slate-700 bg-slate-800 text-slate-300"
              }`}
            >
              {state.settings.unityWakeWordEnabled && speechSupported ? "On" : "Off"}
            </button>
          </div>

          {/* Voice Replies toggle */}
          <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/50 p-3.5">
            <div className="space-y-0.5">
              <div className="text-xs font-semibold text-slate-100 flex items-center gap-1.5">
                {state.settings.unityVoiceMuted ? (
                  <VolumeX className="h-3.5 w-3.5 text-amber-300" />
                ) : (
                  <Volume2 className="h-3.5 w-3.5 text-teal-300" />
                )}
                <span>Voice Replies (TTS)</span>
              </div>
              <div className="text-[11px] text-slate-400">
                {state.settings.unityVoiceMuted
                  ? "Muted — text-only mode active"
                  : "Indian English / Hinglish speechSynthesis"}
              </div>
            </div>
            <button
              type="button"
              onClick={toggleUnityVoiceMuted}
              className={`rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
                !state.settings.unityVoiceMuted
                  ? "border-teal-300/50 bg-teal-400/25 text-teal-100"
                  : "border-amber-300/40 bg-amber-500/15 text-amber-100"
              }`}
            >
              {state.settings.unityVoiceMuted ? "Text Only" : "Voice On"}
            </button>
          </div>

          {/* Speech language preference */}
          <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/50 p-3.5">
            <div className="space-y-0.5">
              <div className="text-xs font-semibold text-slate-100">
                Voice &amp; Hinglish Language
              </div>
              <div className="text-[11px] text-slate-400">
                Choose <code className="font-mono text-slate-300">en-IN</code> for natural Indian English/Hinglish or{" "}
                <code className="font-mono text-slate-300">hi-IN</code> for Hindi-weighted recognition.
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              {(
                [
                  { value: "en-IN", label: "en-IN (Hinglish)" },
                  { value: "hi-IN", label: "hi-IN (Hindi)" },
                ] as const
              ).map((opt) => {
                const selected = (state.settings.unityLanguage ?? "en-IN") === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => updateSettings({ unityLanguage: opt.value })}
                    className={`cursor-pointer rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
                      selected
                        ? "border-teal-300/50 bg-teal-400/25 text-teal-100"
                        : "border-slate-700 bg-slate-800 text-slate-300 hover:border-slate-500"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Focus Shield (Distracting Apps) */}
      <section className="rounded-2xl border border-rose-400/20 bg-rose-500/[0.05] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-rose-100 flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-rose-300" />
              Focus Shield (Distracting Apps)
            </h2>
            <p className="text-xs text-rose-100/70 mt-0.5">
              Apps you want Unity to help you pause from. Tap &ldquo;Pause&rdquo; in the
              top bar anytime to surface 1–2 tasks that fit your remaining minutes.
            </p>
          </div>
          <button
            type="button"
            onClick={openFocusShield}
            className="rounded-xl border border-rose-300/35 bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-100 hover:bg-rose-500/25 transition"
          >
            Test Focus Shield
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!newAppInput.trim()) return;
            addDistractingApp(newAppInput);
            setNewAppInput("");
          }}
          className="flex items-center gap-2"
        >
          <input
            type="text"
            value={newAppInput}
            onChange={(e) => setNewAppInput(e.target.value)}
            placeholder="Add distracting app (e.g., Reddit, Netflix, Games)..."
            className="flex-1 rounded-xl border border-rose-400/25 bg-slate-950/60 px-3.5 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-rose-300/60 focus:outline-none"
          />
          <button
            type="submit"
            disabled={!newAppInput.trim()}
            className="inline-flex items-center gap-1 rounded-xl border border-rose-300/35 bg-rose-500/20 px-3.5 py-2 text-xs font-semibold text-rose-100 hover:bg-rose-500/30 disabled:opacity-45 transition"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add</span>
          </button>
        </form>

        <div className="flex flex-wrap gap-2">
          {state.settings.distractingApps.length === 0 ? (
            <span className="text-xs text-slate-500">No distracting apps listed yet.</span>
          ) : (
            state.settings.distractingApps.map((app) => (
              <span
                key={app}
                className="inline-flex items-center gap-1.5 rounded-full border border-rose-400/25 bg-slate-950/60 px-3 py-1 text-xs text-rose-100"
              >
                <span>{app}</span>
                <button
                  type="button"
                  onClick={() => removeDistractingApp(app)}
                  aria-label={`Remove ${app}`}
                  className="text-rose-300/70 hover:text-rose-100 transition"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))
          )}
        </div>
      </section>

      {/* Sleep Lock Section */}
      <section className="rounded-2xl border border-indigo-400/25 bg-indigo-500/[0.07] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-indigo-100 flex items-center gap-2">
              <Lock className="h-4 w-4 text-indigo-300" />
              Sleep Bedtime (Strict 8h Lock)
            </h2>
            <p className="text-xs text-indigo-200/75 mt-0.5">
              Changing bedtime shifts your wake time automatically — sleep stays strictly
              locked at 8 hours and AI can never reduce it.
            </p>
          </div>
          <span className="rounded-full border border-indigo-400/30 bg-indigo-500/20 px-3 py-1 font-mono text-xs text-indigo-100">
            8h 00m locked
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
          <label className="space-y-1.5">
            <span className="text-xs text-indigo-200/90">Bedtime (24h)</span>
            <input
              type="time"
              value={state.settings.bedtime}
              onChange={(e) => updateSettings({ bedtime: e.target.value })}
              className="w-full rounded-xl border border-indigo-400/30 bg-slate-950/60 px-3.5 py-2 text-sm font-mono text-slate-100 focus:border-indigo-300 focus:outline-none"
            />
          </label>
          <div className="rounded-xl border border-indigo-400/20 bg-slate-950/40 px-4 py-2.5 flex items-center justify-between">
            <span className="text-xs text-indigo-200/75">Calculated wake-up</span>
            <span className="text-sm font-mono font-semibold text-indigo-100">
              {wakePreview}
            </span>
          </div>
        </div>
      </section>

      {/* Meditation & Morning Routine */}
      <section className="rounded-2xl border border-slate-800/90 bg-slate-900/60 p-5 space-y-5">
        <h2 className="text-sm font-semibold text-slate-100">
          Meditation & Morning Anchors
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div className="space-y-2">
            <span className="text-xs text-slate-300">Daily Meditation Total</span>
            <div className="flex gap-2">
              {[
                { mins: 120, label: "2h" },
                { mins: 150, label: "2.5h" },
                { mins: 180, label: "3h" },
              ].map((opt) => (
                <button
                  key={opt.mins}
                  type="button"
                  onClick={() => updateSettings({ meditationMinutes: opt.mins })}
                  className={`flex-1 rounded-xl border px-3 py-2 text-xs font-mono font-semibold transition ${
                    state.settings.meditationMinutes === opt.mins
                      ? "border-teal-300/50 bg-teal-500/20 text-teal-100"
                      : "border-slate-700/80 bg-slate-950/45 text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <span className="text-xs text-slate-300">Meditation Schedule Mode</span>
            <div className="flex gap-2">
              {(
                [
                  { mode: "single", label: "Single Morning" },
                  { mode: "split", label: "Split AM / PM" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.mode}
                  type="button"
                  onClick={() => updateSettings({ meditationMode: opt.mode })}
                  className={`flex-1 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                    state.settings.meditationMode === opt.mode
                      ? "border-amber-300/40 bg-amber-400/15 text-amber-100"
                      : "border-slate-700/80 bg-slate-950/45 text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {state.settings.meditationMode === "split" && (
            <div className="sm:col-span-2 space-y-2 rounded-xl border border-teal-400/15 bg-teal-500/[0.04] p-3.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-teal-200">Preferred AM Meditation Portion</span>
                <span className="font-mono text-teal-100">
                  {formatDuration(state.settings.meditationAmSplitMinutes)} AM /{" "}
                  {formatDuration(
                    Math.max(
                      0,
                      state.settings.meditationMinutes -
                        state.settings.meditationAmSplitMinutes
                    )
                  )}{" "}
                  PM
                </span>
              </div>
              <input
                type="range"
                min={60}
                max={Math.max(60, state.settings.meditationMinutes - 30)}
                step={15}
                value={Math.min(
                  state.settings.meditationAmSplitMinutes,
                  Math.max(60, state.settings.meditationMinutes - 30)
                )}
                onChange={(e) =>
                  updateSettings({ meditationAmSplitMinutes: Number(e.target.value) })
                }
                className="w-full"
              />
            </div>
          )}

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-300">Exercise / Yoga</span>
              <span className="font-mono text-slate-200">
                {state.settings.exerciseMinutes}m
              </span>
            </div>
            <input
              type="range"
              min={10}
              max={30}
              step={5}
              value={state.settings.exerciseMinutes}
              onChange={(e) =>
                updateSettings({ exerciseMinutes: Number(e.target.value) })
              }
              className="w-full"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-300">Meal 1 — Pre-College</span>
              <span className="font-mono text-slate-200">
                {state.settings.meal1Minutes}m
              </span>
            </div>
            <div className="flex gap-2">
              {[25, 30].map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => updateSettings({ meal1Minutes: m })}
                  className={`flex-1 rounded-xl border px-3 py-1.5 text-xs font-mono ${
                    state.settings.meal1Minutes === m
                      ? "border-slate-300 bg-slate-200 text-slate-950 font-semibold"
                      : "border-slate-700 bg-slate-950/45 text-slate-400"
                  }`}
                >
                  {m}m
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* College, Reading & AI Balance */}
      <section className="rounded-2xl border border-slate-800/90 bg-slate-900/60 p-5 space-y-5">
        <h2 className="text-sm font-semibold text-slate-100">
          College Hours, Book Reading & Track Priority
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="space-y-1.5">
            <span className="text-xs text-slate-300">College Start (Mon–Sat)</span>
            <input
              type="time"
              value={state.settings.collegeStart}
              onChange={(e) => updateSettings({ collegeStart: e.target.value })}
              className="w-full rounded-xl border border-slate-700 bg-slate-950/60 px-3 py-2 text-sm font-mono text-slate-100 focus:border-teal-400/60 focus:outline-none"
            />
          </label>
          <label className="space-y-1.5">
            <span className="text-xs text-slate-300">College End (Mon–Sat)</span>
            <input
              type="time"
              value={state.settings.collegeEnd}
              onChange={(e) => updateSettings({ collegeEnd: e.target.value })}
              className="w-full rounded-xl border border-slate-700 bg-slate-950/60 px-3 py-2 text-sm font-mono text-slate-100 focus:border-teal-400/60 focus:outline-none"
            />
          </label>

          <label className="space-y-1.5 sm:col-span-2">
            <span className="text-xs text-slate-300">Current Book Title</span>
            <input
              type="text"
              value={state.settings.currentBookTitle}
              onChange={(e) => updateSettings({ currentBookTitle: e.target.value })}
              className="w-full rounded-xl border border-slate-700 bg-slate-950/60 px-3.5 py-2 text-sm text-slate-100 focus:border-rose-400/50 focus:outline-none"
            />
          </label>

          <label className="space-y-1.5">
            <span className="text-xs text-slate-300">Daily Book Minutes</span>
            <input
              type="number"
              min={10}
              max={90}
              value={state.settings.dailyBookMinutes}
              onChange={(e) =>
                updateSettings({ dailyBookMinutes: Number(e.target.value) || 20 })
              }
              className="w-full rounded-xl border border-slate-700 bg-slate-950/60 px-3.5 py-2 text-sm font-mono text-slate-100 focus:border-rose-400/50 focus:outline-none"
            />
          </label>
          <label className="space-y-1.5">
            <span className="text-xs text-slate-300">Daily Pages Target</span>
            <input
              type="number"
              min={5}
              max={150}
              value={state.settings.dailyBookPagesTarget}
              onChange={(e) =>
                updateSettings({ dailyBookPagesTarget: Number(e.target.value) || 15 })
              }
              className="w-full rounded-xl border border-slate-700 bg-slate-950/60 px-3.5 py-2 text-sm font-mono text-slate-100 focus:border-rose-400/50 focus:outline-none"
            />
          </label>
        </div>

        <div className="space-y-2">
          <span className="text-xs text-slate-300">AI Library Track Bias</span>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {(
              [
                { value: "balanced", label: "Balanced (AI Auto)" },
                { value: "cse", label: "B.Tech CSE" },
                { value: "philosophy", label: "Philosophy XH-C4" },
                { value: "gov", label: "Gov. Exams" },
              ] as Array<{ value: BalanceFocus; label: string }>
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => updateSettings({ balanceFocus: opt.value })}
                className={`rounded-xl border px-3 py-2 text-xs font-medium transition ${
                  state.settings.balanceFocus === opt.value
                    ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-100"
                    : "border-slate-700/80 bg-slate-950/45 text-slate-400 hover:text-slate-200"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Gemini API Status */}
      <section className="rounded-2xl border border-slate-800/90 bg-slate-900/60 p-5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-teal-300" />
            Gemini AI Route (`/api/ai-plan`)
          </h2>
          <span
            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
              geminiStatus?.configured
                ? "border-emerald-400/30 bg-emerald-500/15 text-emerald-200"
                : "border-amber-300/30 bg-amber-500/10 text-amber-200"
            }`}
          >
            {geminiStatus?.configured
              ? `Connected (${geminiStatus.model})`
              : "Fallback scheduler active"}
          </span>
        </div>
        <p className="text-xs leading-relaxed text-slate-400">
          Add <code className="font-mono text-slate-200">GEMINI_API_KEY=...</code> inside{" "}
          <code className="font-mono text-slate-200">.env.local</code> (template provided
          in <code className="font-mono text-slate-200">.env.local.example</code>) and
          restart the dev server to enable live Gemini planning. Without a key, the app
          falls back seamlessly to the smart rule-based adaptive scheduler.
        </p>
      </section>

      {/* Export / Import Backup */}
      <section className="rounded-2xl border border-slate-800/90 bg-slate-900/60 p-5 space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">
            Backup & Restore (JSON)
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Your Unity data syncs to your signed-in Firebase account with a fast offline
            browser copy. Export a JSON snapshot anytime for an extra backup.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-2 rounded-xl border border-teal-400/35 bg-teal-500/15 px-4 py-2 text-xs font-semibold text-teal-100 hover:bg-teal-500/25 transition"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export JSON Backup</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-800/70 px-4 py-2 text-xs font-semibold text-slate-200 hover:border-slate-500 transition"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Import JSON Backup</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleImportFile}
            className="hidden"
          />

          <div className="flex-1" />

          {confirmReset ? (
            <div className="flex items-center gap-2">
              <span className="text-xs text-rose-300">Reset everything?</span>
              <button
                type="button"
                onClick={() => {
                  resetAllData();
                  setConfirmReset(false);
                  setBackupMessage({
                    type: "ok",
                    text: "Reset to calm default settings & seeded syllabus.",
                  });
                }}
                className="rounded-lg bg-rose-500/25 border border-rose-400/40 px-3 py-1.5 text-xs font-semibold text-rose-100"
              >
                Confirm
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs text-slate-400"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-950/50 px-3 py-2 text-xs text-slate-400 hover:border-rose-400/35 hover:text-rose-200 transition"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset defaults</span>
            </button>
          )}
        </div>

        {backupMessage && (
          <div
            className={`flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs ${
              backupMessage.type === "ok"
                ? "border-emerald-400/25 bg-emerald-500/10 text-emerald-200"
                : "border-rose-400/25 bg-rose-500/10 text-rose-200"
            }`}
          >
            {backupMessage.type === "ok" ? (
              <CheckCircle2 className="h-3.5 w-3.5" />
            ) : (
              <AlertTriangle className="h-3.5 w-3.5" />
            )}
            <span>{backupMessage.text}</span>
          </div>
        )}
      </section>
    </div>
  );
}
