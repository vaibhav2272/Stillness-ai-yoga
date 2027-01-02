"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Loader2,
  Lock,
  Mic,
  MicOff,
  PhoneOff,
  Send,
  Settings,
  Sparkles,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useStillness } from "@/context/unity-context";
import {
  UnityGeminiLiveClient,
  type LiveSessionState,
  type UnityToolCall,
} from "@/lib/unity/live-client";
import {
  PERSISTENT_CHECKIN_INTERVAL_MS,
  consumeNativeAutoStartVoice,
  findDueImportantCheckIn,
  fireTaskNotification,
  listenForCheckInActions,
  openNativeBackupPicker,
  pauseNativeWakeWordForLive,
  resumeNativeWakeWordAfterLive,
  scheduleNativeDayNotifications,
} from "@/lib/unity/notifications";
import {
  buildDailySchedule,
  formatDuration,
  getActiveDayMode,
  getDateKeyOffset,
} from "@/lib/unity/schedule";
import {
  FREE_TIME_SUGGESTIONS,
  type SpeechRecognitionInstanceLike,
  extractDurationFromSpeech,
  getActiveBlockAndSleepCountdown,
  getSpeechRecognitionCtor,
  isConfirmIntent,
  isDisruptionIntent,
  isFuturePlanQueryIntent,
  isHinglishText,
  isHistoryQueryIntent,
  isNoStudyIntent,
  isReplanIntent,
  isSkipCollegeIntent,
  isTaskDeleteIntent,
  isTaskUpdateIntent,
  matchTaskByName,
  normalizeTaskCategory,
  speakUnity,
  stopUnitySpeech,
} from "@/lib/unity/unity";

