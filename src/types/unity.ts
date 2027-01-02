export type BlockId =
  | "sleep"
  | "bath-1"
  | "exercise"
  | "meditation"
  | "meal-1"
  | "college"
  | "bath-2"
  | "commute-library"
  | "library"
  | "commute-home"
  | "meal-2"
  | "night-checkin";

export type BlockCategory =
  | "sleep"
  | "meditation"
  | "syllabus"
  | "reading"
  | "routine"
  | "checkin";

export type DayMode = "college" | "sunday";

export type MeditationMode = "single" | "split";

export type EnergyLevel = "low" | "medium" | "high";

export type TrackId = "cse" | "philosophy" | "gov";

export type BalanceFocus = "balanced" | "cse" | "philosophy" | "gov";

export type UnityPopupMode = "briefing" | "disruption";

export interface UserSettings {
  /** 24h HH:mm format, default 21:30. Sleep is strictly locked to 480 min (8h). */
  bedtime: string;
  /** Strictly 480 minutes minimum (8h). Never reduced by AI or user. */
  sleepDurationMinutes: 480;
  /** 10–30 minutes, default 15 */
  exerciseMinutes: number;
  /** 120–180 minutes (2h–3h), default 120 */
  meditationMinutes: number;
  /** Single morning session or split AM/PM */
  meditationMode: MeditationMode;
  /** For split mode: AM portion in minutes (PM = total - AM) */
  meditationAmSplitMinutes: number;
  /** 25–30 minutes, default 25 */
  meal1Minutes: number;
  /** Fixed College start/end for Mon–Sat */
  collegeStart: string;
  collegeEnd: string;
  /** Fixed evening anchors */
  bath1Minutes: number;
  bath2Minutes: number;
  commuteToLibraryMinutes: number;
  commuteHomeMinutes: number;
  meal2Minutes: number;
  nightCheckInMinutes: number;
  /** Current book being read during the Library session */
  currentBookTitle: string;
  dailyBookMinutes: number;
  dailyBookPagesTarget: number;
  /** Optional priority tilt for Library planning */
  balanceFocus: BalanceFocus;
  /** Optional manual override for today's mode (null = auto-detect from date) */
  manualDayModeOverride: DayMode | null;
  /** Date string (YYYY-MM-DD) the manual override applies to */
  manualDayModeDate: string | null;
  /** Unity assistant preferences */
  unityWakeWordEnabled: boolean;
  unityVoiceMuted: boolean;
  /** Recognition & TTS voice preference: Indian English/Hinglish or Hindi/Hinglish */
  unityLanguage?: "en-IN" | "hi-IN";
  /** Distracting apps tracked by Unity Focus Shield */
  distractingApps: string[];
}

export interface RoutineBlock {
  id: BlockId;
  order: number;
  title: string;
  subtitle: string;
  category: BlockCategory;
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  durationMinutes: number;
  locked?: boolean;
  offToday?: boolean;
  isImportant?: boolean;
  note?: string;
  splitDetail?: {
    amStart: string;
    amEnd: string;
    amMinutes: number;
    pmStart: string;
    pmEnd: string;
    pmMinutes: number;
  };
}

export interface ScheduleSummary {
  date: string;
  dayMode: DayMode;
  isAutoSunday: boolean;
  blocks: RoutineBlock[];
  wakeTime: string;
  libraryWindowMinutes: number;
  libraryStart: string;
  libraryEnd: string;
  morningOverflowMinutes: number;
  eveningDeficitMinutes: number;
  meditationPmMinutes: number;
  totalStudyMinutes: number;
  totalBookMinutes: number;
}

export interface SyllabusTopic {
  id: string;
  title: string;
  completed: boolean;
  completedAt?: string;
  queued?: boolean;
}

export interface SyllabusSubject {
  id: string;
  trackId: TrackId;
  name: string;
  code?: string;
  accentNote?: string;
  topics: SyllabusTopic[];
}

export interface PlannedTask {
  id: string;
  title: string;
  track: TrackId | "reading" | "review" | "buffer";
  durationMinutes: number;
  slotLabel?: string; // e.g. "18:25–19:05"
  reason?: string;
  topicId?: string;
  subjectName?: string;
  completed?: boolean;
  isImportant?: boolean;
}

export interface AIPlanResult {
  generatedAt: string;
  targetDate: string;
  targetDayMode: DayMode;
  source: "gemini" | "rule-based";
  modelUsed?: string;
  coachNote: string;
  tomorrowPlan: PlannedTask[];
  sundayQueue: PlannedTask[];
  adjustments: string[];
  sleepLockedConfirmed: true;
  suggestedMeditation?: {
    minutes?: number;
    mode?: MeditationMode;
    reason: string;
  };
}

export interface BookReadingLog {
  title: string;
  pagesRead: number;
}

export type UpcomingEventType = "exam" | "outing" | "appointment" | "custom";

export interface UpcomingEvent {
  id: string;
  date: string; // YYYY-MM-DD
  title: string;
  time?: string; // e.g. "16:00" or "all-day"
  durationMinutes?: number;
  type: UpcomingEventType;
  isImportant?: boolean;
  createdAt: string;
}

export interface DailyHistorySnapshot {
  date: string; // YYYY-MM-DD
  dayMode: DayMode;
  completedTasks: string[];
  skippedOrShiftedTasks: string[];
  remainingTimeActivities: string[];
  collegeOff?: boolean;
  noStudy?: boolean;
  sleepHoursLocked: number; // always 8
  note?: string;
  updatedAt: string;
}

export interface DailyLog {
  date: string; // YYYY-MM-DD
  dayMode: DayMode;
  completedBlocks: Partial<Record<BlockId, boolean>>;
  energy: EnergyLevel;
  note: string;
  carryoverTasks: string[];
  completedTopicIds: string[];
  bookReading: BookReadingLog;
  sleepHoursLocked: number; // always >= 8 for planning
  meditationMinutesPlanned: number;
  meditationModePlanned: MeditationMode;
  checkedInAt?: string;
  checkInCompleted: boolean;
}

export interface StillnessState {
  version: 1;
  settings: UserSettings;
  subjects: SyllabusSubject[];
  logs: DailyLog[]; // Rolling history (kept up to 30 days; last 7–14 sent to AI)
  latestPlan: AIPlanResult | null;
  dailyHistory?: Record<string, DailyHistorySnapshot>; // Compact 2-year (730-day) memory keyed by YYYY-MM-DD
  upcomingEvents?: UpcomingEvent[]; // Future exams, outings, appointments & custom plans
  lastUpdatedAt: string;
}

export interface AIPlanRequestPayload {
  targetDate: string;
  targetDayMode: DayMode;
  libraryWindowMinutes: number;
  libraryStart: string;
  libraryEnd: string;
  settings: UserSettings;
  recentLogs: DailyLog[];
  subjects: SyllabusSubject[];
  queuedTopics: Array<{
    id: string;
    title: string;
    trackId: TrackId;
    subjectName: string;
  }>;
  carryoverText: string;
  todayEnergy?: EnergyLevel;
  todayNote?: string;
  todayBookPages?: number;
  todayBookTitle?: string;
}
