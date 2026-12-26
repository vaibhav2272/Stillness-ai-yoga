import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json(
    { status: "stub", message: "Feature flags API route not implemented yet." },
    { status: 501 },
  );
}
