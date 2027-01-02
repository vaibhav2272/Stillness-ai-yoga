import type {
  AIPlanResult,
  DailyHistorySnapshot,
  DayMode,
  PlannedTask,
  RoutineBlock,
  TrackId,
  UpcomingEvent,
  UpcomingEventType,
} from "@/types/unity";
import {
  formatDuration,
  formatMinutesToTime,
  parseTimeToMinutes,
} from "@/lib/unity/schedule";

export const UNITY_NAME = "Unity";

/** Minimal safe browser SpeechRecognition types (avoids DOM lib conflicts) */
export interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

export interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

export interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

export interface SpeechRecognitionInstanceLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

export type SpeechRecognitionConstructor = new () => SpeechRecognitionInstanceLike;

export function getSpeechRecognitionCtor(): SpeechRecognitionConstructor | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export function isSpeechRecognitionSupported(): boolean {
  return Boolean(getSpeechRecognitionCtor());
}

export function isMorningNow(): boolean {
  if (typeof window === "undefined") return true;
  const hour = new Date().getHours();
  return hour >= 4 && hour < 12;
}

/**
 * Detects whether a phrase contains Hinglish (Roman Hindi words) or Devanagari script.
 */
export function isHinglishText(text: string): boolean {
  const clean = text.trim();
  if (!clean) return false;
  if (/[\u0900-\u097F]/.test(clean)) return true;
  return /\b(aaj|kya|hai|hain|nahi|nhi|dikhao|dikha|band|chhupa|chupa|padhai|padhna|bachi|bacha|man|mann|karo|karna|kuch|haan|han|batao|mera|meri|mere|kal|sone|pehle|aap|aapke|chahiye|shuru|thak|gaya|gayi|neend|aaram|kitab|ghumna|tehelna|dhyan|boliye|hua|hui|theek|thik|pakka|dobara|bhi|abhi|samay|kaam)\b/i.test(
    clean,
  );
}

export function getUnityGreeting(
  context?: "morning" | "later",
  hinglish = true,
): string {
  const isMorning = context ? context === "morning" : isMorningNow();
  if (hinglish) {
    if (isMorning) {
      return "Good morning sir, aaj ka plan kya hai?";
    }
    return "Haan sir, boliye—kuch change karna hai?";
  }
  if (isMorning) {
    return "Good morning sir, what's your plan for the new day?";
  }
  return "Yes sir, I'm here. What came up?";
}

export function stopUnitySpeech(): void {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Ignore synth cancel errors
  }
}

export function speakUnity(
  text: string,
  muted: boolean,
  onStart?: () => void,
  onEnd?: () => void,
  preferredLang: "en-IN" | "hi-IN" = "en-IN",
): void {
  if (muted || typeof window === "undefined" || !("speechSynthesis" in window)) {
    onEnd?.();
    return;
  }
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 0.94;
    utterance.pitch = 1.0;
    utterance.volume = 0.95;
    utterance.lang = preferredLang;

    const voices = window.speechSynthesis.getVoices();
    const preferred =
      voices.find(
        (v) =>
          v.lang.toLowerCase() === preferredLang.toLowerCase() &&
          /neerja|heera|lekha|riya|kavya|aditi|google|female/i.test(v.name),
      ) ??
      voices.find((v) => v.lang.toLowerCase() === preferredLang.toLowerCase()) ??
      voices.find((v) => /^(en|hi)[-_]in/i.test(v.lang)) ??
      voices.find(
        (v) =>
          /en(-|_)(GB|US)/i.test(v.lang) &&
          /samantha|serena|aria|zira|google uk english female|female/i.test(v.name),
      ) ??
      voices.find((v) => /^(en|hi)/i.test(v.lang));
    if (preferred) {
      utterance.voice = preferred;
      utterance.lang = preferred.lang;
    }

    utterance.onstart = () => onStart?.();
    utterance.onend = () => onEnd?.();
    utterance.onerror = () => onEnd?.();
    window.speechSynthesis.speak(utterance);
  } catch {
    onEnd?.();
  }
}

export interface DisruptionRescheduleResult {
  updatedPlan: AIPlanResult;
  keptTasks: PlannedTask[];
  movedToSunday: PlannedTask[];
  minutesTrimmed: number;
  summary: string;
}

/**
 * Deterministic auto-rescheduler for "Something Came Up" disruptions.
 * ALWAYS protects: strict 8h sleep lock, baths, meals, and 10m library commutes.
 * Only trims/shifts Library weekday tasks into the Sunday queue.
 */
