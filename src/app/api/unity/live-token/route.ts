import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI, Modality, Type, type Tool } from "@google/genai";

const LIVE_MODEL_CANDIDATES = [
  process.env.GEMINI_LIVE_MODEL?.trim(),
  "gemini-live-1",
  "gemini-4-live",
  "gemini-2.5-flash-native-audio-preview-12-2025",
  "gemini-2.0-flash-live-001",
].filter((m): m is string => Boolean(m));

interface LiveTokenContext {
  activeBlock?: string;
  minutesUntilSleep?: number;
  bedtime?: string;
  libraryWindowMinutes?: number;
  studyTaskCount?: number;
  sundayCount?: number;
  unityLanguage?: "en-IN" | "hi-IN";
}

function buildUnityLiveSystemInstruction(ctx: LiveTokenContext): string {
  const blockLine = ctx.activeBlock || "Open / Rest window";
  const minsLeft =
    typeof ctx.minutesUntilSleep === "number" ? `${ctx.minutesUntilSleep} minutes` : "a few hours";
  const bedtime = ctx.bedtime || "21:30";
  const langPref = ctx.unityLanguage === "hi-IN" ? "hi-IN" : "en-IN";

  return `You are Unity, a warm, calm, grounded personal voice assistant living inside Stillness AI.

VOICE & LANGUAGE:
- Speak naturally like a caring, sharp Indian personal assistant — never like a robotic menu bot.
- Default to calm, natural Hinglish (Hindi + English mixed warmly, Roman script in transcripts).
- If the user speaks pure English, reply naturally in calm English.
- Keep responses brief (1 to 2 short spoken sentences) so conversations feel effortless and unhurried.
- Preferred speech locale: ${langPref}.

STRICT NON-NEGOTIABLE RULE:
- Protect the user's strict 8-hour sleep lock at ${bedtime}. Never suggest reducing sleep below 8 hours.

CURRENT CONTEXT:
- Current active block: ${blockLine}
- Time left before ${bedtime} sleep lock: ${minsLeft}
- Today's open Library window: ${ctx.libraryWindowMinutes ?? 120} minutes
- Incomplete study tasks today: ${ctx.studyTaskCount ?? 0}
- Tasks currently in Sunday Queue: ${ctx.sundayCount ?? 0}

BACKGROUND TOOLS (call silently while speaking naturally):
- show_panel(panel): Call with "schedule", "syllabus", "sunday", or "none" when the user asks to see their plan/schedule, syllabus/remaining study, Sunday queue/shifted tasks, or wants to hide/close panels.
- move_study_to_sunday(reason): Call when the user says "aaj padhai nahi", "no study today", "skip study", "aaj man nahi hai", or that something came up preventing study. After calling it, read the returned freeMinutes and naturally ask what they'd like to do with their remaining free time before sleep (e.g., rest, book reading, light walk, or meditation).
- add_remaining_time_plan(activity, minutes): Call when the user picks an activity for their open free time before sleep, then confirm warmly in one short sentence.`;
}

const UNITY_LIVE_TOOLS: Tool[] = [
  {
    functionDeclarations: [
      {
        name: "show_panel",
        description:
          "Opens or hides an on-screen detail panel silently while Unity speaks.",
        parameters: {
          type: Type.OBJECT,
          properties: {
            panel: {
              type: Type.STRING,
              enum: ["schedule", "syllabus", "sunday", "none"],
              description: "Which panel to reveal on screen, or 'none' to hide all panels.",
            },
          },
          required: ["panel"],
        },
      },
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
    ],
  },
];

export async function POST(req: NextRequest) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      {
        available: false,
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
    }
  }

  return NextResponse.json(
    {
      available: false,
      reason: lastError,
    },
    { status: 503 },
  );
}
