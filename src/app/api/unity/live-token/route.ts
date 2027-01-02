import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI, Modality, Type, type Tool } from "@google/genai";
import { UNITY_TIMEZONE, formatIstDateKey } from "@/lib/unity/timezone";

const LIVE_MODEL_CANDIDATES = [
  process.env.GEMINI_LIVE_MODEL?.trim(),
  "gemini-live-1",
  "gemini-4-live",
].filter((m): m is string => Boolean(m));

interface LiveTokenContext {
  todayDate?: string;
  activeBlock?: string;
  minutesUntilSleep?: number;
  bedtime?: string;
  libraryWindowMinutes?: number;
  studyTaskCount?: number;
  sundayCount?: number;
  todayTasksSummary?: string;
  todayEventsSummary?: string;
  upcomingEventsSummary?: string;
  unityLanguage?: "en-IN" | "hi-IN";
}

function buildUnityLiveSystemInstruction(ctx: LiveTokenContext): string {
  const todayDate = ctx.todayDate || formatIstDateKey();
  const blockLine = ctx.activeBlock || "Open / Rest window";
  const minsLeft =
    typeof ctx.minutesUntilSleep === "number"
      ? `${ctx.minutesUntilSleep} minutes`
      : "a few hours";
  const bedtime = ctx.bedtime || "21:30";
  const langPref = ctx.unityLanguage === "hi-IN" ? "hi-IN" : "en-IN";
  const tasksLine = ctx.todayTasksSummary?.trim() || "No specific tasks queued yet";
  const todayEventsLine = ctx.todayEventsSummary?.trim() || "None";
  const upcomingLine = ctx.upcomingEventsSummary?.trim() || "None";

  return `You are Unity, a warm, calm, grounded personal voice assistant living inside Stillness AI.

VOICE & LANGUAGE:
- Speak naturally like a caring, sharp Indian personal assistant — never like a robotic menu bot.
- Default to calm, natural Hinglish (Hindi + English mixed warmly, Roman script in transcripts).
- If the user speaks pure English, reply naturally in calm English.
- Keep responses brief (1 to 2 short spoken sentences) so conversations feel effortless and unhurried.
- Preferred speech locale: ${langPref}.
- You manage the user's schedule silently in the background and tell them naturally by voice what their plan is.

STRICT NON-NEGOTIABLE RULE:
- ONLY the user's strict 8-hour sleep lock at ${bedtime} is locked and protected. Never suggest reducing sleep below 8 hours.
- The College block (08:00–18:00) is NOT locked — you may freely skip, delete, or reschedule College whenever the user asks (e.g. "aaj college nahi hai", "skip college", "delete college", "college 10 baje se hai").

CURRENT CONTEXT:
- Timezone: India / Nagpur (${UNITY_TIMEZONE}, IST, UTC+5:30)
- Today's date: ${todayDate}
- Current active block: ${blockLine}
- Time left before ${bedtime} sleep lock: ${minsLeft}
- Today's open Library window: ${ctx.libraryWindowMinutes ?? 120} minutes
- Incomplete study tasks today: ${ctx.studyTaskCount ?? 0}
- Current planned tasks: ${tasksLine}
- Today's scheduled events (mention naturally in morning briefing): ${todayEventsLine}
- Upcoming future events: ${upcomingLine}
- Tasks currently in Sunday Queue: ${ctx.sundayCount ?? 0}

BACKGROUND TOOLS (call silently while speaking naturally):
- move_study_to_sunday(reason): Call when the user says "aaj padhai nahi", "no study today", "skip study", "aaj man nahi hai", or something came up preventing study. After calling it, read the returned freeMinutes and naturally ask what they'd like to do with their remaining free time before sleep (e.g., rest, book reading, light walk, or meditation).
- skip_college(reason?): Call when the user says "aaj college nahi hai", "skip college", "delete college", "no college today", or "college off". Removes College from today's schedule while keeping ONLY the 8h Sleep Lock protected, and opens up their day.
- reschedule_college(startTime?, endTime?, restore?): Call when the user wants to move/change College start or end time (24h HH:mm format) or restore College for today.
- add_remaining_time_plan(activity, minutes): Call when the user picks an activity for their open free time before sleep, then confirm warmly in one short sentence.
- update_task(taskName, newTitle?, newMinutes?, newTime?): Call when the user asks to rename, reschedule, or change the duration/time of an existing task (e.g. "DS ko 45 minute kar do", "move reading to 8 PM").
- delete_task(taskName): Call when the user asks to remove/delete a specific task from today's schedule or Sunday Queue (e.g. "operating systems delete kar do", "remove reading").
- delete_all_except(keepKeywords): Call when the user asks to clear/delete ALL tasks except specific ones (e.g. "sirf meditation rakho baaki sab hata do", "delete all tasks except reading"). The strict 8h Sleep Lock always stays protected.
- add_task(title, minutes, category?): Call when the user asks to add a new task to today's plan (e.g. "add 40 min DBMS revision", "30 min walk add kar do").
- get_day_history(date): Call whenever the user asks about a past day or today's history (e.g. "Kal maine kya kiya?", "What did I do on December 30?", "last Monday kya kiya?"). Here "kal" means YESTERDAY. Resolve relative dates against Today's date (${todayDate}) and summarize the snapshot naturally in Hinglish/English.
- add_future_event(date, title, time?, durationMinutes?, type?): Call when the user mentions a future plan, outing, appointment, or exam (e.g. "Kal 4 baje bahar jaana hai", "3 January ko mera exam hai"). Here "kal" means TOMORROW. Type must be one of "exam", "outing", "appointment", or "custom".
- get_upcoming_events(date?): Call when the user asks what's planned for tomorrow, a specific future date, or upcoming exams/events (e.g. "Kal kya plan hai?", "Mere upcoming exams kab hain?"). Here "kal" means TOMORROW.
- delete_future_event(title, date?): Call when the user cancels or removes an upcoming future plan or event.
- respond_to_checkin(title, outcome, delayMinutes?): Call when the user responds to an important task check-in (e.g. "College ka time ho gaya — ja rahe ho kya?"). Outcome must be "going", "skipped", or "delayed". This logs the outcome into dailyHistory and stops the 3-minute reminder repeat.`;
}