export function applyDisruptionReschedule(
  currentPlan: AIPlanResult,
  disruptionText: string,
  libraryStart: string,
  libraryWindowMinutes: number
): DisruptionRescheduleResult {
  const text = disruptionText.toLowerCase();
  const isTired = /tired|exhaust|fatigue|headache|drain|sleepy|sick|unwell|burnout|low energy/.test(
    text
  );
  const isLate = /late|delay|extended|overrun|traffic|stuck|errand|meeting|lab|emergency/.test(
    text
  );
  const isCancel = /skip|cancel|no library|can't go|cant go|won't make|home all/.test(
    text
  );

  // Extract explicit minutes if user mentioned e.g. "45 min" or "1 hour"
  let explicitTrimMinutes = 0;
  const hrMatch = /(\d+(?:\.\d+)?)\s*(h|hr|hrs|hour|hours)\b/.exec(text);
  const minMatch = /(\d+)\s*(m|min|mins|minute|minutes)\b/.exec(text);
  if (hrMatch) explicitTrimMinutes += Math.round(Number(hrMatch[1]) * 60);
  if (minMatch) explicitTrimMinutes += Number(minMatch[1]);

  const totalCurrent = currentPlan.tomorrowPlan.reduce(
    (sum, t) => sum + t.durationMinutes,
    0
  );
  const baseBudget = Math.max(0, Math.min(libraryWindowMinutes, totalCurrent || libraryWindowMinutes));

  let newBudget: number;
  let minutesTrimmed: number;

  if (isCancel) {
    newBudget = 0;
    minutesTrimmed = totalCurrent;
  } else if (explicitTrimMinutes > 0) {
    minutesTrimmed = Math.min(baseBudget, explicitTrimMinutes);
    newBudget = Math.max(20, baseBudget - minutesTrimmed);
  } else if (isLate && isTired) {
    minutesTrimmed = Math.max(45, Math.round(baseBudget * 0.55));
    newBudget = Math.max(20, baseBudget - minutesTrimmed);
  } else if (isLate) {
    minutesTrimmed = Math.max(30, Math.round(baseBudget * 0.4));
    newBudget = Math.max(25, baseBudget - minutesTrimmed);
  } else if (isTired) {
    minutesTrimmed = Math.max(30, Math.round(baseBudget * 0.45));
    newBudget = Math.max(25, baseBudget - minutesTrimmed);
  } else {
    minutesTrimmed = Math.max(25, Math.round(baseBudget * 0.3));
    newBudget = Math.max(25, baseBudget - minutesTrimmed);
  }

  // Keep already-completed tasks out of reshuffle; preserve gentle book reading if budget >= 20m
  const completedTasks = currentPlan.tomorrowPlan.filter((t) => t.completed);
  const incompleteTasks = currentPlan.tomorrowPlan.filter((t) => !t.completed);

  const keptIncomplete: PlannedTask[] = [];
  const movedToSunday: PlannedTask[] = [];

  const readingTask = incompleteTasks.find((t) => t.track === "reading");
  const studyTasks = incompleteTasks.filter((t) => t.track !== "reading");

  let remainingBudget = newBudget;
  const startMin = parseTimeToMinutes(libraryStart);
  let cursor = startMin;

  if (isCancel) {
    for (const task of incompleteTasks) {
      movedToSunday.push({
        ...task,
        slotLabel: "Sunday Queue",
        reason: `Shifted by Unity — ${disruptionText.trim() || "something came up"}`,
      });
    }
  } else {
    // Prioritize fitting a trimmed gentle reading anchor only after at least 1 core task, or solo if very short
    const readingReserve =
      readingTask && remainingBudget >= 35
        ? Math.min(readingTask.durationMinutes, isTired ? 20 : 20)
        : 0;
    const studyBudget = Math.max(0, remainingBudget - readingReserve);
    let studyUsed = 0;

    for (const raw of studyTasks) {
      const targetDur = isTired
        ? Math.max(20, Math.round(raw.durationMinutes * 0.75))
        : raw.durationMinutes;

      if (keptIncomplete.length === 0 && studyBudget >= 20) {
        const dur = Math.min(targetDur, studyBudget);
        keptIncomplete.push({
          ...raw,
          durationMinutes: dur,
          slotLabel: `${formatMinutesToTime(cursor)}–${formatMinutesToTime(cursor + dur)}`,
          reason:
            dur < raw.durationMinutes
              ? `Trimmed gently by Unity (${dur}m of ${raw.durationMinutes}m)`
              : raw.reason,
        });
        cursor += dur;
        studyUsed += dur;
      } else if (studyUsed + targetDur <= studyBudget) {
        keptIncomplete.push({
          ...raw,
          durationMinutes: targetDur,
          slotLabel: `${formatMinutesToTime(cursor)}–${formatMinutesToTime(cursor + targetDur)}`,
        });
        cursor += targetDur;
        studyUsed += targetDur;
      } else {
        movedToSunday.push({
          ...raw,
          slotLabel: "Sunday Queue",
          reason: `Shifted by Unity — ${disruptionText.trim() || "protecting 8h sleep"}`,
        });
      }
    }

    if (readingTask) {
      const leftAfterStudy = newBudget - studyUsed;
      if (leftAfterStudy >= 15) {
        const dur = Math.min(readingTask.durationMinutes, leftAfterStudy);
        keptIncomplete.push({
          ...readingTask,
          durationMinutes: dur,
          slotLabel: `${formatMinutesToTime(cursor)}–${formatMinutesToTime(cursor + dur)}`,
        });
      } else {
        movedToSunday.push({
          ...readingTask,
          slotLabel: "Sunday Queue",
          reason: "Book reading saved gently for Sunday.",
        });
      }
    }
    remainingBudget = Math.max(0, newBudget - (cursor - startMin));
  }

  const keptTasks = [...completedTasks, ...keptIncomplete];
  const existingSundayIds = new Set(currentPlan.sundayQueue.map((t) => t.id));
  const mergedSunday = [
    ...movedToSunday.filter((t) => !existingSundayIds.has(t.id)),
    ...currentPlan.sundayQueue,
  ].slice(0, 12);

  const summary = isCancel
    ? `Understood, sir. I moved ${movedToSunday.length} remaining task${movedToSunday.length === 1 ? "" : "s"} to Sunday. Your 8-hour sleep lock, baths, meals, and 10m walk rhythm stay fully protected.`
    : movedToSunday.length > 0
      ? `Adjusted calmly for "${disruptionText.trim()}". Kept ${keptIncomplete.length} lighter task${keptIncomplete.length === 1 ? "" : "s"} (${formatDuration(newBudget)}) and shifted ${movedToSunday.length} task${movedToSunday.length === 1 ? "" : "s"} to Sunday. 8h sleep, baths, meals & 10m commutes remain untouched.`
      : `Trimmed your Library session gently to ${formatDuration(newBudget)} while keeping your 8h sleep lock, baths, meals, and 10m commutes untouched.`;

  const updatedPlan: AIPlanResult = {
    ...currentPlan,
    generatedAt: new Date().toISOString(),
    coachNote: summary,
    tomorrowPlan: keptTasks,
    sundayQueue: mergedSunday,
    adjustments: [
      `Unity auto-rescheduled for: "${disruptionText.trim() || "disruption"}"`,
      movedToSunday.length > 0
        ? `Shifted ${movedToSunday.length} task${movedToSunday.length === 1 ? "" : "s"} to Sunday Queue.`
        : `Trimmed total Library load by ~${formatDuration(minutesTrimmed)}.`,
      "Protected: 8h sleep lock, baths, meals & 10m library walk.",
    ],
    sleepLockedConfirmed: true,
  };

  // Avoid unused var warning
  void remainingBudget;

  return {
    updatedPlan,
    keptTasks: keptIncomplete,
    movedToSunday,
    minutesTrimmed,
    summary,
  };
}

