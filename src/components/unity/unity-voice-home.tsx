"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  BookOpenCheck,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronUp,
  LineChart,
  Loader2,
  Lock,
  Mic,
  MicOff,
  MoonStar,
  Send,
  Settings,
  Sparkles,
  Sun,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useStillness } from "@/context/unity-context";
import { TRACK_META } from "@/lib/unity/defaults";
import { formatDuration, getDateKeyOffset } from "@/lib/unity/schedule";
import {
  FREE_TIME_SUGGESTIONS,
  type SpeechRecognitionInstanceLike,
  type UnityRevealPanel,
  detectRevealPanel,
  extractDurationFromSpeech,
  getActiveBlockAndSleepCountdown,
  getSpeechRecognitionCtor,
  isConfirmIntent,
  isDisruptionIntent,
  isHinglishText,
  isMorningNow,
  isNoStudyIntent,
  isReplanIntent,
  speakUnity,
  stopUnitySpeech,
} from "@/lib/unity/unity";
import { PlanTaskList } from "@/components/unity/plan-task-list";
import { TRACK_COLOR_BAR } from "@/components/unity/category-style";
import type { TrackId } from "@/types/unity";

export function UnityVoiceHome() {
  const {
    state,
    hydrated,
    todayKey,
    activeDayMode,
    todaySchedule,
    todayLog,
    speechSupported,
    aiLoading,
    toggleBlockComplete,
    togglePlannedTaskComplete,
    moveSundayTaskToTomorrow,
    addManualLibraryTask,
    applyDisruption,
    applyNoStudy,
    scheduleFreeTimeActivity,
    replanWithAI,
    toggleUnityVoiceMuted,
    updateSettings,
  } = useStillness();

  const unityLang = state.settings.unityLanguage ?? "en-IN";

  const [activePanel, setActivePanel] = useState<UnityRevealPanel>("none");
  const [commandInput, setCommandInput] = useState("");
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [liveTranscript, setLiveTranscript] = useState("");
  const [replyText, setReplyText] = useState<string>(
    "Good morning sir, aaj ka plan kya hai?",
  );
  const [errorText, setErrorText] = useState<string | null>(null);
  const [awaitingFreeTime, setAwaitingFreeTime] = useState(false);
  const [freeMinutesOpen, setFreeMinutesOpen] = useState(0);
  const [clockTick, setClockTick] = useState(0);

  const recRef = useRef<SpeechRecognitionInstanceLike | null>(null);
  const mutedRef = useRef(state.settings.unityVoiceMuted);
  const langRef = useRef(unityLang);
  const awaitingRef = useRef(awaitingFreeTime);
  const freeMinutesRef = useRef(freeMinutesOpen);
  const speakingRef = useRef(false);

  useEffect(() => {
    mutedRef.current = state.settings.unityVoiceMuted;
  }, [state.settings.unityVoiceMuted]);
  useEffect(() => {
    langRef.current = unityLang;
  }, [unityLang]);
  useEffect(() => {
    awaitingRef.current = awaitingFreeTime;
  }, [awaitingFreeTime]);
  useEffect(() => {
    freeMinutesRef.current = freeMinutesOpen;
  }, [freeMinutesOpen]);

  // Refresh active block & sleep countdown every 30s
  useEffect(() => {
    const id = window.setInterval(() => setClockTick((t) => t + 1), 30000);
    return () => window.clearInterval(id);
  }, []);

  const { activeBlock, minutesUntilSleep } = useMemo(() => {
    void clockTick;
    if (!hydrated) return { activeBlock: null, minutesUntilSleep: 0 };
    return getActiveBlockAndSleepCountdown(
      todaySchedule.blocks,
      state.settings.bedtime,
    );
  }, [hydrated, clockTick, todaySchedule.blocks, state.settings.bedtime]);

  const stopListening = useCallback(() => {
    if (recRef.current) {
      try {
        recRef.current.onresult = null;
        recRef.current.onerror = null;
        recRef.current.onend = null;
        recRef.current.abort();
      } catch {
        // Ignore
      }
      recRef.current = null;
    }
    setListening(false);
  }, []);

  const startListeningRef = useRef<() => void>(() => {});

  const speakAndMaybeListen = useCallback(
    (text: string, resumeMic = false) => {
      stopListening();
      setReplyText(text);

      if (mutedRef.current) {
        setSpeaking(false);
        speakingRef.current = false;
        if (resumeMic && speechSupported) {
          window.setTimeout(() => startListeningRef.current(), 250);
        }
        return;
      }

      speakingRef.current = true;
      setSpeaking(true);
      speakUnity(
        text,
        false,
        () => {
          speakingRef.current = true;
          setSpeaking(true);
        },
        () => {
          speakingRef.current = false;
          setSpeaking(false);
          if (resumeMic && speechSupported) {
            window.setTimeout(() => {
              if (!speakingRef.current) startListeningRef.current();
            }, 300);
          }
        },
        langRef.current,
      );
    },
    [speechSupported, stopListening],
  );

  const handleNaturalCommand = useCallback(
    async (raw: string) => {
      const clean = raw.trim();
      if (!clean) return;
      setLiveTranscript("");
      setErrorText(null);

      // Determine whether to reply in Hinglish or pure English
      const useHinglish = isHinglishText(clean) || langRef.current === "hi-IN";

      // 1. Free-time answer right after "no study today"
      if (awaitingRef.current) {
        const confirmMsg = scheduleFreeTimeActivity(
          clean,
          freeMinutesRef.current || Math.max(20, todaySchedule.libraryWindowMinutes),
        );
        const reply = useHinglish
          ? `Bahut badhiya sir. Maine ${freeMinutesRef.current || Math.max(20, todaySchedule.libraryWindowMinutes)} minutes "${clean}" ke liye set kar diye hain. Sleep lock safe hai.`
          : confirmMsg;
        setAwaitingFreeTime(false);
        setActivePanel("schedule");
        speakAndMaybeListen(reply, false);
        return;
      }

      // 2. "No study today" flow
      if (isNoStudyIntent(clean)) {
        const res = applyNoStudy(clean, useHinglish);
        setAwaitingFreeTime(true);
        setFreeMinutesOpen(res.freeMinutes);
        setActivePanel("sunday");
        speakAndMaybeListen(res.question, true);
        return;
      }

      // 3. Reveal / hide on-screen panels on demand
      const reveal = detectRevealPanel(clean);
      if (reveal === "hide") {
        setActivePanel("none");
        speakAndMaybeListen(
          useHinglish
            ? "Screen saaf kar di hai sir. Zaroorat ho toh boliyega."
            : "Screen cleared, sir. I'm right here whenever you need me.",
          false,
        );
        return;
      }
      if (reveal === "all") {
        setActivePanel("all");
        speakAndMaybeListen(
          useHinglish
            ? "Aapka schedule, syllabus aur Sunday queue sab open hai."
            : "Showing your full schedule, syllabus, and Sunday queue.",
          false,
        );
        return;
      }
      if (reveal === "schedule") {
        setActivePanel("schedule");
        const count = todaySchedule.blocks.filter((b) => !b.offToday).length;
        speakAndMaybeListen(
          useHinglish
            ? `Yeh raha aaj ka ${count}-block plan. 8-hour sleep lock ${state.settings.bedtime} par safe hai.`
            : `Here is today's ${count}-block plan. Your 8-hour sleep stays locked at ${state.settings.bedtime}.`,
          false,
        );
        return;
      }
      if (reveal === "syllabus") {
        setActivePanel("syllabus");
        const total = state.subjects.reduce((s, sub) => s + sub.topics.length, 0);
        const done = state.subjects.reduce(
          (s, sub) => s + sub.topics.filter((t) => t.completed).length,
          0,
        );
        speakAndMaybeListen(
          useHinglish
            ? `${total} mein se ${done} topics complete ho chuke hain. Yeh rahi aapki syllabus progress.`
            : `You have completed ${done} of ${total} syllabus topics. Here is your progress across all three tracks.`,
          false,
        );
        return;
      }
      if (reveal === "sunday") {
        setActivePanel("sunday");
        const qCount = state.latestPlan?.sundayQueue.length ?? 0;
        speakAndMaybeListen(
          useHinglish
            ? qCount > 0
              ? `Sunday queue mein ${qCount} task${qCount === 1 ? "" : "s"} pending hain.`
              : "Sunday queue abhi bilkul clear hai sir."
            : qCount > 0
              ? `You have ${qCount} task${qCount === 1 ? "" : "s"} parked in your Sunday Queue.`
              : "Your Sunday Queue is completely clear right now.",
          false,
        );
        return;
      }

      // 4. Disruption auto-reschedule
      if (isDisruptionIntent(clean)) {
        const res = applyDisruption(clean, false);
        setActivePanel("sunday");
        speakAndMaybeListen(
          useHinglish
            ? `Samajh gayi sir. ${res.movedToSunday.length} task Sunday par shift kar diye hain, aur 8h sleep lock bilkul safe hai.`
            : res.summary,
          true,
        );
        return;
      }

      // 5. Replan with AI (/api/ai-plan)
      if (isReplanIntent(clean)) {
        setReplyText(
          useHinglish
            ? "8-hour sleep lock protect karke plan update kar rahi hoon…"
            : "Updating your plan internally while protecting 8 hours of sleep…",
        );
        const plan = await replanWithAI({
          targetDate: activeDayMode === "sunday" ? todayKey : getDateKeyOffset(todayKey, 1),
          todayNote: clean,
        });
        if (plan) {
          setActivePanel("schedule");
          speakAndMaybeListen(plan.coachNote, false);
        }
        return;
      }

      // 6. Simple greeting / confirm
      if (isConfirmIntent(clean)) {
        const msg = useHinglish
          ? "Theek hai sir, sab set hai. Shanti se aage badhiye."
          : isMorningNow()
            ? "Confirmed, sir. Stay calm and focused today."
            : "All set, sir. Your 8-hour sleep stays protected.";
        speakAndMaybeListen(msg, false);
        return;
      }

      // 7. Default: add spoken task to Library plan internally
      const mins = extractDurationFromSpeech(clean, 30);
      const isReading = /book|read|chapter|pages|novel|kitab|kitaab/i.test(clean);
      const isPhil = /phil|logic|kant|vedanta|ethics|nyaya|indian|western/i.test(clean);
      const isGov = /quant|ssc|rrb|gk|polity|reasoning|english/i.test(clean);
      const track = isReading ? "reading" : isPhil ? "philosophy" : isGov ? "gov" : "cse";

      addManualLibraryTask(clean, mins, track);
      speakAndMaybeListen(
        useHinglish
          ? `"${clean}" (${mins}m) aaj ke plan mein add kar diya hai. "Aaj ka plan" bolke dekh sakte hain.`
          : `Added ${clean} for ${mins} minutes to today's plan. Ask "show my schedule" anytime to view it.`,
        false,
      );
    },
    [
      activeDayMode,
      addManualLibraryTask,
      applyDisruption,
      applyNoStudy,
      replanWithAI,
      scheduleFreeTimeActivity,
      speakAndMaybeListen,
      state.latestPlan?.sundayQueue.length,
      state.settings.bedtime,
      state.subjects,
      todayKey,
      todaySchedule.blocks,
      todaySchedule.libraryWindowMinutes,
    ],
  );

  const startListening = useCallback(() => {
    setErrorText(null);
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setErrorText("Voice input isn't supported in this browser — type your request below.");
      return;
    }

    stopUnitySpeech();
    speakingRef.current = false;
    setSpeaking(false);
    stopListening();

    try {
      const rec = new Ctor();
      rec.continuous = false;
      rec.interimResults = true;
      rec.lang = langRef.current;

      let finalTranscript = "";

      rec.onresult = (event) => {
        let interim = "";
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const item = event.results[i];
          const text = item?.[0]?.transcript ?? "";
          if (item?.isFinal) finalTranscript += ` ${text}`;
          else interim += ` ${text}`;
        }
        setLiveTranscript((finalTranscript + interim).trim());
      };

      rec.onerror = (ev) => {
        if (ev.error === "not-allowed" || ev.error === "service-not-allowed") {
          setErrorText("Microphone access is blocked — allow mic permission or type below.");
        } else if (ev.error !== "no-speech" && ev.error !== "aborted") {
          setErrorText("Didn't catch that — tap the orb to try again.");
        }
        setListening(false);
      };

      rec.onend = () => {
        setListening(false);
        recRef.current = null;
        const spoken = finalTranscript.trim();
        if (spoken) {
          void handleNaturalCommand(spoken);
        }
      };

      recRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      setErrorText("Could not start the microphone.");
      setListening(false);
    }
  }, [handleNaturalCommand, stopListening]);

  useEffect(() => {
    startListeningRef.current = startListening;
  }, [startListening]);

  useEffect(() => {
    return () => {
      stopListening();
      stopUnitySpeech();
    };
  }, [stopListening]);

  const handleTextSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const text = commandInput.trim();
    if (!text) return;
    setCommandInput("");
    void handleNaturalCommand(text);
  };

  const isMuted = state.settings.unityVoiceMuted;
  const sundayQueue = state.latestPlan?.sundayQueue ?? [];
  const activePlanTasks = state.latestPlan?.tomorrowPlan ?? [];

  if (!hydrated) {
    return (
      <div className="flex min-h-[460px] items-center justify-center">
        <div className="h-12 w-12 animate-pulse rounded-full bg-teal-500/15" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Minimal AI-First Centerpiece */}
      <section className="relative flex min-h-[460px] flex-col items-center justify-center px-2 py-8 text-center sm:py-12">
        {/* Soft background glow */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="absolute left-1/2 top-1/2 h-80 w-80 -translate-x-1/2 -translate-y-1/2 rounded-full bg-teal-500/10 blur-3xl" />
          <div className="absolute left-1/2 top-1/2 h-56 w-56 -translate-x-1/2 -translate-y-1/2 rounded-full bg-indigo-500/12 blur-3xl" />
        </div>

        {/* Compact Status Pills: Active Block + Time Left Before 8h Sleep Lock */}
        <div className="relative flex flex-wrap items-center justify-center gap-2">
          <span className="inline-flex items-center gap-2 rounded-full border border-teal-400/25 bg-teal-500/10 px-3.5 py-1.5 text-xs font-medium text-teal-100">
            <span className="h-2 w-2 rounded-full bg-teal-300" />
            {activeBlock
              ? `${activeBlock.title} · ${activeBlock.startTime}–${activeBlock.endTime}`
              : activeDayMode === "sunday"
                ? "Sunday Open Day"
                : "Rest & Transition"}
          </span>

          <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-400/25 bg-indigo-500/10 px-3.5 py-1.5 text-xs font-medium text-indigo-100">
            <Lock className="h-3 w-3 text-indigo-300" />
            <span className="font-mono">{formatDuration(minutesUntilSleep)}</span>
            <span className="text-indigo-200/75">
              before {state.settings.bedtime} sleep lock
            </span>
          </span>
        </div>

        {/* Calm Breathing Voice Orb */}
        <div className="relative my-9 flex items-center justify-center">
          {/* Outer breathing rings */}
          <span
            aria-hidden="true"
            className={`absolute h-48 w-48 rounded-full border transition-all duration-700 ${
              listening
                ? "scale-110 border-amber-300/35 bg-amber-400/5 animate-ping"
                : speaking
                  ? "scale-105 border-teal-300/40 bg-teal-400/10 animate-pulse"
                  : "scale-100 border-teal-400/15 bg-teal-500/[0.03]"
            }`}
          />
          <span
            aria-hidden="true"
            className={`absolute h-40 w-40 rounded-full transition-all duration-500 ${
              listening
                ? "bg-amber-400/15 blur-md"
                : speaking
                  ? "bg-teal-400/20 blur-md"
                  : "bg-indigo-400/10 blur-sm"
            }`}
          />

          <button
            type="button"
            onClick={() => {
              if (listening) {
                stopListening();
              } else {
                startListening();
              }
            }}
            aria-label={listening ? "Stop listening" : "Talk to Unity"}
            className={`relative flex h-32 w-32 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-full border shadow-2xl transition-transform duration-300 hover:scale-[1.03] active:scale-[0.98] ${
              listening
                ? "border-amber-200/60 bg-gradient-to-br from-amber-400/30 via-teal-500/25 to-indigo-500/30 text-amber-50"
                : speaking
                  ? "border-teal-200/60 bg-gradient-to-br from-teal-400/35 via-indigo-500/25 to-slate-900/80 text-teal-50"
                  : "border-teal-300/35 bg-gradient-to-br from-teal-500/20 via-indigo-500/20 to-slate-900/90 text-slate-50"
            }`}
          >
            {aiLoading ? (
              <Loader2 className="h-8 w-8 animate-spin text-teal-200" />
            ) : listening ? (
              <MicOff className="h-8 w-8 text-amber-100" />
            ) : speaking ? (
              <Sparkles className="h-8 w-8 animate-pulse text-teal-200" />
            ) : (
              <Mic className="h-8 w-8 text-teal-200" />
            )}
            <span className="text-[11px] font-medium tracking-wide uppercase opacity-90">
              {aiLoading
                ? "Thinking"
                : listening
                  ? "Listening"
                  : speaking
                    ? "Speaking"
                    : "Talk"}
            </span>
          </button>
        </div>

        {/* Unity Calm Spoken / Text Response */}
        <div className="relative max-w-lg space-y-2">
          <p className="text-base font-medium leading-relaxed text-slate-100 sm:text-lg">
            {liveTranscript ? (
              <span className="text-amber-100/95">&ldquo;{liveTranscript}&rdquo;</span>
            ) : (
              replyText
            )}
          </p>

          {errorText && (
            <p className="inline-flex items-center gap-1.5 rounded-full border border-rose-400/25 bg-rose-500/10 px-3 py-1 text-xs text-rose-200">
              <AlertCircle className="h-3.5 w-3.5" />
              {errorText}
            </p>
          )}
        </div>

        {/* Free-time quick reply chips when user said "no study today" */}
        {awaitingFreeTime && (
          <div className="relative mt-5 flex flex-wrap items-center justify-center gap-2">
            {FREE_TIME_SUGGESTIONS.map((choice) => (
              <button
                key={choice}
                type="button"
                onClick={() => {
                  const msg = scheduleFreeTimeActivity(
                    choice,
                    freeMinutesOpen || Math.max(20, todaySchedule.libraryWindowMinutes),
                  );
                  setAwaitingFreeTime(false);
                  setActivePanel("schedule");
                  speakAndMaybeListen(msg, false);
                }}
                className="cursor-pointer rounded-full border border-teal-300/40 bg-teal-500/15 px-4 py-1.5 text-xs font-medium text-teal-100 transition hover:bg-teal-400/25"
              >
                {choice}
              </button>
            ))}
          </div>
        )}

        {/* Minimal Type Fallback + Subtle Voice Mute */}
        <form
          onSubmit={handleTextSubmit}
          className="relative mt-7 flex w-full max-w-md items-center gap-2 rounded-2xl border border-slate-800/90 bg-slate-950/60 p-1.5 shadow-inner focus-within:border-teal-400/45"
        >
          <input
            type="text"
            value={commandInput}
            onChange={(e) => setCommandInput(e.target.value)}
            placeholder='Speak or type (e.g., "aaj ka plan", "aaj padhai nahi")'
            aria-label="Ask Unity by text"
            className="flex-1 bg-transparent px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none sm:text-sm"
          />
          <button
            type="button"
            onClick={() =>
              updateSettings({
                unityLanguage: unityLang === "en-IN" ? "hi-IN" : "en-IN",
              })
            }
            title="Switch voice recognition language (Indian English / Hindi-Hinglish)"
            className="shrink-0 cursor-pointer rounded-lg border border-slate-700/80 bg-slate-900/80 px-2 py-1 text-[10px] font-mono font-semibold text-teal-200 transition hover:border-teal-400/50"
          >
            {unityLang === "en-IN" ? "EN-IN" : "HI-IN"}
          </button>
          <button
            type="button"
            onClick={toggleUnityVoiceMuted}
            aria-label={isMuted ? "Unmute Unity voice" : "Mute Unity voice"}
            title={isMuted ? "Voice muted" : "Voice enabled"}
            className="cursor-pointer rounded-xl p-2 text-slate-400 transition hover:bg-slate-800/80 hover:text-slate-100"
          >
            {isMuted ? (
              <VolumeX className="h-4 w-4 text-amber-300" />
            ) : (
              <Volume2 className="h-4 w-4 text-teal-300" />
            )}
          </button>
          <button
            type="submit"
            disabled={!commandInput.trim() || aiLoading}
            aria-label="Send command to Unity"
            className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl bg-teal-400/25 text-teal-100 transition hover:bg-teal-400/35 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Send className="h-4 w-4" />
          </button>
        </form>

        {/* Subtle Manual Backup Toggle */}
        <button
          type="button"
          onClick={() =>
            setActivePanel((prev) => (prev === "none" ? "all" : "none"))
          }
          className="relative mt-5 inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-xs text-slate-400 transition hover:bg-slate-900/80 hover:text-slate-200"
        >
          <span>{activePanel === "none" ? "Show all details" : "Hide details"}</span>
          {activePanel === "none" ? (
            <ChevronDown className="h-3.5 w-3.5" />
          ) : (
            <ChevronUp className="h-3.5 w-3.5" />
          )}
        </button>
      </section>

      {/* On-Demand Reveal Panels (Hidden by default!) */}
      {activePanel !== "none" && (
        <div className="space-y-5 border-t border-slate-800/80 pt-6">
          {/* Quick Panel Tabs & Sub-page Shortcuts */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: "schedule", label: "Schedule", icon: CalendarClock },
                  { id: "syllabus", label: "Syllabus", icon: BookOpenCheck },
                  { id: "sunday", label: `Sunday Queue (${sundayQueue.length})`, icon: Sun },
                  { id: "all", label: "All", icon: Sparkles },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = activePanel === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActivePanel(tab.id)}
                    className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                      active
                        ? "border-teal-400/35 bg-teal-500/15 text-teal-100"
                        : "border-slate-800 bg-slate-900/60 text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setActivePanel("none")}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-slate-800 px-2.5 py-1 text-xs text-slate-400 hover:text-slate-100"
            >
              <X className="h-3.5 w-3.5" />
              Close
            </button>
          </div>

          {/* Schedule Panel */}
          {(activePanel === "schedule" || activePanel === "all") && (
            <div className="space-y-4 rounded-2xl border border-slate-800/90 bg-slate-900/55 p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-slate-100">
                    Today&apos;s Schedule
                  </h2>
                  <p className="text-xs text-slate-400">
                    Library window: {todaySchedule.libraryStart}–{todaySchedule.libraryEnd} (
                    {formatDuration(todaySchedule.libraryWindowMinutes)}) · Strict 8h sleep lock
                  </p>
                </div>
                <Link
                  href="/unity/check-in"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300/30 bg-amber-400/10 px-3 py-1.5 text-xs font-medium text-amber-100 hover:bg-amber-400/20"
                >
                  <MoonStar className="h-3.5 w-3.5" />
                  Night Check-In
                </Link>
              </div>

              <div className="grid gap-2 sm:grid-cols-2">
                {todaySchedule.blocks.map((block) => {
                  const done = Boolean(todayLog.completedBlocks[block.id]);
                  const isCurrent = activeBlock?.id === block.id;
                  return (
                    <button
                      key={block.id}
                      type="button"
                      disabled={block.offToday}
                      onClick={() => toggleBlockComplete(block.id)}
                      className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition ${
                        block.offToday
                          ? "border-slate-800/60 bg-slate-950/25 opacity-55 cursor-not-allowed"
                          : isCurrent
                            ? "border-teal-400/45 bg-teal-500/12"
                            : done
                              ? "border-slate-800 bg-slate-950/40 opacity-75"
                              : "border-slate-800/90 bg-slate-950/50 hover:border-slate-700"
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
                            done
                              ? "border-teal-200 bg-teal-400 text-slate-950"
                              : "border-slate-600 text-transparent"
                          }`}
                        >
                          <Check className="h-3 w-3 stroke-[3]" />
                        </span>
                        <span
                          className={`truncate text-xs font-medium ${
                            done ? "line-through text-slate-400" : "text-slate-100"
                          }`}
                        >
                          {block.title}
                        </span>
                      </div>
                      <span className="shrink-0 font-mono text-[11px] text-slate-400">
                        {block.offToday
                          ? "OFF"
                          : `${block.startTime}–${block.endTime}`}
                      </span>
                    </button>
                  );
                })}
              </div>

              {activePlanTasks.length > 0 && (
                <div className="space-y-2 border-t border-slate-800 pt-4">
                  <p className="text-[11px] font-semibold tracking-wider text-emerald-300/90 uppercase">
                    Active Library / Open Window Tasks
                  </p>
                  <PlanTaskList
                    tasks={activePlanTasks}
                    compact
                    onToggleTask={togglePlannedTaskComplete}
                  />
                </div>
              )}
            </div>
          )}

          {/* Syllabus Panel */}
          {(activePanel === "syllabus" || activePanel === "all") && (
            <div className="space-y-4 rounded-2xl border border-slate-800/90 bg-slate-900/55 p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-slate-100">
                  Syllabus Progress
                </h2>
                <Link
                  href="/unity/syllabus"
                  className="text-xs font-medium text-emerald-300 hover:text-emerald-200"
                >
                  Open full Syllabus Tracker →
                </Link>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                {(["cse", "philosophy", "gov"] as TrackId[]).map((trackId) => {
                  const subs = state.subjects.filter((s) => s.trackId === trackId);
                  const total = subs.reduce((sum, s) => sum + s.topics.length, 0);
                  const done = subs.reduce(
                    (sum, s) => sum + s.topics.filter((t) => t.completed).length,
                    0,
                  );
                  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
                  return (
                    <div
                      key={trackId}
                      className="rounded-xl border border-slate-800 bg-slate-950/50 p-3.5 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-slate-100">
                          {TRACK_META[trackId].shortLabel}
                        </span>
                        <span className="font-mono text-slate-400">
                          {done}/{total}
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                        <div
                          className={`h-full rounded-full ${TRACK_COLOR_BAR[trackId]}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Sunday Queue Panel */}
          {(activePanel === "sunday" || activePanel === "all") && (
            <div className="space-y-3 rounded-2xl border border-slate-800/90 bg-slate-900/55 p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-100">
                  <Sun className="h-4 w-4 text-amber-300" />
                  Sunday Queue ({sundayQueue.length})
                </h2>
                <span className="text-[11px] text-slate-400">
                  Overflow parked safely so weekdays stay calm
                </span>
              </div>
              <PlanTaskList
                tasks={sundayQueue}
                compact
                onPromoteToTomorrow={moveSundayTaskToTomorrow}
                emptyMessage="Nothing moved to Sunday yet — weekdays look calm and open."
              />
            </div>
          )}

          {/* Subtle links to secondary Unity pages */}
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1 text-xs text-slate-400">
            <Link
              href="/unity/check-in"
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-800 bg-slate-900/60 px-3 py-1.5 hover:text-slate-100"
            >
              <MoonStar className="h-3.5 w-3.5 text-amber-300" />
              Night Check-In
            </Link>
            <Link
              href="/unity/syllabus"
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-800 bg-slate-900/60 px-3 py-1.5 hover:text-slate-100"
            >
              <BookOpenCheck className="h-3.5 w-3.5 text-emerald-300" />
              Syllabus
            </Link>
            <Link
              href="/unity/insights"
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-800 bg-slate-900/60 px-3 py-1.5 hover:text-slate-100"
            >
              <LineChart className="h-3.5 w-3.5 text-teal-300" />
              Insights
            </Link>
            <Link
              href="/unity/settings"
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-800 bg-slate-900/60 px-3 py-1.5 hover:text-slate-100"
            >
              <Settings className="h-3.5 w-3.5 text-slate-300" />
              Settings &amp; Lock
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
