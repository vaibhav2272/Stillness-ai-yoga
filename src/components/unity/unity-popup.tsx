"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  Clock,
  Loader2,
  Lock,
  Mic,
  MicOff,
  Minus,
  Plus,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Sun,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useStillness } from "@/context/unity-context";
import { formatDuration, getDateKeyOffset } from "@/lib/unity/schedule";
import {
  FREE_TIME_SUGGESTIONS,
  type SpeechRecognitionInstanceLike,
  extractDurationFromSpeech,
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
import { TRACK_BADGE_STYLE } from "@/components/unity/category-style";

const DISRUPTION_CHIPS = [
  "No study today",
  "College ran late by 45 min",
  "Feeling tired after lab",
  "Unexpected errand — less time",
  "Headache — keep it very light",
];

type ConversationPhase = "ready" | "awaiting_free_time";

export function UnityPopup() {
  const {
    state,
    todayKey,
    activeDayMode,
    todaySchedule,
    unityOpen,
    unityMode,
    unityGreeting,
    unitySpeaking,
    speechSupported,
    lastDisruption,
    aiLoading,
    closeUnity,
    setUnityMode,
    toggleUnityVoiceMuted,
    speakWithUnity,
    addManualLibraryTask,
    removePlannedTask,
    updatePlannedTaskDuration,
    applyDisruption,
    applyNoStudy,
    scheduleFreeTimeActivity,
    replanWithAI,
    openFocusShield,
  } = useStillness();

  const [briefingInput, setBriefingInput] = useState("");
  const [briefingDuration, setBriefingDuration] = useState(30);
  const [disruptionInput, setDisruptionInput] = useState("");
  const [freeTimeInput, setFreeTimeInput] = useState("");

  const [handsFree, setHandsFree] = useState(true);
  const [dictating, setDictating] = useState(false);
  const [liveTranscript, setLiveTranscript] = useState("");
  const [unityStatusMessage, setUnityStatusMessage] = useState<string | null>(null);
  const [dictationError, setDictationError] = useState<string | null>(null);
  const [confirmedNote, setConfirmedNote] = useState<string | null>(null);
  const [phase, setPhase] = useState<ConversationPhase>("ready");
  const [freeMinutesOpen, setFreeMinutesOpen] = useState<number>(0);

  const recRef = useRef<SpeechRecognitionInstanceLike | null>(null);
  const openRef = useRef(unityOpen);
  const phaseRef = useRef<ConversationPhase>(phase);
  const freeMinutesRef = useRef(freeMinutesOpen);
  const unityModeRef = useRef(unityMode);
  const handsFreeRef = useRef(handsFree);
  const mutedRef = useRef(state.settings.unityVoiceMuted);
  const isSpeakingRef = useRef(false);
  const hasAutoListenedRef = useRef(false);

  useEffect(() => {
    openRef.current = unityOpen;
  }, [unityOpen]);
  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);
  useEffect(() => {
    freeMinutesRef.current = freeMinutesOpen;
  }, [freeMinutesOpen]);
  useEffect(() => {
    unityModeRef.current = unityMode;
  }, [unityMode]);
  useEffect(() => {
    handsFreeRef.current = handsFree;
  }, [handsFree]);
  useEffect(() => {
    mutedRef.current = state.settings.unityVoiceMuted;
  }, [state.settings.unityVoiceMuted]);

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
    setDictating(false);
  }, []);

  const startListeningRef = useRef<() => void>(() => {});

  const sayAndListen = useCallback(
    (text: string, autoResumeMic = true) => {
      stopListening();
      setUnityStatusMessage(text);

      if (mutedRef.current) {
        isSpeakingRef.current = false;
        if (autoResumeMic && handsFreeRef.current && openRef.current && speechSupported) {
          window.setTimeout(() => startListeningRef.current(), 250);
        }
        return;
      }

      isSpeakingRef.current = true;
      speakUnity(
        text,
        false,
        () => {
          isSpeakingRef.current = true;
        },
        () => {
          isSpeakingRef.current = false;
          if (autoResumeMic && handsFreeRef.current && openRef.current && speechSupported) {
            window.setTimeout(() => {
              if (openRef.current && !isSpeakingRef.current) {
                startListeningRef.current();
              }
            }, 300);
          }
        },
        state.settings.unityLanguage ?? "en-IN",
      );
    },
    [speechSupported, stopListening, state.settings.unityLanguage],
  );

  const handleVoiceCommand = useCallback(
    async (rawTranscript: string) => {
      const clean = rawTranscript.trim();
      if (!clean) return;
      setLiveTranscript("");
      setDictationError(null);

      // 1. Follow-up answer after "no study today"
      if (phaseRef.current === "awaiting_free_time") {
        const confirmation = scheduleFreeTimeActivity(
          clean,
          freeMinutesRef.current || Math.max(20, todaySchedule.libraryWindowMinutes),
        );
        setPhase("ready");
        setFreeTimeInput("");
        setConfirmedNote(confirmation);
        sayAndListen(confirmation, false);
        return;
      }

      // 2. "No study" trigger — works from ANY tab inside Unity's pop-up!
      if (isNoStudyIntent(clean)) {
        const useHinglish =
          isHinglishText(clean) || (state.settings.unityLanguage ?? "en-IN") === "hi-IN";
        const result = applyNoStudy(clean, useHinglish);
        setUnityMode("disruption");
        setPhase("awaiting_free_time");
        setFreeMinutesOpen(result.freeMinutes);
        setConfirmedNote(null);
        sayAndListen(result.question, true);
        return;
      }

      // 3. Plan confirmation by voice
      if (isConfirmIntent(clean) && unityModeRef.current === "briefing") {
        const msg = isMorningNow()
          ? "Plan confirmed, sir. Your 8-hour sleep stays protected. Have a calm, focused day."
          : "Updated and confirmed, sir. Everything stays grounded around your stillness.";
        setConfirmedNote(msg);
        sayAndListen(msg, false);
        window.setTimeout(() => closeUnity(), 1800);
        return;
      }

      // 4. Replan command by voice
      if (isReplanIntent(clean)) {
        sayAndListen("Refreshing your Library plan while protecting 8 hours of sleep.", false);
        const plan = await replanWithAI({
          targetDate: activeDayMode === "sunday" ? todayKey : getDateKeyOffset(todayKey, 1),
        });
        if (plan) {
          setConfirmedNote("Unity refreshed your Library plan while protecting 8h sleep.");
          sayAndListen(plan.coachNote, true);
        }
        return;
      }

      // 5. Disruption / "Something Came Up"
      if (unityModeRef.current === "disruption" || isDisruptionIntent(clean)) {
        setUnityMode("disruption");
        const result = applyDisruption(clean, false);
        setConfirmedNote(result.summary);
        sayAndListen(result.summary, true);
        return;
      }

      // 6. Default inside Morning Briefing: add spoken task directly
      const mins = extractDurationFromSpeech(clean, briefingDuration);
      const isReading = /book|read|chapter|pages|novel/i.test(clean);
      const isPhil = /phil|logic|kant|vedanta|ethics|nyaya|indian|western/i.test(clean);
      const isGov = /quant|ssc|rrb|gk|polity|reasoning|english/i.test(clean);
      const track = isReading ? "reading" : isPhil ? "philosophy" : isGov ? "gov" : "cse";

      addManualLibraryTask(clean, mins, track);
      const msg = `Added ${clean} for ${mins} minutes to today's plan. Anything else, sir?`;
      setConfirmedNote(msg);
      sayAndListen(msg, true);
    },
    [
      activeDayMode,
      addManualLibraryTask,
      applyDisruption,
      applyNoStudy,
      briefingDuration,
      closeUnity,
      replanWithAI,
      sayAndListen,
      scheduleFreeTimeActivity,
      setUnityMode,
      state.settings.unityLanguage,
      todayKey,
      todaySchedule.libraryWindowMinutes,
    ],
  );

  const startListening = useCallback(() => {
    if (!openRef.current || isSpeakingRef.current) return;
    setDictationError(null);

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setDictationError("Voice input is unavailable in this browser — type below instead.");
      return;
    }

    stopListening();

    try {
      const rec = new Ctor();
      rec.continuous = false;
      rec.interimResults = true;
      rec.lang = state.settings.unityLanguage ?? "en-IN";

      let finalTranscript = "";

      rec.onresult = (event) => {
        let interim = "";
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const item = event.results[i];
          const text = item?.[0]?.transcript ?? "";
          if (item?.isFinal) {
            finalTranscript += ` ${text}`;
          } else {
            interim += ` ${text}`;
          }
        }
        setLiveTranscript((finalTranscript + interim).trim());
      };

      rec.onerror = (ev) => {
        if (ev.error === "not-allowed" || ev.error === "service-not-allowed") {
          setDictationError("Microphone permission blocked — allow mic access or type below.");
          setHandsFree(false);
        } else if (ev.error !== "no-speech" && ev.error !== "aborted") {
          setDictationError("Didn't catch that — tap the mic or type calmly.");
        }
        setDictating(false);
      };

      rec.onend = () => {
        setDictating(false);
        recRef.current = null;
        const spoken = finalTranscript.trim();
        if (spoken) {
          void handleVoiceCommand(spoken);
        }
      };

      recRef.current = rec;
      setDictating(true);
      rec.start();
    } catch {
      setDictationError("Could not start microphone.");
      setDictating(false);
    }
  }, [handleVoiceCommand, stopListening, state.settings.unityLanguage]);

  useEffect(() => {
    startListeningRef.current = startListening;
  }, [startListening]);

  // Clean reset when closing, and auto-arm mic shortly after opening
  useEffect(() => {
    if (!unityOpen) {
      stopListening();
      stopUnitySpeech();
      hasAutoListenedRef.current = false;
      queueMicrotask(() => {
        setLiveTranscript("");
        setDictationError(null);
        setConfirmedNote(null);
        setUnityStatusMessage(null);
        setPhase("ready");
        setFreeMinutesOpen(0);
        setFreeTimeInput("");
      });
      return;
    }

    if (speechSupported && handsFree && !hasAutoListenedRef.current) {
      hasAutoListenedRef.current = true;
      // Wait briefly so Unity's opening greeting speaks first without mic feedback.
      const timer = window.setTimeout(() => {
        if (openRef.current && handsFreeRef.current && !isSpeakingRef.current) {
          startListeningRef.current();
        }
      }, mutedRef.current ? 350 : 2800);
      return () => window.clearTimeout(timer);
    }
  }, [unityOpen, speechSupported, handsFree, stopListening]);

  // Close cleanly on Escape
  useEffect(() => {
    if (!unityOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeUnity();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [unityOpen, closeUnity]);

  if (!unityOpen) return null;

  const isMuted = state.settings.unityVoiceMuted;
  const currentTasks = state.latestPlan?.tomorrowPlan ?? [];
  const totalPlannedMins = currentTasks.reduce((s, t) => s + t.durationMinutes, 0);

  const handleAddBriefingTask = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = briefingInput.trim();
    if (!clean) return;
    setBriefingInput("");
    void handleVoiceCommand(clean);
  };

  const handleConfirmMorning = () => {
    const msg = isMorningNow()
      ? "Plan confirmed, sir. Your 8-hour sleep stays protected. Have a calm, focused day."
      : "Updated and confirmed, sir. Everything stays grounded around your stillness.";
    sayAndListen(msg, false);
    setConfirmedNote(msg);
    window.setTimeout(() => closeUnity(), 1200);
  };

  const handleReplanInsideUnity = async () => {
    setConfirmedNote(null);
    const plan = await replanWithAI({
      targetDate: activeDayMode === "sunday" ? todayKey : getDateKeyOffset(todayKey, 1),
      todayNote: briefingInput.trim() || undefined,
    });
    if (plan) {
      setConfirmedNote("Unity refreshed your Library plan while protecting 8h sleep.");
      sayAndListen(plan.coachNote, true);
    }
  };

  const handleDisruptionSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const text = disruptionInput.trim();
    if (!text) return;
    setDisruptionInput("");
    if (isNoStudyIntent(text)) {
      const useHinglish =
        isHinglishText(text) || (state.settings.unityLanguage ?? "en-IN") === "hi-IN";
      const result = applyNoStudy(text, useHinglish);
      setPhase("awaiting_free_time");
      setFreeMinutesOpen(result.freeMinutes);
      sayAndListen(result.question, true);
      return;
    }
    const result = applyDisruption(text, false);
    setConfirmedNote(result.summary);
    sayAndListen(result.summary, true);
  };

  const handleSelectFreeTime = (activity: string) => {
    const mins = freeMinutesOpen || Math.max(20, todaySchedule.libraryWindowMinutes);
    const confirmation = scheduleFreeTimeActivity(activity, mins);
    setPhase("ready");
    setFreeTimeInput("");
    setConfirmedNote(confirmation);
    sayAndListen(confirmation, false);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label="Unity Quick Pop-Up"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeUnity();
      }}
    >
      <div className="relative w-full max-w-xl overflow-hidden rounded-3xl border border-teal-400/25 bg-[#0f1729]/95 shadow-2xl shadow-slate-950/80">
        {/* Top ambient glow */}
        <div className="pointer-events-none absolute -top-20 left-1/2 -translate-x-1/2 h-40 w-80 rounded-full bg-teal-400/15 blur-3xl" />

        {/* Header */}
        <div className="relative flex items-start justify-between gap-4 border-b border-slate-800/90 px-5 py-4 sm:px-6">
          <div className="flex items-center gap-3.5">
            <div
              className={`relative flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-teal-300/35 bg-gradient-to-br from-indigo-500/25 via-teal-500/25 to-amber-400/15 ${
                unitySpeaking || dictating ? "ring-2 ring-teal-300/50 animate-pulse" : ""
              }`}
            >
              <Sparkles className="h-5 w-5 text-teal-200" />
              <span
                className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-[#0f1729] ${
                  unitySpeaking
                    ? "bg-teal-300"
                    : dictating
                      ? "bg-amber-300"
                      : "bg-indigo-300"
                }`}
              />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-semibold tracking-tight text-slate-50">
                  Unity
                </h2>
                <span className="rounded-full border border-teal-400/25 bg-teal-500/10 px-2 py-0.5 text-[10px] font-medium text-teal-200">
                  {unitySpeaking
                    ? "Speaking..."
                    : dictating
                      ? "Listening..."
                      : isMuted
                        ? "Text-only"
                        : "Ready"}
                </span>
              </div>
              <p className="mt-0.5 text-xs leading-relaxed text-teal-100/90">
                &ldquo;{unityStatusMessage ?? unityGreeting}&rdquo;
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={toggleUnityVoiceMuted}
              title={isMuted ? "Unmute Unity voice" : "Mute / Text-only mode"}
              className={`inline-flex cursor-pointer items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-medium transition ${
                isMuted
                  ? "border-amber-300/35 bg-amber-500/15 text-amber-100"
                  : "border-slate-700 bg-slate-800/70 text-slate-300 hover:text-slate-100"
              }`}
            >
              {isMuted ? (
                <>
                  <VolumeX className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Text only</span>
                </>
              ) : (
                <>
                  <Volume2 className="h-3.5 w-3.5 text-teal-300" />
                  <span className="hidden sm:inline">Voice on</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={closeUnity}
              aria-label="Close Unity pop-up"
              className="cursor-pointer rounded-xl border border-slate-800 bg-slate-900/80 p-1.5 text-slate-400 hover:text-slate-100 transition"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Always-ready Hands-Free Voice Bar */}
        {speechSupported && (
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-800/80 bg-gradient-to-r from-teal-500/[0.08] via-slate-950/60 to-indigo-500/[0.08] px-5 py-2.5 sm:px-6">
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  if (dictating) {
                    stopListening();
                  } else {
                    stopUnitySpeech();
                    isSpeakingRef.current = false;
                    startListening();
                  }
                }}
                className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                  dictating
                    ? "border-amber-300/60 bg-amber-400/20 text-amber-50 animate-pulse"
                    : "border-teal-300/40 bg-teal-500/20 text-teal-100 hover:bg-teal-500/30"
                }`}
              >
                {dictating ? (
                  <>
                    <MicOff className="h-3.5 w-3.5" />
                    <span>Listening…</span>
                  </>
                ) : (
                  <>
                    <Mic className="h-3.5 w-3.5" />
                    <span>Tap to Speak</span>
                  </>
                )}
              </button>
              <p className="truncate text-[11px] text-slate-300">
                {liveTranscript
                  ? `“${liveTranscript}”`
                  : phase === "awaiting_free_time"
                    ? 'Say e.g. "rest", "book reading", "light walk", or "meditation"'
                    : 'Say "no study today", a task to add, "replan", or "confirm"'}
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                setHandsFree((prev) => {
                  const next = !prev;
                  if (!next) stopListening();
                  return next;
                });
              }}
              className={`shrink-0 cursor-pointer rounded-full border px-2 py-0.5 text-[10px] font-medium transition ${
                handsFree
                  ? "border-teal-400/30 bg-teal-500/15 text-teal-200"
                  : "border-slate-700 bg-slate-900 text-slate-400"
              }`}
            >
              Hands-free: {handsFree ? "On" : "Off"}
            </button>
          </div>
        )}

        {/* Mode Switcher Tabs */}
        <div className="flex items-center gap-1.5 border-b border-slate-800/80 px-5 py-2.5 sm:px-6 bg-slate-950/35">
          <button
            type="button"
            onClick={() => {
              setPhase("ready");
              setUnityMode("briefing");
            }}
            className={`flex-1 cursor-pointer rounded-xl px-3 py-1.5 text-xs font-semibold transition border ${
              unityMode === "briefing"
                ? "border-teal-400/35 bg-teal-500/15 text-teal-100"
                : "border-transparent text-slate-400 hover:text-slate-200"
            }`}
          >
            Morning Briefing &amp; Tasks
          </button>
          <button
            type="button"
            onClick={() => setUnityMode("disruption")}
            className={`flex-1 cursor-pointer rounded-xl px-3 py-1.5 text-xs font-semibold transition border ${
              unityMode === "disruption"
                ? "border-amber-300/35 bg-amber-500/15 text-amber-100"
                : "border-transparent text-slate-400 hover:text-slate-200"
            }`}
          >
            Something Came Up
          </button>
        </div>

        {/* Body */}
        <div className="max-h-[60vh] overflow-y-auto px-5 py-4 sm:px-6 space-y-4">
          {dictationError && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-400/25 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              <span>{dictationError}</span>
            </div>
          )}

          {/* Active "No Study" Free-Time Choice Prompt */}
          {phase === "awaiting_free_time" && (
            <div className="space-y-3 rounded-2xl border border-teal-300/35 bg-teal-500/[0.09] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-teal-100">
                  Study tasks moved to Sunday
                </p>
                <span className="rounded-full border border-teal-300/35 bg-slate-950/60 px-2.5 py-0.5 font-mono text-[11px] text-teal-200">
                  {freeMinutesOpen}m free before {state.settings.bedtime}
                </span>
              </div>
              <p className="text-xs leading-relaxed text-slate-200">
                What would you like to do with your remaining{" "}
                <strong className="text-teal-200">
                  {formatDuration(freeMinutesOpen)}
                </strong>{" "}
                before your 8h sleep lock? Speak your choice or tap one below:
              </p>

              <div className="flex flex-wrap gap-2">
                {FREE_TIME_SUGGESTIONS.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => handleSelectFreeTime(suggestion)}
                    className="cursor-pointer rounded-full border border-teal-300/35 bg-slate-950/70 px-3 py-1.5 text-xs font-medium text-teal-100 transition hover:bg-teal-400/25"
                  >
                    {suggestion}
                  </button>
                ))}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!freeTimeInput.trim()) return;
                  handleSelectFreeTime(freeTimeInput.trim());
                }}
                className="flex items-center gap-2 pt-1"
              >
                <input
                  type="text"
                  value={freeTimeInput}
                  onChange={(e) => setFreeTimeInput(e.target.value)}
                  placeholder="Or type another activity (e.g., call family, journaling)..."
                  className="flex-1 rounded-xl border border-slate-700 bg-slate-950/70 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-teal-400/60 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!freeTimeInput.trim()}
                  className="cursor-pointer rounded-xl bg-teal-400/25 border border-teal-300/40 px-3.5 py-2 text-xs font-semibold text-teal-50 hover:bg-teal-400/35 disabled:opacity-45"
                >
                  Schedule
                </button>
              </form>
            </div>
          )}

          {unityMode === "briefing" ? (
            <div className="space-y-4">
              {/* Summary Strip */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/45 px-3.5 py-2.5 text-xs">
                <div className="flex items-center gap-2 text-slate-300">
                  <Clock className="h-3.5 w-3.5 text-emerald-300" />
                  <span>
                    Library Window:{" "}
                    <strong className="font-mono text-slate-100">
                      {todaySchedule.libraryStart}–{todaySchedule.libraryEnd}
                    </strong>{" "}
                    ({formatDuration(todaySchedule.libraryWindowMinutes)})
                  </span>
                </div>
                <span className="inline-flex items-center gap-1 font-mono text-[11px] text-indigo-200">
                  <Lock className="h-3 w-3 text-indigo-300" />
                  8h sleep locked
                </span>
              </div>

              {/* Current Library Tasks */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-slate-400">
                  <span>Today&apos;s Library Tasks</span>
                  <span className="font-mono text-slate-300">
                    {formatDuration(totalPlannedMins)} total
                  </span>
                </div>
                {currentTasks.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-700/70 bg-slate-950/30 p-3.5 text-xs text-slate-400">
                    No Library tasks queued yet. Speak a task, type below, or tap{" "}
                    <span className="text-teal-200 font-medium">Replan with Unity</span>.
                  </div>
                ) : (
                  <ul className="space-y-2">
                    {currentTasks.map((task) => {
                      const badge = TRACK_BADGE_STYLE[task.track] ?? TRACK_BADGE_STYLE.review;
                      return (
                        <li
                          key={task.id}
                          className="flex items-center gap-2.5 rounded-xl border border-slate-800 bg-slate-950/50 px-3 py-2"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-xs font-medium text-slate-100">
                              {task.title}
                            </div>
                            <span
                              className={`mt-1 inline-flex rounded-full border px-1.5 py-0.2 text-[10px] ${badge.className}`}
                            >
                              {badge.label}
                            </span>
                          </div>
                          <div className="flex items-center gap-1 shrink-0 font-mono text-[11px] text-slate-300">
                            <button
                              type="button"
                              onClick={() =>
                                updatePlannedTaskDuration(task.id, task.durationMinutes - 10)
                              }
                              className="cursor-pointer rounded-md border border-slate-700 p-1 text-slate-400 hover:text-slate-100"
                              aria-label="Shorten task by 10 minutes"
                            >
                              <Minus className="h-3 w-3" />
                            </button>
                            <span className="w-9 text-center">{task.durationMinutes}m</span>
                            <button
                              type="button"
                              onClick={() =>
                                updatePlannedTaskDuration(task.id, task.durationMinutes + 10)
                              }
                              className="cursor-pointer rounded-md border border-slate-700 p-1 text-slate-400 hover:text-slate-100"
                              aria-label="Extend task by 10 minutes"
                            >
                              <Plus className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => removePlannedTask(task.id)}
                              className="ml-1 cursor-pointer rounded-md p-1 text-slate-500 hover:text-rose-300"
                              aria-label="Remove task"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              {/* Optional Text Input */}
              <form onSubmit={handleAddBriefingTask} className="space-y-2.5">
                <label className="text-xs font-medium text-slate-300 block">
                  Optional text command (or just speak above)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={briefingInput}
                    onChange={(e) => setBriefingInput(e.target.value)}
                    placeholder='e.g., "Revise Symbolic Logic" or "no study today"'
                    className="flex-1 rounded-xl border border-slate-700 bg-slate-950/60 px-3.5 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-teal-400/60 focus:outline-none"
                  />
                  <select
                    value={briefingDuration}
                    onChange={(e) => setBriefingDuration(Number(e.target.value))}
                    className="rounded-xl border border-slate-700 bg-slate-950/60 px-2.5 py-2 text-xs font-mono text-slate-200 focus:outline-none"
                  >
                    {[15, 20, 30, 45, 60].map((m) => (
                      <option key={m} value={m}>
                        {m}m
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="submit"
                      disabled={!briefingInput.trim()}
                      className="cursor-pointer rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-100 hover:bg-emerald-500/25 disabled:opacity-45 transition"
                    >
                      + Run / Add
                    </button>
                    <button
                      type="button"
                      onClick={handleReplanInsideUnity}
                      disabled={aiLoading}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/70 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-teal-400/40 disabled:opacity-50 transition"
                    >
                      {aiLoading ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="h-3.5 w-3.5 text-teal-300" />
                      )}
                      <span>Replan with Unity</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={handleConfirmMorning}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-teal-300/40 bg-teal-400/20 px-4 py-1.5 text-xs font-semibold text-teal-50 hover:bg-teal-400/30 transition"
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>Confirm Plan</span>
                  </button>
                </div>
              </form>

              {confirmedNote && (
                <div className="rounded-xl border border-teal-400/25 bg-teal-500/10 px-3.5 py-2 text-xs text-teal-100">
                  {confirmedNote}
                </div>
              )}
            </div>
          ) : (
            /* "Something Came Up" Auto-Reschedule Mode */
            <div className="space-y-4">
              <div className="rounded-xl border border-indigo-400/20 bg-indigo-500/[0.08] px-3.5 py-2.5 text-xs text-indigo-100/90 space-y-1.5">
                <div className="flex items-center gap-1.5 font-semibold">
                  <Lock className="h-3.5 w-3.5 text-indigo-300" />
                  <span>Protected Anchors (Never Touched)</span>
                </div>
                <div className="flex flex-wrap gap-1.5 text-[11px] text-indigo-200/85">
                  <span className="rounded-md border border-indigo-400/25 bg-slate-950/40 px-2 py-0.5">
                    8h Sleep Lock ({state.settings.bedtime})
                  </span>
                  <span className="rounded-md border border-slate-700 bg-slate-950/40 px-2 py-0.5 text-slate-300">
                    Baths 1 &amp; 2
                  </span>
                  <span className="rounded-md border border-slate-700 bg-slate-950/40 px-2 py-0.5 text-slate-300">
                    Meals 1 &amp; 2
                  </span>
                  <span className="rounded-md border border-slate-700 bg-slate-950/40 px-2 py-0.5 text-slate-300">
                    10m Library Walk
                  </span>
                </div>
              </div>

              <form onSubmit={handleDisruptionSubmit} className="space-y-3">
                <textarea
                  rows={2}
                  value={disruptionInput}
                  onChange={(e) => setDisruptionInput(e.target.value)}
                  placeholder='Speak above or type (e.g., "no study today", "college ran late by 45 min")...'
                  className="w-full rounded-xl border border-amber-300/25 bg-slate-950/60 px-3.5 py-2.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-amber-300/60 focus:outline-none"
                />

                <div className="flex flex-wrap gap-1.5">
                  {DISRUPTION_CHIPS.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => {
                        if (isNoStudyIntent(chip)) {
                          const useHinglish =
                            isHinglishText(chip) ||
                            (state.settings.unityLanguage ?? "en-IN") === "hi-IN";
                          const result = applyNoStudy(chip, useHinglish);
                          setPhase("awaiting_free_time");
                          setFreeMinutesOpen(result.freeMinutes);
                          sayAndListen(result.question, true);
                        } else {
                          setDisruptionInput(chip);
                        }
                      }}
                      className="cursor-pointer rounded-full border border-slate-700/80 bg-slate-900/70 px-2.5 py-1 text-[11px] text-slate-300 hover:border-amber-300/40 hover:text-amber-100 transition"
                    >
                      {chip}
                    </button>
                  ))}
                </div>

                <div className="flex items-center justify-end gap-2">
                  <button
                    type="submit"
                    disabled={!disruptionInput.trim()}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-amber-300/40 bg-amber-400/20 px-4 py-2 text-xs font-semibold text-amber-50 hover:bg-amber-400/30 disabled:opacity-45 transition"
                  >
                    <Sun className="h-3.5 w-3.5" />
                    <span>Trim &amp; Shift Overflow to Sunday</span>
                  </button>
                </div>
              </form>

              {lastDisruption && (
                <div className="space-y-3 rounded-2xl border border-amber-300/25 bg-amber-500/[0.06] p-4">
                  <p className="text-xs leading-relaxed text-amber-50/95">
                    {lastDisruption.summary}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[11px]">
                    <div className="space-y-1.5 rounded-xl border border-slate-800 bg-slate-950/50 p-3">
                      <div className="font-semibold text-emerald-300">
                        Kept Today ({lastDisruption.keptTasks.length})
                      </div>
                      {lastDisruption.keptTasks.length === 0 ? (
                        <div className="text-slate-500">Full rest / free choice.</div>
                      ) : (
                        lastDisruption.keptTasks.map((t) => (
                          <div key={t.id} className="text-slate-200 truncate">
                            · {t.title} ({t.durationMinutes}m)
                          </div>
                        ))
                      )}
                    </div>
                    <div className="space-y-1.5 rounded-xl border border-slate-800 bg-slate-950/50 p-3">
                      <div className="font-semibold text-amber-200">
                        Moved to Sunday ({lastDisruption.movedToSunday.length})
                      </div>
                      {lastDisruption.movedToSunday.length === 0 ? (
                        <div className="text-slate-500">Nothing needed shifting.</div>
                      ) : (
                        lastDisruption.movedToSunday.map((t) => (
                          <div key={t.id} className="text-slate-300 truncate">
                            → {t.title}
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              )}

              {confirmedNote && phase === "ready" && (
                <div className="rounded-xl border border-teal-400/25 bg-teal-500/10 px-3.5 py-2 text-xs text-teal-100">
                  {confirmedNote}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Quiet Footer */}
        <div className="flex items-center justify-between gap-2 border-t border-slate-800/80 bg-slate-950/40 px-5 py-3 sm:px-6 text-[11px] text-slate-400">
          <button
            type="button"
            onClick={openFocusShield}
            className="inline-flex cursor-pointer items-center gap-1.5 text-rose-200/85 hover:text-rose-100 transition"
          >
            <ShieldAlert className="h-3.5 w-3.5" />
            <span>Pause / Distracted?</span>
          </button>
          <div className="flex items-center gap-3">
            {unitySpeaking && (
              <button
                type="button"
                onClick={() => {
                  stopUnitySpeech();
                  isSpeakingRef.current = false;
                }}
                className="cursor-pointer text-teal-200 hover:underline"
              >
                Stop speaking
              </button>
            )}
            <button
              type="button"
              onClick={() => speakWithUnity(unityStatusMessage ?? unityGreeting)}
              className="cursor-pointer text-slate-400 hover:text-slate-200"
            >
              Repeat voice
            </button>
            <span className="font-mono text-slate-500">Esc</span>
          </div>
        </div>
      </div>
    </div>
  );
}
