// Short Thai keywords for the "ปัญหาที่พบ" box (owner's wording, 3 Dec). Pure → unit-tested.

/**
 * Duplicate-id keyword from the forms on that id, e.g. "รหัสซ้ำ ชื่อเดียวกัน คนละคณะ คนละไซส์".
 * Names: dup_person = different people (decided at import by name/phone), anything else = same person.
 */
export function dupKeyword(result: string, forms: { formFaculty: string; size: string }[]): string {
  const name = result === "dup_person" ? "คนละชื่อ" : "ชื่อเดียวกัน";
  const fac = new Set(forms.map((f) => f.formFaculty)).size > 1 ? "คนละคณะ" : "คณะเดียวกัน";
  const size = new Set(forms.map((f) => f.size)).size > 1 ? "คนละไซส์" : "ไซส์เดียวกัน";
  return `รหัสซ้ำ ${name} ${fac} ${size}`;
}

/** What staff did after the scan. */
export function outcomeText(outcome: string, detail?: string | null): string {
  if (outcome === "cancel") return "สตาฟกดยกเลิก";
  if (outcome === "confirm_fail") return `กดยืนยันแล้วไม่สำเร็จ${detail ? ` (${detail})` : ""}`;
  return "ไม่ได้กดยืนยัน (อาจเน็ตหลุด / ปิดแอป / ลืมกด)";
}

/** The bar on one card: only what happened — the problem the scan stopped at, then what staff did. */
export function problemText(p: {
  result: string;
  outcome: string;
  outcomeDetail?: string | null;
  faculty: string | null;
  idFaculty: string | null;
  people: { formFaculty: string; size: string }[];
}): string {
  if (p.result === "not_found") return "ไม่มีรหัสในระบบ";
  if (p.result === "wrong_faculty") return `มาผิดคณะ: สแกนที่โต๊ะ ${p.faculty ?? "-"} แต่รหัสเป็นของคณะ ${p.idFaculty ?? "-"}`;
  const after = outcomeText(p.outcome, p.outcomeDetail);
  if (p.result === "dup_person" || p.result === "dup_size" || p.result === "dup_same") return `${dupKeyword(p.result, p.people)} → ${after}`;
  return after;
}

/** Reasons offered when closing a case without handing out a shirt. */
export const CLOSE_REASONS = ["ไม่มารับ", "สละสิทธิ์", "ติดต่อไม่ได้"] as const;
export const NOT_ORDERED = "ไม่ได้สั่งเสื้อ";
/** case_close reason written when จัดการ → รับเสื้อแล้ว ends in a handout. */
export const RECEIVED = "รับเสื้อแล้ว";

export interface CaseEvent {
  at: string;
  action: string; // "case_close" | "case_reopen"
  who: string;
  reason?: string | null;
}

/**
 * Is this case closed? Closed = the latest close/reopen is a close AND it came after the last scan
 * (a new scan after closing re-opens it, so nobody gets lost).
 */
export function closedState(events: CaseEvent[], lastScanAt: string): { at: string; who: string; reason: string } | null {
  const last = [...events].sort((a, b) => a.at.localeCompare(b.at)).at(-1);
  if (!last || last.action !== "case_close" || last.at < lastScanAt) return null;
  return { at: last.at, who: last.who, reason: last.reason || "-" };
}
