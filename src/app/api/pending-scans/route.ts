import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { studentInfo, whoLabel } from "@/lib/lognames";
import { requireSession, route } from "@/lib/session";

const OK = ["ok", "dup_same", "dup_size", "dup_person"];

/**
 * STAFF + ADMIN (overview page): "สแกนแล้วยังไม่ยืนยัน" in detail — students whose scan/search said they could get a shirt
 * but who have no active handout. For each: last scan (when, desk, who) and what happened next
 * (cancel = staff pressed ยกเลิก/✕, confirm_fail = rejected, nothing = closed app / lost connection).
 */
export const GET = route(async () => {
  await requireSession("staff");
  type L = { at: string; action: string; role: string | null; device_name: string | null; student_id: string; faculty: string | null; detail: Record<string, unknown> | null };
  const logs: L[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db()
      .from("logs")
      .select("at, action, role, device_name, student_id, faculty, detail")
      .in("action", ["scan", "search", "cancel", "confirm_fail"])
      .not("student_id", "is", null)
      .order("id")
      .range(from, from + 999);
    if (error) throw error;
    logs.push(...(data as L[]));
    if (data.length < 1000) break;
  }
  // page through: Supabase returns at most 1000 rows per request (one unpaged read here once showed
  // every handout after the 1000th as "not confirmed")
  const given = new Set<string>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db().from("distributions").select("id, student_id").is("voided_at", null).order("id").range(from, from + 999);
    if (error) throw error;
    for (const d of data) given.add(d.student_id);
    if (data.length < 1000) break;
  }

  const byId = new Map<string, L[]>();
  for (const l of logs) if (!given.has(l.student_id)) byId.set(l.student_id, [...(byId.get(l.student_id) ?? []), l]);
  const rows = [...byId.entries()]
    .map(([id, ls]) => {
      const scans = ls.filter((l) => (l.action === "scan" || l.action === "search") && OK.includes(String(l.detail?.result)));
      if (!scans.length) return null;
      const last = scans[scans.length - 1];
      const after = ls.filter((l) => l.at >= last.at && (l.action === "cancel" || l.action === "confirm_fail"));
      const next = after[after.length - 1];
      return {
        studentId: id,
        result: String(last.detail?.result),
        scannedAt: last.at,
        faculty: last.faculty,
        who: whoLabel(last.device_name, last.role),
        scans: scans.length,
        outcome: next ? next.action : "none",
        outcomeDetail: next?.action === "confirm_fail" ? String(next.detail?.error ?? "") : null,
      };
    })
    .filter((x): x is NonNullable<typeof x> => !!x)
    .sort((a, b) => b.scannedAt.localeCompare(a.scannedAt));
  const info = await studentInfo(rows.map((r) => r.studentId));
  return NextResponse.json(rows.map((r) => ({ ...r, name: info.get(r.studentId)?.name ?? null, phone: info.get(r.studentId)?.phone ?? null, sizes: info.get(r.studentId)?.sizes ?? [] })));
});