/**
 * Estimates remaining open minutes inside today's Library window.
 * If called before the Library window or on a flexible moment, returns the window total.
 */
export function getRemainingLibraryMinutes(
  libraryStart: string,
  libraryEnd: string,
  libraryWindowMinutes: number
): { minutesLeft: number; inLibraryWindow: boolean } {
  if (typeof window === "undefined") {
    return { minutesLeft: libraryWindowMinutes, inLibraryWindow: false };
  }
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const startMin = parseTimeToMinutes(libraryStart);
  const endMin = parseTimeToMinutes(libraryEnd);

  if (endMin > startMin && nowMin >= startMin && nowMin < endMin) {
    return { minutesLeft: endMin - nowMin, inLibraryWindow: true };
  }
  // Outside active window: show total planned open Library minutes (or a calm 25m micro-session if 0)
  return {
    minutesLeft: Math.max(25, libraryWindowMinutes || 25),
    inLibraryWindow: false,
  };
}

/**
 * Picks 1–2 calm tasks that fit inside the user's remaining open minutes
 * for the Focus Shield overlay.
 */
export function pickFocusShieldTasks(
  plannedTasks: PlannedTask[],
  queuedTopics: Array<{ id: string; title: string; trackId: TrackId; subjectName: string }>,
  remainingMinutes: number,
  currentBookTitle: string
): PlannedTask[] {
  const safeMinutes = Math.max(15, remainingMinutes);
  const pending = plannedTasks.filter((t) => !t.completed);

  // Prefer tasks that fit directly inside remaining open minutes
  const fitting = pending.filter((t) => t.durationMinutes <= safeMinutes);
  if (fitting.length >= 2) {
    // Try to pick 2 whose combined time fits, or shortest 2
    const first = fitting[0];
    const second =
      fitting.slice(1).find((t) => first.durationMinutes + t.durationMinutes <= safeMinutes) ??
      fitting[1];
    return [first, second];
  }

  if (fitting.length === 1) {
    const picks = [fitting[0]];
    const remaining = safeMinutes - fitting[0].durationMinutes;
    if (remaining >= 10 && queuedTopics.length > 0) {
      const q = queuedTopics[0];
      picks.push({
        id: `shield-q-${q.id}`,
        title: `${q.subjectName}: ${q.title}`,
        track: q.trackId,
        durationMinutes: Math.min(25, remaining),
        reason: "Quick queued topic that fits your open minutes.",
      });
    }
    return picks;
  }

  // If existing tasks are longer than remaining minutes, gently scale the first pending task down
  if (pending.length > 0) {
    const first = pending[0];
    return [
      {
        ...first,
        durationMinutes: Math.min(first.durationMinutes, safeMinutes),
        reason: `Trimmed to ${Math.min(first.durationMinutes, safeMinutes)}m so you can return cleanly right now.`,
      },
    ];
  }

  // Fallback to queued syllabus topics or calm book reading
  const fallback: PlannedTask[] = [];
  if (queuedTopics.length > 0) {
    const q = queuedTopics[0];
    fallback.push({
      id: `shield-q-${q.id}`,
      title: `${q.subjectName}: ${q.title}`,
      track: q.trackId,
      durationMinutes: Math.min(30, safeMinutes),
      reason: "Queued in your Syllabus tracker.",
    });
  }
  fallback.push({
    id: "shield-read",
    title: `Calm reading: ${currentBookTitle || "Your current book"}`,
    track: "reading",
    durationMinutes: Math.min(15, safeMinutes),
    reason: "A quiet 15m reset beats endless scrolling.",
  });

  return fallback.slice(0, 2);
}

export const FREE_TIME_SUGGESTIONS = [
  "Rest & relax",
  "Book reading",
  "Light walk",
  "Meditation",
] as const;

/**
 * Detects English & Hinglish requests to skip, cancel, or delete today's College block.
 */
export function isSkipCollegeIntent(text: string): boolean {
  const clean = text.toLowerCase().trim();
  if (!clean) return false;
  return /\b(no\s+college|skip\s+college|delete\s+college|remove\s+college|cancel\s+college|college\s+off|college\s+nahi|college\s+nahi\s+hai|aaj\s+college\s+nahi|college\s+chhutti|college\s+chutti|college\s+band|college\s+hata|college\s+delete|college\s+skip)\b|कॉलेज\s*नहीं/.test(
    clean,
  );
}

/**
 * Detects spoken or typed "no study today" intent phrases (English + Hinglish).
 */
export function isNoStudyIntent(text: string): boolean {
  const clean = text.toLowerCase().trim();
  if (!clean) return false;
  return /\b(no\s+study|no\s+studying|skip\s+study|skip\s+studying|study\s+skip|don'?t\s+want\s+to\s+study|dont\s+want\s+to\s+study|not\s+studying|not\s+going\s+to\s+study|can'?t\s+study|cant\s+study|no\s+library|skip\s+library|cancel\s+study|take\s+a\s+break\s+from\s+studying|rest\s+day|aaj\s+padhai\s+nahi|padhai\s+nahi|aaj\s+nahi\s+padhna|nahi\s+padhna|aaj\s+man\s+nahi|aaj\s+mann\s+nahi|man\s+nahi\s+hai|mann\s+nahi\s+hai)\b|आज\s*पढ़ाई\s*नहीं|मन\s*नहीं\s*है/.test(
    clean,
  );
}