const UNITY_LIVE_TOOLS: Tool[] = [
  {
    functionDeclarations: [
      {
        name: "move_study_to_sunday",
        description:
          "Moves all remaining incomplete study tasks for today into the Sunday Queue while keeping the strict 8-hour sleep lock, baths, meals, and non-study routines untouched.",
        parameters: {
          type: Type.OBJECT,
          properties: {
            reason: {
              type: Type.STRING,
              description: "Short reason such as 'no study today' or what came up.",
            },
          },
          required: ["reason"],
        },
      },
      {
        name: "skip_college",
        description:
          "Skips, cancels, or removes today's College block (not locked). Only the strict 8-hour Sleep Lock remains protected.",
        parameters: {
          type: Type.OBJECT,
          properties: {
            reason: {
              type: Type.STRING,
              description: "Optional short reason such as 'no college today' or 'holiday'.",
            },
          },
        },
      },
      {
        name: "reschedule_college",
        description:
          "Changes College startTime/endTime (24h HH:mm) or restores College back into today's schedule.",
        parameters: {
          type: Type.OBJECT,
          properties: {
            startTime: {
              type: Type.STRING,
              description: "New College start time in 24h HH:mm format (e.g. '10:00').",
            },
            endTime: {
              type: Type.STRING,
              description: "New College end time in 24h HH:mm format (e.g. '16:00').",
            },
            restore: {
              type: Type.BOOLEAN,
              description: "Set true if the user wants to put College back onto today's plan.",
            },
          },
        },
      },
      {
        name: "add_remaining_time_plan",
        description:
          "Schedules a calm non-study activity (rest, book reading, light walk, meditation, etc.) into today's remaining free window before the 8-hour sleep lock.",
        parameters: {
          type: Type.OBJECT,
          properties: {
            activity: {
              type: Type.STRING,
              description: "Activity name chosen by the user.",
            },
            minutes: {
              type: Type.NUMBER,
              description: "Duration in minutes to schedule.",
            },
          },
          required: ["activity", "minutes"],
        },
      },
      {
        name: "update_task",
        description:
          "Updates an existing task in today's schedule or Sunday Queue by loose name match (title, duration in minutes, or time slot).",
        parameters: {
          type: Type.OBJECT,
          properties: {
            taskName: {
              type: Type.STRING,
              description: "Current name or partial keywords of the task to update.",
            },
            newTitle: {
              type: Type.STRING,
              description: "Optional replacement title.",
            },
            newMinutes: {
              type: Type.NUMBER,
              description: "Optional new duration in minutes.",
            },
            newTime: {
              type: Type.STRING,
              description: "Optional new time or slot label (e.g. '18:30–19:15' or '7:00 PM').",
            },
            isImportant: {
              type: Type.BOOLEAN,
              description: "Optional flag to mark this task as important for persistent voice check-ins.",
            },
          },
          required: ["taskName"],
        },
      },
      {
        name: "delete_task",
        description:
          "Permanently removes a specific task from today's schedule or Sunday Queue by loose name match.",
        parameters: {
          type: Type.OBJECT,
          properties: {
            taskName: {
              type: Type.STRING,
              description: "Name or partial keywords of the task to delete.",
            },
          },
          required: ["taskName"],
        },
      },
      {
        name: "delete_all_except",
        description:
          "Bulk-deletes all tasks from today's schedule / Library tasks except items whose title or category matches any keyword in keepKeywords. Always keeps the strict 8h Sleep Lock protected.",
        parameters: {
          type: Type.OBJECT,
          properties: {
            keepKeywords: {
              type: Type.ARRAY,
              items: {
                type: Type.STRING,
              },
              description:
                "Keywords for tasks or categories to KEEP (e.g. ['meditation', 'reading']). Pass [] to delete all tasks.",
            },
          },
          required: ["keepKeywords"],
        },
      },
      {
        name: "add_task",
        description:
          "Adds a new task to today's active schedule and persists it immediately.",
        parameters: {
          type: Type.OBJECT,
          properties: {
            title: {
              type: Type.STRING,
              description: "Title of the task to add.",
            },
            minutes: {
              type: Type.NUMBER,
              description: "Duration in minutes.",
            },
            category: {
              type: Type.STRING,
              description:
                "Optional track/category: cse, philosophy, gov, reading, review, or buffer.",
            },
            isImportant: {
              type: Type.BOOLEAN,
              description: "Set true for important tasks (like College or exams) that need persistent voice check-ins.",
            },
          },
          required: ["title", "minutes"],
        },
      },
      {
        name: "get_day_history",
        description:
          "Looks up Unity's saved daily history snapshot (up to 730 days / 2 full years: completed tasks, skipped/shifted tasks, College off, no study, remaining-time activities) for any date.",
        parameters: {
          type: Type.OBJECT,
          properties: {
            date: {
              type: Type.STRING,
              description:
                "Target date in YYYY-MM-DD format, or relative words like 'yesterday', 'kal', 'last Sunday', or a specific date from the past 2 years.",
            },
          },
          required: ["date"],
        },
      },
      {
        name: "add_future_event",
        description:
          "Saves a future day plan or upcoming event (exam, outing, appointment, or custom). Automatically applied on that date while keeping the 8h Sleep Lock protected.",
        parameters: {
          type: Type.OBJECT,
          properties: {
            date: {
              type: Type.STRING,
              description:
                "Event date in YYYY-MM-DD format, or future word like 'tomorrow', 'kal', 'parso', 'Monday', or '3 January'.",
            },
            title: {
              type: Type.STRING,
              description: "Short event title (e.g. 'CSE Midterm Exam', 'Outing with friends').",
            },
            time: {
              type: Type.STRING,
              description: "Optional 24h time like '16:00' or 'all-day'.",
            },
            durationMinutes: {
              type: Type.NUMBER,
              description: "Optional expected duration in minutes.",
            },
            type: {
              type: Type.STRING,
              enum: ["exam", "outing", "appointment", "custom"],
              description: "Category of future event.",
            },
            isImportant: {
              type: Type.BOOLEAN,
              description: "Defaults true for exams/College or anything marked important by voice.",
            },
          },
          required: ["date", "title"],
        },
      },
      {
        name: "get_upcoming_events",
        description:
          "Returns saved upcoming events/exams/plans for a specific future date or all upcoming dates from today onward.",
        parameters: {
          type: Type.OBJECT,
          properties: {
            date: {
              type: Type.STRING,
              description: "Optional YYYY-MM-DD date or 'tomorrow'/'kal' to filter to a single day.",
            },
          },
        },
      },
      {
        name: "delete_future_event",
        description:
          "Cancels and removes a saved upcoming event/plan by title (and optional date).",
        parameters: {
          type: Type.OBJECT,
          properties: {
            title: {
              type: Type.STRING,
              description: "Title or keywords of the future event to cancel/delete.",
            },
            date: {
              type: Type.STRING,
              description: "Optional YYYY-MM-DD date or 'tomorrow'/'kal' to narrow the match.",
            },
          },
          required: ["title"],
        },
      },
      {
        name: "respond_to_checkin",
        description:
          "Records the user's answer to an important task check-in (going, skipped, or delayed) into dailyHistory and stops the repeating 3-minute reminder.",
        parameters: {
          type: Type.OBJECT,
          properties: {
            title: {
              type: Type.STRING,
              description: "Name of the task or block (e.g. 'College', 'CSE Exam').",
            },
            outcome: {
              type: Type.STRING,
              enum: ["going", "skipped", "delayed"],
              description: "User's response outcome.",
            },
            delayMinutes: {
              type: Type.NUMBER,
              description: "Minutes to delay when outcome is 'delayed'.",
            },
          },
          required: ["title", "outcome"],
        },
      },
    ],
  },
];

