import { NextResponse } from "next/server";

export async function POST() {
  return NextResponse.json(
    { status: "stub", message: "AI endpoint not implemented yet." },
    { status: 501 },
  );
}
