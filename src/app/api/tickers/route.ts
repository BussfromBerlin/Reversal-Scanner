import { NextResponse } from "next/server";
import { addTicker, removeTicker } from "@/lib/service";
import { normalizeSymbol } from "@/lib/yahoo";
import { readJson, rejectCrossSite, serverError } from "@/lib/http";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request) {
  const bad = rejectCrossSite(req);
  if (bad) return bad;
  try {
    const symbol = normalizeSymbol((await readJson(req)).symbol);
    if (!symbol) return NextResponse.json({ error: "Enter a valid ticker symbol." }, { status: 400 });
    const r = await addTicker(symbol);
    return NextResponse.json(r, { status: r.ok ? 200 : 400 });
  } catch (e) {
    return serverError(e);
  }
}

export async function DELETE(req: Request) {
  const bad = rejectCrossSite(req);
  if (bad) return bad;
  try {
    const symbol = normalizeSymbol((await readJson(req)).symbol);
    if (!symbol) return NextResponse.json({ error: "Enter a valid ticker symbol." }, { status: 400 });
    const r = await removeTicker(symbol);
    return NextResponse.json(r, { status: r.ok ? 200 : 400 });
  } catch (e) {
    return serverError(e);
  }
}