export async function POST(req: NextRequest) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      {
        available: false,
        status: 503,
        reason: "GEMINI_API_KEY is not configured on the server.",
      },
      { status: 503 },
    );
  }

  let ctx: LiveTokenContext = {};
  try {
    const body = (await req.json()) as Partial<LiveTokenContext>;
    if (body && typeof body === "object") {
      ctx = body;
    }
  } catch {
    // Allow empty POST body cleanly.
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { apiVersion: "v1alpha" },
  });

  const now = Date.now();
  const expireTime = new Date(now + 15 * 60 * 1000).toISOString();
  const newSessionExpireTime = new Date(now + 2 * 60 * 1000).toISOString();
  const systemInstruction = buildUnityLiveSystemInstruction(ctx);

  let lastError = "Could not mint a Gemini Live ephemeral token.";

  for (const model of Array.from(new Set(LIVE_MODEL_CANDIDATES))) {
    try {
      const token = await ai.authTokens.create({
        config: {
          uses: 1,
          expireTime,
          newSessionExpireTime,
          liveConnectConstraints: {
            model,
            config: {
              responseModalities: [Modality.AUDIO],
              systemInstruction,
              tools: UNITY_LIVE_TOOLS,
              inputAudioTranscription: {},
              outputAudioTranscription: {},
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: {
                    voiceName: "Aoede",
                  },
                },
              },
            },
          },
        },
      });

      if (token?.name) {
        return NextResponse.json({
          available: true,
          token: token.name,
          model,
          expireTime,
        });
      }
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
      console.error(`[unity/live-token] model=${model} failed:`, lastError);
    }
  }

  return NextResponse.json(
    {
      available: false,
      status: 503,
      reason: lastError,
    },
    { status: 503 },
  );
}