export function isDisruptionIntent(text: string): boolean {
  const clean = text.toLowerCase().trim();
  return /\b(late|delay|delayed|overrun|traffic|stuck|errand|meeting|tired|exhausted|headache|sick|unwell|busy|came\s+up|skip|cancel|can'?t\s+make|thak\s+gaya|thak\s+gayi|late\s+ho\s+gaya|neend\s+aa\s+rahi|sir\s+dard|tabiyat|kaam\s+aa\s+gaya)\b/.test(
    clean,
  );
}

export function isConfirmIntent(text: string): boolean {
  const clean = text.toLowerCase().trim();
  return /\b(confirm|looks\s+good|sounds\s+good|all\s+set|that'?s\s+good|done|perfect|save\s+plan|theek\s+hai|thik\s+hai|pakka|sahi\s+hai|ho\s+gaya)\b/.test(
    clean,
  );
}

export function isReplanIntent(text: string): boolean {
  const clean = text.toLowerCase().trim();
  return /\b(replan|re-plan|refresh\s+plan|rebuild\s+plan|plan\s+my\s+day|auto\s+plan|dobara\s+plan|naya\s+plan)\b/.test(
    clean,
  );
}

/**
 * Extracts an optional explicit duration from a spoken task (e.g., "45 minutes" or "1 hour").
 */
export function extractDurationFromSpeech(text: string, defaultMinutes = 30): number {
  const lower = text.toLowerCase();
  const hrMatch = /(\d+(?:\.\d+)?)\s*(h|hr|hrs|hour|hours)\b/.exec(lower);
  const minMatch = /(\d+)\s*(m|min|mins|minute|minutes)\b/.exec(lower);
  let total = 0;
  if (hrMatch) total += Math.round(Number(hrMatch[1]) * 60);
  if (minMatch) total += Number(minMatch[1]);
  if (total <= 0) return defaultMinutes;
  return Math.max(10, Math.min(180, total));
}

export interface FreeTimeChoice {
  title: string;
  track: "reading" | "buffer";
  reason: string;
}

export function parseFreeTimeActivity(text: string): FreeTimeChoice {
  const clean = text.trim();
  const lower = clean.toLowerCase();

  if (/\b(rest|nap|relax|unwind|chill|sleep|lie down|nothing|aaram|so\s+jaunga|so\s+jaungi|so\s+jana)\b/.test(lower)) {
    return {
      title: "Calm Rest & Unwind",
      track: "buffer",
      reason: "Chosen by voice to protect your energy before sleep.",
    };
  }
  if (/\b(book|read|reading|novel|chapter|pages|kitab|kitaab)\b/.test(lower)) {
    return {
      title: "Unhurried Book Reading",
      track: "reading",
      reason: "Quiet reading time replacing today's study block.",
    };
  }
  if (/\b(walk|stroll|outside|fresh air|park|jog|ghumna|tehelna|walk\s+par)\b/.test(lower)) {
    return {
      title: "Light Walk & Fresh Air",
      track: "buffer",
      reason: "Gentle movement before returning for your evening routine.",
    };
  }
  if (/\b(meditat|breath|pranayama|yoga|stretch|silence|stillness|dhyan)\b/.test(lower)) {
    return {
      title: "Extra Meditation & Breathwork",
      track: "buffer",
      reason: "Deepened stillness inside your open evening window.",
    };
  }

  const label = clean.charAt(0).toUpperCase() + clean.slice(1);
  return {
    title: label,
    track: "buffer",
    reason: "Chosen by voice for your open time before sleep.",
  };
}

export interface NoStudyRescheduleResult {
  updatedPlan: AIPlanResult;
  movedToSunday: PlannedTask[];
  freeMinutes: number;
  question: string;
  summary: string;
}

/**
 * Moves ALL remaining incomplete study/library tasks to Sunday Queue while
 * keeping strict 8h sleep lock, baths, meals, and non-study routines untouched.
 */
export function applyNoStudyReschedule(
  currentPlan: AIPlanResult,
  libraryStart: string,
  libraryEnd: string,
  libraryWindowMinutes: number,
  bedtime: string,
  useHinglish = false,
): NoStudyRescheduleResult {
  const completedTasks = currentPlan.tomorrowPlan.filter((t) => t.completed);
  const incompleteTasks = currentPlan.tomorrowPlan.filter(
    (t) => !t.completed && !t.id.startsWith("free-time-"),
  );

  const movedToSunday: PlannedTask[] = incompleteTasks.map((task) => ({
    ...task,
    slotLabel: "Sunday Queue",
    reason: "Moved by Unity — no study day",
  }));

  const existingSundayIds = new Set(currentPlan.sundayQueue.map((t) => t.id));
  const mergedSunday = [
    ...movedToSunday.filter((t) => !existingSundayIds.has(t.id)),
    ...currentPlan.sundayQueue,
  ].slice(0, 15);

  const { minutesLeft } = getRemainingLibraryMinutes(
    libraryStart,
    libraryEnd,
    libraryWindowMinutes,
  );
  const freeMinutes = Math.max(20, minutesLeft);

  const question = useHinglish
    ? `Maine aaj ki padhai Sunday par shift kar di hai. Sone se pehle aapke paas ${freeMinutes} minutes free hain—is time mein kya karna chahenge?`
    : `I've moved your study tasks to Sunday. You have ${freeMinutes} minutes free before sleep — what would you like to do with your remaining time?`;
  const summary = useHinglish
    ? `${movedToSunday.length} study task${movedToSunday.length === 1 ? "" : "s"} Sunday par shift kar diye hain. ${bedtime} sleep lock se pehle ~${formatDuration(freeMinutes)} (${freeMinutes} minutes) free hain.`
    : `Moved ${movedToSunday.length} study task${movedToSunday.length === 1 ? "" : "s"} to Sunday. About ${formatDuration(freeMinutes)} (${freeMinutes} minutes) is now open before your ${bedtime} sleep lock.`;

  const updatedPlan: AIPlanResult = {
    ...currentPlan,
    generatedAt: new Date().toISOString(),
    coachNote: summary,
    tomorrowPlan: completedTasks,
    sundayQueue: mergedSunday,
    adjustments: [
      `No study today: moved ${movedToSunday.length} task${movedToSunday.length === 1 ? "" : "s"} to Sunday Queue.`,
      `${formatDuration(freeMinutes)} open before ${bedtime} sleep lock.`,
      "Protected: 8h sleep lock, baths, meals & non-study routines.",
    ],
    sleepLockedConfirmed: true,
  };

  return {
    updatedPlan,
    movedToSunday,
    freeMinutes,
    question,
    summary,
  };
}

