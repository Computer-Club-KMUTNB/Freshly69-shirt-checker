import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { CLOSE_REASONS, NOT_ORDERED } from "@/lib/problemtext";
import { loadProblemRows } from "@/lib/problems";
import { normalizeStudentId } from "@/lib/rules";
import { HttpError, requireSession, route, writeLogNow } from "@/lib/session";

/** STAFF + ADMIN (overview "ปัญหาที่พบ"): the problem rows (see lib/problems.ts) + every form on each id (names, phones). */
export const GET = route(async () => {
  await requireSession("staff");
  const rows = await loadProblemRows();

  // every form response for these ids (dup ids have 2+): name, size, which faculty's form, faculty of the id
  type S = { student_id: string; title: string | null; full_name: string; phone: string | null; size: string; form_faculty: string; id_faculty: string | null; submitted_at: string | null };
  const forms = new Map<string, S[]>();
  const want = [...new Set(rows.filter((r) => r.result !== "not_found").map((r) => r.studentId))];
  for (let i = 0; i < want.length; i += 200) {
    const { data, error } = await db()
      .from("students")
      .select("student_id, title, full_name, phone, size, form_faculty, id_faculty, submitted_at")
      .in("student_id", want.slice(i, i + 200));
    if (error) throw error;
    for (const f of data as S[]) forms.set(f.student_id, [...(forms.get(f.student_id) ?? []), f]);
  }
  return NextResponse.json(
    rows.map((r) => {
      const fs = (forms.get(r.studentId) ?? []).sort((a, b) => (a.submitted_at ?? "").localeCompare(b.submitted_at ?? ""));
      const idFaculty = fs.find((f) => f.id_faculty)?.id_faculty ?? fs[0]?.form_faculty ?? null; // same as rules.correctFaculty
      return {
        ...r,
        name: fs[0] ? `${fs[0].title ?? ""}${fs[0].full_name}` : null,
        phone: fs.find((f) => f.phone)?.phone ?? null,
        sizes: [...new Set(fs.map((f) => f.size).filter(Boolean))],
        idFaculty,
        people: fs.map((f) => ({ name: `${f.title ?? ""}${f.full_name}`, size: f.size, formFaculty: f.form_faculty, phone: f.phone })),
      };
    }),
  );
});

/**
 * STAFF + ADMIN: close a case without a handout (ไม่มารับ / สละสิทธิ์ / ติดต่อไม่ได้ / ไม่ได้สั่งเสื้อ / own text)
 * or reopen it. Body { studentId, op: "close" | "reopen", reason? }. Logged for every role (owner, 3 Dec).
 */
export const POST = route(async (req: Request) => {
  const s = await requireSession("staff");
  const b = await req.json().catch(() => ({}));
  const studentId = normalizeStudentId(String(b.studentId ?? ""));
  if (!studentId) throw new HttpError(400, "รหัสนักศึกษาไม่ถูกต้อง");
  if (b.op === "reopen") {
    await writeLogNow(s, "case_reopen", { studentId });
    return NextResponse.json({ ok: true });
  }
  if (b.op !== "close") throw new HttpError(400, "คำสั่งไม่ถูกต้อง");
  const reason = String(b.reason ?? "").trim().slice(0, 100);
  if (!reason) throw new HttpError(400, "เลือกเหตุผลก่อน");
  const known = [...CLOSE_REASONS, NOT_ORDERED] as string[];
  await writeLogNow(s, "case_close", { studentId, detail: { reason, custom: !known.includes(reason) } });
  return NextResponse.json({ ok: true });
});
