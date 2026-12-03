import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { failedCount, loadProblemRows } from "@/lib/problems";
import { requireSession, route } from "@/lib/session";

/**
 * Counts only (no names / phones) — safe for staff.
 * pending_scans is replaced with the "ปัญหาที่พบ" box's แจกไม่สำเร็จ count (the SQL one also counts cases
 * closed as ไม่มารับ), so สรุปผล and the box always match.
 */
export const GET = route(async () => {
  await requireSession("staff");
  // the box count is extra: if it fails, keep the SQL number so the overview never breaks
  const [{ data, error }, rows] = await Promise.all([db().rpc("get_stats"), loadProblemRows().catch(() => null)]);
  if (error) throw error;
  return NextResponse.json(rows ? { ...data, pending_scans: failedCount(rows) } : data);
});
