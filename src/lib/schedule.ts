// Daily scan slot: 16:15 America/New_York on weekdays, after the US close.
export const ET = "America/New_York";
export const SLOT_HOUR = 16;
export const SLOT_MINUTE = 15;

function etParts(t: number) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: ET, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", weekday: "short",
  }).formatToParts(new Date(t));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return {
    y: Number(get("year")), m: Number(get("month")), d: Number(get("day")),
    hh: Number(get("hour")), mm: Number(get("minute")), ss: Number(get("second")), wd: get("weekday"),
  };
}

function etWallToUtc(y: number, m: number, d: number, hh: number, mm: number): number {
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  const p = etParts(guess);
  const asUtc = Date.UTC(p.y, p.m - 1, p.d, p.hh, p.mm, p.ss);
  return guess - (asUtc - guess);
}

const isWeekday = (t: number) => !["Sat", "Sun"].includes(etParts(t).wd);

function slotOnEtDay(t: number): number {
  const p = etParts(t);
  return etWallToUtc(p.y, p.m, p.d, SLOT_HOUR, SLOT_MINUTE);
}

/** Most recent weekday 16:15 ET slot at or before `now`. */
export function lastSlot(now = Date.now()): number {
  let t = now;
  for (let k = 0; k < 8; k++) {
    const slot = slotOnEtDay(t);
    if (isWeekday(slot) && slot <= now) return slot;
    t -= 24 * 3600 * 1000;
  }
  return now;
}

/** Next weekday 16:15 ET slot strictly after `now`. */
export function nextSlot(now = Date.now()): number {
  let t = now;
  for (let k = 0; k < 8; k++) {
    const slot = slotOnEtDay(t);
    if (isWeekday(slot) && slot > now) return slot;
    t += 24 * 3600 * 1000;
  }
  return now + 24 * 3600 * 1000;
}
