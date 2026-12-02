import { NextResponse } from "next/server";
import { FACULTY_KEYS } from "@/lib/constants";
import { normalizeStudentId } from "@/lib/rules";
import { HttpError, requireSession, route, writeLog } from "@/lib/session";

const RESULTS = ["ok", "dup_same", "dup_size", "dup_person"];

/**
 * Staff closed a result that could have been handed out (ยกเลิก / ✕) → one "cancel" log line, so
 * "สแกนแล้วยังไม่ยืนยัน" in the Log shows it was a deliberate cancel, not a lost connection.
 * POST { studentId, faculty, result }
 */
export const POST = route(async (req: Request) => {
  const s = await requireSession("staff");
  const b = await req.json().catch(() => ({}));
  const studentId = normalizeStudentId(String(b.studentId ?? ""));
  if (!studentId || !FACULTY_KEYS.includes(b.faculty)) throw new HttpError(400, "ข้อมูลไม่ครบ");
  await writeLog(s, "cancel", { studentId, faculty: b.faculty, detail: { result: RESULTS.includes(b.result) ? b.result : null } });
  return NextResponse.json({ ok: true });
});
