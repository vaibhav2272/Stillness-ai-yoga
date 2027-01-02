import type {
  DailyHistorySnapshot,
  DailyLog,
  StillnessState,
  SyllabusSubject,
  UpcomingEvent,
  UpcomingEventType,
  UserSettings,
} from "@/types/unity";
import {
  DEFAULT_SETTINGS,
  INITIAL_SUBJECTS,
  STORAGE_KEY,
  formatLocalDateKey,
  getDefaultState,
} from "@/lib/unity/defaults";
import { STRICT_SLEEP_MINUTES } from "@/lib/unity/schedule";

function getScopedStorageKey(uid?: string | null): string {
  return uid ? `${STORAGE_KEY}:user:${uid}` : STORAGE_KEY;
}

function sanitizeSettings(raw: Partial<UserSettings> | undefined): UserSettings {
  const merged: UserSettings = {
    ...DEFAULT_SETTINGS,
    ...(raw ?? {}),
    // Non-negotiable invariant: Sleep can NEVER drop below 8h (480m)
    sleepDurationMinutes: STRICT_SLEEP_MINUTES,
  };
  merged.exerciseMinutes = Math.max(10, Math.min(30, Number(merged.exerciseMinutes) || 15));
  merged.meditationMinutes = Math.max(120, Math.min(180, Number(merged.meditationMinutes) || 120));
  merged.meal1Minutes = Math.max(25, Math.min(30, Number(merged.meal1Minutes) || 25));
  merged.dailyBookMinutes = Math.max(10, Math.min(120, Number(merged.dailyBookMinutes) || 20));
  merged.dailyBookPagesTarget = Math.max(5, Math.min(200, Number(merged.dailyBookPagesTarget) || 15));
  if (merged.meditationMode !== "single" && merged.meditationMode !== "split") {
    merged.meditationMode = "split";
  }
  merged.unityWakeWordEnabled = Boolean(merged.unityWakeWordEnabled);
  merged.unityVoiceMuted = Boolean(merged.unityVoiceMuted);
  merged.unityLanguage = merged.unityLanguage === "hi-IN" ? "hi-IN" : "en-IN";
  merged.distractingApps = Array.isArray(merged.distractingApps)
    ? merged.distractingApps
        .map((a) => String(a).trim())
        .filter((a) => a.length > 0)
        .slice(0, 20)
    : DEFAULT_SETTINGS.distractingApps;
  return merged;
}

