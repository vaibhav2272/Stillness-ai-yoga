"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useAuth } from "@/context/auth-context";
import type {
  AIPlanRequestPayload,
  AIPlanResult,
  BlockId,
  DailyLog,
  DayMode,
  EnergyLevel,
  StillnessState,
  SyllabusSubject,
  TrackId,
  UnityPopupMode,
  UserSettings,
} from "@/types/unity";
import {
  buildSampleSevenDayLogs,
  formatLocalDateKey,
  getDefaultState,
} from "@/lib/unity/defaults";
import {
  fetchUnityStateFromFirestore,
  saveUnityStateToFirestore,
} from "@/lib/unity/firestore";
import {
  STRICT_SLEEP_MINUTES,
  buildDailySchedule,
  detectDayModeForDate,
  getActiveDayMode,
  getDateKeyOffset,
} from "@/lib/unity/schedule";
import { buildRuleBasedPlan } from "@/lib/unity/scheduler";
import {
  computeStreaks,
  getOrCreateLogForDate,
  hasStoredState,
  loadStateFromStorage,
  saveStateToStorage,
  validateAndNormalizeState,
} from "@/lib/unity/storage";
import {
  type DisruptionRescheduleResult,
  type NoStudyRescheduleResult,
  type SpeechRecognitionInstanceLike,
  applyDisruptionReschedule,
  applyNoStudyReschedule,
  getSpeechRecognitionCtor,
  getUnityGreeting,
  isMorningNow,
  isSpeechRecognitionSupported,
  parseFreeTimeActivity,
  speakUnity,
  stopUnitySpeech,
} from "@/lib/unity/unity";
import { formatDuration, formatMinutesToTime, parseTimeToMinutes } from "@/lib/unity/schedule";

export type WakeWordStatus = "off" | "listening" | "unsupported" | "error";
export type CloudSyncState = "local" | "syncing" | "synced" | "offline";

interface StillnessContextValue {
  state: StillnessState;
  hydrated: boolean;
  cloudSyncState: CloudSyncState;
  todayKey: string;
  activeDayMode: DayMode;
  isAutoSunday: boolean;
  isManualOverride: boolean;
  todaySchedule: ReturnType<typeof buildDailySchedule>;
  todayLog: DailyLog;
  streaks: ReturnType<typeof computeStreaks>;
  queuedTopics: Array<{
    id: string;
    title: string;
    trackId: TrackId;
    subjectName: string;
  }>;
  aiLoading: boolean;
  aiError: string | null;
  geminiStatus: { configured: boolean; model: string } | null;

  // Unity assistant state & actions
  speechSupported: boolean;
  wakeWordStatus: WakeWordStatus;
  unityOpen: boolean;
  unityMode: UnityPopupMode;
  unityGreeting: string;
  unitySpeaking: boolean;
  lastDisruption: DisruptionRescheduleResult | null;
  openUnity: (mode?: UnityPopupMode, greetingOverride?: "morning" | "later") => void;
  closeUnity: () => void;
  setUnityMode: (mode: UnityPopupMode) => void;
  toggleUnityWakeWord: () => void;
  toggleUnityVoiceMuted: () => void;
  speakWithUnity: (text: string) => void;

  // Focus Shield state & actions
  focusShieldOpen: boolean;
  openFocusShield: () => void;
  closeFocusShield: () => void;
  addDistractingApp: (appName: string) => void;
  removeDistractingApp: (appName: string) => void;

  // Routine & planning actions
  updateSettings: (patch: Partial<UserSettings>) => void;
  setManualDayMode: (mode: DayMode | null) => void;
  toggleBlockComplete: (blockId: BlockId) => void;
  updateTodayLog: (patch: Partial<DailyLog>) => void;
  updateBookReading: (title: string, pagesRead: number) => void;
  togglePlannedTaskComplete: (taskId: string) => void;
  moveSundayTaskToTomorrow: (taskId: string) => void;
  removePlannedTask: (taskId: string) => void;
  updatePlannedTaskDuration: (taskId: string, durationMinutes: number) => void;
  addManualLibraryTask: (title: string, durationMinutes: number, track?: TrackId | "reading") => void;
  applyDisruption: (disruptionText: string, speakReply?: boolean) => DisruptionRescheduleResult;
  applyNoStudy: (rawText?: string, useHinglish?: boolean) => NoStudyRescheduleResult;
  scheduleFreeTimeActivity: (activityText: string, durationMinutes: number) => string;

  // Syllabus actions
  addSubject: (trackId: TrackId, name: string, code?: string) => string;
  updateSubject: (
    subjectId: string,
    patch: Partial<Pick<SyllabusSubject, "name" | "code" | "accentNote">>,
  ) => void;
  deleteSubject: (subjectId: string) => void;
  addTopicsBulk: (subjectId: string, rawText: string) => number;
  toggleTopicComplete: (subjectId: string, topicId: string) => void;
  toggleTopicQueued: (subjectId: string, topicId: string) => void;
  deleteTopic: (subjectId: string, topicId: string) => void;

  // AI & Check-In actions
  replanWithAI: (options?: {
    targetDate?: string;
    carryoverText?: string;
    todayEnergy?: EnergyLevel;
    todayNote?: string;
    todayBookPages?: number;
    todayBookTitle?: string;
    markCheckInComplete?: boolean;
  }) => Promise<AIPlanResult | null>;