export type UnityRevealPanel = "none" | "schedule" | "syllabus" | "sunday" | "all";

/**
 * Detects natural voice/text requests to reveal or hide details on Unity's minimal home screen.
 */
export function detectRevealPanel(text: string): UnityRevealPanel | "hide" | null {
  const clean = text.toLowerCase().trim();
  if (!clean) return null;

  if (/\b(hide|close|clear|minimal|quiet\s+screen|go\s+back|collapse|band\s+karo|chhupa\s+do|chupa\s+do|hata\s+do)\b/.test(clean)) {
    return "hide";
  }
  if (/\b(show\s+all|all\s+details|everything|full\s+dashboard|sab\s+dikhao|pura\s+plan)\b/.test(clean)) {
    return "all";
  }
  if (
    /\b(sunday|overflow|what\s+got\s+moved|moved\s+tasks|rescheduled\s+tasks|skipped\s+tasks|kya\s+shift\s+hua|shift\s+hua|kya\s+pending\s+hai|pending\s+kya\s+hai)\b/.test(
      clean,
    )
  ) {
    return "sunday";
  }
  if (
    /\b(syllabus|what'?s\s+left\s+to\s+study|left\s+to\s+study|topics|subjects|track\s+progress|syllabus\s+dikhao|padhai\s+kya\s+bachi|kya\s+bachi\s+hai|kya\s+bacha\s+hai)\b/.test(
      clean,
    )
  ) {
    return "syllabus";
  }
  if (
    /\b(schedule|plan\s+today|my\s+plan|timeline|routine|today'?s\s+plan|what\s+is\s+next|what'?s\s+next|aaj\s+ka\s+plan|schedule\s+dikhao|plan\s+dikhao|aaj\s+kya\s+hai)\b/.test(
      clean,
    )
  ) {
    return "schedule";
  }
  return null;
}

/**
 * Finds the currently active routine block and minutes remaining before the strict 8h sleep lock.
 */
export function getActiveBlockAndSleepCountdown(
  blocks: RoutineBlock[],
  bedtime: string,
): { activeBlock: RoutineBlock | null; minutesUntilSleep: number } {
  if (typeof window === "undefined") {
    return { activeBlock: null, minutesUntilSleep: 0 };
  }

  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const bedMin = parseTimeToMinutes(bedtime);

  // Minutes until bedtime (wraps cleanly across midnight)
  const minutesUntilSleep =
    bedMin >= nowMin ? bedMin - nowMin : 1440 - nowMin + bedMin;

  let activeBlock: RoutineBlock | null = null;
  for (const block of blocks) {
    if (block.offToday) continue;
    const start = parseTimeToMinutes(block.startTime);
    const end = parseTimeToMinutes(block.endTime);

    const isSpanningMidnight = end < start;
    const matches = isSpanningMidnight
      ? nowMin >= start || nowMin < end
      : nowMin >= start && nowMin < end;

    if (matches) {
      activeBlock = block;
      break;
    }
  }

  return { activeBlock, minutesUntilSleep };
}

/**
 * Loosely matches a task by name using case-insensitive exact, substring,
 * or token-overlap scoring so voice/Hinglish requests reliably find tasks.
 */
export function matchTaskByName(
  tasks: PlannedTask[],
  query: string,
): PlannedTask | null {
  const needle = query.toLowerCase().trim();
  if (!needle || tasks.length === 0) return null;

  const exact = tasks.find((t) => t.title.toLowerCase().trim() === needle);
  if (exact) return exact;

  const substring = tasks.find(
    (t) =>
      t.title.toLowerCase().includes(needle) ||
      needle.includes(t.title.toLowerCase()),
  );
  if (substring) return substring;

  const stopWords = new Set(["the", "a", "an", "my", "to", "for", "ka", "ki", "ke", "task", "from", "se", "ko", "today", "aaj"]);
  const tokens = needle
    .split(/[\s,.:;!?/\\-]+/)
    .filter((w) => w.length >= 2 && !stopWords.has(w));
  if (tokens.length === 0) return null;

  let best: PlannedTask | null = null;
  let bestScore = 0;

  for (const task of tasks) {
    const titleLower = task.title.toLowerCase();
    let score = 0;
    for (const token of tokens) {
      if (titleLower.includes(token)) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      best = task;
    }
  }

  return bestScore > 0 ? best : null;
}

/**
 * Normalizes a free-form category string from English/Hinglish voice tools
 * into a valid PlannedTask track.
 */
