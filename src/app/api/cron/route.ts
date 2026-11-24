import { NextResponse } from "next/server";
import { refreshIfDue } from "@/lib/service";
import { serverError } from "@/lib/http";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Scheduler hook for the daily 16:15 ET scan. Idempotent: it only scans when
// the latest weekday 16:15 ET slot has no scan after it yet.
export async function GET() {
  try {
    const ran = await refreshIfDue();
    return NextResponse.json({ ran });
  } catch (e) {
    return serverError(e);
  }
}