export function validateAndNormalizeState(input: unknown): StillnessState {
  if (!input || typeof input !== "object") {
    return getDefaultState();
  }
  const obj = input as Partial<StillnessState>;
  const settings = sanitizeSettings(obj.settings);
  const subjects: SyllabusSubject[] =
    Array.isArray(obj.subjects) && obj.subjects.length > 0
      ? obj.subjects
      : INITIAL_SUBJECTS;
  const logs: DailyLog[] = Array.isArray(obj.logs)
    ? obj.logs
        .filter((l): l is DailyLog => Boolean(l && typeof l.date === "string"))
        .sort((a, b) => a.date.localeCompare(b.date))
        .slice(-30)
    : [];

  // Keep up to 730 daily history snapshots (2 full years), pruning older entries.
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - 730);
  const cutoffKey = `${cutoff.getFullYear()}-${String(cutoff.getMonth() + 1).padStart(2, "0")}-${String(cutoff.getDate()).padStart(2, "0")}`;
  const rawHistory =
    obj.dailyHistory && typeof obj.dailyHistory === "object"
      ? (obj.dailyHistory as Record<string, DailyHistorySnapshot>)
      : {};
  const prunedKeys = Object.keys(rawHistory)
    .filter((k) => /^\d{4}-\d{2}-\d{2}$/.test(k) && k >= cutoffKey && rawHistory[k])
    .sort()
    .slice(-730);
  const dailyHistory: Record<string, DailyHistorySnapshot> = {};
  for (const key of prunedKeys) {
    const snap = rawHistory[key];
    if (snap && typeof snap === "object") {
      dailyHistory[key] = {
        date: key,
        dayMode: snap.dayMode === "sunday" ? "sunday" : "college",
        completedTasks: Array.isArray(snap.completedTasks) ? snap.completedTasks.slice(0, 30) : [],
        skippedOrShiftedTasks: Array.isArray(snap.skippedOrShiftedTasks) ? snap.skippedOrShiftedTasks.slice(0, 30) : [],
        remainingTimeActivities: Array.isArray(snap.remainingTimeActivities) ? snap.remainingTimeActivities.slice(0, 15) : [],
        collegeOff: Boolean(snap.collegeOff),
        noStudy: Boolean(snap.noStudy),
        sleepHoursLocked: 8,
        note: typeof snap.note === "string" ? snap.note.slice(0, 240) : undefined,
        updatedAt:
          typeof snap.updatedAt === "string" ? snap.updatedAt : new Date().toISOString(),
      };
    }
  }

  const validEventTypes = new Set<UpcomingEventType>([
    "exam",
    "outing",
    "appointment",
    "custom",
  ]);
  const rawEvents = Array.isArray(obj.upcomingEvents) ? obj.upcomingEvents : [];
  const upcomingEvents: UpcomingEvent[] = rawEvents
    .filter(
      (ev): ev is UpcomingEvent =>
        Boolean(
          ev &&
            typeof ev === "object" &&
            typeof ev.date === "string" &&
            /^\d{4}-\d{2}-\d{2}$/.test(ev.date) &&
            typeof ev.title === "string" &&
            ev.title.trim().length > 0,
        ),
    )
    .map((ev) => ({
      id: typeof ev.id === "string" && ev.id ? ev.id : `ev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      date: ev.date,
      title: ev.title.trim().slice(0, 120),
      time: typeof ev.time === "string" && ev.time.trim() ? ev.time.trim().slice(0, 24) : undefined,
      durationMinutes:
        typeof ev.durationMinutes === "number" && Number.isFinite(ev.durationMinutes) && ev.durationMinutes > 0
          ? Math.min(720, Math.round(ev.durationMinutes))
          : undefined,
      type: validEventTypes.has(ev.type) ? ev.type : "custom",
      isImportant:
        typeof ev.isImportant === "boolean" ? ev.isImportant : ev.type === "exam",
      createdAt: typeof ev.createdAt === "string" ? ev.createdAt : new Date().toISOString(),
    }))
    .sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? "").localeCompare(b.time ?? ""))
    .slice(0, 200);

  return {
    version: 1,
    settings,
    subjects,
    logs,
    latestPlan: obj.latestPlan ?? null,
    dailyHistory,
    upcomingEvents,
    lastUpdatedAt:
      typeof obj.lastUpdatedAt === "string"
        ? obj.lastUpdatedAt
        : new Date().toISOString(),
  };
}

export function loadStateFromStorage(uid?: string | null): StillnessState {
  if (typeof window === "undefined") {
    return getDefaultState();
  }
  try {
    const key = getScopedStorageKey(uid);
    const raw = window.localStorage.getItem(key);
    if (!raw) return getDefaultState();
    const parsed = JSON.parse(raw);
    return validateAndNormalizeState(parsed);
  } catch {
    return getDefaultState();
  }
}

export function hasStoredState(uid?: string | null): boolean {
  if (typeof window === "undefined") return false;
  try {
    return Boolean(window.localStorage.getItem(getScopedStorageKey(uid)));
  } catch {
    return false;
  }
}

export function saveStateToStorage(state: StillnessState, uid?: string | null): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      getScopedStorageKey(uid),
      JSON.stringify({
        ...state,
        settings: {
          ...state.settings,
          sleepDurationMinutes: STRICT_SLEEP_MINUTES,
        },
        lastUpdatedAt: state.lastUpdatedAt || new Date().toISOString(),
      }),
    );
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function getOrCreateLogForDate(
  logs: DailyLog[],
  dateKey: string,
  dayMode: DailyLog["dayMode"],
  settings: UserSettings,
): DailyLog {
  const existing = logs.find((l) => l.date === dateKey);
  if (existing) return existing;
  return {
    date: dateKey,
    dayMode,
    completedBlocks: {},
    energy: "medium",
    note: "",
    carryoverTasks: [],
    completedTopicIds: [],
    bookReading: {
      title: settings.currentBookTitle,
      pagesRead: 0,
    },
    sleepHoursLocked: 8,
    meditationMinutesPlanned: settings.meditationMinutes,
    meditationModePlanned: settings.meditationMode,
    checkInCompleted: false,
  };
}

export function computeStreaks(logs: DailyLog[], referenceDateKey?: string) {
  const sortedDesc = [...logs].sort((a, b) => b.date.localeCompare(a.date));
  const today = referenceDateKey || formatLocalDateKey();

  const calcStreak = (predicate: (log: DailyLog) => boolean): number => {
    if (sortedDesc.length === 0) return 0;
    let streak = 0;
    const [y, m, d] = today.split("-").map(Number);
    const expectedDate = new Date(y, (m ?? 1) - 1, d ?? 1);
    const todayLog = sortedDesc.find((l) => l.date === today);
    if (!todayLog || !predicate(todayLog)) {
      expectedDate.setDate(expectedDate.getDate() - 1);
    }

    for (let i = 0; i < 30; i++) {
      const key = formatLocalDateKey(expectedDate);
      const found = sortedDesc.find((l) => l.date === key);
      if (found && predicate(found)) {
        streak += 1;
        expectedDate.setDate(expectedDate.getDate() - 1);
      } else {
        break;
      }
    }
    return streak;
  };

  return {
    sleepStreak: calcStreak((l) => Boolean(l.completedBlocks.sleep)),
    meditationStreak: calcStreak((l) => Boolean(l.completedBlocks.meditation)),
    checkInStreak: calcStreak((l) => Boolean(l.checkInCompleted)),
    libraryStreak: calcStreak((l) => Boolean(l.completedBlocks.library)),
  };
}