export function normalizeTaskCategory(category?: string): PlannedTask["track"] {
  const clean = (category ?? "").toLowerCase().trim();
  if (/phil|logic|vedanta|ethics|nyaya|kant|indian/.test(clean)) return "philosophy";
  if (/gov|ssc|rrb|gk|polity|quant|reason|exam/.test(clean)) return "gov";
  if (/read|book|novel|kitab|kitaab/.test(clean)) return "reading";
  if (/review|revise|revision/.test(clean)) return "review";
  if (/free|rest|relax|walk|meditat|yoga|break|buffer|aaram|dhyan|ghumna/.test(clean)) return "buffer";
  return "cse";
}

/**
 * Detects English/Hinglish requests to delete a single named task (not full no-study).
 */
export function isTaskDeleteIntent(text: string): string | null {
  const clean = text.trim();
  if (!clean) return null;

  const englishMatch = /^(?:delete|remove|drop|erase)\s+(?:the\s+)?(?:task\s+)?["']?(.+?)["']?$/i.exec(clean);
  if (englishMatch?.[1]) return englishMatch[1].trim();

  const hinglishMatch = /^(?:["']?(.+?)["']?)\s+(?:ko\s+)?(?:delete|remove|hata|hatao|nikal)\s*(?:kar\s*do|karo|do|de)?$/i.exec(clean);
  if (hinglishMatch?.[1]) return hinglishMatch[1].trim();

  return null;
}

/**
 * Detects English/Hinglish requests to update a task's duration or time slot.
 */
export function isTaskUpdateIntent(
  text: string,
): { target: string; newMinutes?: number; newTime?: string } | null {
  const clean = text.trim();
  if (!clean) return null;

  const lower = clean.toLowerCase();
  if (!/\b(update|change|edit|rename|move|shift|badal|badlo|set)\b/.test(lower)) {
    return null;
  }

  const timeMatch = /\b(?:to|at|par)\s+(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)\b/i.exec(clean);
  const minsMatch = /(\d+)\s*(?:m|min|mins|minute|minutes)\b/i.exec(clean);
  const hrMatch = /(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hour|hours)\b/i.exec(clean);

  let newMinutes: number | undefined;
  if (minsMatch || hrMatch) {
    const total =
      (hrMatch ? Math.round(Number(hrMatch[1]) * 60) : 0) +
      (minsMatch ? Number(minsMatch[1]) : 0);
    if (total >= 5) newMinutes = Math.min(240, total);
  }

  const newTime =
    timeMatch && !/min|hr|hour/i.test(timeMatch[1]) ? timeMatch[1].trim() : undefined;

  if (!newMinutes && !newTime) return null;

  const targetRaw = clean
    .replace(/^(?:update|change|edit|move|shift|set)\s+(?:the\s+)?(?:task\s+)?/i, "")
    .replace(/\s+(?:to|at|for|ko|par)\s+.*$/i, "")
    .replace(/\s+(?:badal|badlo|kar\s*do).*$/i, "")
    .trim();

  if (!targetRaw || targetRaw.length < 2) return null;
  return { target: targetRaw, newMinutes, newTime };
}

/**
 * Filters a task list keeping only tasks whose title, category/track,
 * subjectName, or slot matches any keyword in keepKeywords (case-insensitive).
 * If keepKeywords is empty, all tasks are placed in deleted.
 */
export function filterTasksKeepingKeywords(
  tasks: PlannedTask[],
  keepKeywords: string[],
): { kept: PlannedTask[]; deleted: PlannedTask[] } {
  const cleaned = keepKeywords
    .map((k) => k.toLowerCase().trim())
    .filter((k) => k.length > 0);

  if (cleaned.length === 0) {
    return { kept: [], deleted: [...tasks] };
  }

  const kept: PlannedTask[] = [];
  const deleted: PlannedTask[] = [];

  for (const task of tasks) {
    const haystack = [
      task.title,
      task.track,
      task.subjectName ?? "",
      task.slotLabel ?? "",
      task.reason ?? "",
    ]
      .join(" ")
      .toLowerCase();

    const shouldKeep = cleaned.some((kw) => haystack.includes(kw));
    if (shouldKeep) {
      kept.push(task);
    } else {
      deleted.push(task);
    }
  }

  return { kept, deleted };
}

export const MAX_DAILY_HISTORY_DAYS = 730; // 2 full years

/**
 * Keeps up to `maxDays` (730 days / 2 full years) of YYYY-MM-DD snapshots,
 * pruning only entries older than `maxDays` so storage stays compact.
 */
export function pruneDailyHistory(
  history: Record<string, DailyHistorySnapshot> | undefined,
  maxDays = MAX_DAILY_HISTORY_DAYS,
): Record<string, DailyHistorySnapshot> {
  if (!history) return {};
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - maxDays);
  const cutoffKey = `${cutoff.getFullYear()}-${String(cutoff.getMonth() + 1).padStart(2, "0")}-${String(cutoff.getDate()).padStart(2, "0")}`;

  const keys = Object.keys(history)
    .filter((k) => /^\d{4}-\d{2}-\d{2}$/.test(k) && k >= cutoffKey && history[k])
    .sort()
    .slice(-maxDays);
  const pruned: Record<string, DailyHistorySnapshot> = {};
  for (const key of keys) {
    pruned[key] = history[key];
  }
  return pruned;
}

/**
 * Merges a compact daily memory snapshot for `dateKey` without losing earlier
 * skipped/shifted/remaining-time notes recorded during the same day.
 */
export function buildDailyHistorySnapshot(input: {
  dateKey: string;
  dayMode: DayMode;
  completedBlockIds?: string[];
  plannedTasks?: PlannedTask[];
  sundayQueue?: PlannedTask[];
  existing?: DailyHistorySnapshot;
  skippedToAdd?: string[];
  remainingToAdd?: string[];
  collegeOff?: boolean;
  noStudy?: boolean;
  note?: string;
}): DailyHistorySnapshot {
  const dedupe = (items: string[], max: number) =>
    Array.from(new Set(items.map((s) => s.trim()).filter(Boolean))).slice(0, max);

  const completedFromPlan = (input.plannedTasks ?? [])
    .filter((t) => t.completed)
    .map((t) => `${t.title} (${t.durationMinutes}m)`);

  const completedFromBlocks = (input.completedBlockIds ?? []).map((id) => {
    switch (id) {
      case "meditation":
        return "Meditation";
      case "exercise":
        return "Exercise / Yoga";
      case "college":
        return "College";
      case "library":
        return "Library Session";
      case "sleep":
        return "8h Sleep Lock";
      default:
        return id;
    }
  });

  const remainingFromPlan = (input.plannedTasks ?? [])
    .filter(
      (t) =>
        t.id.startsWith("free-time-") ||
        t.track === "buffer" ||
        t.track === "reading",
    )
    .map((t) => `${t.title} (${t.durationMinutes}m)`);

  const shiftedFromSunday = (input.sundayQueue ?? [])
    .filter((t) => /unity|no study|disruption|shifted/i.test(t.reason ?? ""))
    .map((t) => `${t.title} → Sunday`);

  const existing = input.existing;
  const collegeOff = Boolean(input.collegeOff ?? existing?.collegeOff);
  const noStudy = Boolean(input.noStudy ?? existing?.noStudy);

  const completedTasks = dedupe(
    [
      ...(existing?.completedTasks ?? []),
      ...completedFromBlocks,
      ...completedFromPlan,
    ],
    30,
  );

  const skippedOrShiftedTasks = dedupe(
    [
      ...(existing?.skippedOrShiftedTasks ?? []),
      ...shiftedFromSunday,
      ...(input.skippedToAdd ?? []),
      ...(collegeOff ? ["College OFF"] : []),
      ...(noStudy ? ["No study today"] : []),
    ],
    30,
  );

  const remainingTimeActivities = dedupe(
    [
      ...(existing?.remainingTimeActivities ?? []),
      ...remainingFromPlan,
      ...(input.remainingToAdd ?? []),
    ],
    15,
  );

  return {
    date: input.dateKey,
    dayMode: input.dayMode,
    completedTasks,
    skippedOrShiftedTasks,
    remainingTimeActivities,
    collegeOff,
    noStudy,
    sleepHoursLocked: 8,
    note: input.note?.trim() || existing?.note,
    updatedAt: new Date().toISOString(),
  };
}

const MONTH_MAP: Record<string, number> = {
  jan: 0,
  january: 0,
  feb: 1,
  february: 1,
  mar: 2,
  march: 2,
  apr: 3,
  april: 3,
  may: 4,
  jun: 5,
  june: 5,
  jul: 6,
  july: 6,
  aug: 7,
  august: 7,
  sep: 8,
  sept: 8,
  september: 8,
  oct: 9,
  october: 9,
  nov: 10,
  november: 10,
  dec: 11,
  december: 11,
};

const WEEKDAY_MAP: Record<string, number> = {
  sunday: 0,
  monday: 1,
  tuesday: 2,
  wednesday: 3,
  thursday: 4,
  friday: 5,
  saturday: 6,
  ravivar: 0,
  somvar: 1,
  mangalvar: 2,
  budhvar: 3,
  guruvar: 4,
  shukravar: 5,
  shanivar: 6,
};

function formatYmd(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/**
 * Resolves a YYYY-MM-DD date or natural English/Hinglish word ("today"/"aaj",
 * "yesterday"/"kal", "parso", "last Monday", "December 30") into YYYY-MM-DD.
 */
export function resolveHistoryDateQuery(rawDate: string, todayKey: string): string {
  const clean = rawDate.toLowerCase().trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) return clean;

  const [ty, tm, td] = todayKey.split("-").map(Number);
  const base = new Date(ty, (tm ?? 1) - 1, td ?? 1);

  if (!clean || /\b(today|aaj)\b/.test(clean)) {
    return todayKey;
  }
  if (/\b(yesterday|kal)\b|कल/.test(clean)) {
    base.setDate(base.getDate() - 1);
    return formatYmd(base);
  }
  if (/\b(day\s+before\s+yesterday|parso|parson)\b/.test(clean)) {
    base.setDate(base.getDate() - 2);
    return formatYmd(base);
  }

  for (const [name, targetDay] of Object.entries(WEEKDAY_MAP)) {
    if (clean.includes(name)) {
      const diff = (base.getDay() - targetDay + 7) % 7 || 7;
      base.setDate(base.getDate() - diff);
      return formatYmd(base);
    }
  }

  // Match "December 30" or "30 December" / "30 dec"
  const monthFirst = /\b([a-z]+)\s+(\d{1,2})(?:,?\s*(\d{4}))?\b/.exec(clean);
  if (monthFirst && monthFirst[1] in MONTH_MAP) {
    const month = MONTH_MAP[monthFirst[1]];
    const day = Number(monthFirst[2]);
    let year = monthFirst[3] ? Number(monthFirst[3]) : base.getFullYear();
    const candidate = new Date(year, month, day);
    if (!monthFirst[3] && candidate > base) {
      year -= 1;
    }
    return formatYmd(new Date(year, month, day));
  }

  const dayFirst = /\b(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]+)(?:,?\s*(\d{4}))?\b/.exec(clean);
  if (dayFirst && dayFirst[2] in MONTH_MAP) {
    const day = Number(dayFirst[1]);
    const month = MONTH_MAP[dayFirst[2]];
    let year = dayFirst[3] ? Number(dayFirst[3]) : base.getFullYear();
    const candidate = new Date(year, month, day);
    if (!dayFirst[3] && candidate > base) {
      year -= 1;
    }
    return formatYmd(new Date(year, month, day));
  }

  return todayKey;
}

/**
 * Detects English & Hinglish questions asking about a past day's history.
 */
export function isHistoryQueryIntent(text: string): string | null {
  const clean = text.toLowerCase().trim();
  if (!clean) return null;
  const isAsking =
    /\b(kal\s+maine|kal\s+kya|what\s+did\s+i\s+do|history|recap|summary\s+of|last\s+(monday|tuesday|wednesday|thursday|friday|saturday|sunday)|parso\s+kya|on\s+\w+\s+\d{1,2}|yesterday)\b|कल\s*(मैंने|क्या)/.test(
      clean,
    );
  if (!isAsking) return null;
  return clean;
}

/**
 * Resolves a YYYY-MM-DD date or future-oriented English/Hinglish phrase
 * ("today"/"aaj", "tomorrow"/"kal", "parso", "Monday", "3 January") into YYYY-MM-DD.
 */
export function resolveFutureDateQuery(rawDate: string, todayKey: string): string {
  const clean = rawDate.toLowerCase().trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) return clean;

  const [ty, tm, td] = todayKey.split("-").map(Number);
  const base = new Date(ty, (tm ?? 1) - 1, td ?? 1);

  if (!clean || /\b(today|aaj)\b/.test(clean)) {
    return todayKey;
  }
  if (/\b(tomorrow|kal)\b|कल/.test(clean)) {
    base.setDate(base.getDate() + 1);
    return formatYmd(base);
  }
  if (/\b(day\s+after\s+tomorrow|parso|parson)\b/.test(clean)) {
    base.setDate(base.getDate() + 2);
    return formatYmd(base);
  }

  for (const [name, targetDay] of Object.entries(WEEKDAY_MAP)) {
    if (clean.includes(name)) {
      const diff = (targetDay - base.getDay() + 7) % 7 || 7;
      base.setDate(base.getDate() + diff);
      return formatYmd(base);
    }
  }

  const monthFirst = /\b([a-z]+)\s+(\d{1,2})(?:,?\s*(\d{4}))?\b/.exec(clean);
  if (monthFirst && monthFirst[1] in MONTH_MAP) {
    const month = MONTH_MAP[monthFirst[1]];
    const day = Number(monthFirst[2]);
    let year = monthFirst[3] ? Number(monthFirst[3]) : base.getFullYear();
    const candidate = new Date(year, month, day);
    if (!monthFirst[3] && candidate < base) {
      year += 1;
    }
    return formatYmd(new Date(year, month, day));
  }

  const dayFirst = /\b(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]+)(?:,?\s*(\d{4}))?\b/.exec(clean);
  if (dayFirst && dayFirst[2] in MONTH_MAP) {
    const day = Number(dayFirst[1]);
    const month = MONTH_MAP[dayFirst[2]];
    let year = dayFirst[3] ? Number(dayFirst[3]) : base.getFullYear();
    const candidate = new Date(year, month, day);
    if (!dayFirst[3] && candidate < base) {
      year += 1;
    }
    return formatYmd(new Date(year, month, day));
  }

  return todayKey;
}

