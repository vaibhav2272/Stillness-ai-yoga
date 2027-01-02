import { NextResponse } from "next/server";

export async function GET() {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  return NextResponse.json({
    geminiConfigured: Boolean(apiKey),
    model: process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash",
  });
}
