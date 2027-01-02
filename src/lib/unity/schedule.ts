import type {
  BlockId,
  DayMode,
  RoutineBlock,
  ScheduleSummary,
  UserSettings,
} from "@/types/unity";
import { formatLocalDateKey } from "@/lib/unity/defaults";

export const STRICT_SLEEP_MINUTES = 480; // 8 hours — non-negotiable lock

export function parseTimeToMinutes(timeStr: string): number {
  const match = /^(\d{1,2}):(\d{2})$/.exec(timeStr.trim());
  if (!match) return 0;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return (((h % 24) + 24) % 24) * 60 + Math.max(0, Math.min(59, m));
}

export function formatMinutesToTime(totalMinutes: number): string {
  const wrapped = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const h = Math.floor(wrapped / 60);
  const m = wrapped % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function formatDuration(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

export function detectDayModeForDate(dateKey: string): DayMode {
  const [y, m, d] = dateKey.split("-").map(Number);
  const date = new Date(y, (m ?? 1) - 1, d ?? 1);
  return date.getDay() === 0 ? "sunday" : "college";
}

export function getActiveDayMode(
  settings: UserSettings,
  dateKey: string = formatLocalDateKey()
): { dayMode: DayMode; isAutoSunday: boolean; isManualOverride: boolean } {
  const autoMode = detectDayModeForDate(dateKey);
  if (settings.manualDayModeOverride && settings.manualDayModeDate === dateKey) {
    return {
      dayMode: settings.manualDayModeOverride,
      isAutoSunday: autoMode === "sunday",
      isManualOverride: true,
    };
  }
  return {
    dayMode: autoMode,
    isAutoSunday: autoMode === "sunday",
    isManualOverride: false,
  };
}

export function getDateKeyOffset(baseDateKey: string, offsetDays: number): string {
  const [y, m, d] = baseDateKey.split("-").map(Number);
  const date = new Date(y, (m ?? 1) - 1, d ?? 1);
  date.setDate(date.getDate() + offsetDays);
  return formatLocalDateKey(date);
}

export function formatFriendlyDate(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const date = new Date(y, (m ?? 1) - 1, d ?? 1);
  return date.toLocaleDateString("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export const BLOCK_ORDER: BlockId[] = [
  "sleep",
  "bath-1",
  "exercise",
  "meditation",
  "meal-1",
  "college",
  "bath-2",
  "commute-library",
  "library",
  "commute-home",
  "meal-2",
  "night-checkin",
];

/**
 * Generates the exact 12-block non-negotiable daily routine.
 * Sleep is ALWAYS strictly 480 minutes (8h). Nothing can lower it.
 */
export function buildDailySchedule(
  settings: UserSettings,
  dayMode: DayMode,
  dateKey: string = formatLocalDateKey()
): ScheduleSummary {
  const sleepMinutes = STRICT_SLEEP_MINUTES; // hard invariant
  const bedtimeMin = parseTimeToMinutes(settings.bedtime);
  const wakeMin = bedtimeMin + sleepMinutes; // wraps cleanly past midnight
  const wakeMod = wakeMin % 1440;

  const bath1 = Math.max(5, Math.min(45, settings.bath1Minutes || 15));
  const exercise = Math.max(10, Math.min(30, settings.exerciseMinutes || 15));
  const meditationTotal = Math.max(120, Math.min(180, settings.meditationMinutes || 120));
  const meal1 = Math.max(25, Math.min(30, settings.meal1Minutes || 25));
  const bath2 = Math.max(5, Math.min(45, settings.bath2Minutes || 15));
  const commuteToLib = Math.max(5, Math.min(60, settings.commuteToLibraryMinutes || 10));
  const commuteHome = Math.max(5, Math.min(60, settings.commuteHomeMinutes || 10));
  const meal2 = Math.max(15, Math.min(60, settings.meal2Minutes || 30));
  const checkIn = Math.max(5, Math.min(15, settings.nightCheckInMinutes || 5));

  const collegeStartMin = parseTimeToMinutes(settings.collegeStart || "08:00");
  const collegeEndMin = parseTimeToMinutes(settings.collegeEnd || "18:00");
  const collegeDuration = Math.max(0, collegeEndMin - collegeStartMin);

  // Split meditation calculation
  const isSplit = settings.meditationMode === "split";
  const maxMorningBeforeCollege = Math.max(30, collegeStartMin - wakeMod - bath1 - exercise - meal1);
  const amMedMinutes =
    dayMode === "sunday"
      ? isSplit
        ? Math.min(meditationTotal - 30, Math.max(60, settings.meditationAmSplitMinutes || 90))
        : meditationTotal
      : isSplit
        ? Math.min(
            meditationTotal - 30,
            Math.max(45, Math.min(settings.meditationAmSplitMinutes || 90, maxMorningBeforeCollege > 45 ? maxMorningBeforeCollege : 90))
          )
        : meditationTotal;
  const pmMedMinutes = isSplit ? Math.max(0, meditationTotal - amMedMinutes) : 0;

  // Morning sequential cursors
  let cursor = wakeMod;
  const bath1Start = cursor;
  cursor += bath1;
  const bath1End = cursor;

  const exStart = cursor;
  cursor += exercise;
  const exEnd = cursor;

  const medAmStart = cursor;
  cursor += amMedMinutes;
  const medAmEnd = cursor;

  const meal1Start = cursor;
  cursor += meal1;
  const meal1End = cursor;

  const morningOverflowMinutes =
    dayMode === "college" ? Math.max(0, meal1End - collegeStartMin) : 0;

  // Evening backward anchor from bedtime (keeping 8h sleep untouched)
  const bedtimeAbs = bedtimeMin <= wakeMod ? bedtimeMin + 1440 : bedtimeMin;
  const checkInStart = bedtimeAbs - checkIn;
  const meal2Start = checkInStart - meal2;
  const commuteHomeStart = meal2Start - commuteHome;

  // Evening forward cursor after College (or midday Open Day start on Sunday)
  let eveningStartCursor: number;
  if (dayMode === "college") {
    eveningStartCursor = collegeEndMin;
  } else {
    // On Sunday, after Meal 1 we leave calm breathing space / open transition before the main deep-work Library block
    eveningStartCursor = Math.max(meal1End + 15, parseTimeToMinutes("09:30"));
  }

  const bath2Start = eveningStartCursor;
  const bath2End = bath2Start + bath2;

  const commLibStart = bath2End;
  const commLibEnd = commLibStart + commuteToLib;

  // If PM meditation is split, slot it gently at the end of the day's open window before commute home (or reserve inside the open stretch)
  const pmMedEnd = commuteHomeStart;
  const pmMedStart = pmMedEnd - pmMedMinutes;

  const libStart = commLibEnd;
  const libEnd = isSplit && pmMedMinutes > 0 ? pmMedStart : commuteHomeStart;
  const rawLibraryWindow = libEnd - libStart;
  const libraryWindowMinutes = Math.max(0, rawLibraryWindow);
  const eveningDeficitMinutes = Math.max(0, -rawLibraryWindow);

  const bookMinutes = Math.min(
    Math.max(10, settings.dailyBookMinutes || 20),
    Math.max(0, Math.floor(libraryWindowMinutes * 0.35))
  );
  const totalStudyMinutes = Math.max(0, libraryWindowMinutes - bookMinutes);

  const blocks: RoutineBlock[] = [
    {
      id: "sleep",
      order: 1,
      title: "Sleep",
      subtitle: "Strict 8h stillness lock · AI can never reduce below 8h",
      category: "sleep",
      startTime: formatMinutesToTime(bedtimeMin),
      endTime: formatMinutesToTime(wakeMod),
      durationMinutes: STRICT_SLEEP_MINUTES,
      locked: true,
    },
    {
      id: "bath-1",
      order: 2,
      title: "Bath 1",
      subtitle: "Calm morning wash & nervous-system wake-up",
      category: "routine",
      startTime: formatMinutesToTime(bath1Start),
      endTime: formatMinutesToTime(bath1End),
      durationMinutes: bath1,
    },
    {
      id: "exercise",
      order: 3,
      title: "Exercise / Yoga",
      subtitle: "Gentle mobility, breathwork & grounded energy",
      category: "routine",
      startTime: formatMinutesToTime(exStart),
      endTime: formatMinutesToTime(exEnd),
      durationMinutes: exercise,
    },
    {
      id: "meditation",
      order: 4,
      title: "Meditation",
      subtitle:
        isSplit && pmMedMinutes > 0
          ? `Split AM (${formatDuration(amMedMinutes)}) + PM (${formatDuration(pmMedMinutes)})`
          : `Single morning stillness (${formatDuration(meditationTotal)})`,
      category: "meditation",
      startTime: formatMinutesToTime(medAmStart),
      endTime: formatMinutesToTime(medAmEnd),
      durationMinutes: meditationTotal,
      splitDetail:
        isSplit && pmMedMinutes > 0
          ? {
              amStart: formatMinutesToTime(medAmStart),
              amEnd: formatMinutesToTime(medAmEnd),
              amMinutes: amMedMinutes,
              pmStart: formatMinutesToTime(pmMedStart),
              pmEnd: formatMinutesToTime(pmMedEnd),
              pmMinutes: pmMedMinutes,
            }
          : undefined,
      note:
        morningOverflowMinutes > 0
          ? `Extends ${formatDuration(morningOverflowMinutes)} past ${settings.collegeStart} College anchor — consider Split AM/PM or an earlier bedtime.`
          : undefined,
    },
    {
      id: "meal-1",
      order: 5,
      title: "Meal 1 — Pre-College",
      subtitle:
        dayMode === "sunday"
          ? "Unhurried nourishing morning meal (Open Day)"
          : "Steady, light nourishment before classes",
      category: "routine",
      startTime: formatMinutesToTime(meal1Start),
      endTime: formatMinutesToTime(meal1End),
      durationMinutes: meal1,
    },
    {
      id: "college",
      order: 6,
      title: "College",
      subtitle:
        dayMode === "sunday"
          ? "OFF today — open day (8h sleep lock stays protected)"
          : "Mon–Sat college block (flexible — skip or reschedule by voice)",
      category: "routine",
      startTime: settings.collegeStart,
      endTime: settings.collegeEnd,
      durationMinutes: dayMode === "sunday" ? 0 : collegeDuration,
      offToday: dayMode === "sunday",
      locked: false,
      isImportant: dayMode === "college",
    },
    {
      id: "bath-2",
      order: 7,
      title: "Bath 2",
      subtitle:
        dayMode === "sunday"
          ? "Mid-day reset before entering deep study"
          : "Evening transition reset — wash off college fatigue",
      category: "routine",
      startTime: formatMinutesToTime(bath2Start),
      endTime: formatMinutesToTime(bath2End),
      durationMinutes: bath2,
    },
    {
      id: "commute-library",
      order: 8,
      title: "Commute to Library",
      subtitle: "Phone-free walk / ride into deep focus",
      category: "routine",
      startTime: formatMinutesToTime(commLibStart),
      endTime: formatMinutesToTime(commLibEnd),
      durationMinutes: commuteToLib,
    },
    {
      id: "library",
      order: 9,
      title: "Library Session",
      subtitle:
        dayMode === "sunday"
          ? "Open Day deep-work window + overflow queue + book reading"
          : `Focused study (${formatDuration(totalStudyMinutes)}) + book reading (${formatDuration(bookMinutes)})`,
      category: "syllabus",
      startTime: formatMinutesToTime(libStart),
      endTime: formatMinutesToTime(libEnd),
      durationMinutes: libraryWindowMinutes,
      note:
        eveningDeficitMinutes > 0
          ? `Evening window is tight by ${formatDuration(eveningDeficitMinutes)}. Try lowering split PM meditation or shifting bedtime later.`
          : undefined,
    },
    {
      id: "commute-home",
      order: 10,
      title: "Commute Home",
      subtitle: "Quiet decompression on the way back",
      category: "routine",
      startTime: formatMinutesToTime(commuteHomeStart),
      endTime: formatMinutesToTime(commuteHomeStart + commuteHome),
      durationMinutes: commuteHome,
    },
    {
      id: "meal-2",
      order: 11,
      title: "Meal 2 — Pre-Sleep",
      subtitle: "Calm, screen-free evening meal",
      category: "routine",
      startTime: formatMinutesToTime(meal2Start),
      endTime: formatMinutesToTime(meal2Start + meal2),
      durationMinutes: meal2,
    },
    {
      id: "night-checkin",
      order: 12,
      title: "Night Check-In & Sleep Lock",
      subtitle: `5m AI reflection → ${formatMinutesToTime(bedtimeMin)} 8h sleep lock`,
      category: "checkin",
      startTime: formatMinutesToTime(checkInStart),
      endTime: formatMinutesToTime(bedtimeAbs),
      durationMinutes: checkIn,
    },
  ];

  return {
    date: dateKey,
    dayMode,
    isAutoSunday: detectDayModeForDate(dateKey) === "sunday",
    blocks,
    wakeTime: formatMinutesToTime(wakeMod),
    libraryWindowMinutes,
    libraryStart: formatMinutesToTime(libStart),
    libraryEnd: formatMinutesToTime(libEnd),
    morningOverflowMinutes,
    eveningDeficitMinutes,
    meditationPmMinutes: pmMedMinutes,
    totalStudyMinutes,
    totalBookMinutes: bookMinutes,
  };
}
