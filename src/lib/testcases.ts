// Test mode (/test): turn a hand-made test case into the same StudentRow[] the real rules use,
// so the scan popups in test mode behave exactly like the real ones. Pure → unit-tested.
import { FACULTY_KEYS, SIZES } from "./constants";
import type { IssueType, StudentRow } from "./rules";

export type TestProblem = "none" | "dup_same" | "dup_size" | "dup_person" | "received";

export interface TestCase {
  id: number;
  student_id: string;
  title: string | null;
  full_name: string;
  faculty: string;
  size: string;
  year: number;
  problem: TestProblem;
  second_name: string | null;
  second_size: string | null;
  second_faculty: string | null;
  auto?: boolean;
  created_at?: string;
}

/** What each problem means, shown in the editor. */
export const PROBLEMS: { key: TestProblem; label: string; hint: string }[] = [
  { key: "none", label: "ไม่มีปัญหา", hint: "สแกนที่คณะของตัวเอง → แจกได้" },
  { key: "dup_same", label: "กรอกซ้ำ ไซส์ตรง", hint: "มีฟอร์มที่ 2 ในอีกคณะ ไซส์เดียวกัน" },
  { key: "dup_size", label: "กรอกซ้ำ ไซส์ไม่ตรง", hint: "ฟอร์มที่ 2 ไซส์ต่างกัน → ต้องเลือกไซส์" },
  { key: "dup_person", label: "รหัสเดียว 2 คน", hint: "มีอีกคนใช้รหัสนี้ → ต้องเลือกคน" },
  { key: "received", label: "รับไปแล้ว", hint: "สร้างมาพร้อมสถานะแจกแล้ว" },
];

const ISSUE: Record<TestProblem, IssueType> = {
  none: "none",
  received: "none",
  dup_same: "dup_same",
  dup_size: "dup_size",
  dup_person: "dup_person",
};

export const otherFaculty = (f: string) => FACULTY_KEYS.find((k) => k !== f) ?? f;
export const otherSize = (s: string) => SIZES[(SIZES.indexOf(s) + 1) % SIZES.length] ?? "M";

/**
 * Editor choices, worded like the "ปัญหาที่พบ" box keywords. Each sets problem + where/what the 2nd form is.
 * second: "same" / "other" faculty and size of the 2nd form (undefined = not a duplicate case).
 */
export const KEYWORD_PRESETS: { key: string; label: string; hint: string; problem: TestProblem; faculty?: "same" | "other"; size?: "same" | "other" }[] = [
  { key: "none", label: "ไม่มีปัญหา", hint: "สแกนที่คณะของตัวเอง → แจกได้", problem: "none" },
  { key: "s_ss", label: "รหัสซ้ำ ชื่อเดียวกัน คณะเดียวกัน ไซส์เดียวกัน", hint: "คนเดียวกรอก 2 ครั้ง ฟอร์มคณะเดียวกัน ไซส์เดียวกัน → แจกได้", problem: "dup_same", faculty: "same", size: "same" },
  { key: "s_os", label: "รหัสซ้ำ ชื่อเดียวกัน คนละคณะ ไซส์เดียวกัน", hint: "คนเดียวกรอก 2 ฟอร์ม คนละคณะ ไซส์เดียวกัน → แจกได้", problem: "dup_same", faculty: "other", size: "same" },
  { key: "s_so", label: "รหัสซ้ำ ชื่อเดียวกัน คณะเดียวกัน คนละไซส์", hint: "คนเดียวกรอก 2 ครั้ง ไซส์ต่างกัน → ต้องเลือกไซส์", problem: "dup_size", faculty: "same", size: "other" },
  { key: "s_oo", label: "รหัสซ้ำ ชื่อเดียวกัน คนละคณะ คนละไซส์", hint: "คนเดียวกรอก 2 ฟอร์ม คนละคณะ ไซส์ต่างกัน → ต้องเลือกไซส์", problem: "dup_size", faculty: "other", size: "other" },
  { key: "p_so", label: "รหัสซ้ำ คนละชื่อ คณะเดียวกัน คนละไซส์", hint: "2 คนใช้รหัสเดียวกัน ฟอร์มคณะเดียวกัน → ต้องเลือกคน", problem: "dup_person", faculty: "same", size: "other" },
  { key: "p_oo", label: "รหัสซ้ำ คนละชื่อ คนละคณะ คนละไซส์", hint: "2 คนใช้รหัสเดียวกัน ฟอร์มคนละคณะ → ต้องเลือกคน", problem: "dup_person", faculty: "other", size: "other" },
  { key: "received", label: "รับไปแล้ว", hint: "สร้างมาพร้อมสถานะแจกแล้ว", problem: "received" },
];

