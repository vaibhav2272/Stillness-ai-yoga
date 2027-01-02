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
  DailyHistorySnapshot,
  DailyLog,
  DayMode,
  EnergyLevel,
  PlannedTask,
  StillnessState,
  SyllabusSubject,
  TrackId,
  UnityPopupMode,
  UpcomingEvent,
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
  buildDailySchedule,
  detectDayModeForDate,
  formatDuration,
  formatMinutesToTime,
  getActiveDayMode,
  getDateKeyOffset,
  parseTimeToMinutes,
  STRICT_SLEEP_MINUTES,
} from "@/lib/unity/schedule";
import {
  isNativeAndroidBridgeAvailable,
  listenForNativeBackupRestore,
  readNativeBackupJson,
  saveNativeBackupJson,
  syncNativeSleepAlarms,
} from "@/lib/unity/notifications";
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
  buildDailyHistorySnapshot,
  filterTasksKeepingKeywords,
  getSpeechRecognitionCtor,
  getUnityGreeting,
  isMorningNow,
  isSpeechRecognitionSupported,
  matchUpcomingEvent,
  normalizeEventType,
  parseFreeTimeActivity,
  pruneDailyHistory,
  pruneUpcomingEvents,
  resolveFutureDateQuery,
  resolveHistoryDateQuery,
  speakUnity,
  stopUnitySpeech,
} from "@/lib/unity/unity";

export type WakeWordStatus = "off" | "listening" | "unsupported" | "error";
export type CloudSyncState = "local" | "syncing" | "synced" | "offline";

interface StillnessContextValue {
  state: StillnessState;
  activeUid: string | null;
  getLatestState: () => StillnessState;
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
  liveSessionActive: boolean;
  setLiveSessionActive: (active: boolean) => void;

  // Focus Shield state & actions
  focusShieldOpen: boolean;
  openFocusShield: () => void;
  closeFocusShield: () => void;
  addDistractingApp: (appName: string) => void;
  removeDistractingApp: (appName: string) => void;

  // Routine & planning actions
  updateSettings: (patch: Partial<UserSettings>) => void;
  setManualDayMode: (mode: DayMode | null) => void;
  skipCollegeToday: () => { ok: boolean; openWindowMinutes: number; snapshot: StillnessState };
  rescheduleCollege: (options: {
    startTime?: string;
    endTime?: string;
    restore?: boolean;
  }) => { ok: boolean; collegeStart: string; collegeEnd: string; snapshot: StillnessState };
  toggleBlockComplete: (blockId: BlockId) => void;
  updateTodayLog: (patch: Partial<DailyLog>) => void;
  updateBookReading: (title: string, pagesRead: number) => void;
  togglePlannedTaskComplete: (taskId: string) => void;
  moveSundayTaskToTomorrow: (taskId: string) => void;
  removePlannedTask: (taskId: string) => void;
  updatePlannedTaskDuration: (taskId: string, durationMinutes: number) => void;
  addManualLibraryTask: (title: string, durationMinutes: number, track?: TrackId | "reading") => void;
  updateTask: (
    taskId: string,
    updates: Partial<Pick<PlannedTask, "title" | "durationMinutes" | "slotLabel" | "completed" | "track" | "isImportant">>,
  ) => { ok: boolean; task?: PlannedTask; list?: "today" | "sunday"; snapshot: StillnessState };
  deleteTask: (taskId: string) => { ok: boolean; task?: PlannedTask; list?: "today" | "sunday"; snapshot: StillnessState };
  deleteAllTasksExcept: (keepKeywords: string[]) => {
    ok: boolean;
    keptTasks: PlannedTask[];
    deletedTasks: PlannedTask[];
    deletedCount: number;
    snapshot: StillnessState;
  };
  addTask: (task: {
    title: string;
    durationMinutes: number;
    track?: PlannedTask["track"];
    slotLabel?: string;
    reason?: string;
    isImportant?: boolean;
  }) => PlannedTask | null;
  getDayHistory: (dateQuery: string) => {
    found: boolean;
    date: string;
    snapshot: DailyHistorySnapshot | null;
    availableDates: string[];
  };
  addFutureEvent: (input: {
    date: string;
    title: string;
    time?: string;
    durationMinutes?: number;
    type?: string;
    isImportant?: boolean;
  }) => { ok: boolean; event?: UpcomingEvent; snapshot: StillnessState };
  getUpcomingEvents: (dateQuery?: string) => {
    dateFilter: string | null;
    events: UpcomingEvent[];
  };
  deleteFutureEvent: (
    title: string,
    dateQuery?: string,
  ) => { ok: boolean; deletedEvent?: UpcomingEvent; snapshot: StillnessState };
  recordCheckInOutcome: (input: {
    title: string;
    outcome: "going" | "skipped" | "delayed";
    delayMinutes?: number;
    isCollege?: boolean;
  }) => { ok: boolean; snapshot: StillnessState };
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
  needsFreshRestore: boolean;
  dismissFreshRestore: () => void;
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
  const [liveSessionActive, setLiveSessionActive] = useState(false);
  const [wakeError, setWakeError] = useState(false);
  const [needsFreshRestore, setNeedsFreshRestore] = useState(false);

