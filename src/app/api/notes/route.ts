import { NextResponse } from "next/server";
import { addNote, deleteNote, tickerExists } from "@/lib/service";
import { normalizeSymbol } from "@/lib/yahoo";
import { readJson, rejectCrossSite, serverError } from "@/lib/http";

export const dynamic = "force-dynamic";

const MAX_NOTE = 4000;

export async function POST(req: Request) {
  const bad = rejectCrossSite(req);
  if (bad) return bad;
  try {
    const body = await readJson(req);
    const symbol = normalizeSymbol(body.symbol);
    const text = typeof body.body === "string" ? body.body.trim() : "";
    if (!symbol || !(await tickerExists(symbol))) return NextResponse.json({ error: "Unknown ticker." }, { status: 400 });
    if (!text) return NextResponse.json({ error: "Note is empty." }, { status: 400 });
    if (text.length > MAX_NOTE) return NextResponse.json({ error: `Notes are limited to ${MAX_NOTE} characters.` }, { status: 400 });
    const r = await addNote(symbol, text);
    return NextResponse.json(r, { status: r.error ? 400 : 200 });
  } catch (e) {
    return serverError(e);
  }
}

export async function DELETE(req: Request) {
  const bad = rejectCrossSite(req);
  if (bad) return bad;
  try {
    const id = Number((await readJson(req)).id);
    if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "Bad note id." }, { status: 400 });
    await deleteNote(id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return serverError(e);
  }
}
