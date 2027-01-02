import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI, Type } from "@google/genai";
import type {
  AIPlanRequestPayload,
  AIPlanResult,
  MeditationMode,
  PlannedTask,
  TrackId,
} from "@/types/unity";
import {
  buildRuleBasedPlan,
  slotTasksIntoLibraryWindow,
} from "@/lib/unity/scheduler";
import { STRICT_SLEEP_MINUTES, formatDuration } from "@/lib/unity/schedule";

const VALID_TRACKS = new Set(["cse", "philosophy", "gov", "reading", "review", "buffer"]);

function normalizeTrack(value: unknown): PlannedTask["track"] {
  const str = String(value || "").toLowerCase().trim();
  if (VALID_TRACKS.has(str)) return str as PlannedTask["track"];
  if (str.includes("phil") || str.includes("logic")) return "philosophy";
  if (str.includes("gov") || str.includes("ssc") || str.includes("rrb") || str.includes("quant")) return "gov";
  if (str.includes("read") || str.includes("book")) return "reading";
  if (str.includes("buffer") || str.includes("rest") || str.includes("pause")) return "buffer";
  if (str.includes("review") || str.includes("rev")) return "review";
  return "cse";
}

function sanitizeTasks(raw: unknown, prefix: string): PlannedTask[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item, idx) => {
      if (!item || typeof item !== "object") return null;
      const obj = item as Record<string, unknown>;
      const title = typeof obj.title === "string" ? obj.title.trim() : "";
      if (!title) return null;
      const rawMins = Number(obj.durationMinutes);
      const durationMinutes = Number.isFinite(rawMins)
        ? Math.max(10, Math.min(180, Math.round(rawMins)))
        : 30;
      const result: PlannedTask = {
        id: `${prefix}-${idx + 1}`,
        title,
        track: normalizeTrack(obj.track),
        durationMinutes,
      };
      if (typeof obj.reason === "string" && obj.reason.trim()) {
        result.reason = obj.reason.trim();
      }
      if (typeof obj.subjectName === "string" && obj.subjectName.trim()) {
        result.subjectName = obj.subjectName.trim();
      }
      return result;
    })
    .filter((t): t is PlannedTask => t !== null);
}

