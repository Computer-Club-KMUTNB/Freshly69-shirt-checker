import { describe, expect, it } from "vitest";
import { closedState, dupKeyword, problemText } from "./problemtext";

const f = (formFaculty: string, size: string) => ({ formFaculty, size });

describe("dupKeyword", () => {
  it("covers name × faculty × size", () => {
    expect(dupKeyword("dup_same", [f("วิศวะ", "L"), f("ครุ", "L")])).toBe("รหัสซ้ำ ชื่อเดียวกัน คนละคณะ ไซส์เดียวกัน");
    expect(dupKeyword("dup_size", [f("วิศวะ", "L"), f("ครุ", "XL")])).toBe("รหัสซ้ำ ชื่อเดียวกัน คนละคณะ คนละไซส์");
    expect(dupKeyword("dup_size", [f("วิศวะ", "L"), f("วิศวะ", "M")])).toBe("รหัสซ้ำ ชื่อเดียวกัน คณะเดียวกัน คนละไซส์");
    expect(dupKeyword("dup_same", [f("วิศวะ", "L"), f("วิศวะ", "L")])).toBe("รหัสซ้ำ ชื่อเดียวกัน คณะเดียวกัน ไซส์เดียวกัน");
    expect(dupKeyword("dup_person", [f("สถาปัต", "L"), f("วิทยา", "M")])).toBe("รหัสซ้ำ คนละชื่อ คนละคณะ คนละไซส์");
    expect(dupKeyword("dup_person", [f("วิทยา", "L"), f("วิทยา", "M")])).toBe("รหัสซ้ำ คนละชื่อ คณะเดียวกัน คนละไซส์");
  });
});

describe("problemText", () => {
  const base = { outcome: "none", faculty: "วิทยา", idFaculty: "วิทยา", people: [] };
  it("no step numbers, only what happened", () => {
    expect(problemText({ ...base, result: "not_found" })).toBe("ไม่มีรหัสในระบบ");
    expect(problemText({ ...base, result: "wrong_faculty", idFaculty: "วิศวะ" })).toBe("มาผิดคณะ: สแกนที่โต๊ะ วิทยา แต่รหัสเป็นของคณะ วิศวะ");
    expect(problemText({ ...base, result: "dup_person", outcome: "cancel", people: [f("สถาปัต", "L"), f("วิทยา", "M")] })).toBe(
      "รหัสซ้ำ คนละชื่อ คนละคณะ คนละไซส์ → สตาฟกดยกเลิก",
    );
    expect(problemText({ ...base, result: "ok", outcome: "confirm_fail", outcomeDetail: "คนนี้รับเสื้อไปแล้ว" })).toBe("กดยืนยันแล้วไม่สำเร็จ (คนนี้รับเสื้อไปแล้ว)");
    expect(problemText({ ...base, result: "ok" })).toBe("ไม่ได้กดยืนยัน (อาจเน็ตหลุด / ปิดแอป / ลืมกด)");
    expect(problemText({ ...base, result: "dup_size", people: [f("วิทยา", "S")] })).not.toMatch(/ข้อ \d/);
  });
});

describe("closedState", () => {
  const ev = (at: string, action: string, reason?: string) => ({ at, action, who: "Staff SCI", reason });
  it("closed after the last scan", () => {
    expect(closedState([ev("2026-12-03T10:00:00Z", "case_close", "ไม่มารับ")], "2026-12-03T09:00:00Z")).toMatchObject({ reason: "ไม่มารับ" });
  });
  it("reopened, or scanned again after closing → open", () => {
    expect(closedState([ev("2026-12-03T10:00:00Z", "case_close"), ev("2026-12-03T10:05:00Z", "case_reopen")], "2026-12-03T09:00:00Z")).toBeNull();
    expect(closedState([ev("2026-12-03T10:00:00Z", "case_close")], "2026-12-03T11:00:00Z")).toBeNull();
    expect(closedState([], "2026-12-03T11:00:00Z")).toBeNull();
  });
});