  // Data management
  loadSampleLogs: () => void;
  clearLogs: () => void;
  exportBackupJson: () => string;
  importBackupJson: (jsonText: string) => { ok: boolean; error?: string };
  resetAllData: () => void;
}

const StillnessContext = createContext<StillnessContextValue | null>(null);
const emptySubscribe = () => () => {};

export function UnityProvider({ children }: { children: React.ReactNode }) {
  const { user, isFirebaseConfigured } = useAuth();
  const activeUid = isFirebaseConfigured && user ? user.uid : null;

  const hydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
  const speechSupported = useSyncExternalStore(
    emptySubscribe,
    () => isSpeechRecognitionSupported(),
    () => false,
  );

  const [state, setState] = useState<StillnessState>(() =>
    typeof window === "undefined" ? getDefaultState() : loadStateFromStorage(activeUid),
  );
  const [cloudSyncState, setCloudSyncState] = useState<CloudSyncState>(
    activeUid ? "syncing" : "local",
  );
  const todayKey = useSyncExternalStore(
    emptySubscribe,
    () => formatLocalDateKey(),
    () => "1970-01-01",
  );
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [geminiStatus, setGeminiStatus] = useState<{
    configured: boolean;
    model: string;
  } | null>(null);

  // Unity Pop-Up & Focus Shield UI states
  const [unityOpen, setUnityOpen] = useState(false);
  const [unityMode, setUnityMode] = useState<UnityPopupMode>("briefing");
  const [unityGreeting, setUnityGreeting] = useState<string>(
    "Good morning sir, aaj ka plan kya hai?",
  );
  const [unitySpeaking, setUnitySpeaking] = useState(false);
  const [lastDisruption, setLastDisruption] =
    useState<DisruptionRescheduleResult | null>(null);
  const [focusShieldOpen, setFocusShieldOpen] = useState(false);
  const [wakeError, setWakeError] = useState(false);

  const wakeRecRef = useRef<SpeechRecognitionInstanceLike | null>(null);
  const lastWakeTriggerRef = useRef<number>(0);
  const syncedUidRef = useRef<string | null>(null);
  const remoteReadyForUidRef = useRef<string | null>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suppressNextCloudSaveRef = useRef<boolean>(false);

  // Check Gemini configuration status
  useEffect(() => {
    let active = true;
    fetch("/api/ai-status")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data && typeof data.geminiConfigured === "boolean") {
          setGeminiStatus({
            configured: data.geminiConfigured,
            model: String(data.model || "gemini-2.5-flash"),
          });
        }
      })
      .catch(() => {
        // Silent fallback
      });
    return () => {
      active = false;
    };
  }, []);

  // Load scoped localStorage + hydrate from per-user Firestore doc when signed in
  useEffect(() => {
    if (!hydrated) return;

    let cancelled = false;
    const localExists = hasStoredState(activeUid);
    const localState = loadStateFromStorage(activeUid);

    if (syncedUidRef.current !== activeUid) {
      syncedUidRef.current = activeUid;
      suppressNextCloudSaveRef.current = true;
      setState(localState);
    }

    if (!activeUid) {
      remoteReadyForUidRef.current = null;
      setCloudSyncState("local");
      return;
    }

    remoteReadyForUidRef.current = null;
    setCloudSyncState("syncing");

    async function hydrateFromCloud() {
      try {
        const remote = await fetchUnityStateFromFirestore(activeUid!);
        if (cancelled) return;

        if (remote) {
          const remoteTs = remote.lastUpdatedAt ?? "";
          const localTs = localState.lastUpdatedAt ?? "";
          const shouldUseRemote = !localExists || remoteTs >= localTs;

          if (shouldUseRemote) {
            suppressNextCloudSaveRef.current = true;
            setState(remote);
            saveStateToStorage(remote, activeUid);
          } else {
            await saveUnityStateToFirestore(activeUid!, localState);
          }
        } else if (
          localExists ||
          localState.logs.length > 0 ||
          localState.latestPlan !== null
        ) {
          await saveUnityStateToFirestore(activeUid!, localState);
        } else if (hasStoredState(null)) {
          // Seamlessly carry over a guest's browser planner data when they sign in later.
          const guestState = loadStateFromStorage(null);
          suppressNextCloudSaveRef.current = true;
          setState(guestState);
          saveStateToStorage(guestState, activeUid);
          await saveUnityStateToFirestore(activeUid!, guestState);
        }

        if (!cancelled) {
          remoteReadyForUidRef.current = activeUid;
          setCloudSyncState("synced");
        }
      } catch {
        if (!cancelled) {
          // Stay usable with fast offline local copy if Firestore is unreachable.
          remoteReadyForUidRef.current = activeUid;
          setCloudSyncState("offline");
        }
      }
    }

    hydrateFromCloud();

    return () => {
      cancelled = true;
    };
  }, [hydrated, activeUid]);

  // Persist immediately to scoped localStorage + debounced write to Firestore
  useEffect(() => {
    if (!hydrated) return;
    saveStateToStorage(state, activeUid);

    if (suppressNextCloudSaveRef.current) {
      suppressNextCloudSaveRef.current = false;
      return;
    }

    if (!activeUid || remoteReadyForUidRef.current !== activeUid) {
      return;
    }

    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
    }

    setCloudSyncState("syncing");
    saveTimerRef.current = setTimeout(() => {
      saveUnityStateToFirestore(activeUid, state)
        .then(() => {
          setCloudSyncState("synced");
        })
        .catch(() => {
          setCloudSyncState("offline");
        });
    }, 800);

    return () => {
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
      }
    };
  }, [state, hydrated, activeUid]);

  const speakWithUnity = useCallback(
    (text: string) => {
      if (state.settings.unityVoiceMuted) {
        setUnitySpeaking(false);
        return;
      }
      speakUnity(
        text,
        false,
        () => setUnitySpeaking(true),
        () => setUnitySpeaking(false),
        state.settings.unityLanguage ?? "en-IN",
      );
    },
    [state.settings.unityVoiceMuted, state.settings.unityLanguage],
  );

  const openUnity = useCallback(
    (mode?: UnityPopupMode, greetingOverride?: "morning" | "later") => {
      const morning = greetingOverride
        ? greetingOverride === "morning"
        : isMorningNow();
      const targetMode: UnityPopupMode =
        mode ?? (morning ? "briefing" : "disruption");
      const greeting = getUnityGreeting(morning ? "morning" : "later", true);

      setFocusShieldOpen(false);
      setUnityMode(targetMode);
      setUnityGreeting(greeting);
      setLastDisruption(null);
      setUnityOpen(true);

      if (!state.settings.unityVoiceMuted) {
        speakUnity(
          greeting,
          false,
          () => setUnitySpeaking(true),
          () => setUnitySpeaking(false),
          state.settings.unityLanguage ?? "en-IN",
        );
      }
    },
    [state.settings.unityVoiceMuted, state.settings.unityLanguage],
  );

  const closeUnity = useCallback(() => {
    stopUnitySpeech();
    setUnitySpeaking(false);
    setUnityOpen(false);
  }, []);

  const openFocusShield = useCallback(() => {
    stopUnitySpeech();
    setUnitySpeaking(false);
    setUnityOpen(false);
    setFocusShieldOpen(true);
  }, []);

  const closeFocusShield = useCallback(() => {
    setFocusShieldOpen(false);
  }, []);

  const wakeWordActive =
    hydrated &&
    speechSupported &&
    state.settings.unityWakeWordEnabled &&
    !unityOpen &&
    !focusShieldOpen;

  useEffect(() => {
    if (!wakeWordActive) {
      if (wakeRecRef.current) {
        try {
          wakeRecRef.current.onend = null;
          wakeRecRef.current.abort();
        } catch {
          // Ignore
        }
        wakeRecRef.current = null;
      }
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;

    let cancelled = false;
    let recognition: SpeechRecognitionInstanceLike | null = null;

    try {
      recognition = new Ctor();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = state.settings.unityLanguage ?? "en-IN";

      recognition.onresult = (event) => {
        if (cancelled) return;
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const transcript = event.results[i]?.[0]?.transcript?.toLowerCase() ?? "";
          if (/\bunity\b/.test(transcript)) {
            const now = Date.now();
            if (now - lastWakeTriggerRef.current > 2500) {
              lastWakeTriggerRef.current = now;
              setWakeError(false);
              openUnity();
              break;
            }
          }
        }
      };

      recognition.onerror = (ev) => {
        if (cancelled) return;
        if (ev.error === "not-allowed" || ev.error === "service-not-allowed") {
          setWakeError(true);
        }
      };

      recognition.onend = () => {
        if (cancelled) return;
        window.setTimeout(() => {
          if (cancelled || !wakeRecRef.current) return;
          try {
            wakeRecRef.current.start();
          } catch {
            // Ignore
          }
        }, 350);
      };

      wakeRecRef.current = recognition;
      recognition.start();
    } catch {
      queueMicrotask(() => setWakeError(true));
    }

    return () => {
      cancelled = true;
      if (recognition) {
        try {
          recognition.onend = null;
          recognition.onresult = null;
          recognition.abort();
        } catch {
          // Ignore
        }
      }
      wakeRecRef.current = null;
    };
  }, [wakeWordActive, openUnity, state.settings.unityLanguage]);

  const wakeWordStatus: WakeWordStatus = !speechSupported
    ? "unsupported"
    : !state.settings.unityWakeWordEnabled
      ? "off"
      : wakeError
        ? "error"
        : "listening";

  const { dayMode: activeDayMode, isAutoSunday, isManualOverride } = useMemo(
    () => getActiveDayMode(state.settings, todayKey),
    [state.settings, todayKey],
  );

  const todaySchedule = useMemo(
    () => buildDailySchedule(state.settings, activeDayMode, todayKey),
    [state.settings, activeDayMode, todayKey],
  );

  const todayLog = useMemo(
    () => getOrCreateLogForDate(state.logs, todayKey, activeDayMode, state.settings),
    [state.logs, todayKey, activeDayMode, state.settings],
  );

  const streaks = useMemo(
    () => computeStreaks(state.logs, todayKey),
    [state.logs, todayKey],
  );

  const queuedTopics = useMemo(() => {
    const items: StillnessContextValue["queuedTopics"] = [];
    for (const subject of state.subjects) {
      for (const topic of subject.topics) {
        if (topic.queued && !topic.completed) {
          items.push({
            id: topic.id,
            title: topic.title,
            trackId: subject.trackId,
            subjectName: subject.name,
          });
        }
      }
    }
    return items;
  }, [state.subjects]);

  const upsertTodayLog = useCallback(
    (
      updater: (current: DailyLog, prev: StillnessState) => DailyLog,
      extra?: (prev: StillnessState) => Partial<StillnessState>,
    ) => {
      setState((prev) => {
        const { dayMode } = getActiveDayMode(prev.settings, todayKey);
        const current = getOrCreateLogForDate(
          prev.logs,
          todayKey,
          dayMode,
          prev.settings,
        );
        const updated = updater({ ...current, dayMode }, prev);
        const others = prev.logs.filter((l) => l.date !== todayKey);
        const logs = [...others, updated]
          .sort((a, b) => a.date.localeCompare(b.date))
          .slice(-30);
        return {
          ...prev,
          ...(extra ? extra(prev) : {}),
          logs,
          lastUpdatedAt: new Date().toISOString(),
        };
      });
    },
    [todayKey],
  );

  const updateSettings = useCallback((patch: Partial<UserSettings>) => {
    setState((prev) => {
      const next: UserSettings = {
        ...prev.settings,
        ...patch,
        sleepDurationMinutes: STRICT_SLEEP_MINUTES,
      };
      next.exerciseMinutes = Math.max(10, Math.min(30, next.exerciseMinutes));
      next.meditationMinutes = Math.max(120, Math.min(180, next.meditationMinutes));
      next.meal1Minutes = Math.max(25, Math.min(30, next.meal1Minutes));
      return {
        ...prev,
        settings: next,
        lastUpdatedAt: new Date().toISOString(),
      };
    });
  }, []);

  const toggleUnityWakeWord = useCallback(() => {
    setWakeError(false);
    setState((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        unityWakeWordEnabled: !prev.settings.unityWakeWordEnabled,
        sleepDurationMinutes: STRICT_SLEEP_MINUTES,
      },
      lastUpdatedAt: new Date().toISOString(),
    }));
  }, []);

  const toggleUnityVoiceMuted = useCallback(() => {
    setState((prev) => {
      const nextMuted = !prev.settings.unityVoiceMuted;
      if (nextMuted) {
        stopUnitySpeech();
        setUnitySpeaking(false);
      }
      return {
        ...prev,
        settings: {
          ...prev.settings,
          unityVoiceMuted: nextMuted,
          sleepDurationMinutes: STRICT_SLEEP_MINUTES,
        },
        lastUpdatedAt: new Date().toISOString(),
      };
    });
  }, []);

  const addDistractingApp = useCallback((appName: string) => {
    const clean = appName.trim();
    if (!clean) return;
    setState((prev) => {
      const exists = prev.settings.distractingApps.some(
        (a) => a.toLowerCase() === clean.toLowerCase(),
      );
      if (exists) return prev;
      return {
        ...prev,
        settings: {
          ...prev.settings,
          distractingApps: [...prev.settings.distractingApps, clean].slice(0, 20),
          sleepDurationMinutes: STRICT_SLEEP_MINUTES,
        },
        lastUpdatedAt: new Date().toISOString(),
      };
    });
  }, []);

  const removeDistractingApp = useCallback((appName: string) => {
    setState((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        distractingApps: prev.settings.distractingApps.filter((a) => a !== appName),
        sleepDurationMinutes: STRICT_SLEEP_MINUTES,
      },
      lastUpdatedAt: new Date().toISOString(),
    }));
  }, []);

  const setManualDayMode = useCallback(
    (mode: DayMode | null) => {
      updateSettings({
        manualDayModeOverride: mode,
        manualDayModeDate: mode ? todayKey : null,
      });
    },
    [todayKey, updateSettings],
  );

  const toggleBlockComplete = useCallback(
    (blockId: BlockId) => {
      upsertTodayLog((current, prev) => ({
        ...current,
        completedBlocks: {
          ...current.completedBlocks,
          [blockId]: !current.completedBlocks[blockId],
        },
        sleepHoursLocked: 8,
        meditationMinutesPlanned: prev.settings.meditationMinutes,
        meditationModePlanned: prev.settings.meditationMode,
      }));
    },
    [upsertTodayLog],
  );

  const updateTodayLog = useCallback(
    (patch: Partial<DailyLog>) => {
      upsertTodayLog((current) => ({
        ...current,
        ...patch,
        sleepHoursLocked: 8,
      }));
    },
    [upsertTodayLog],
  );

  const updateBookReading = useCallback(
    (title: string, pagesRead: number) => {
      const cleanPages = Math.max(0, Math.round(Number(pagesRead) || 0));
      upsertTodayLog(
        (current) => ({
          ...current,
          bookReading: { title, pagesRead: cleanPages },
        }),
        (prev) => ({
          settings: {
            ...prev.settings,
            currentBookTitle: title.trim() || prev.settings.currentBookTitle,
            sleepDurationMinutes: STRICT_SLEEP_MINUTES,
          },
        }),
      );
    },
    [upsertTodayLog],
  );

  const ensurePlanForMutation = useCallback(
    (prev: StillnessState): AIPlanResult => {
      if (prev.latestPlan) return prev.latestPlan;
      const { dayMode } = getActiveDayMode(prev.settings, todayKey);
      const sched = buildDailySchedule(prev.settings, dayMode, todayKey);
      return buildRuleBasedPlan({
        targetDate: todayKey,
        targetDayMode: dayMode,
        libraryWindowMinutes: sched.libraryWindowMinutes,
        libraryStart: sched.libraryStart,
        libraryEnd: sched.libraryEnd,
        settings: prev.settings,
        recentLogs: prev.logs,
        subjects: prev.subjects,
        queuedTopics,
        carryoverText: "",
      });
    },
    [queuedTopics, todayKey],
  );

  const togglePlannedTaskComplete = useCallback((taskId: string) => {
    setState((prev) => {
      if (!prev.latestPlan) return prev;
      return {
        ...prev,
        latestPlan: {
          ...prev.latestPlan,
          tomorrowPlan: prev.latestPlan.tomorrowPlan.map((t) =>
            t.id === taskId ? { ...t, completed: !t.completed } : t,
          ),
        },
        lastUpdatedAt: new Date().toISOString(),
      };
    });
  }, []);

  const moveSundayTaskToTomorrow = useCallback((taskId: string) => {
    setState((prev) => {
      if (!prev.latestPlan) return prev;
      const target = prev.latestPlan.sundayQueue.find((t) => t.id === taskId);
      if (!target) return prev;
      return {
        ...prev,
        latestPlan: {
          ...prev.latestPlan,
          tomorrowPlan: [
            ...prev.latestPlan.tomorrowPlan,
            { ...target, slotLabel: "Added manually" },
          ],
          sundayQueue: prev.latestPlan.sundayQueue.filter((t) => t.id !== taskId),
        },
        lastUpdatedAt: new Date().toISOString(),
      };
    });
  }, []);

  const removePlannedTask = useCallback((taskId: string) => {
    setState((prev) => {
      if (!prev.latestPlan) return prev;
      return {
        ...prev,
        latestPlan: {
          ...prev.latestPlan,
          tomorrowPlan: prev.latestPlan.tomorrowPlan.filter((t) => t.id !== taskId),
        },
        lastUpdatedAt: new Date().toISOString(),
      };
    });
  }, []);

  const updatePlannedTaskDuration = useCallback(
    (taskId: string, durationMinutes: number) => {
      const safe = Math.max(10, Math.min(180, Math.round(durationMinutes)));
      setState((prev) => {
        if (!prev.latestPlan) return prev;
        return {
          ...prev,
          latestPlan: {
            ...prev.latestPlan,
            tomorrowPlan: prev.latestPlan.tomorrowPlan.map((t) =>
              t.id === taskId ? { ...t, durationMinutes: safe } : t,
            ),
          },
          lastUpdatedAt: new Date().toISOString(),
        };
      });
    },
    [],
  );

  const addManualLibraryTask = useCallback(
    (title: string, durationMinutes: number, track: TrackId | "reading" = "cse") => {
      const clean = title.trim();
      if (!clean) return;
      const safeMins = Math.max(10, Math.min(180, Math.round(durationMinutes || 30)));
      setState((prev) => {
        const base = ensurePlanForMutation(prev);
        return {
          ...prev,
          latestPlan: {
            ...base,
            tomorrowPlan: [
              ...base.tomorrowPlan,
              {
                id: `unity-add-${Date.now()}`,
                title: clean,
                track,
                durationMinutes: safeMins,
                slotLabel: "Added via Unity",
                reason: "Confirmed in your Unity briefing.",
              },
            ],
          },
          lastUpdatedAt: new Date().toISOString(),
        };
      });
    },
    [ensurePlanForMutation],
  );

  const applyDisruption = useCallback(
    (disruptionText: string, speakReply = true): DisruptionRescheduleResult => {
      const basePlan = state.latestPlan ?? ensurePlanForMutation(state);
      const result = applyDisruptionReschedule(
        basePlan,
        disruptionText,
        todaySchedule.libraryStart,
        todaySchedule.libraryWindowMinutes,
      );

      setLastDisruption(result);
      setState((prev) => {
        const { dayMode } = getActiveDayMode(prev.settings, todayKey);
        const currentLog = getOrCreateLogForDate(
          prev.logs,
          todayKey,
          dayMode,
          prev.settings,
        );
        const isTired = /tired|exhaust|fatigue|headache|unwell|sick/.test(
          disruptionText.toLowerCase(),
        );
        const noteAppend = currentLog.note
          ? `${currentLog.note}. Unity disruption: ${disruptionText.trim()}`
          : `Unity disruption: ${disruptionText.trim()}`;
        const updatedLog: DailyLog = {
          ...currentLog,
          energy: isTired ? "low" : currentLog.energy,
          note: noteAppend,
          sleepHoursLocked: 8,
        };
        return {
          ...prev,
          latestPlan: result.updatedPlan,
          logs: [...prev.logs.filter((l) => l.date !== todayKey), updatedLog]
            .sort((a, b) => a.date.localeCompare(b.date))
            .slice(-30),
          lastUpdatedAt: new Date().toISOString(),
        };
      });

      if (speakReply && !state.settings.unityVoiceMuted) {
        speakUnity(
          result.summary,
          false,
          () => setUnitySpeaking(true),
          () => setUnitySpeaking(false),
          state.settings.unityLanguage ?? "en-IN",
        );
      }

      return result;
    },
    [
      ensurePlanForMutation,
      state,
      todayKey,
      todaySchedule.libraryStart,
      todaySchedule.libraryWindowMinutes,
    ],
  );

  const applyNoStudy = useCallback(
    (rawText?: string, useHinglish = false): NoStudyRescheduleResult => {
      const basePlan = state.latestPlan ?? ensurePlanForMutation(state);
      const result = applyNoStudyReschedule(
        basePlan,
        todaySchedule.libraryStart,
        todaySchedule.libraryEnd,
        todaySchedule.libraryWindowMinutes,
        state.settings.bedtime,
        useHinglish,
      );

      setLastDisruption({
        updatedPlan: result.updatedPlan,
        keptTasks: [],
        movedToSunday: result.movedToSunday,
        minutesTrimmed: basePlan.tomorrowPlan.reduce(
          (sum, t) => sum + (t.completed ? 0 : t.durationMinutes),
          0,
        ),
        summary: result.summary,
      });

      setState((prev) => {
        const { dayMode } = getActiveDayMode(prev.settings, todayKey);
        const currentLog = getOrCreateLogForDate(
          prev.logs,
          todayKey,
          dayMode,
          prev.settings,
        );
        const tag = rawText?.trim()
          ? `Unity no-study: "${rawText.trim()}"`
          : "Unity: no study today (moved tasks to Sunday)";
        const updatedLog: DailyLog = {
          ...currentLog,
          note: currentLog.note ? `${currentLog.note}. ${tag}` : tag,
          sleepHoursLocked: 8,
        };
        return {
          ...prev,
          latestPlan: result.updatedPlan,
          logs: [...prev.logs.filter((l) => l.date !== todayKey), updatedLog]
            .sort((a, b) => a.date.localeCompare(b.date))
            .slice(-30),
          lastUpdatedAt: new Date().toISOString(),
        };
      });

      return result;
    },
    [
      ensurePlanForMutation,
      state,
      todayKey,
      todaySchedule.libraryStart,
      todaySchedule.libraryEnd,
      todaySchedule.libraryWindowMinutes,
    ],
  );

  const scheduleFreeTimeActivity = useCallback(
    (activityText: string, durationMinutes: number): string => {
      const choice = parseFreeTimeActivity(activityText);
      const safeDuration = Math.max(15, Math.min(360, Math.round(durationMinutes)));
      const startMin = parseTimeToMinutes(todaySchedule.libraryStart);
      const slotLabel = `${formatMinutesToTime(startMin)}–${formatMinutesToTime(startMin + safeDuration)}`;

      const newTask = {
        id: `free-time-${Date.now()}`,
        title: choice.title,
        track: choice.track,
        durationMinutes: safeDuration,
        slotLabel,
        reason: choice.reason,
      };

      setState((prev) => {
        const base = ensurePlanForMutation(prev);
        const kept = base.tomorrowPlan.filter((t) => !t.id.startsWith("free-time-"));
        const updatedPlan: AIPlanResult = {
          ...base,
          generatedAt: new Date().toISOString(),
          coachNote: `Scheduled ${choice.title} (${formatDuration(safeDuration)}) for your open evening window. Strict 8h sleep lock stays protected at ${prev.settings.bedtime}.`,
          tomorrowPlan: [...kept, newTask],
          adjustments: [
            `Open window updated by voice: ${choice.title} (${formatDuration(safeDuration)}).`,
            "Protected: 8h sleep lock, baths, meals & non-study routines.",
          ],
          sleepLockedConfirmed: true,
        };
        return {
          ...prev,
          latestPlan: updatedPlan,
          lastUpdatedAt: new Date().toISOString(),
        };
      });

      setLastDisruption((prev) =>
        prev
          ? {
              ...prev,
              keptTasks: [newTask],
              summary: `Scheduled ${choice.title} (${formatDuration(safeDuration)}) before your ${state.settings.bedtime} sleep lock.`,
            }
          : prev,
      );

      return `Wonderful, sir. I've scheduled ${choice.title} for ${formatDuration(safeDuration)} before your ${state.settings.bedtime} sleep lock.`;
    },
    [ensurePlanForMutation, todaySchedule.libraryStart, state.settings.bedtime],
  );

  const addSubject = useCallback((trackId: TrackId, name: string, code?: string) => {
    const id = `${trackId}-${Date.now()}`;
    setState((prev) => ({
      ...prev,
      subjects: [
        ...prev.subjects,
        {
          id,
          trackId,
          name: name.trim(),
          code: code?.trim() || undefined,
          topics: [],
        },
      ],
      lastUpdatedAt: new Date().toISOString(),
    }));
    return id;
  }, []);

  const updateSubject = useCallback(
    (
      subjectId: string,
      patch: Partial<Pick<SyllabusSubject, "name" | "code" | "accentNote">>,
    ) => {
      setState((prev) => ({
        ...prev,
        subjects: prev.subjects.map((s) =>
          s.id === subjectId ? { ...s, ...patch } : s,
        ),
        lastUpdatedAt: new Date().toISOString(),
      }));
    },
    [],
  );

  const deleteSubject = useCallback((subjectId: string) => {
    setState((prev) => ({
      ...prev,
      subjects: prev.subjects.filter((s) => s.id !== subjectId),
      lastUpdatedAt: new Date().toISOString(),
    }));
  }, []);

  const addTopicsBulk = useCallback((subjectId: string, rawText: string) => {
    const lines = rawText
      .split(/\r?\n/)
      .map((line) => line.replace(/^[\s\-•*\d.)]+/, "").trim())
      .filter((line) => line.length > 1);
    if (lines.length === 0) return 0;

    setState((prev) => ({
      ...prev,
      subjects: prev.subjects.map((subject) => {
        if (subject.id !== subjectId) return subject;
        const existingLower = new Set(
          subject.topics.map((t) => t.title.toLowerCase()),
        );
        const additions = lines
          .filter((line) => !existingLower.has(line.toLowerCase()))
          .map((title, idx) => ({
            id: `${subjectId}-t-${Date.now()}-${idx}`,
            title,
            completed: false,
            queued: false,
          }));
        return {
          ...subject,
          topics: [...subject.topics, ...additions],
        };
      }),
      lastUpdatedAt: new Date().toISOString(),
    }));
    return lines.length;
  }, []);

  const toggleTopicComplete = useCallback(
    (subjectId: string, topicId: string) => {
      setState((prev) => {
        let nowCompleted = false;
        const subjects = prev.subjects.map((subject) => {
          if (subject.id !== subjectId) return subject;
          return {
            ...subject,
            topics: subject.topics.map((topic) => {
              if (topic.id !== topicId) return topic;
              nowCompleted = !topic.completed;
              return {
                ...topic,
                completed: nowCompleted,
                completedAt: nowCompleted ? new Date().toISOString() : undefined,
                queued: nowCompleted ? false : topic.queued,
              };
            }),
          };
        });

        const { dayMode } = getActiveDayMode(prev.settings, todayKey);
        const currentLog = getOrCreateLogForDate(
          prev.logs,
          todayKey,
          dayMode,
          prev.settings,
        );
        const updatedTopicIds = nowCompleted
          ? Array.from(new Set([...currentLog.completedTopicIds, topicId]))
          : currentLog.completedTopicIds.filter((id) => id !== topicId);
        const logs = [
          ...prev.logs.filter((l) => l.date !== todayKey),
          { ...currentLog, completedTopicIds: updatedTopicIds },
        ]
          .sort((a, b) => a.date.localeCompare(b.date))
          .slice(-30);

        return {
          ...prev,
          subjects,
          logs,
          lastUpdatedAt: new Date().toISOString(),
        };
      });
    },
    [todayKey],
  );

  const toggleTopicQueued = useCallback((subjectId: string, topicId: string) => {
    setState((prev) => ({
      ...prev,
      subjects: prev.subjects.map((subject) => {
        if (subject.id !== subjectId) return subject;
        return {
          ...subject,
          topics: subject.topics.map((topic) =>
            topic.id === topicId ? { ...topic, queued: !topic.queued } : topic,
          ),
        };
      }),
      lastUpdatedAt: new Date().toISOString(),
    }));
  }, []);

  const deleteTopic = useCallback((subjectId: string, topicId: string) => {
    setState((prev) => ({
      ...prev,
      subjects: prev.subjects.map((subject) => {
        if (subject.id !== subjectId) return subject;
        return {
          ...subject,
          topics: subject.topics.filter((topic) => topic.id !== topicId),
        };
      }),
      lastUpdatedAt: new Date().toISOString(),
    }));
  }, []);

  const replanWithAI = useCallback(
    async (options?: {
      targetDate?: string;
      carryoverText?: string;
      todayEnergy?: EnergyLevel;
      todayNote?: string;
      todayBookPages?: number;
      todayBookTitle?: string;
      markCheckInComplete?: boolean;
    }): Promise<AIPlanResult | null> => {
      setAiLoading(true);
      setAiError(null);
      try {
        const targetDate = options?.targetDate ?? getDateKeyOffset(todayKey, 1);
        const targetDayMode =
          targetDate === todayKey ? activeDayMode : detectDayModeForDate(targetDate);
        const targetSchedule = buildDailySchedule(
          state.settings,
          targetDayMode,
          targetDate,
        );

        const carryoverText =
          options?.carryoverText ?? todayLog.carryoverTasks.join("\n");
        const carryoverLines = carryoverText
          .split(/\r?\n|;/)
          .map((s) => s.trim())
          .filter(Boolean);

        const updatedTodayLog: DailyLog = {
          ...todayLog,
          dayMode: activeDayMode,
          energy: options?.todayEnergy ?? todayLog.energy,
          note: options?.todayNote ?? todayLog.note,
          carryoverTasks: carryoverLines,
          bookReading: {
            title: options?.todayBookTitle ?? todayLog.bookReading.title,
            pagesRead: options?.todayBookPages ?? todayLog.bookReading.pagesRead,
          },
          completedBlocks: options?.markCheckInComplete
            ? {
                ...todayLog.completedBlocks,
                "night-checkin": true,
                sleep: true,
              }
            : todayLog.completedBlocks,
          meditationMinutesPlanned: state.settings.meditationMinutes,
          meditationModePlanned: state.settings.meditationMode,
          checkInCompleted: options?.markCheckInComplete
            ? true
            : todayLog.checkInCompleted,
          checkedInAt: options?.markCheckInComplete
            ? new Date().toISOString()
            : todayLog.checkedInAt,
          sleepHoursLocked: 8,
        };

        const mergedLogs = [
          ...state.logs.filter((l) => l.date !== todayKey),
          updatedTodayLog,
        ]
          .sort((a, b) => a.date.localeCompare(b.date))
          .slice(-14);

        const payload: AIPlanRequestPayload = {
          targetDate,
          targetDayMode,
          libraryWindowMinutes: targetSchedule.libraryWindowMinutes,
          libraryStart: targetSchedule.libraryStart,
          libraryEnd: targetSchedule.libraryEnd,
          settings: {
            ...state.settings,
            sleepDurationMinutes: STRICT_SLEEP_MINUTES,
          },
          recentLogs: mergedLogs,
          subjects: state.subjects,
          queuedTopics,
          carryoverText,
          todayEnergy: updatedTodayLog.energy,
          todayNote: updatedTodayLog.note,
          todayBookPages: updatedTodayLog.bookReading.pagesRead,
          todayBookTitle: updatedTodayLog.bookReading.title,
        };

        const res = await fetch("/api/ai-plan", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });

        if (!res.ok) {
          throw new Error(`Planning endpoint returned ${res.status}`);
        }

        const plan = (await res.json()) as AIPlanResult;
        setState((prev) => ({
          ...prev,
          logs: mergedLogs,
          latestPlan: plan,
          settings: {
            ...prev.settings,
            currentBookTitle:
              options?.todayBookTitle?.trim() || prev.settings.currentBookTitle,
            sleepDurationMinutes: STRICT_SLEEP_MINUTES,
          },
          lastUpdatedAt: new Date().toISOString(),
        }));
        return plan;
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "Unity could not generate a plan";
        setAiError(msg);
        return null;
      } finally {
        setAiLoading(false);
      }
    },
    [
      activeDayMode,
      queuedTopics,
      state.logs,
      state.settings,
      state.subjects,
      todayKey,
      todayLog,
    ],
  );

  const loadSampleLogs = useCallback(() => {
    setState((prev) => {
      const sample = buildSampleSevenDayLogs(prev.settings);
      const todayExisting = prev.logs.find((l) => l.date === todayKey);
      const merged = todayExisting
        ? [...sample.filter((l) => l.date !== todayKey), todayExisting]
        : sample;
      return {
        ...prev,
        logs: merged.sort((a, b) => a.date.localeCompare(b.date)).slice(-30),
        lastUpdatedAt: new Date().toISOString(),
      };
    });
  }, [todayKey]);

  const clearLogs = useCallback(() => {
    setState((prev) => ({
      ...prev,
      logs: [],
      latestPlan: null,
      lastUpdatedAt: new Date().toISOString(),
    }));
  }, []);

  const exportBackupJson = useCallback(() => {
    return JSON.stringify(state, null, 2);
  }, [state]);

  const importBackupJson = useCallback(
    (jsonText: string): { ok: boolean; error?: string } => {
      try {
        const parsed = JSON.parse(jsonText);
        if (!parsed || typeof parsed !== "object") {
          return { ok: false, error: "File does not contain a valid JSON object." };
        }
        const normalized = validateAndNormalizeState({
          ...parsed,
          lastUpdatedAt: new Date().toISOString(),
        });
        setState(normalized);
        saveStateToStorage(normalized, activeUid);
        return { ok: true };
      } catch {
        return { ok: false, error: "Invalid JSON backup file." };
      }
    },
    [activeUid],
  );

  const resetAllData = useCallback(() => {
    const fresh: StillnessState = {
      ...getDefaultState(),
      lastUpdatedAt: new Date().toISOString(),
    };
    setState(fresh);
    saveStateToStorage(fresh, activeUid);
  }, [activeUid]);

  const value: StillnessContextValue = {
    state,
    hydrated,
    cloudSyncState,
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
    speechSupported,
    wakeWordStatus,
    unityOpen,
    unityMode,
    unityGreeting,
    unitySpeaking,
    lastDisruption,
    openUnity,
    closeUnity,
    setUnityMode,
    toggleUnityWakeWord,
    toggleUnityVoiceMuted,
    speakWithUnity,
    focusShieldOpen,
    openFocusShield,
    closeFocusShield,
    addDistractingApp,
    removeDistractingApp,
    updateSettings,
    setManualDayMode,
    toggleBlockComplete,
    updateTodayLog,
    updateBookReading,
    togglePlannedTaskComplete,
    moveSundayTaskToTomorrow,
    removePlannedTask,
    updatePlannedTaskDuration,
    addManualLibraryTask,
    applyDisruption,
    applyNoStudy,
    scheduleFreeTimeActivity,
    addSubject,
    updateSubject,
    deleteSubject,
    addTopicsBulk,
    toggleTopicComplete,
    toggleTopicQueued,
    deleteTopic,
    replanWithAI,
    loadSampleLogs,
    clearLogs,
    exportBackupJson,
    importBackupJson,
    resetAllData,
  };

  return (
    <StillnessContext.Provider value={value}>
      {children}
    </StillnessContext.Provider>
  );
}

export function useStillness() {
  const ctx = useContext(StillnessContext);
  if (!ctx) {
    throw new Error("useStillness must be used inside UnityProvider");
  }
  return ctx;
}