function buildGeminiPrompt(payload: AIPlanRequestPayload): string {
  const last7 = [...payload.recentLogs]
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-7);

  const compactLogs = last7.map((l) => ({
    date: l.date,
    dayMode: l.dayMode,
    energy: l.energy,
    note: l.note,
    sleepDone: Boolean(l.completedBlocks.sleep),
    meditationDone: Boolean(l.completedBlocks.meditation),
    meditationMinutesPlanned: l.meditationMinutesPlanned,
    meditationModePlanned: l.meditationModePlanned,
    exerciseDone: Boolean(l.completedBlocks.exercise),
    libraryDone: Boolean(l.completedBlocks.library),
    carryoverTasks: l.carryoverTasks,
    completedTopicCount: l.completedTopicIds.length,
    bookPagesRead: l.bookReading?.pagesRead ?? 0,
  }));

  const trackOverview = (["cse", "philosophy", "gov"] as TrackId[]).map((trackId) => {
    const subjects = payload.subjects.filter((s) => s.trackId === trackId);
    const total = subjects.reduce((sum, s) => sum + s.topics.length, 0);
    const done = subjects.reduce(
      (sum, s) => sum + s.topics.filter((t) => t.completed).length,
      0
    );
    const nextUnfinished = subjects
      .flatMap((s) =>
        s.topics
          .filter((t) => !t.completed)
          .map((t) => `${s.name}: ${t.title}`)
      )
      .slice(0, 6);
    return {
      trackId,
      completed: done,
      total,
      percent: total > 0 ? Math.round((done / total) * 100) : 0,
      nextUnfinished,
    };
  });

  return `You are Unity, the calm, grounded personal AI assistant inside a "Stillness-First Personal OS".
Address the user respectfully when natural (calm, concise, warm, never hustle-culture or guilt-tripping).

LANGUAGE RULE (HINGLISH / ENGLISH):
- If the user's note/carryover uses Hinglish (Hindi + English mixed) OR language preference is "hi-IN", write coachNote and adjustments in short, calm, natural Hinglish using Roman script (easy to read on screen, e.g., "Good morning sir, aaj energy thodi low hai isliye maine light plan banaya hai." — no heavy Devanagari).
- If the user's note/carryover is in pure English (and preference is "en-IN"), reply in calm, concise English.
- User voice/language preference: ${payload.settings.unityLanguage ?? "en-IN"}.

ABSOLUTE NON-NEGOTIABLE RULES:
1. SLEEP IS STRICTLY LOCKED AT 8 HOURS (${STRICT_SLEEP_MINUTES} minutes, bedtime ${payload.settings.bedtime}). You are NEVER allowed to reduce sleep below 8h or suggest staying up later.
2. Protected fixed routine blocks: Bath 1 (${payload.settings.bath1Minutes}m), Exercise/Yoga (${payload.settings.exerciseMinutes}m), Meditation (${payload.settings.meditationMinutes}m, mode: ${payload.settings.meditationMode}), Meal 1 (${payload.settings.meal1Minutes}m), College (${payload.targetDayMode === "college" ? `${payload.settings.collegeStart}–${payload.settings.collegeEnd}` : "OFF — Sunday Open Day"}), Bath 2 (${payload.settings.bath2Minutes}m), Commute to Library (${payload.settings.commuteToLibraryMinutes}m), Commute Home (${payload.settings.commuteHomeMinutes}m), Meal 2 (${payload.settings.meal2Minutes}m), Night Check-In (${payload.settings.nightCheckInMinutes}m).
3. ALL tasks in tomorrowPlan MUST fit STRICTLY inside tomorrow's open Library Session (${payload.libraryStart}–${payload.libraryEnd}, total ${payload.libraryWindowMinutes} minutes = ${formatDuration(payload.libraryWindowMinutes)}). Reserve ~${payload.settings.dailyBookMinutes}m for book reading ("${payload.settings.currentBookTitle}").
4. Any excess or overflow tasks belong in sundayQueue so weekdays stay calm and spacious.
5. Learn from the last 7 days of logs! Notice patterns:
   - If 3h weekday meditation was missed repeatedly, candidly suggest splitting AM/PM or adjusting to 2h.
   - If energy is low or notes mention fatigue/college labs, reduce study intensity and add a brief calm buffer instead of sacrificing sleep.
   - If one track (e.g. CSE) is completing faster than another (e.g. Philosophy XH-C4), gently rebalance Library time.
   - Keep track values strictly to one of: "cse", "philosophy", "gov", "reading", "review", "buffer".

TARGET DAY:
- Date: ${payload.targetDate}
- Mode: ${payload.targetDayMode} (${payload.targetDayMode === "sunday" ? "Open Day — College OFF" : "College Day 08:00–18:00"})
- Open Library Window: ${payload.libraryStart}–${payload.libraryEnd} (${payload.libraryWindowMinutes} minutes)
- Balance focus setting: ${payload.settings.balanceFocus}

TODAY'S CHECK-IN CONTEXT:
- Energy: ${payload.todayEnergy ?? "not logged"}
- Note: ${payload.todayNote || "none"}
- Carryover / remaining work: ${payload.carryoverText || "none"}
- Book reading today: ${payload.todayBookTitle || payload.settings.currentBookTitle} (${payload.todayBookPages ?? 0} pages)

QUEUED TOPICS FROM SYLLABUS:
${JSON.stringify(payload.queuedTopics.slice(0, 10))}

LAST 7 DAYS BEHAVIOR LOGS:
${JSON.stringify(compactLogs)}

SYLLABUS TRACK PROGRESS:
${JSON.stringify(trackOverview)}

Return strictly valid JSON with:
- coachNote: 2–3 calm, candid sentences summarizing what you noticed about today/this week and why you adjusted tomorrow.
- tomorrowPlan: ordered array of tasks whose durationMinutes sum to <= ${payload.libraryWindowMinutes} minutes.
- sundayQueue: overflow tasks parked for Sunday.
- adjustments: 2–4 short plain-English bullets explaining concrete adaptations.
- suggestedMeditation (optional): only include if you noticed meditation friction (minutes: 120|150|180, mode: "single"|"split", reason: short string).`;
}