/** Fields a preset sets on a case (keeps a 2nd faculty / size the user already picked if it still fits). */
export function applyPreset(key: string, c: Partial<TestCase>): Partial<TestCase> {
  const pr = KEYWORD_PRESETS.find((x) => x.key === key);
  if (!pr) return {};
  const fac = c.faculty ?? FACULTY_KEYS[0];
  const size = c.size ?? "M";
  if (!pr.faculty) return { problem: pr.problem, second_faculty: null, second_size: null };
  const keepFac = c.second_faculty && (pr.faculty === "same" ? c.second_faculty === fac : c.second_faculty !== fac);
  const keepSize = c.second_size && (pr.size === "same" ? c.second_size === size : c.second_size !== size);
  return {
    problem: pr.problem,
    second_faculty: keepFac ? c.second_faculty! : pr.faculty === "same" ? fac : otherFaculty(fac),
    second_size: keepSize ? c.second_size! : pr.size === "same" ? size : otherSize(size),
  };
}

/** row ids: case.id*10+1 = main response, +2 = second response (dup cases). */
export function caseToRows(c: TestCase): StudentRow[] {
  const created = c.created_at ?? "2026-07-01T00:00:00Z";
  const earlier = new Date(new Date(created).getTime() - 7 * 86_400_000).toISOString();
  const issue = ISSUE[c.problem];
  const main: StudentRow = {
    id: c.id * 10 + 1,
    student_id: c.student_id,
    title: c.title,
    full_name: c.full_name,
    form_faculty: c.faculty,
    id_faculty: c.faculty,
    size: c.size,
    submitted_at: created,
    issue_type: issue,
  };
  if (c.problem === "dup_same" || c.problem === "dup_size" || c.problem === "dup_person") {
    const second: StudentRow = {
      ...main,
      id: c.id * 10 + 2,
      submitted_at: earlier,
      form_faculty: c.second_faculty || (c.problem === "dup_same" ? otherFaculty(c.faculty) : c.faculty),
      size: c.problem === "dup_same" ? c.size : c.second_size || otherSize(c.size),
      full_name: c.problem === "dup_person" ? c.second_name || "บุคคลที่สอง ทดสอบ" : c.full_name,
      title: c.problem === "dup_person" ? null : c.title,
    };
    if (c.problem === "dup_size" && second.size === main.size) second.size = otherSize(main.size);
    return [second, main];
  }
  return [main];
}

// ---------- auto-generated fake data ----------

const FIRST = ["ทดสอบ", "สมมติ", "ตัวอย่าง", "จำลอง", "ลองดู", "ฝึกซ้อม", "เดโม", "ทดลอง"];
const LAST = ["ระบบดี", "แจกเสื้อ", "สแกนได้", "ใจเย็น", "รักชมรม", "คอมคลับ", "ส้มขาว", "เฟรชชี่"];

/** Fake id that can never be a real KMUTNB id: 69 + "99" faculty code + random. */
export function fakeId(rand: () => number = Math.random): string {
  let s = "6999";
  while (s.length < 13) s += Math.floor(rand() * 10);
  return s;
}

/** One case per problem (+ a year-3, a different-faculty case and same-id-from-another-faculty's-form cases) with fake people. */
export function autoCases(faculty: string, rand: () => number = Math.random): Omit<TestCase, "id">[] {
  const name = (i: number) => `${FIRST[i % FIRST.length]} ${LAST[(i * 3) % LAST.length]}`;
  const base = (i: number, extra: Partial<TestCase>): Omit<TestCase, "id"> => ({
    student_id: fakeId(rand),
    title: i % 2 ? "นางสาว" : "นาย",
    full_name: name(i),
    faculty,
    size: SIZES[i % 6],
    year: 1,
    problem: "none",
    second_name: null,
    second_size: null,
    second_faculty: null,
    auto: true,
    ...extra,
  });
  return [
    base(0, {}),
    base(1, { problem: "received" }),
    base(2, { faculty: otherFaculty(faculty) }), // → wrong faculty when scanned at `faculty`
    base(3, { problem: "dup_same", second_faculty: otherFaculty(faculty) }),
    base(4, { problem: "dup_size", size: "S", second_size: "M" }),
    base(5, { problem: "dup_person", second_name: "อีกคน ใช้รหัสซ้ำ", second_size: "XL" }),
    base(6, { year: 3 }), // → not a freshman
    base(7, { full_name: "ชื่ออย่างเดียว" }), // name without surname
    // same id, 2nd form filled in ANOTHER faculty's form with another size (the real 6904… case, 3 Dec):
    base(8, { problem: "dup_person", size: "M", second_name: "ต่างคณะ กรอกรหัสผิด", second_size: "L", second_faculty: otherFaculty(faculty) }),
    base(9, { problem: "dup_size", size: "M", second_size: "XL", second_faculty: otherFaculty(faculty) }),
    // same person, 2 forms in the SAME faculty, same size ("รหัสซ้ำ ชื่อเดียวกัน คณะเดียวกัน ไซส์เดียวกัน")
    base(10, { problem: "dup_same", second_faculty: faculty }),
  ];
}