export function UnityVoiceHome() {
  const {
    state,
    getLatestState,
    hydrated,
    todayKey,
    activeDayMode,
    todaySchedule,
    speechSupported,
    aiLoading,
    updateTask,
    deleteTask,
    deleteAllTasksExcept,
    addTask,
    getDayHistory,
    addFutureEvent,
    getUpcomingEvents,
    deleteFutureEvent,
    recordCheckInOutcome,
    applyDisruption,
    applyNoStudy,
    skipCollegeToday,
    rescheduleCollege,
    scheduleFreeTimeActivity,
    replanWithAI,
    toggleUnityVoiceMuted,
    setLiveSessionActive,
    needsFreshRestore,
    dismissFreshRestore,
    updateSettings,
  } = useStillness();

  const unityLang = state.settings.unityLanguage ?? "en-IN";

  const [commandInput, setCommandInput] = useState("");
  const [liveState, setLiveState] = useState<LiveSessionState>("idle");
  const [liveModeActive, setLiveModeActive] = useState(false);
  const [liveMuted, setLiveMuted] = useState(false);
  const [audioLevel, setAudioLevel] = useState(0);
  const [liveError, setLiveError] = useState<string | null>(null);
  const [fallbackVoiceEnabled, setFallbackVoiceEnabled] = useState(false);

  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [liveTranscript, setLiveTranscript] = useState("");
  const [replyText, setReplyText] = useState<string>(
    "Good morning sir, aaj ka plan kya hai?",
  );
  const [errorText, setErrorText] = useState<string | null>(null);
  const [awaitingFreeTime, setAwaitingFreeTime] = useState(false);
  const [freeMinutesOpen, setFreeMinutesOpen] = useState(0);
  const [activeCheckIn, setActiveCheckIn] = useState<{
    key: string;
    title: string;
    isCollege: boolean;
    question: string;
  } | null>(null);
  const [clockTick, setClockTick] = useState(0);

  const handledCheckInsRef = useRef<Set<string>>(new Set());
  const checkInRepeatTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const liveClientRef = useRef<UnityGeminiLiveClient | null>(null);
  const recRef = useRef<SpeechRecognitionInstanceLike | null>(null);
  const mutedRef = useRef(state.settings.unityVoiceMuted);
  const fallbackEnabledRef = useRef(fallbackVoiceEnabled);
  const langRef = useRef(unityLang);
  const awaitingRef = useRef(awaitingFreeTime);
  const freeMinutesRef = useRef(freeMinutesOpen);
  const speakingRef = useRef(false);
  const todayKeyRef = useRef(todayKey);
  const latestStateRef = useRef(state);
  const handleLiveToolCallRef = useRef<
    (call: UnityToolCall) => Promise<Record<string, unknown>>
  >(async () => ({ ok: false, error: "Not ready" }));

  useEffect(() => {
    mutedRef.current = state.settings.unityVoiceMuted;
  }, [state.settings.unityVoiceMuted]);
  useEffect(() => {
    fallbackEnabledRef.current = fallbackVoiceEnabled;
  }, [fallbackVoiceEnabled]);
  useEffect(() => {
    langRef.current = unityLang;
  }, [unityLang]);
  useEffect(() => {
    awaitingRef.current = awaitingFreeTime;
  }, [awaitingFreeTime]);
  useEffect(() => {
    freeMinutesRef.current = freeMinutesOpen;
  }, [freeMinutesOpen]);
  useEffect(() => {
    todayKeyRef.current = todayKey;
  }, [todayKey]);
  useEffect(() => {
    latestStateRef.current = state;
  }, [state]);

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

  const stopCheckInLoop = useCallback(() => {
    if (checkInRepeatTimerRef.current) {
      clearInterval(checkInRepeatTimerRef.current);
      checkInRepeatTimerRef.current = null;
    }
  }, []);

  const acknowledgeCheckIn = useCallback(
    (outcome: "going" | "skipped" | "delayed", delayMinutes?: number) => {
      stopCheckInLoop();
      if (!activeCheckIn) return;
      handledCheckInsRef.current.add(activeCheckIn.key);
      const res = recordCheckInOutcome({
        title: activeCheckIn.title,
        outcome,
        delayMinutes,
        isCollege: activeCheckIn.isCollege,
      });
      latestStateRef.current = res.snapshot;
      setActiveCheckIn(null);
      if (outcome === "delayed") {
        const waitMs = Math.max(1, delayMinutes ?? 15) * 60 * 1000;
        const snapshotCheckIn = activeCheckIn;
        window.setTimeout(() => {
          setActiveCheckIn(snapshotCheckIn);
          void fireTaskNotification(
            `Unity Check-In: ${snapshotCheckIn.title}`,
            snapshotCheckIn.question,
            true,
          );
        }, waitMs);
      }
    },
    [activeCheckIn, recordCheckInOutcome, stopCheckInLoop],
  );

  // Sync native Android notifications + daily 05:30 / 21:30 Sleep Lock alarms.
  useEffect(() => {
    if (!hydrated || todayKey === "1970-01-01") return;
    void scheduleNativeDayNotifications({
      blocks: todaySchedule.blocks,
      tasks: state.latestPlan?.tomorrowPlan ?? [],
      events: state.upcomingEvents ?? [],
      todayKey,
      bedtime: state.settings.bedtime,
      wakeTime: todaySchedule.wakeTime,
    });
  }, [
    hydrated,
    todayKey,
    todaySchedule.blocks,
    todaySchedule.wakeTime,
    state.settings.bedtime,
    state.latestPlan?.tomorrowPlan,
    state.upcomingEvents,
  ]);

  // Monitor important tasks / College / exams for persistent ~3-min check-ins.
  useEffect(() => {
    void clockTick;
    if (!hydrated || activeCheckIn) return;
    const due = findDueImportantCheckIn(
      todaySchedule.blocks,
      state.latestPlan?.tomorrowPlan ?? [],
      state.upcomingEvents ?? [],
      todayKey,
      handledCheckInsRef.current,
    );
    if (!due) return;

    setActiveCheckIn(due);
    setReplyText(due.question);
    void fireTaskNotification(`Unity Check-In: ${due.title}`, due.question, true);

    stopCheckInLoop();
    checkInRepeatTimerRef.current = setInterval(() => {
      void fireTaskNotification(`Still waiting: ${due.title}`, due.question, true);
    }, PERSISTENT_CHECKIN_INTERVAL_MS);
  }, [
    clockTick,
    hydrated,
    activeCheckIn,
    todayKey,
    todaySchedule.blocks,
    state.latestPlan?.tomorrowPlan,
    state.upcomingEvents,
    stopCheckInLoop,
  ]);

  useEffect(() => {
    return () => stopCheckInLoop();
  }, [stopCheckInLoop]);

  // Handle inline notification button taps (Going / Delay 15m / Skip) immediately.
  useEffect(() => {
    if (!hydrated) return;
    return listenForCheckInActions((action) => {
      stopCheckInLoop();
      if (activeCheckIn) {
        handledCheckInsRef.current.add(activeCheckIn.key);
      }
      const res = recordCheckInOutcome({
        title: action.title,
        outcome: action.outcome,
        delayMinutes: action.delayMinutes,
        isCollege: action.isCollege,
      });
      latestStateRef.current = res.snapshot;
      setActiveCheckIn(null);
      if (action.outcome === "delayed") {
        const waitMs = Math.max(1, action.delayMinutes ?? 15) * 60 * 1000;
        const msg = `${action.title} ka time ho gaya — shuru kar rahe ho kya?`;
        window.setTimeout(() => {
          void fireTaskNotification(`Unity Check-In: ${action.title}`, msg, true);
        }, waitMs);
      }
    });
  }, [hydrated, activeCheckIn, recordCheckInOutcome, stopCheckInLoop]);

  const stopFallbackListening = useCallback(() => {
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

  const endLiveSession = useCallback(() => {
    if (liveClientRef.current) {
      const client = liveClientRef.current;
      liveClientRef.current = null;
      client.disconnect();
    }
    setLiveSessionActive(false);
    resumeNativeWakeWordAfterLive();
    setLiveModeActive(false);
    setLiveMuted(false);
    setLiveState("idle");
    setAudioLevel(0);
    setLiveTranscript("");
  }, [setLiveSessionActive]);

  useEffect(() => {
    return () => {
      endLiveSession();
      stopFallbackListening();
      stopUnitySpeech();
    };
  }, [endLiveSession, stopFallbackListening]);

  // Silent background tool handler — keeps Unity's internal schedule state synced in localStorage.
  const handleLiveToolCall = useCallback(
    async (call: UnityToolCall): Promise<Record<string, unknown>> => {
      const freshState = getLatestState();
      latestStateRef.current = freshState;
      const allTodayTasks = freshState.latestPlan?.tomorrowPlan ?? [];
      const allSundayTasks = freshState.latestPlan?.sundayQueue ?? [];
      const combinedTasks = [...allTodayTasks, ...allSundayTasks];

      if (call.name === "move_study_to_sunday") {
        const reason = String(call.args.reason ?? "no study today");
        const res = applyNoStudy(reason, true);
        latestStateRef.current = getLatestState();
        setAwaitingFreeTime(true);
        setFreeMinutesOpen(res.freeMinutes);
        return {
          ok: true,
          movedCount: res.movedToSunday.length,
          freeMinutes: res.freeMinutes,
          bedtime: latestStateRef.current.settings.bedtime,
          sleepLockProtected: true,
        };
      }

      if (call.name === "add_remaining_time_plan") {
        const activity = String(call.args.activity ?? "Rest & relax");
        const rawMins = Number(call.args.minutes);
        const { dayMode } = getActiveDayMode(
          freshState.settings,
          todayKeyRef.current,
        );
        const freshSched = buildDailySchedule(
          freshState.settings,
          dayMode,
          todayKeyRef.current,
        );
        const mins =
          Number.isFinite(rawMins) && rawMins > 0
            ? Math.round(rawMins)
            : freeMinutesRef.current || Math.max(20, freshSched.libraryWindowMinutes);
        scheduleFreeTimeActivity(activity, mins);
        latestStateRef.current = getLatestState();
        setAwaitingFreeTime(false);
        return {
          ok: true,
          activity,
          minutes: mins,
          sleepLockProtected: true,
        };
      }

      if (call.name === "update_task") {
        const taskName = String(call.args.taskName ?? "").trim();
        const target = matchTaskByName(combinedTasks, taskName);
        if (!target) {
          return {
            ok: false,
            error: `Could not find a task matching "${taskName}".`,
            availableTasks: combinedTasks.map((t) => t.title),
          };
        }
        const newTitle =
          typeof call.args.newTitle === "string"
            ? call.args.newTitle.trim()
            : undefined;
        const rawMinutes = Number(call.args.newMinutes);
        const newMinutes =
          Number.isFinite(rawMinutes) && rawMinutes >= 5
            ? Math.round(rawMinutes)
            : undefined;
        const newTime =
          typeof call.args.newTime === "string"
            ? call.args.newTime.trim()
            : undefined;
        const isImportant =
          typeof call.args.isImportant === "boolean"
            ? call.args.isImportant
            : undefined;

        const res = updateTask(target.id, {
          title: newTitle || undefined,
          durationMinutes: newMinutes,
          slotLabel: newTime || undefined,
          isImportant,
        });
        latestStateRef.current = res.snapshot;
        return {
          ok: res.ok,
          updatedTask: res.task?.title ?? target.title,
          minutes: res.task?.durationMinutes ?? target.durationMinutes,
          slotLabel: res.task?.slotLabel ?? target.slotLabel,
          list: res.list,
        };
      }

      if (call.name === "skip_college") {
        const res = skipCollegeToday();
        latestStateRef.current = res.snapshot;
        return {
          ok: true,
          collegeSkipped: true,
          openWindowMinutes: res.openWindowMinutes,
          sleepLockProtected: true,
        };
      }

      if (call.name === "reschedule_college") {
        const startTime =
          typeof call.args.startTime === "string" ? call.args.startTime : undefined;
        const endTime =
          typeof call.args.endTime === "string" ? call.args.endTime : undefined;
        const restore =
          typeof call.args.restore === "boolean" ? call.args.restore : false;
        const res = rescheduleCollege({ startTime, endTime, restore });
        latestStateRef.current = res.snapshot;
        return {
          ok: true,
          collegeStart: res.collegeStart,
          collegeEnd: res.collegeEnd,
          restored: restore,
          sleepLockProtected: true,
        };
      }

      if (call.name === "delete_task") {
        const taskName = String(call.args.taskName ?? "").trim();
        // Allow deleting College block directly even if model calls delete_task("college").
        if (/\bcollege\b/i.test(taskName)) {
          const res = skipCollegeToday();
          latestStateRef.current = res.snapshot;
          return {
            ok: true,
            deletedTask: "College",
            openWindowMinutes: res.openWindowMinutes,
            sleepLockProtected: true,
          };
        }
        const target = matchTaskByName(combinedTasks, taskName);
        if (!target) {
          return {
            ok: false,
            error: `Could not find a task matching "${taskName}".`,
            availableTasks: combinedTasks.map((t) => t.title),
          };
        }
        const res = deleteTask(target.id);
        latestStateRef.current = res.snapshot;
        return {
          ok: res.ok,
          deletedTask: target.title,
          list: res.list,
          remainingCount: res.snapshot.latestPlan?.tomorrowPlan.length ?? 0,
        };
      }

      if (call.name === "delete_all_except") {
        const rawKeep = Array.isArray(call.args.keepKeywords)
          ? call.args.keepKeywords.map((v) => String(v))
          : [];
        const keepsCollege = rawKeep.some((kw) => /college/i.test(kw));
        let collegeSkipped = false;
        if (!keepsCollege) {
          const collegeRes = skipCollegeToday();
          latestStateRef.current = collegeRes.snapshot;
          collegeSkipped = true;
        }
        const res = deleteAllTasksExcept(rawKeep);
        latestStateRef.current = res.snapshot;
        return {
          ok: res.ok,
          deletedCount: res.deletedCount,
          collegeSkipped,
          keptTasks: res.keptTasks.map((t) => t.title),
          sleepLockProtected: true,
        };
      }

      if (call.name === "add_task") {
        const title = String(call.args.title ?? "").trim();
        const rawMinutes = Number(call.args.minutes);
        const minutes =
          Number.isFinite(rawMinutes) && rawMinutes >= 5
            ? Math.round(rawMinutes)
            : 30;
        const category =
          typeof call.args.category === "string"
            ? call.args.category
            : undefined;
        const isImportant =
          typeof call.args.isImportant === "boolean"
            ? call.args.isImportant
            : undefined;
        if (!title) {
          return { ok: false, error: "Task title is required." };
        }
        const created = addTask({
          title,
          durationMinutes: minutes,
          track: normalizeTaskCategory(category),
          slotLabel: "Added via Unity",
          reason: "Added by voice in Unity Live.",
          isImportant,
        });
        latestStateRef.current = getLatestState();
        return {
          ok: Boolean(created),
          addedTask: created?.title ?? title,
          minutes: created?.durationMinutes ?? minutes,
        };
      }

      if (call.name === "get_day_history") {
        const dateQuery = String(call.args.date ?? "yesterday");
        const res = getDayHistory(dateQuery);
        if (!res.found || !res.snapshot) {
          return {
            ok: true,
            found: false,
            date: res.date,
            message: `No saved history found for ${res.date}.`,
            availableDates: res.availableDates,
          };
        }
        return {
          ok: true,
          found: true,
          date: res.date,
          snapshot: res.snapshot,
        };
      }

      if (call.name === "add_future_event") {
        const date = String(call.args.date ?? "tomorrow");
        const title = String(call.args.title ?? "").trim();
        const time =
          typeof call.args.time === "string" ? call.args.time : undefined;
        const rawMins = Number(call.args.durationMinutes);
        const durationMinutes =
          Number.isFinite(rawMins) && rawMins > 0 ? Math.round(rawMins) : undefined;
        const type =
          typeof call.args.type === "string" ? call.args.type : "custom";
        const isImportant =
          typeof call.args.isImportant === "boolean"
            ? call.args.isImportant
            : undefined;
        const res = addFutureEvent({
          date,
          title,
          time,
          durationMinutes,
          type,
          isImportant,
        });
        latestStateRef.current = res.snapshot;
        return {
          ok: res.ok,
          event: res.event ?? null,
          sleepLockProtected: true,
        };
      }

      if (call.name === "get_upcoming_events") {
        const date =
          typeof call.args.date === "string" ? call.args.date : undefined;
        const res = getUpcomingEvents(date);
        return {
          ok: true,
          dateFilter: res.dateFilter,
          count: res.events.length,
          events: res.events,
        };
      }

      if (call.name === "delete_future_event") {
        const title = String(call.args.title ?? "").trim();
        const date =
          typeof call.args.date === "string" ? call.args.date : undefined;
        const res = deleteFutureEvent(title, date);
        latestStateRef.current = res.snapshot;
        return {
          ok: res.ok,
          deletedEvent: res.deletedEvent ?? null,
          message: res.ok
            ? `Cancelled ${res.deletedEvent?.title}.`
            : `No matching upcoming event found for "${title}".`,
        };
      }

      if (call.name === "respond_to_checkin") {
        const title = String(call.args.title ?? activeCheckIn?.title ?? "Task");
        const rawOutcome = String(call.args.outcome ?? "going");
        const outcome: "going" | "skipped" | "delayed" =
          rawOutcome === "skipped" || rawOutcome === "delayed"
            ? rawOutcome
            : "going";
        const rawDelay = Number(call.args.delayMinutes);
        const delayMinutes =
          Number.isFinite(rawDelay) && rawDelay > 0 ? Math.round(rawDelay) : 15;
        stopCheckInLoop();
        if (activeCheckIn) {
          handledCheckInsRef.current.add(activeCheckIn.key);
        }
        const res = recordCheckInOutcome({
          title,
          outcome,
          delayMinutes,
          isCollege: /\bcollege\b/i.test(title),
        });
        latestStateRef.current = res.snapshot;
        setActiveCheckIn(null);
        return { ok: true, title, outcome, delayMinutes };
      }

      return { ok: false, error: `Unknown tool: ${call.name}` };
    },
    [
      activeCheckIn,
      addFutureEvent,
      addTask,
      applyNoStudy,
      deleteAllTasksExcept,
      deleteFutureEvent,
      deleteTask,
      getDayHistory,
      getLatestState,
      getUpcomingEvents,
      recordCheckInOutcome,
      rescheduleCollege,
      scheduleFreeTimeActivity,
      skipCollegeToday,
      stopCheckInLoop,
      updateTask,
    ],
  );

  useEffect(() => {
    handleLiveToolCallRef.current = handleLiveToolCall;
  }, [handleLiveToolCall]);

  // Robotic speechSynthesis only runs if user explicitly enabled fallback mode.
  const startFallbackListeningRef = useRef<() => void>(() => {});
  const speakFallback = useCallback(
    (text: string, resumeMic = false) => {
      stopFallbackListening();
      setReplyText(text);

      if (!fallbackEnabledRef.current || mutedRef.current) {
        setSpeaking(false);
        speakingRef.current = false;
        if (resumeMic && fallbackEnabledRef.current && speechSupported) {
          window.setTimeout(() => startFallbackListeningRef.current(), 250);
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
          if (resumeMic && fallbackEnabledRef.current && speechSupported) {
            window.setTimeout(() => {
              if (!speakingRef.current) startFallbackListeningRef.current();
            }, 300);
          }
        },
        langRef.current,
      );
    },
    [speechSupported, stopFallbackListening],
  );

  // Text / fallback command handler updating internal state silently
  const handleNaturalCommand = useCallback(
    async (raw: string) => {
      const clean = raw.trim();
      if (!clean) return;
      setLiveTranscript("");
      setErrorText(null);

      const useHinglish = isHinglishText(clean) || langRef.current === "hi-IN";

      if (awaitingRef.current) {
        const mins =
          freeMinutesRef.current ||
          Math.max(20, todaySchedule.libraryWindowMinutes);
        const confirmMsg = scheduleFreeTimeActivity(clean, mins);
        latestStateRef.current = getLatestState();
        const reply = useHinglish
          ? `Bahut badhiya sir. Maine ${mins} minutes "${clean}" ke liye set kar diye hain.`
          : confirmMsg;
        setAwaitingFreeTime(false);
        speakFallback(reply, false);
        return;
      }

      if (isFuturePlanQueryIntent(clean)) {
        const filter = /\b(kal|tomorrow)\b/i.test(clean)
          ? "tomorrow"
          : /\b(parso)\b/i.test(clean)
            ? "parso"
            : undefined;
        const res = getUpcomingEvents(filter);
        if (res.events.length === 0) {
          speakFallback(
            useHinglish
              ? filter
                ? "Abhi us din ke liye koi special event saved nahi hai sir."
                : "Abhi koi upcoming event saved nahi hai sir."
              : filter
                ? "Nothing special is saved for that day yet."
                : "You have no upcoming events saved yet.",
            false,
          );
          return;
        }
        const summary = res.events
          .slice(0, 4)
          .map(
            (ev) =>
              `${ev.date}: ${ev.title}${ev.time ? ` (${ev.time})` : ""}`,
          )
          .join(", ");
        speakFallback(
          useHinglish
            ? `Aapke saved plans: ${summary}.`
            : `Your upcoming plans: ${summary}.`,
          false,
        );
        return;
      }

      const historyQuery = isHistoryQueryIntent(clean);
      if (historyQuery) {
        const res = getDayHistory(historyQuery);
        if (!res.found || !res.snapshot) {
          speakFallback(
            useHinglish
              ? `${res.date} ka koi saved history record abhi nahi mila sir.`
              : `I don't have a saved history snapshot for ${res.date} yet.`,
            false,
          );
          return;
        }
        const s = res.snapshot;
        const parts: string[] = [];
        if (s.completedTasks.length > 0) {
          parts.push(`done: ${s.completedTasks.slice(0, 4).join(", ")}`);
        }
        if (s.skippedOrShiftedTasks.length > 0) {
          parts.push(`skipped/shifted: ${s.skippedOrShiftedTasks.slice(0, 3).join(", ")}`);
        }
        if (s.remainingTimeActivities.length > 0) {
          parts.push(`free time: ${s.remainingTimeActivities.slice(0, 2).join(", ")}`);
        }
        const summary =
          parts.length > 0
            ? useHinglish
              ? `${res.date} ko — ${parts.join(" | ")}. 8h sleep lock safe tha.`
              : `On ${res.date} — ${parts.join(" | ")}. 8h sleep lock was protected.`
            : useHinglish
              ? `${res.date} ko ek calm din raha, 8h sleep lock protected tha.`
              : `On ${res.date}, you kept a calm day with your 8h sleep lock protected.`;
        speakFallback(summary, false);
        return;
      }

      if (isSkipCollegeIntent(clean)) {
        const res = skipCollegeToday();
        latestStateRef.current = res.snapshot;
        speakFallback(
          useHinglish
            ? `College aaj ke plan se hata diya hai sir. Sirf 8-hour sleep lock (${latestStateRef.current.settings.bedtime}) safe hai.`
            : `College is removed from today's schedule. Only your 8-hour sleep lock (${latestStateRef.current.settings.bedtime}) stays protected.`,
          false,
        );
        return;
      }

      if (isNoStudyIntent(clean)) {
        const res = applyNoStudy(clean, useHinglish);
        latestStateRef.current = getLatestState();
        setAwaitingFreeTime(true);
        setFreeMinutesOpen(res.freeMinutes);
        speakFallback(res.question, true);
        return;
      }

      const deleteQuery = isTaskDeleteIntent(clean);
      if (deleteQuery) {
        const fresh = getLatestState();
        const combined = [
          ...(fresh.latestPlan?.tomorrowPlan ?? []),
          ...(fresh.latestPlan?.sundayQueue ?? []),
        ];
        const target = matchTaskByName(combined, deleteQuery);
        if (target) {
          const res = deleteTask(target.id);
          latestStateRef.current = res.snapshot;
          speakFallback(
            useHinglish
              ? `"${target.title}" hata diya hai sir.`
              : `Removed "${target.title}" from your plan.`,
            false,
          );
          return;
        }
      }

      const updateQuery = isTaskUpdateIntent(clean);
      if (updateQuery) {
        const fresh = getLatestState();
        const combined = [
          ...(fresh.latestPlan?.tomorrowPlan ?? []),
          ...(fresh.latestPlan?.sundayQueue ?? []),
        ];
        const target = matchTaskByName(combined, updateQuery.target);
        if (target) {
          const res = updateTask(target.id, {
            durationMinutes: updateQuery.newMinutes,
            slotLabel: updateQuery.newTime,
          });
          latestStateRef.current = res.snapshot;
          speakFallback(
            useHinglish
              ? `"${target.title}" update kar diya hai sir.`
              : `Updated "${target.title}".`,
            false,
          );
          return;
        }
      }

      if (isDisruptionIntent(clean)) {
        const res = applyDisruption(clean, false);
        latestStateRef.current = getLatestState();
        speakFallback(
          useHinglish
            ? `Samajh gayi sir. ${res.movedToSunday.length} task Sunday par shift kar diye hain, aur 8h sleep lock bilkul safe hai.`
            : res.summary,
          true,
        );
        return;
      }

      if (isReplanIntent(clean)) {
        setReplyText(
          useHinglish
            ? "8-hour sleep lock protect karke plan update kar rahi hoon…"
            : "Updating your plan internally while protecting 8 hours of sleep…",
        );
        const plan = await replanWithAI({
          targetDate:
            activeDayMode === "sunday" ? todayKey : getDateKeyOffset(todayKey, 1),
          todayNote: clean,
        });
        if (plan) {
          latestStateRef.current = getLatestState();
          speakFallback(plan.coachNote, false);
        }
        return;
      }

      if (isConfirmIntent(clean)) {
        speakFallback(
          useHinglish
            ? "Theek hai sir, sab save hai. Zaroorat ho toh bas boliyega."
            : "All set, sir. Everything is saved calmly in the background.",
          false,
        );
        return;
      }

      const mins = extractDurationFromSpeech(clean, 30);
      const isReading = /book|read|chapter|pages|novel|kitab|kitaab/i.test(clean);
      const isPhil = /phil|logic|kant|vedanta|ethics|nyaya|indian|western/i.test(clean);
      const isGov = /quant|ssc|rrb|gk|polity|reasoning|english/i.test(clean);
      const track = isReading
        ? "reading"
        : isPhil
          ? "philosophy"
          : isGov
            ? "gov"
            : "cse";

      addTask({
        title: clean,
        durationMinutes: mins,
        track,
        slotLabel: "Added via Unity",
        reason: "Confirmed in your Unity briefing.",
      });
      latestStateRef.current = getLatestState();
      speakFallback(
        useHinglish
          ? `"${clean}" (${mins}m) aaj ke plan mein save kar diya hai.`
          : `Saved "${clean}" (${mins}m) inside today's plan.`,
        false,
      );
    },
    [
      activeDayMode,
      addTask,
      applyDisruption,
      applyNoStudy,
      deleteTask,
      getDayHistory,
      getLatestState,
      getUpcomingEvents,
      replanWithAI,
      scheduleFreeTimeActivity,
      skipCollegeToday,
      speakFallback,
      todayKey,
      todaySchedule.libraryWindowMinutes,
      updateTask,
    ],
  );

  const startFallbackListening = useCallback(() => {
    setErrorText(null);
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setErrorText(
        "Voice input isn't supported in this browser — type your request below.",
      );
      return;
    }

    stopUnitySpeech();
    speakingRef.current = false;
    setSpeaking(false);
    stopFallbackListening();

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
          setErrorText(
            "Microphone access is blocked — allow mic permission or type below.",
          );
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
  }, [handleNaturalCommand, stopFallbackListening]);

  useEffect(() => {
    startFallbackListeningRef.current = startFallbackListening;
  }, [startFallbackListening]);

  const startGeminiLiveSessionRef = useRef<(autoGreet?: boolean) => Promise<void>>(
    async () => {},
  );

  // Primary Orb Action: true real-time Gemini Live voice session (no silent robotic fallback)
  const startGeminiLiveSession = useCallback(async (autoGreetOnWake = false) => {
    setErrorText(null);
    setLiveError(null);
    stopFallbackListening();
    stopUnitySpeech();
    pauseNativeWakeWordForLive();
    setLiveSessionActive(true);
    setLiveState("connecting");
    setLiveModeActive(true);
    setReplyText(autoGreetOnWake ? "Waking Unity…" : "Connecting to Unity Live…");

    const client = new UnityGeminiLiveClient({
      onStateChange: (next) => {
        setLiveState(next);
        if (next === "listening") {
          setReplyText(autoGreetOnWake ? "Say boss" : "Listening — boliye sir.");
        } else if (next === "idle") {
          setLiveSessionActive(false);
          setLiveModeActive(false);
          setAudioLevel(0);
        }
      },
      onSetupComplete: () => {
        if (autoGreetOnWake) {
          client.sendTextTurn(
            "The user just woke you up by saying 'Unity'. Respond out loud immediately with exactly two words: Say boss",
          );
        }
      },
      onAudioLevel: (lvl) => setAudioLevel(lvl),
      onUserTranscript: (text) => setLiveTranscript(text),
      onUnityTranscript: (text) => {
        setLiveTranscript("");
        setReplyText(text);
      },
      onToolCall: (call) => handleLiveToolCallRef.current(call),
      onError: (reason) => {
        console.error("[Unity Voice Orb] Gemini Live error:", reason);
        endLiveSession();
        setLiveState("error");
        setLiveError(reason);
        setReplyText("Gemini Live disconnected — see error below.");
      },
    });
    client.prepareAudioContexts();
    liveClientRef.current = client;

    const freshState = getLatestState();
    const todayTasks = freshState.latestPlan?.tomorrowPlan ?? [];
    const studyTaskCount = todayTasks.filter((t) => !t.completed).length;
    const todayTasksSummary = todayTasks
      .slice(0, 12)
      .map((t) => `${t.title} (${t.durationMinutes}m${t.completed ? ", done" : ""})`)
      .join(", ");
    const allEvents = freshState.upcomingEvents ?? [];
    const todayEventsSummary = allEvents
      .filter((ev) => ev.date === todayKeyRef.current)
      .map((ev) => `${ev.title}${ev.time ? ` at ${ev.time}` : ""} (${ev.type})`)
      .join(", ");
    const upcomingEventsSummary = allEvents
      .filter((ev) => ev.date > todayKeyRef.current)
      .slice(0, 8)
      .map((ev) => `${ev.date}: ${ev.title}${ev.time ? ` at ${ev.time}` : ""} (${ev.type})`)
      .join(", ");

    try {
      const res = await fetch("/api/unity/live-token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          todayDate: todayKeyRef.current,
          activeBlock: activeBlock
            ? `${activeBlock.title} (${activeBlock.startTime}–${activeBlock.endTime})`
            : activeDayMode === "sunday"
              ? "Sunday Open Day"
              : "Rest & Transition",
          minutesUntilSleep,
          bedtime: freshState.settings.bedtime,
          libraryWindowMinutes: todaySchedule.libraryWindowMinutes,
          studyTaskCount,
          todayTasksSummary,
          todayEventsSummary,
          upcomingEventsSummary,
          sundayCount: freshState.latestPlan?.sundayQueue.length ?? 0,
          unityLanguage: unityLang,
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        available?: boolean;
        token?: string;
        model?: string;
        status?: number;
        reason?: string;
      };

      if (!res.ok || !data.available || !data.token || !data.model) {
        const msg = `HTTP ${res.status}: ${data.reason || "Gemini Live token unavailable."}`;
        console.error("[Unity Voice Orb] /api/unity/live-token failed:", msg);
        throw new Error(msg);
      }

      if (liveClientRef.current !== client) return;
      await client.connect(data.token, data.model);
    } catch (err) {
      const exactReason =
        err instanceof Error ? err.message : "Could not connect to Gemini Live.";
      console.error("[Unity Voice Orb] Live session failed:", exactReason);
      endLiveSession();
      setLiveState("error");
      setLiveError(exactReason);
      setReplyText("Could not start Gemini Live HD voice.");
    }
  }, [
    activeBlock,
    activeDayMode,
    endLiveSession,
    getLatestState,
    minutesUntilSleep,
    setLiveSessionActive,
    stopFallbackListening,
    todaySchedule.libraryWindowMinutes,
    unityLang,
  ]);

  useEffect(() => {
    startGeminiLiveSessionRef.current = startGeminiLiveSession;
  }, [startGeminiLiveSession]);

  // Auto-start Gemini Live HD whenever native "Unity" wake word launches MainActivity
  // with autoStartVoice=true (on initial mount, on resume, or via onNewIntent JS event).
  useEffect(() => {
    if (!hydrated) return;
    const maybeAutoStart = () => {
      if (!consumeNativeAutoStartVoice()) return;
      if (typeof navigator !== "undefined" && navigator.onLine === false) return;
      if (liveClientRef.current) return;
      window.setTimeout(() => {
        if (!liveClientRef.current) {
          void startGeminiLiveSessionRef.current(true);
        }
      }, 280);
    };

    maybeAutoStart();
    window.addEventListener("unity:auto-start-voice", maybeAutoStart);
    document.addEventListener("visibilitychange", maybeAutoStart);
    return () => {
      window.removeEventListener("unity:auto-start-voice", maybeAutoStart);
      document.removeEventListener("visibilitychange", maybeAutoStart);
    };
  }, [hydrated]);

  const handleOrbClick = () => {
    if (liveModeActive) {
      const nextMuted = !liveMuted;
      setLiveMuted(nextMuted);
      liveClientRef.current?.setMuted(nextMuted);
      return;
    }
    if (listening) {
      stopFallbackListening();
      return;
    }
    if (fallbackVoiceEnabled) {
      startFallbackListening();
      return;
    }
    void startGeminiLiveSession();
  };

  const handleTextSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const text = commandInput.trim();
    if (!text) return;
    setCommandInput("");
    void handleNaturalCommand(text);
  };

  const isMuted = state.settings.unityVoiceMuted;

  const visualActive = liveModeActive
    ? liveState === "speaking" || liveState === "listening"
    : listening || speaking;
  const orbScale = visualActive ? 1 + audioLevel * 0.24 : 1;
  const haloScale = visualActive ? 1.06 + audioLevel * 0.42 : 1;

  if (!hydrated) {
    return (
      <div className="flex min-h-[460px] items-center justify-center">
        <div className="h-12 w-12 animate-pulse rounded-full bg-teal-500/15" />
      </div>
    );
  }

  return (
    <section className="relative flex min-h-[480px] flex-col items-center justify-center px-2 py-10 text-center sm:py-14">
      {/* Soft calm ambient glow */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute left-1/2 top-1/2 h-80 w-80 -translate-x-1/2 -translate-y-1/2 rounded-full bg-teal-500/10 blur-3xl" />
        <div className="absolute left-1/2 top-1/2 h-56 w-56 -translate-x-1/2 -translate-y-1/2 rounded-full bg-indigo-500/12 blur-3xl" />
      </div>

      {/* Compact Status Pills: Active Block + Strict 8h Sleep Lock Countdown */}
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

        {liveModeActive && liveState !== "connecting" && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-medium text-emerald-200">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-300 animate-pulse" />
            Gemini Live HD
          </span>
        )}
      </div>

      {/* Volume-Reactive Breathing Voice Orb */}
      <div className="relative my-10 flex items-center justify-center">
        <span
          aria-hidden="true"
          style={{ transform: `scale(${haloScale})` }}
          className={`absolute h-44 w-44 rounded-full border transition-transform duration-100 ease-out ${
            liveState === "listening" || listening
              ? "border-amber-300/40 bg-amber-400/8"
              : liveState === "speaking" || speaking
                ? "border-teal-300/45 bg-teal-400/12"
                : "border-teal-400/15 bg-teal-500/[0.03]"
          }`}
        />
        <span
          aria-hidden="true"
          style={{ transform: `scale(${orbScale * 1.08})` }}
          className={`absolute h-36 w-36 rounded-full transition-transform duration-75 ease-out ${
            liveState === "listening" || listening
              ? "bg-amber-400/15 blur-md"
              : liveState === "speaking" || speaking
                ? "bg-teal-400/25 blur-md"
                : "bg-indigo-400/10 blur-sm"
          }`}
        />

        <button
          type="button"
          onClick={handleOrbClick}
          aria-label={
            liveModeActive
              ? liveMuted
                ? "Unmute microphone"
                : "Mute microphone"
              : listening
                ? "Stop listening"
                : "Start Gemini Live voice session"
          }
          style={{ transform: `scale(${orbScale})` }}
          className={`relative flex h-32 w-32 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-full border shadow-2xl transition-all duration-100 ease-out active:scale-[0.97] ${
            liveState === "connecting" || aiLoading
              ? "border-teal-300/40 bg-gradient-to-br from-indigo-500/25 via-teal-500/20 to-slate-900/90 text-teal-100"
              : liveModeActive && liveMuted
                ? "border-slate-600 bg-slate-900/90 text-slate-300"
                : liveState === "listening" || listening
                  ? "border-amber-200/65 bg-gradient-to-br from-amber-400/30 via-teal-500/25 to-indigo-500/30 text-amber-50"
                  : liveState === "speaking" || speaking
                    ? "border-teal-200/70 bg-gradient-to-br from-teal-400/35 via-indigo-500/25 to-slate-900/80 text-teal-50"
                    : "border-teal-300/35 bg-gradient-to-br from-teal-500/20 via-indigo-500/20 to-slate-900/90 text-slate-50"
          }`}
        >
          {liveState === "connecting" || aiLoading ? (
            <Loader2 className="h-8 w-8 animate-spin text-teal-200" />
          ) : liveModeActive && liveMuted ? (
            <MicOff className="h-8 w-8 text-slate-400" />
          ) : liveState === "listening" || listening ? (
            <Mic className="h-8 w-8 text-amber-100" />
          ) : liveState === "speaking" || speaking ? (
            <Sparkles className="h-8 w-8 animate-pulse text-teal-200" />
          ) : (
            <Mic className="h-8 w-8 text-teal-200" />
          )}
          <span className="text-[11px] font-medium tracking-wide uppercase opacity-90">
            {liveState === "connecting"
              ? "Connecting"
              : aiLoading
                ? "Thinking"
                : liveModeActive && liveMuted
                  ? "Muted"
                  : liveState === "listening" || listening
                    ? "Listening"
                    : liveState === "speaking" || speaking
                      ? "Speaking"
                      : "Talk"}
          </span>
        </button>
      </div>

      {/* Tiny Live Mute / End controls */}
      {liveModeActive && (
        <div className="relative mb-5 flex items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => {
              const next = !liveMuted;
              setLiveMuted(next);
              liveClientRef.current?.setMuted(next);
            }}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-slate-700 bg-slate-900/80 px-3 py-1 text-xs font-medium text-slate-200 transition hover:border-teal-400/50"
          >
            {liveMuted ? (
              <MicOff className="h-3.5 w-3.5" />
            ) : (
              <Mic className="h-3.5 w-3.5 text-teal-300" />
            )}
            {liveMuted ? "Unmute" : "Mute"}
          </button>
          <button
            type="button"
            onClick={endLiveSession}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-rose-400/35 bg-rose-500/15 px-3 py-1 text-xs font-medium text-rose-100 transition hover:bg-rose-500/25"
          >
            <PhoneOff className="h-3.5 w-3.5" />
            End
          </button>
        </div>
      )}

      {/* Calm Spoken / Transcript Response */}
      <div className="relative max-w-lg space-y-2">
        <p className="text-base font-medium leading-relaxed text-slate-100 sm:text-lg">
          {liveTranscript ? (
            <span className="text-amber-100/95">&ldquo;{liveTranscript}&rdquo;</span>
          ) : (
            replyText
          )}
        </p>

        {liveError && (
          <div className="mx-auto mt-2 max-w-md rounded-2xl border border-rose-400/35 bg-rose-500/10 px-3.5 py-2 text-left text-xs text-rose-100">
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-300" />
              <span className="break-words font-mono text-[11px] leading-relaxed">
                {liveError}
              </span>
            </div>
          </div>
        )}

        {errorText && (
          <p className="inline-flex items-center gap-1.5 rounded-full border border-rose-400/25 bg-rose-500/10 px-3 py-1 text-xs text-rose-200">
            <AlertCircle className="h-3.5 w-3.5" />
            {errorText}
          </p>
        )}

        <div className="pt-1 flex items-center justify-center">
          <button
            type="button"
            onClick={() => {
              setFallbackVoiceEnabled((prev) => {
                const next = !prev;
                if (next) {
                  endLiveSession();
                  setLiveError(null);
                } else {
                  stopFallbackListening();
                  stopUnitySpeech();
                }
                return next;
              });
            }}
            className={`cursor-pointer rounded-full border px-3 py-1 text-[11px] font-medium transition ${
              fallbackVoiceEnabled
                ? "border-amber-300/45 bg-amber-500/15 text-amber-100"
                : "border-slate-800 bg-slate-900/60 text-slate-400 hover:border-slate-700 hover:text-slate-200"
            }`}
          >
            {fallbackVoiceEnabled
              ? "Using fallback voice (Switch to Gemini Live)"
              : "Use fallback voice"}
          </button>
        </div>
      </div>

      {/* One-time uninstall-safe restore pill shown ONLY on fresh native APK install */}
      {needsFreshRestore && (
        <div className="relative mt-4 flex flex-wrap items-center justify-center gap-2 rounded-full border border-teal-400/35 bg-teal-500/10 px-4 py-1.5 text-xs text-teal-100">
          <span>Restore 2-year history backup?</span>
          <button
            type="button"
            onClick={() => openNativeBackupPicker()}
            className="cursor-pointer rounded-full bg-teal-400/25 px-3 py-0.5 font-semibold text-teal-50 hover:bg-teal-400/35"
          >
            Select unity_backup.json
          </button>
          <button
            type="button"
            onClick={dismissFreshRestore}
            className="cursor-pointer text-slate-400 hover:text-slate-200"
          >
            Skip
          </button>
        </div>
      )}

      {/* Transient inline check-in pill — visible ONLY when an important task is ringing */}
      {activeCheckIn && (
        <div className="relative mt-5 max-w-md rounded-2xl border border-amber-300/45 bg-amber-500/12 px-4 py-3 text-center">
          <p className="text-xs font-medium text-amber-100">
            {activeCheckIn.question}
          </p>
          <div className="mt-2.5 flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => acknowledgeCheckIn("going")}
              className="cursor-pointer rounded-full border border-emerald-300/45 bg-emerald-500/20 px-3.5 py-1 text-[11px] font-semibold text-emerald-100 transition hover:bg-emerald-500/30"
            >
              Going / Starting
            </button>
            <button
              type="button"
              onClick={() => acknowledgeCheckIn("delayed", 15)}
              className="cursor-pointer rounded-full border border-amber-300/45 bg-amber-500/20 px-3.5 py-1 text-[11px] font-medium text-amber-100 transition hover:bg-amber-500/30"
            >
              Delay 15m
            </button>
            <button
              type="button"
              onClick={() => acknowledgeCheckIn("skipped")}
              className="cursor-pointer rounded-full border border-rose-300/40 bg-rose-500/15 px-3.5 py-1 text-[11px] font-medium text-rose-100 transition hover:bg-rose-500/25"
            >
              Skip
            </button>
          </div>
        </div>
      )}

      {/* Free-time quick reply chips after "no study today" */}
      {awaitingFreeTime && (
        <div className="relative mt-5 flex flex-wrap items-center justify-center gap-2">
          {FREE_TIME_SUGGESTIONS.map((choice) => (
            <button
              key={choice}
              type="button"
              onClick={() => {
                const msg = scheduleFreeTimeActivity(
                  choice,
                  freeMinutesOpen ||
                    Math.max(20, todaySchedule.libraryWindowMinutes),
                );
                latestStateRef.current = getLatestState();
                setAwaitingFreeTime(false);
                if (!liveModeActive) {
                  speakFallback(msg, false);
                } else {
                  setReplyText(msg);
                }
              }}
              className="cursor-pointer rounded-full border border-teal-300/40 bg-teal-500/15 px-4 py-1.5 text-xs font-medium text-teal-100 transition hover:bg-teal-400/25"
            >
              {choice}
            </button>
          ))}
        </div>
      )}

      {/* Minimal quiet text input + language toggle */}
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
          title="Switch voice locale (Indian English / Hindi-Hinglish)"
          className="shrink-0 cursor-pointer rounded-lg border border-slate-700/80 bg-slate-900/80 px-2 py-1 text-[10px] font-mono font-semibold text-teal-200 transition hover:border-teal-400/50"
        >
          {unityLang === "en-IN" ? "EN-IN" : "HI-IN"}
        </button>
        <button
          type="button"
          onClick={toggleUnityVoiceMuted}
          aria-label={isMuted ? "Unmute fallback voice" : "Mute fallback voice"}
          title={isMuted ? "Fallback voice muted" : "Fallback voice enabled"}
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

      {/* Quiet settings shortcut for bedtime & Lock Unity */}
      <div className="relative mt-5">
        <Link
          href="/unity/settings"
          className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] text-slate-500 transition hover:bg-slate-900/70 hover:text-slate-300"
        >
          <Settings className="h-3.5 w-3.5" />
          <span>Settings &amp; Lock</span>
        </Link>
      </div>
    </section>
  );
}
