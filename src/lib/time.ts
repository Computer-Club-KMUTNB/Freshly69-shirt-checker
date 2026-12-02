import { TIMEZONE } from "./constants";

/** YYYY-MM-DD in Bangkok time. */
export function bangkokDate(d = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

/** HH:MM (24h) in Bangkok time. */
export function bangkokTime(d = new Date()): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: TIMEZONE, hour: "2-digit", minute: "2-digit", hour12: false }).format(d);
}

/** Epoch seconds of the next midnight in Bangkok (UTC+7, no DST). Sessions expire then. */
export function nextBangkokMidnight(d = new Date()): number {
  const [y, m, day] = bangkokDate(d).split("-").map(Number);
  // midnight of the following Bangkok day = 17:00 UTC of the current Bangkok day
  return Math.floor(Date.UTC(y, m - 1, day, 17, 0, 0) / 1000);
}

export interface Schedule {
  enabled: boolean;
  days: string[]; // YYYY-MM-DD
  start: string; // HH:MM
  end: string; // HH:MM
}

export function isOpen(schedule: Schedule, d = new Date()): boolean {
  if (!schedule.enabled) return true;
  const t = bangkokTime(d);
  return schedule.days.includes(bangkokDate(d)) && t >= schedule.start && t < schedule.end;
}

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Check a schedule sent by the admin page. Throws a Thai message. */
export function parseSchedule(raw: unknown): Schedule {
  const sc = (raw ?? {}) as Record<string, unknown>;
  const days = Array.isArray(sc.days) ? [...new Set(sc.days.map(String).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)))].sort() : [];
  const start = String(sc.start ?? "");
  const end = String(sc.end ?? "");
  if (!HHMM.test(start) || !HHMM.test(end) || start >= end) throw new Error("เวลาเปิด/ปิดไม่ถูกต้อง");
  if (sc.enabled && days.length === 0) throw new Error("เลือกวันอย่างน้อย 1 วัน");
  return { enabled: !!sc.enabled, days, start, end };
}

const THAI_MONTH = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

/** "2, 3, 4 ธ.ค. 16:00–20:00" */
export function scheduleText(sc: Schedule): string {
  if (!sc.enabled) return "ใช้ได้ตลอด";
  const byMonth = new Map<string, number[]>();
  for (const d of [...sc.days].sort()) {
    const [y, m, day] = d.split("-").map(Number);
    const k = `${y}-${m}`;
    byMonth.set(k, [...(byMonth.get(k) ?? []), day]);
  }
  const dates = [...byMonth].map(([k, ds]) => `${ds.join(", ")} ${THAI_MONTH[Number(k.split("-")[1]) - 1]}`).join(" · ");
  return `${dates || "ไม่ได้เลือกวัน"} ${sc.start}–${sc.end}`;
}

export function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return "-";
  return new Intl.DateTimeFormat("th-TH", {
    timeZone: TIMEZONE, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false,
  }).format(new Date(iso));
}
