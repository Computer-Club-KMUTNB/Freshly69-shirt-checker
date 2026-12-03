import "server-only";
import { db } from "./db";
import { whoLabel } from "./lognames";
import { RECEIVED, closedState } from "./problemtext";
import { isFreshman } from "./rules";

const OK = ["ok", "dup_same", "dup_size", "dup_person"];
/** Scan results that mean "this person can't get a shirt here".
 *  not_freshman is left out on purpose: non-69 ids are excluded from every list (CLAUDE.md). */
const BLOCKED = ["wrong_faculty", "not_found"];

/**
 * Everyone in the "ปัญหาที่พบ" box (without names): scanned but no active handout, plus cases handled with
 * จัดการ → รับเสื้อแล้ว. Shared by /api/pending-scans (the box) and /api/stats (the "แจกไม่สำเร็จ" count in สรุปผล),
 * so both always show the same number.
 * kind "pending": the scan said they CAN get a shirt but nobody confirmed. outcome = what happened next
 *   (cancel = staff pressed ยกเลิก/✕, confirm_fail = rejected, none = closed app / lost connection).
 * kind "blocked": the scan said they can't get one here (wrong_faculty / not_found; 69… ids only).
 * closed: handled with จัดการ (logs case_close / case_reopen); null = still open.
 *   reason "รับเสื้อแล้ว" = handed out from จัดการ — listed only while that handout is still active
 *   (voided later → the student is back in the open list).
 */
export async function loadProblemRows() {
  type L = { at: string; action: string; role: string | null; device_name: string | null; student_id: string; faculty: string | null; detail: Record<string, unknown> | null };
  const logs: L[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db()
      .from("logs")
      .select("at, action, role, device_name, student_id, faculty, detail")
      .in("action", ["scan", "search", "cancel", "confirm_fail", "case_close", "case_reopen"])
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
  const activeDist = new Set<number>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db().from("distributions").select("id, student_id").is("voided_at", null).order("id").range(from, from + 999);
    if (error) throw error;
    for (const d of data) {
      given.add(d.student_id);
      activeDist.add(d.id);
    }
    if (data.length < 1000) break;
  }
  const isReceivedClose = (l: L) => l.action === "case_close" && l.detail?.reason === RECEIVED;
  const receivedActive = (l: L) => isReceivedClose(l) && activeDist.has(Number(l.detail?.distributionId));

  // students without a shirt, plus those who got it through จัดการ → รับเสื้อแล้ว (shown under จัดการแล้ว)
  const handledGiven = new Set(logs.filter(receivedActive).map((l) => l.student_id));
  const byId = new Map<string, L[]>();
  for (const l of logs) if (!given.has(l.student_id) || handledGiven.has(l.student_id)) byId.set(l.student_id, [...(byId.get(l.student_id) ?? []), l]);
  const isScan = (l: L) => l.action === "scan" || l.action === "search";
  const rows = [...byId.entries()]
    .map(([id, ls]) => {
      const okScans = ls.filter((l) => isScan(l) && OK.includes(String(l.detail?.result)));
      const kind = okScans.length ? ("pending" as const) : ("blocked" as const);
      const scans = kind === "pending" ? okScans : ls.filter((l) => isScan(l) && BLOCKED.includes(String(l.detail?.result)));
      if (!scans.length || (kind === "blocked" && !isFreshman(id))) return null;
      const last = scans[scans.length - 1];
      const after = ls.filter((l) => l.at >= last.at && (l.action === "cancel" || l.action === "confirm_fail"));
      const next = kind === "pending" ? after[after.length - 1] : undefined;
      return {
        studentId: id,
        kind,
        result: String(last.detail?.result),
        scannedAt: last.at,
        faculty: last.faculty,
        who: whoLabel(last.device_name, last.role),
        scans: scans.length,
        outcome: next ? next.action : "none",
        outcomeDetail: next?.action === "confirm_fail" ? String(next.detail?.error ?? "") : null,
        closed: closedState(
          ls
            // a "รับเสื้อแล้ว" close counts only while its handout is active
            .filter((l) => (l.action === "case_close" && (!isReceivedClose(l) || receivedActive(l))) || l.action === "case_reopen")
            .map((l) => ({
              at: l.at,
              action: l.action,
              who: whoLabel(l.device_name, l.role),
              reason: isReceivedClose(l) && l.detail?.size ? `${RECEIVED} · ไซส์ ${l.detail.size}` : ((l.detail?.reason as string) ?? null),
            })),
          last.at,
        ),
      };
    })
    .filter((x): x is NonNullable<typeof x> => !!x && !(given.has(x.studentId) && !x.closed)) // has a shirt → only as handled
    .sort((a, b) => b.scannedAt.localeCompare(a.scannedAt));

  return rows;
}

export type ProblemRow = Awaited<ReturnType<typeof loadProblemRows>>[number];

/** "แจกไม่สำเร็จ": could get a shirt, not confirmed, not handled yet. */
export const failedCount = (rows: ProblemRow[]) => rows.filter((r) => r.kind === "pending" && !r.closed).length;
