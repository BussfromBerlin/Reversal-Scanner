import { NextResponse } from "next/server";
import { manualRefresh } from "@/lib/service";
import { rejectCrossSite, serverError } from "@/lib/http";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request) {
  const bad = rejectCrossSite(req);
  if (bad) return bad;
  try {
    const r = await manualRefresh();
    if (!r.ran) {
      return NextResponse.json({ error: `Data was just refreshed. Try again in ${r.retryInSec}s.` }, { status: 429 });
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    return serverError(e);
  }
}