export function normalizeEventType(raw?: string): UpcomingEventType {
  const clean = (raw ?? "").toLowerCase().trim();
  if (/exam|test|quiz|viva|midterm|final|paper|pariksha/.test(clean)) return "exam";
  if (/out|trip|hangout|movie|party|bahar|ghumna|dinner|lunch|travel|visit/.test(clean)) return "outing";
  if (/appoint|doctor|dentist|meeting|interview|call|hospital|class|session/.test(clean)) return "appointment";
  return "custom";
}

export function pruneUpcomingEvents(
  events: UpcomingEvent[] | undefined,
  todayKey: string,
): UpcomingEvent[] {
  if (!Array.isArray(events) || events.length === 0) return [];
  const [ty, tm, td] = todayKey.split("-").map(Number);
  const cutoff = new Date(ty, (tm ?? 1) - 1, td ?? 1);
  cutoff.setDate(cutoff.getDate() - 30);
  const cutoffKey = formatYmd(cutoff);

  return [...events]
    .filter((ev) => ev && /^\d{4}-\d{2}-\d{2}$/.test(ev.date) && ev.date >= cutoffKey)
    .sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? "").localeCompare(b.time ?? ""))
    .slice(0, 200);
}

export function matchUpcomingEvent(
  events: UpcomingEvent[],
  titleQuery: string,
  dateFilter?: string,
): UpcomingEvent | null {
  const pool = dateFilter ? events.filter((ev) => ev.date === dateFilter) : events;
  if (pool.length === 0) return null;
  const needle = titleQuery.toLowerCase().trim();
  if (!needle) return null;

  const exact = pool.find((ev) => ev.title.toLowerCase().trim() === needle);
  if (exact) return exact;

  const sub = pool.find(
    (ev) =>
      ev.title.toLowerCase().includes(needle) ||
      needle.includes(ev.title.toLowerCase()),
  );
  if (sub) return sub;

  const tokens = needle.split(/[\s,.:;!?/\\-]+/).filter((w) => w.length >= 2);
  let best: UpcomingEvent | null = null;
  let bestScore = 0;
  for (const ev of pool) {
    const hay = `${ev.title} ${ev.type}`.toLowerCase();
    const score = tokens.filter((t) => hay.includes(t)).length;
    if (score > bestScore) {
      bestScore = score;
      best = ev;
    }
  }
  return bestScore > 0 ? best : null;
}

export function isFuturePlanQueryIntent(text: string): boolean {
  const clean = text.toLowerCase().trim();
  return /\b(kal\s+kya\s+plan|upcoming\s+exam|upcoming\s+event|upcoming\s+plan|future\s+plan|tomorrow'?s?\s+plan|what'?s\s+tomorrow|exams?\s+kab|parso\s+kya\s+plan|next\s+few\s+days)\b/.test(
    clean,
  );
}
