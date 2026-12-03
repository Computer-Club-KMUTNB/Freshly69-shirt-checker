import { describe, expect, it } from "vitest";
import { evaluate, validateConfirm } from "./rules";
import { dupKeyword } from "./problemtext";
import { KEYWORD_PRESETS, applyPreset, autoCases, caseToRows, fakeId, type TestCase } from "./testcases";

const CARD = "6701000000001"; // a fake year-3 style id
const tc = (o: Partial<TestCase> = {}): TestCase => ({
  id: 7,
  student_id: CARD,
  title: "นาย",
  full_name: "ทดสอบ ระบบ",
  faculty: "วิศวะ",
  size: "L",
  year: 1,
  problem: "none",
  second_name: null,
  second_size: null,
  second_faculty: null,
  created_at: "2026-07-10T00:00:00Z",
  ...o,
});
const run = (c: TestCase, desk = c.faculty) => evaluate(c.student_id, caseToRows(c), null, desk, { isFreshman: () => c.year === 1 });

describe("test cases behave like the real rules", () => {
  it("a year-3 card set to year 1 is accepted", () => expect(run(tc()).result).toBe("ok"));
  it("the same card set to year 3 is blocked", () => expect(run(tc({ year: 3 })).result).toBe("not_freshman"));
  it("wrong desk", () => expect(run(tc(), "ครุ").result).toBe("wrong_faculty"));
  it("dup_same: second form in another faculty, same size", () => {
    const r = run(tc({ problem: "dup_same" }));
    expect(r.result).toBe("dup_same");
    if ("candidates" in r) {
      expect(r.candidates).toHaveLength(2);
      expect(new Set(r.candidates.map((c) => c.size)).size).toBe(1);
      expect(r.candidates[0].formFaculty).not.toBe("วิศวะ");
    }
  });
  it("dup_size: needs a size choice", () => {
    const r = run(tc({ problem: "dup_size", size: "S", second_size: "M" }));
    expect(r.result).toBe("dup_size");
    expect(validateConfirm(r, {}).ok).toBe(false);
    expect(validateConfirm(r, { size: "M" })).toMatchObject({ ok: true, size: "M" });
  });
  it("dup_size never ends up with equal sizes", () => {
    const rows = caseToRows(tc({ problem: "dup_size", size: "L", second_size: "L" }));
    expect(rows[0].size).not.toBe(rows[1].size);
  });
  it("dup_person: two names, pick one", () => {
    const r = run(tc({ problem: "dup_person", second_name: "อีก คน" }));
    expect(r.result).toBe("dup_person");
    if ("candidates" in r) expect(r.candidates.map((c) => c.fullName)).toContain("อีก คน");
  });
});

describe("same id, second form from another faculty, another size", () => {
  it("dup_person: blocked at the other faculty's desk, pick a person at the id's own desk", () => {
    const c = tc({ problem: "dup_person", size: "M", second_name: "ต่างคณะ คนนี้", second_size: "L", second_faculty: "ครุ" });
    expect(run(c, "ครุ")).toMatchObject({ result: "wrong_faculty", correctFaculty: "วิศวะ" });
    const r = run(c);
    expect(r.result).toBe("dup_person");
    if ("candidates" in r) {
      expect(r.candidates.map((x) => `${x.formFaculty}/${x.size}`).sort()).toEqual(["ครุ/L", "วิศวะ/M"]);
      const other = r.candidates.find((x) => x.formFaculty === "ครุ")!;
      expect(validateConfirm(r, { rowId: other.rowId })).toMatchObject({ ok: true, size: "L", faculty: "วิศวะ" });
    }
  });
  it("dup_size: same person, forms in 2 faculties, must pick a size", () => {
    const c = tc({ problem: "dup_size", size: "M", second_size: "XL", second_faculty: "ครุ" });
    expect(run(c, "ครุ").result).toBe("wrong_faculty");
    const r = run(c);
    expect(r.result).toBe("dup_size");
    expect(validateConfirm(r, {}).ok).toBe(false);
    expect(validateConfirm(r, { size: "XL" })).toMatchObject({ ok: true, size: "XL" });
  });
});

describe("auto-generated cases", () => {
  it("fake ids are 13 digits and start with 6999 (never a real faculty)", () => {
    for (let i = 0; i < 20; i++) expect(fakeId()).toMatch(/^6999\d{9}$/);
  });
  it("cover every problem, a wrong-faculty and a non-freshman case", () => {
    const cs = autoCases("วิศวะ");
    const probs = new Set(cs.map((c) => c.problem));
    for (const p of ["none", "received", "dup_same", "dup_size", "dup_person"]) expect(probs.has(p as never)).toBe(true);
    expect(cs.some((c) => c.faculty !== "วิศวะ")).toBe(true);
    expect(cs.some((c) => c.year !== 1)).toBe(true);
    expect(cs.some((c) => c.problem === "dup_person" && c.second_faculty && c.second_faculty !== c.faculty && c.second_size !== c.size)).toBe(true);
    expect(cs.some((c) => c.problem === "dup_size" && c.second_faculty && c.second_faculty !== c.faculty)).toBe(true);
    expect(new Set(cs.map((c) => c.student_id)).size).toBe(cs.length);
  });
  it("cover every duplicate keyword of the ปัญหาที่พบ box", () => {
    const kw = new Set(
      autoCases("วิศวะ")
        .filter((c) => c.problem.startsWith("dup_"))
        .map((c, i) => dupKeyword(c.problem, caseToRows({ ...c, id: i + 1 }).map((r) => ({ formFaculty: r.form_faculty, size: r.size })))),
    );
    for (const k of [
      "รหัสซ้ำ ชื่อเดียวกัน คนละคณะ ไซส์เดียวกัน",
      "รหัสซ้ำ ชื่อเดียวกัน คนละคณะ คนละไซส์",
      "รหัสซ้ำ ชื่อเดียวกัน คณะเดียวกัน คนละไซส์",
      "รหัสซ้ำ ชื่อเดียวกัน คณะเดียวกัน ไซส์เดียวกัน",
      "รหัสซ้ำ คนละชื่อ คนละคณะ คนละไซส์",
      "รหัสซ้ำ คนละชื่อ คณะเดียวกัน คนละไซส์",
    ])
      expect(kw.has(k)).toBe(true);
  });
});

describe("editor keyword presets", () => {
  it("each duplicate preset produces exactly its keyword", () => {
    for (const pr of KEYWORD_PRESETS.filter((x) => x.faculty)) {
      const c = { ...tc({ faculty: "วิศวะ", size: "L" }), ...applyPreset(pr.key, tc({ faculty: "วิศวะ", size: "L" })) } as TestCase;
      expect(dupKeyword(c.problem, caseToRows(c).map((r) => ({ formFaculty: r.form_faculty, size: r.size })))).toBe(pr.label);
    }
  });
  it("keeps a picked 2nd faculty / size when it still fits", () => {
    expect(applyPreset("s_oo", tc({ second_faculty: "ครุ", second_size: "XL" }))).toMatchObject({ second_faculty: "ครุ", second_size: "XL" });
    expect(applyPreset("s_ss", tc({ second_faculty: "ครุ", second_size: "XL" }))).toMatchObject({ second_faculty: "วิศวะ", second_size: "L" });
  });
});
