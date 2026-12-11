import { NextResponse } from "next/server";
import { getState, refreshIfDue } from "@/lib/service";
import { serverError } from "@/lib/http";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET() {
  try {
    await refreshIfDue();
    return NextResponse.json(await getState(), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return serverError(e);
  }
}