export async function POST(req: NextRequest) {
  let payload: AIPlanRequestPayload;
  try {
    payload = (await req.json()) as AIPlanRequestPayload;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  // Enforce hard 8h sleep lock regardless of incoming payload
  payload = {
    ...payload,
    settings: {
      ...payload.settings,
      sleepDurationMinutes: STRICT_SLEEP_MINUTES,
    },
    libraryWindowMinutes: Math.max(0, Math.min(720, Number(payload.libraryWindowMinutes) || 120)),
  };

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const modelName = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";

  if (!apiKey) {
    const fallback = buildRuleBasedPlan(payload);
    return NextResponse.json(fallback);
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const prompt = buildGeminiPrompt(payload);

    const response = await ai.models.generateContent({
      model: modelName,
      contents: prompt,
      config: {
        temperature: 0.5,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            coachNote: { type: Type.STRING },
            tomorrowPlan: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  track: { type: Type.STRING },
                  durationMinutes: { type: Type.NUMBER },
                  reason: { type: Type.STRING },
                  subjectName: { type: Type.STRING },
                },
                required: ["title", "track", "durationMinutes"],
              },
            },
            sundayQueue: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  track: { type: Type.STRING },
                  durationMinutes: { type: Type.NUMBER },
                  reason: { type: Type.STRING },
                  subjectName: { type: Type.STRING },
                },
                required: ["title", "track", "durationMinutes"],
              },
            },
            adjustments: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            suggestedMeditation: {
              type: Type.OBJECT,
              properties: {
                minutes: { type: Type.NUMBER },
                mode: { type: Type.STRING },
                reason: { type: Type.STRING },
              },
            },
          },
          required: ["coachNote", "tomorrowPlan", "sundayQueue", "adjustments"],
        },
      },
    });

    const text = response.text?.trim();
    if (!text) {
      throw new Error("Empty Gemini response");
    }

    const parsed = JSON.parse(text) as Record<string, unknown>;
    const rawTomorrow = sanitizeTasks(parsed.tomorrowPlan, "ai-t");
    const rawSunday = sanitizeTasks(parsed.sundayQueue, "ai-s");

    // Hard safety guard: strictly slot tasks into the open Library window; push overflow to Sunday!
    const { slotted, overflow } = slotTasksIntoLibraryWindow(
      rawTomorrow,
      payload.libraryStart,
      payload.libraryWindowMinutes
    );

    const rawMed = parsed.suggestedMeditation as Record<string, unknown> | undefined;
    let suggestedMeditation: AIPlanResult["suggestedMeditation"];
    if (rawMed && typeof rawMed.reason === "string" && rawMed.reason.trim()) {
      const m = Number(rawMed.minutes);
      const modeVal =
        rawMed.mode === "single" || rawMed.mode === "split"
          ? (rawMed.mode as MeditationMode)
          : undefined;
      suggestedMeditation = {
        minutes: [120, 150, 180].includes(m) ? m : undefined,
        mode: modeVal,
        reason: rawMed.reason.trim(),
      };
    }

    const adjustments = Array.isArray(parsed.adjustments)
      ? parsed.adjustments
          .filter((a): a is string => typeof a === "string" && a.trim().length > 0)
          .slice(0, 5)
      : [];

    if (!adjustments.some((a) => /sleep|8h/i.test(a))) {
      adjustments.push("Protected strict 8h sleep lock, meals, baths, college & 10m commutes.");
    }

    const result: AIPlanResult = {
      generatedAt: new Date().toISOString(),
      targetDate: payload.targetDate,
      targetDayMode: payload.targetDayMode,
      source: "gemini",
      modelUsed: modelName,
      coachNote:
        typeof parsed.coachNote === "string" && parsed.coachNote.trim()
          ? parsed.coachNote.trim()
          : "Your routine is anchored around 8h sleep and calm pacing inside the open Library window.",
      tomorrowPlan: slotted,
      sundayQueue: [...overflow, ...rawSunday].slice(0, 10),
      adjustments,
      sleepLockedConfirmed: true,
      suggestedMeditation,
    };

    return NextResponse.json(result);
  } catch (err) {
    console.warn("Gemini planning failed, using rule-based fallback:", err);
    const fallback = buildRuleBasedPlan(payload);
    fallback.adjustments.unshift(
      "Gemini API was unreachable or returned invalid output — used calm rule-based scheduler."
    );
    return NextResponse.json(fallback);
  }
}
