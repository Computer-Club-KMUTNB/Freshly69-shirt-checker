import "server-only";
import { db } from "./db";

/** student_id → "คำนำหน้า+ชื่อ" (first response), for showing names next to ids in the Log. */
export async function studentNames(ids: (string | null)[]): Promise<Map<string, string>> {
  const uniq = [...new Set(ids.filter((x): x is string => !!x))];
  const out = new Map<string, string>();
  for (let i = 0; i < uniq.length; i += 200) {
    const { data, error } = await db().from("students").select("student_id, title, full_name, size").in("student_id", uniq.slice(i, i + 200));
    if (error) throw error;
    for (const r of data) if (!out.has(r.student_id)) out.set(r.student_id, `${r.title ?? ""}${r.full_name}`);
  }
  return out;
}

/** Who did it: the PIN's name, or a clear placeholder when the PIN has no name. */
export const whoLabel = (deviceName: string | null, role: string | null) =>
  deviceName ?? (role === "admin" ? "แอดมิน (รหัสไม่มีชื่อ)" : "สตาฟ (รหัสไม่มีชื่อ)");
