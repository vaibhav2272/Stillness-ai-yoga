import type { AIPlanResult, PlannedTask, TrackId } from "@/types/unity";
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

export function getUnityGreeting(context?: "morning" | "later"): string {
  const isMorning = context ? context === "morning" : isMorningNow();
  if (isMorning) {
    return "Yes sir, I'm here. What's your plan for the new day?";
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
  onEnd?: () => void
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

    const voices = window.speechSynthesis.getVoices();
    const preferred =
      voices.find(
        (v) =>
          /en(-|_)(IN|GB|US)/i.test(v.lang) &&
          /samantha|serena|aria|zira|google uk english female|female|neerja/i.test(
            v.name
          )
      ) ?? voices.find((v) => /^en/i.test(v.lang));
    if (preferred) utterance.voice = preferred;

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