  const wakeRecRef = useRef<SpeechRecognitionInstanceLike | null>(null);
  const lastWakeTriggerRef = useRef<number>(0);
  const syncedUidRef = useRef<string | null>(null);
  const remoteReadyForUidRef = useRef<string | null>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const nativeBackupTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suppressNextCloudSaveRef = useRef<boolean>(false);
  const stateRef = useRef<StillnessState>(state);
  const activeUidRef = useRef<string | null>(activeUid);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    activeUidRef.current = activeUid;
  }, [activeUid]);

  const getLatestState = useCallback((): StillnessState => {
    return stateRef.current;
  }, []);

  /**
   * Immediately updates stateRef, refreshes today's compact dailyHistory snapshot
   * (up to 730 days / 2 full years), persists synchronously to localStorage, and updates React state.
   */
  const commitState = useCallback(
    (
      updater: (prev: StillnessState) => StillnessState,
      historyExtras?: {
        skippedToAdd?: string[];
        remainingToAdd?: string[];
        collegeOff?: boolean;
        noStudy?: boolean;
        note?: string;
      },
    ): StillnessState => {
      const updated = updater(stateRef.current);
      const { dayMode } = getActiveDayMode(updated.settings, todayKey);
      const currentLog = getOrCreateLogForDate(
        updated.logs,
        todayKey,
        dayMode,
        updated.settings,
      );
      const completedBlockIds = Object.entries(currentLog.completedBlocks)
        .filter(([, done]) => Boolean(done))
        .map(([id]) => id);
      const collegeOffFlag =
        historyExtras?.collegeOff ??
        (updated.settings.manualDayModeOverride === "sunday" &&
          updated.settings.manualDayModeDate === todayKey);

      const todaySnapshot = buildDailyHistorySnapshot({
        dateKey: todayKey,
        dayMode,
        completedBlockIds,
        plannedTasks: updated.latestPlan?.tomorrowPlan ?? [],
        sundayQueue: updated.latestPlan?.sundayQueue ?? [],
        existing: updated.dailyHistory?.[todayKey],
        skippedToAdd: historyExtras?.skippedToAdd,
        remainingToAdd: historyExtras?.remainingToAdd,
        collegeOff: collegeOffFlag,
        noStudy: historyExtras?.noStudy,
        note: historyExtras?.note ?? (currentLog.note || undefined),
      });

      const next: StillnessState = {
        ...updated,
        dailyHistory: pruneDailyHistory({
          ...(updated.dailyHistory ?? {}),
          [todayKey]: todaySnapshot,
        }),
      };

      stateRef.current = next;
      if (typeof window !== "undefined") {
        saveStateToStorage(next, activeUidRef.current);
      }
      setState(next);
      return next;
    },
    [todayKey],
  );

  const getDayHistory = useCallback(
    (dateQuery: string) => {
      const current = stateRef.current;
      const resolvedDate = resolveHistoryDateQuery(dateQuery, todayKey);
      const history = current.dailyHistory ?? {};
      const snapshot = history[resolvedDate] ?? null;

      // Also fallback cleanly to DailyLog if an older day exists only in logs.
      let fallbackSnapshot: DailyHistorySnapshot | null = snapshot;
      if (!fallbackSnapshot) {
        const log = current.logs.find((l) => l.date === resolvedDate);
        if (log) {
          fallbackSnapshot = buildDailyHistorySnapshot({
            dateKey: log.date,
            dayMode: log.dayMode,
            completedBlockIds: Object.entries(log.completedBlocks)
              .filter(([, done]) => Boolean(done))
              .map(([id]) => id),
            skippedToAdd: log.carryoverTasks,
            note: log.note || undefined,
          });
        }
      }

      const availableDates = Array.from(
        new Set([
          ...Object.keys(history),
          ...current.logs.map((l) => l.date),
        ]),
      )
        .sort()
        .slice(-14);

      return {
        found: Boolean(fallbackSnapshot),
        date: resolvedDate,
        snapshot: fallbackSnapshot,
        availableDates,
      };
    },
    [todayKey],
  );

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

      // On fresh native Android install (empty localStorage), try restoring
      // from Documents/UnityBackup/unity_backup.json automatically, or offer a 1-tap restore.
      if (!localExists && isNativeAndroidBridgeAvailable()) {
        const autoJson = readNativeBackupJson();
        if (autoJson && autoJson.trim()) {
          try {
            const parsed = JSON.parse(autoJson);
            const restored = validateAndNormalizeState({
              ...parsed,
              lastUpdatedAt: new Date().toISOString(),
            });
            stateRef.current = restored;
            setState(restored);
            saveStateToStorage(restored, null);
            const { dayMode } = getActiveDayMode(restored.settings, todayKey);
            const sched = buildDailySchedule(restored.settings, dayMode, todayKey);
            syncNativeSleepAlarms(restored.settings.bedtime, sched.wakeTime);
            setNeedsFreshRestore(false);
            return;
          } catch {
            // Fall through to one-time picker prompt.
          }
        }
        try {
          const dismissed =
            window.localStorage.getItem("unity_fresh_restore_dismissed_v1") === "1";
          if (!dismissed) setNeedsFreshRestore(true);
        } catch {
          setNeedsFreshRestore(true);
        }
      }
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
  }, [hydrated, activeUid, todayKey]);

  // Persist immediately to scoped localStorage + debounced write to Firestore
  // AND uninstall-safe Documents/UnityBackup/unity_backup.json on Android APK.
  useEffect(() => {
    if (!hydrated) return;
    saveStateToStorage(state, activeUid);

    if (isNativeAndroidBridgeAvailable()) {
      if (nativeBackupTimerRef.current) {
        clearTimeout(nativeBackupTimerRef.current);
      }
      nativeBackupTimerRef.current = setTimeout(() => {
        const hasMeaningfulData =
          Object.keys(state.dailyHistory ?? {}).length > 0 ||
          (state.upcomingEvents?.length ?? 0) > 0 ||
          Boolean(state.latestPlan);
        if (hasMeaningfulData) {
          saveNativeBackupJson(JSON.stringify(state));
        }
      }, 1200);
    }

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
    !focusShieldOpen &&
    !liveSessionActive;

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
        const completedBlockIds = Object.entries(updated.completedBlocks)
          .filter(([, done]) => Boolean(done))
          .map(([id]) => id);
        const snapshot = buildDailyHistorySnapshot({
          dateKey: todayKey,
          dayMode,
          completedBlockIds,
          plannedTasks: prev.latestPlan?.tomorrowPlan ?? [],
          sundayQueue: prev.latestPlan?.sundayQueue ?? [],
          existing: prev.dailyHistory?.[todayKey],
          collegeOff:
            prev.settings.manualDayModeOverride === "sunday" &&
            prev.settings.manualDayModeDate === todayKey,
          note: updated.note || undefined,
        });
        const next: StillnessState = {
          ...prev,
          ...(extra ? extra(prev) : {}),
          logs,
          dailyHistory: pruneDailyHistory({
            ...(prev.dailyHistory ?? {}),
            [todayKey]: snapshot,
          }),
          lastUpdatedAt: new Date().toISOString(),
        };
        stateRef.current = next;
        return next;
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

  const skipCollegeToday = useCallback((): {
    ok: boolean;
    openWindowMinutes: number;
    snapshot: StillnessState;
  } => {
    const snapshot = commitState(
      (prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          manualDayModeOverride: "sunday",
          manualDayModeDate: todayKey,
          sleepDurationMinutes: STRICT_SLEEP_MINUTES,
        },
        lastUpdatedAt: new Date().toISOString(),
      }),
      {
        collegeOff: true,
        skippedToAdd: ["College OFF"],
      },
    );
    const openSched = buildDailySchedule(snapshot.settings, "sunday", todayKey);
    return {
      ok: true,
      openWindowMinutes: openSched.libraryWindowMinutes,
      snapshot,
    };
  }, [commitState, todayKey]);

  const rescheduleCollege = useCallback(
    (options: {
      startTime?: string;
      endTime?: string;
      restore?: boolean;
    }): {
      ok: boolean;
      collegeStart: string;
      collegeEnd: string;
      snapshot: StillnessState;
    } => {
      const normalizeTime = (raw?: string): string | undefined => {
        if (!raw) return undefined;
        const m = /^(\d{1,2}):(\d{2})$/.exec(raw.trim());
        if (!m) return undefined;
        const hh = Math.max(0, Math.min(23, Number(m[1])));
        const mm = Math.max(0, Math.min(59, Number(m[2])));
        return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
      };

      const nextStart = normalizeTime(options.startTime);
      const nextEnd = normalizeTime(options.endTime);

      const snapshot = commitState((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          collegeStart: nextStart ?? prev.settings.collegeStart,
          collegeEnd: nextEnd ?? prev.settings.collegeEnd,
          manualDayModeOverride:
            options.restore ? "college" : prev.settings.manualDayModeOverride,
          manualDayModeDate: options.restore
            ? todayKey
            : prev.settings.manualDayModeDate,
          sleepDurationMinutes: STRICT_SLEEP_MINUTES,
        },
        lastUpdatedAt: new Date().toISOString(),
      }));

      return {
        ok: true,
        collegeStart: snapshot.settings.collegeStart,
        collegeEnd: snapshot.settings.collegeEnd,
        snapshot,
      };
    },
    [commitState, todayKey],
  );

  // Auto-ensure today's dailyHistory snapshot exists whenever the day rolls over.
  useEffect(() => {
    if (!hydrated || todayKey === "1970-01-01") return;
    if (stateRef.current.dailyHistory?.[todayKey]) return;
    commitState((prev) => prev);
  }, [hydrated, todayKey, commitState]);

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

  const addFutureEvent = useCallback(
    (input: {
      date: string;
      title: string;
      time?: string;
      durationMinutes?: number;
      type?: string;
      isImportant?: boolean;
    }): { ok: boolean; event?: UpcomingEvent; snapshot: StillnessState } => {
      const cleanTitle = input.title.trim();
      if (!cleanTitle) {
        return { ok: false, snapshot: stateRef.current };
      }

      const resolvedDate = resolveFutureDateQuery(input.date, todayKey);
      const eventType = normalizeEventType(input.type);
      const important =
        typeof input.isImportant === "boolean"
          ? input.isImportant
          : eventType === "exam" || /\bcollege\b/i.test(cleanTitle);

      const event: UpcomingEvent = {
        id: `ev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        date: resolvedDate,
        title: cleanTitle.slice(0, 120),
        time: input.time?.trim() || undefined,
        durationMinutes:
          typeof input.durationMinutes === "number" &&
          Number.isFinite(input.durationMinutes) &&
          input.durationMinutes > 0
            ? Math.min(720, Math.round(input.durationMinutes))
            : undefined,
        type: eventType,
        isImportant: important,
        createdAt: new Date().toISOString(),
      };

      const snapshot = commitState((prev) => {
        const events = pruneUpcomingEvents(
          [...(prev.upcomingEvents ?? []), event],
          todayKey,
        );

        let nextPlan = prev.latestPlan;
        // Immediately include in today's active schedule if the event is scheduled for today.
        if (resolvedDate === todayKey) {
          const base = ensurePlanForMutation(prev);
          const taskId = `event-${event.id}`;
          if (!base.tomorrowPlan.some((t) => t.id === taskId)) {
            nextPlan = {
              ...base,
              generatedAt: new Date().toISOString(),
              tomorrowPlan: [
                ...base.tomorrowPlan,
                {
                  id: taskId,
                  title: event.title,
                  track: event.type === "exam" ? "review" : "buffer",
                  durationMinutes: event.durationMinutes ?? 60,
                  slotLabel: event.time ?? "Scheduled today",
                  reason: `Upcoming ${event.type} auto-applied for ${event.date}.`,
                  isImportant: event.isImportant,
                },
              ],
            };
          }
        }

        return {
          ...prev,
          settings: {
            ...prev.settings,
            sleepDurationMinutes: STRICT_SLEEP_MINUTES,
          },
          upcomingEvents: events,
          latestPlan: nextPlan,
          lastUpdatedAt: new Date().toISOString(),
        };
      });

      return { ok: true, event, snapshot };
    },
    [commitState, ensurePlanForMutation, todayKey],
  );

  const getUpcomingEvents = useCallback(
    (dateQuery?: string) => {
      const all = pruneUpcomingEvents(stateRef.current.upcomingEvents, todayKey);
      if (dateQuery && dateQuery.trim()) {
        const resolved = resolveFutureDateQuery(dateQuery, todayKey);
        return {
          dateFilter: resolved,
          events: all.filter((ev) => ev.date === resolved),
        };
      }
      return {
        dateFilter: null,
        events: all.filter((ev) => ev.date >= todayKey),
      };
    },
    [todayKey],
  );

  const deleteFutureEvent = useCallback(
    (
      title: string,
      dateQuery?: string,
    ): { ok: boolean; deletedEvent?: UpcomingEvent; snapshot: StillnessState } => {
      const dateFilter = dateQuery?.trim()
        ? resolveFutureDateQuery(dateQuery, todayKey)
        : undefined;
      let removed: UpcomingEvent | null = null;

      const snapshot = commitState((prev) => {
        const currentEvents = prev.upcomingEvents ?? [];
        const target = matchUpcomingEvent(currentEvents, title, dateFilter);
        if (!target) return prev;
        removed = target;

        const nextEvents = currentEvents.filter((ev) => ev.id !== target.id);
        const taskId = `event-${target.id}`;
        const nextPlan = prev.latestPlan
          ? {
              ...prev.latestPlan,
              generatedAt: new Date().toISOString(),
              tomorrowPlan: prev.latestPlan.tomorrowPlan.filter((t) => t.id !== taskId),
            }
          : prev.latestPlan;

        return {
          ...prev,
          upcomingEvents: nextEvents,
          latestPlan: nextPlan,
          lastUpdatedAt: new Date().toISOString(),
        };
      });

      return removed
        ? { ok: true, deletedEvent: removed, snapshot }
        : { ok: false, snapshot };
    },
    [commitState, todayKey],
  );

  const recordCheckInOutcome = useCallback(
    (input: {
      title: string;
      outcome: "going" | "skipped" | "delayed";
      delayMinutes?: number;
      isCollege?: boolean;
    }): { ok: boolean; snapshot: StillnessState } => {
      const label = input.title.trim() || "Task";
      const isCol = input.isCollege || /\bcollege\b/i.test(label);

      const snapshot = commitState(
        (prev) => {
          if (isCol && input.outcome === "skipped") {
            return {
              ...prev,
              settings: {
                ...prev.settings,
                manualDayModeOverride: "sunday",
                manualDayModeDate: todayKey,
                sleepDurationMinutes: STRICT_SLEEP_MINUTES,
              },
              lastUpdatedAt: new Date().toISOString(),
            };
          }
          return {
            ...prev,
            lastUpdatedAt: new Date().toISOString(),
          };
        },
        input.outcome === "going"
          ? {
              note: `Confirmed starting: ${label}`,
            }
          : input.outcome === "skipped"
            ? {
                collegeOff: isCol ? true : undefined,
                skippedToAdd: [
                  isCol ? "College OFF (check-in)" : `Skipped: ${label}`,
                ],
              }
            : {
                note: `Delayed ${label} by ${input.delayMinutes ?? 15}m`,
              },
      );

      return { ok: true, snapshot };
    },
    [commitState, todayKey],
  );

  // Auto-apply any upcomingEvents matching todayKey into today's active schedule
  // (keeps strict 8-hour Sleep Lock protected).
  useEffect(() => {
    if (!hydrated || todayKey === "1970-01-01") return;
    const events = stateRef.current.upcomingEvents ?? [];
    const todayEvents = events.filter((ev) => ev.date === todayKey);
    if (todayEvents.length === 0) return;

    const existingIds = new Set(
      (stateRef.current.latestPlan?.tomorrowPlan ?? []).map((t) => t.id),
    );
    const missing = todayEvents.filter((ev) => !existingIds.has(`event-${ev.id}`));
    if (missing.length === 0) return;

    commitState((prev) => {
      const base = ensurePlanForMutation(prev);
      const additions = missing.map((ev) => ({
        id: `event-${ev.id}`,
        title: ev.title,
        track: (ev.type === "exam" ? "review" : "buffer") as PlannedTask["track"],
        durationMinutes: ev.durationMinutes ?? 60,
        slotLabel: ev.time ?? "Scheduled today",
        reason: `Auto-applied ${ev.type} for ${ev.date}.`,
        isImportant: ev.isImportant ?? ev.type === "exam",
      }));
      return {
        ...prev,
        settings: {
          ...prev.settings,
          sleepDurationMinutes: STRICT_SLEEP_MINUTES,
        },
        latestPlan: {
          ...base,
          generatedAt: new Date().toISOString(),
          tomorrowPlan: [...base.tomorrowPlan, ...additions],
        },
        lastUpdatedAt: new Date().toISOString(),
      };
    });
  }, [hydrated, todayKey, state.upcomingEvents, commitState, ensurePlanForMutation]);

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

  const togglePlannedTaskComplete = useCallback(
    (taskId: string) => {
      commitState((prev) => {
        if (!prev.latestPlan) return prev;
        return {
          ...prev,
          latestPlan: {
            ...prev.latestPlan,
            generatedAt: new Date().toISOString(),
            tomorrowPlan: prev.latestPlan.tomorrowPlan.map((t) =>
              t.id === taskId ? { ...t, completed: !t.completed } : t,
            ),
          },
          lastUpdatedAt: new Date().toISOString(),
        };
      });
    },
    [commitState],
  );

  const moveSundayTaskToTomorrow = useCallback(
    (taskId: string) => {
      commitState((prev) => {
        if (!prev.latestPlan) return prev;
        const target = prev.latestPlan.sundayQueue.find((t) => t.id === taskId);
        if (!target) return prev;
        return {
          ...prev,
          latestPlan: {
            ...prev.latestPlan,
            generatedAt: new Date().toISOString(),
            tomorrowPlan: [
              ...prev.latestPlan.tomorrowPlan,
              { ...target, slotLabel: "Added manually" },
            ],
            sundayQueue: prev.latestPlan.sundayQueue.filter((t) => t.id !== taskId),
          },
          lastUpdatedAt: new Date().toISOString(),
        };
      });
    },
    [commitState],
  );

  const removePlannedTask = useCallback(
    (taskId: string) => {
      commitState((prev) => {
        if (!prev.latestPlan) return prev;
        return {
          ...prev,
          latestPlan: {
            ...prev.latestPlan,
            generatedAt: new Date().toISOString(),
            tomorrowPlan: prev.latestPlan.tomorrowPlan.filter((t) => t.id !== taskId),
          },
          lastUpdatedAt: new Date().toISOString(),
        };
      });
    },
    [commitState],
  );

  const updatePlannedTaskDuration = useCallback(
    (taskId: string, durationMinutes: number) => {
      const safe = Math.max(10, Math.min(180, Math.round(durationMinutes)));
      commitState((prev) => {
        if (!prev.latestPlan) return prev;
        return {
          ...prev,
          latestPlan: {
            ...prev.latestPlan,
            generatedAt: new Date().toISOString(),
            tomorrowPlan: prev.latestPlan.tomorrowPlan.map((t) =>
              t.id === taskId ? { ...t, durationMinutes: safe } : t,
            ),
          },
          lastUpdatedAt: new Date().toISOString(),
        };
      });
    },
    [commitState],
  );

  const addTask = useCallback(
    (task: {
      title: string;
      durationMinutes: number;
      track?: PlannedTask["track"];
      slotLabel?: string;
      reason?: string;
      isImportant?: boolean;
    }): PlannedTask | null => {
      const clean = task.title.trim();
      if (!clean) return null;
      const safeMins = Math.max(5, Math.min(240, Math.round(task.durationMinutes || 30)));
      const important =
        typeof task.isImportant === "boolean"
          ? task.isImportant
          : /\b(college|exam|important|test|viva|zaroori)\b/i.test(clean);
      const created: PlannedTask = {
        id: `unity-task-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        title: clean,
        track: task.track ?? "cse",
        durationMinutes: safeMins,
        slotLabel: task.slotLabel?.trim() || "Added via Unity",
        reason: task.reason?.trim() || "Added to today's plan.",
        completed: false,
        isImportant: important,
      };

      commitState((prev) => {
        const base = ensurePlanForMutation(prev);
        return {
          ...prev,
          latestPlan: {
            ...base,
            generatedAt: new Date().toISOString(),
            tomorrowPlan: [...base.tomorrowPlan, created],
          },
          lastUpdatedAt: new Date().toISOString(),
        };
      });

      return created;
    },
    [commitState, ensurePlanForMutation],
  );

  const updateTask = useCallback(
    (
      taskId: string,
      updates: Partial<Pick<PlannedTask, "title" | "durationMinutes" | "slotLabel" | "completed" | "track" | "isImportant">>,
    ): { ok: boolean; task?: PlannedTask; list?: "today" | "sunday"; snapshot: StillnessState } => {
      let updatedTask: PlannedTask | undefined;
      let foundList: "today" | "sunday" | undefined;

      const snapshot = commitState((prev) => {
        if (!prev.latestPlan) return prev;
        const patchTask = (t: PlannedTask): PlannedTask => {
          const nextTitle =
            typeof updates.title === "string" && updates.title.trim()
              ? updates.title.trim()
              : t.title;
          const nextDuration =
            typeof updates.durationMinutes === "number" &&
            Number.isFinite(updates.durationMinutes)
              ? Math.max(5, Math.min(240, Math.round(updates.durationMinutes)))
              : t.durationMinutes;
          const nextSlot =
            typeof updates.slotLabel === "string"
              ? updates.slotLabel.trim() || undefined
              : t.slotLabel;
          const nextCompleted =
            typeof updates.completed === "boolean"
              ? updates.completed
              : t.completed;
          const nextTrack = updates.track ?? t.track;
          const nextImportant =
            typeof updates.isImportant === "boolean"
              ? updates.isImportant
              : t.isImportant;
          return {
            ...t,
            title: nextTitle,
            durationMinutes: nextDuration,
            slotLabel: nextSlot,
            completed: nextCompleted,
            track: nextTrack,
            isImportant: nextImportant,
          };
        };

        const tomorrowPlan = prev.latestPlan.tomorrowPlan.map((t) => {
          if (t.id !== taskId) return t;
          foundList = "today";
          updatedTask = patchTask(t);
          return updatedTask;
        });

        const sundayQueue = prev.latestPlan.sundayQueue.map((t) => {
          if (t.id !== taskId) return t;
          foundList = "sunday";
          updatedTask = patchTask(t);
          return updatedTask;
        });

        if (!foundList) return prev;

        return {
          ...prev,
          latestPlan: {
            ...prev.latestPlan,
            generatedAt: new Date().toISOString(),
            tomorrowPlan,
            sundayQueue,
          },
          lastUpdatedAt: new Date().toISOString(),
        };
      });

      return foundList
        ? { ok: true, task: updatedTask, list: foundList, snapshot }
        : { ok: false, snapshot };
    },
    [commitState],
  );

  const deleteTask = useCallback(
    (taskId: string): { ok: boolean; task?: PlannedTask; list?: "today" | "sunday"; snapshot: StillnessState } => {
      let removedTask: PlannedTask | undefined;
      let foundList: "today" | "sunday" | undefined;

      const snapshot = commitState((prev) => {
        if (!prev.latestPlan) return prev;
        const todayTarget = prev.latestPlan.tomorrowPlan.find((t) => t.id === taskId);
        const sundayTarget = prev.latestPlan.sundayQueue.find((t) => t.id === taskId);

        if (todayTarget) {
          removedTask = todayTarget;
          foundList = "today";
        } else if (sundayTarget) {
          removedTask = sundayTarget;
          foundList = "sunday";
        } else {
          return prev;
        }

        return {
          ...prev,
          latestPlan: {
            ...prev.latestPlan,
            generatedAt: new Date().toISOString(),
            tomorrowPlan: prev.latestPlan.tomorrowPlan.filter((t) => t.id !== taskId),
            sundayQueue: prev.latestPlan.sundayQueue.filter((t) => t.id !== taskId),
          },
          lastUpdatedAt: new Date().toISOString(),
        };
      }, removedTask ? { skippedToAdd: [`Deleted: ${removedTask.title}`] } : undefined);

      return foundList
        ? { ok: true, task: removedTask, list: foundList, snapshot }
        : { ok: false, snapshot };
    },
    [commitState],
  );

  const deleteAllTasksExcept = useCallback(
    (keepKeywords: string[]): {
      ok: boolean;
      keptTasks: PlannedTask[];
      deletedTasks: PlannedTask[];
      deletedCount: number;
      snapshot: StillnessState;
    } => {
      let keptTasks: PlannedTask[] = [];
      let deletedTasks: PlannedTask[] = [];

      const snapshot = commitState((prev) => {
        const base = ensurePlanForMutation(prev);
        const result = filterTasksKeepingKeywords(base.tomorrowPlan, keepKeywords);
        keptTasks = result.kept;
        deletedTasks = result.deleted;

        const keepLabel = keepKeywords.map((k) => k.trim()).filter(Boolean).join(", ");
        const note = keepLabel
          ? `Bulk-cleared ${deletedTasks.length} task${deletedTasks.length === 1 ? "" : "s"}, keeping: ${keepLabel}. Strict 8h sleep lock stays protected.`
          : `Cleared all ${deletedTasks.length} task${deletedTasks.length === 1 ? "" : "s"} from today's schedule. Strict 8h sleep lock stays protected.`;

        return {
          ...prev,
          settings: {
            ...prev.settings,
            sleepDurationMinutes: STRICT_SLEEP_MINUTES,
          },
          latestPlan: {
            ...base,
            generatedAt: new Date().toISOString(),
            coachNote: note,
            tomorrowPlan: keptTasks,
            adjustments: [note, "Protected: 8h sleep lock."],
            sleepLockedConfirmed: true,
          },
          lastUpdatedAt: new Date().toISOString(),
        };
      });

      return {
        ok: true,
        keptTasks,
        deletedTasks,
        deletedCount: deletedTasks.length,
        snapshot,
      };
    },
    [commitState, ensurePlanForMutation],
  );

  const addManualLibraryTask = useCallback(
    (title: string, durationMinutes: number, track: TrackId | "reading" = "cse") => {
      addTask({
        title,
        durationMinutes,
        track,
        slotLabel: "Added via Unity",
        reason: "Confirmed in your Unity briefing.",
      });
    },
    [addTask],
  );

  const applyDisruption = useCallback(
    (disruptionText: string, speakReply = true): DisruptionRescheduleResult => {
      const currentState = stateRef.current;
      const { dayMode: currentDayMode } = getActiveDayMode(currentState.settings, todayKey);
      const currentSchedule = buildDailySchedule(currentState.settings, currentDayMode, todayKey);
      const basePlan = currentState.latestPlan ?? ensurePlanForMutation(currentState);
      const result = applyDisruptionReschedule(
        basePlan,
        disruptionText,
        currentSchedule.libraryStart,
        currentSchedule.libraryWindowMinutes,
      );

      setLastDisruption(result);
      commitState((prev) => {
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

      if (speakReply && !currentState.settings.unityVoiceMuted) {
        speakUnity(
          result.summary,
          false,
          () => setUnitySpeaking(true),
          () => setUnitySpeaking(false),
          currentState.settings.unityLanguage ?? "en-IN",
        );
      }

      return result;
    },
    [commitState, ensurePlanForMutation, todayKey],
  );

  const applyNoStudy = useCallback(
    (rawText?: string, useHinglish = false): NoStudyRescheduleResult => {
      const currentState = stateRef.current;
      const { dayMode: currentDayMode } = getActiveDayMode(currentState.settings, todayKey);
      const currentSchedule = buildDailySchedule(currentState.settings, currentDayMode, todayKey);
      const basePlan = currentState.latestPlan ?? ensurePlanForMutation(currentState);
      const result = applyNoStudyReschedule(
        basePlan,
        currentSchedule.libraryStart,
        currentSchedule.libraryEnd,
        currentSchedule.libraryWindowMinutes,
        currentState.settings.bedtime,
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

      commitState(
        (prev) => {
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
        },
        {
          noStudy: true,
          skippedToAdd: [
            "No study today",
            ...result.movedToSunday.map((t) => `${t.title} → Sunday`),
          ],
        },
      );

      return result;
    },
    [commitState, ensurePlanForMutation, todayKey],
  );

  const scheduleFreeTimeActivity = useCallback(
    (activityText: string, durationMinutes: number): string => {
      const currentState = stateRef.current;
      const { dayMode: currentDayMode } = getActiveDayMode(currentState.settings, todayKey);
      const currentSchedule = buildDailySchedule(currentState.settings, currentDayMode, todayKey);
      const choice = parseFreeTimeActivity(activityText);
      const safeDuration = Math.max(15, Math.min(360, Math.round(durationMinutes)));
      const startMin = parseTimeToMinutes(currentSchedule.libraryStart);
      const slotLabel = `${formatMinutesToTime(startMin)}–${formatMinutesToTime(startMin + safeDuration)}`;

      const newTask = {
        id: `free-time-${Date.now()}`,
        title: choice.title,
        track: choice.track,
        durationMinutes: safeDuration,
        slotLabel,
        reason: choice.reason,
      };

      commitState(
        (prev) => {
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
        },
        {
          remainingToAdd: [`${choice.title} (${formatDuration(safeDuration)})`],
        },
      );

      setLastDisruption((prev) =>
        prev
          ? {
              ...prev,
              keptTasks: [newTask],
              summary: `Scheduled ${choice.title} (${formatDuration(safeDuration)}) before your ${currentState.settings.bedtime} sleep lock.`,
            }
          : prev,
      );

      return `Wonderful, sir. I've scheduled ${choice.title} for ${formatDuration(safeDuration)} before your ${currentState.settings.bedtime} sleep lock.`;
    },
    [commitState, ensurePlanForMutation, todayKey],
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
        stateRef.current = normalized;
        setState(normalized);
        saveStateToStorage(normalized, activeUid);
        setNeedsFreshRestore(false);
        // Re-schedule native Android 05:30 / 21:30 Sleep Lock alarms immediately after restore.
        const { dayMode } = getActiveDayMode(normalized.settings, todayKey);
        const sched = buildDailySchedule(normalized.settings, dayMode, todayKey);
        syncNativeSleepAlarms(normalized.settings.bedtime, sched.wakeTime);
        try {
          window.localStorage.setItem("unity_fresh_restore_dismissed_v1", "1");
        } catch {
          // Ignore
        }
        return { ok: true };
      } catch {
        return { ok: false, error: "Invalid JSON backup file." };
      }
    },
    [activeUid, todayKey],
  );

  // Listen for user-picked backup JSON returned by Android ACTION_OPEN_DOCUMENT.
  useEffect(() => {
    if (!hydrated) return;
    return listenForNativeBackupRestore((jsonText) => {
      importBackupJson(jsonText);
    });
  }, [hydrated, importBackupJson]);

  const dismissFreshRestore = useCallback(() => {
    setNeedsFreshRestore(false);
    try {
      window.localStorage.setItem("unity_fresh_restore_dismissed_v1", "1");
    } catch {
      // Ignore
    }
  }, []);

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
    activeUid,
    getLatestState,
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
    liveSessionActive,
    setLiveSessionActive,
    focusShieldOpen,
    openFocusShield,
    closeFocusShield,
    addDistractingApp,
    removeDistractingApp,
    updateSettings,
    setManualDayMode,
    skipCollegeToday,
    rescheduleCollege,
    toggleBlockComplete,
    updateTodayLog,
    updateBookReading,
    togglePlannedTaskComplete,
    moveSundayTaskToTomorrow,
    removePlannedTask,
    updatePlannedTaskDuration,
    addManualLibraryTask,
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
    needsFreshRestore,
    dismissFreshRestore,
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
