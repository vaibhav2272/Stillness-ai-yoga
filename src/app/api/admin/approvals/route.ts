import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json(
    { status: "stub", message: "Admin approvals API route not implemented yet." },
    { status: 501 },
  );
}
