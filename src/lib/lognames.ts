import "server-only";
import { db } from "./db";

/** student_id → name + phone (first response), for the Log and the "scanned, not confirmed" list. */
export async function studentInfo(ids: (string | null)[]): Promise<Map<string, { name: string; phone: string | null; sizes: string[] }>> {
  const uniq = [...new Set(ids.filter((x): x is string => !!x))];
  const out = new Map<string, { name: string; phone: string | null; sizes: string[] }>();
  for (let i = 0; i < uniq.length; i += 200) {
    const { data, error } = await db().from("students").select("student_id, title, full_name, phone, size").in("student_id", uniq.slice(i, i + 200));
    if (error) throw error;
    for (const r of data) {
      const cur = out.get(r.student_id);
      if (!cur) out.set(r.student_id, { name: `${r.title ?? ""}${r.full_name}`, phone: r.phone, sizes: r.size ? [r.size] : [] });
      else if (r.size && !cur.sizes.includes(r.size)) cur.sizes.push(r.size);
    }
  }
  return out;
}

/** student_id → "คำนำหน้า+ชื่อ" */
export async function studentNames(ids: (string | null)[]): Promise<Map<string, string>> {
  const info = await studentInfo(ids);
  return new Map([...info].map(([k, v]) => [k, v.name]));
}

/** Who did it: the PIN's name, or a clear placeholder when the PIN has no name. */
export const whoLabel = (deviceName: string | null, role: string | null) =>
  deviceName ?? (role === "admin" ? "แอดมิน (รหัสไม่มีชื่อ)" : "สตาฟ (รหัสไม่มีชื่อ)");
