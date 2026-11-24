import "server-only";
import { NextResponse } from "next/server";

// State-changing routes require a custom header (which cross-site forms cannot
// send without a CORS preflight this app never grants) and, when the browser
// reports one, a same-origin Origin header.
export function rejectCrossSite(req: Request): NextResponse | null {
  if (req.headers.get("x-requested-with") !== "reversal-dashboard") {
    return NextResponse.json({ error: "Missing request header." }, { status: 403 });
  }
  const origin = req.headers.get("origin");
  if (origin) {
    const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
    try {
      if (!host || new URL(origin).host !== host) {
        return NextResponse.json({ error: "Cross-site request rejected." }, { status: 403 });
      }
    } catch {
      return NextResponse.json({ error: "Bad origin." }, { status: 403 });
    }
  }
  return null;
}

export async function readJson(req: Request): Promise<Record<string, unknown>> {
  const text = await req.text();
  if (text.length > 10_000) throw new Error("Request too large.");
  const body = text ? JSON.parse(text) : {};
  return body && typeof body === "object" ? (body as Record<string, unknown>) : {};
}

export function serverError(e: unknown) {
  console.error("request failed:", e instanceof Error ? e.message : "unknown error");
  return NextResponse.json({ error: "Something went wrong. Try again." }, { status: 500 });
}
