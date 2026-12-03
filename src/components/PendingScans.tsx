"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertTriangle, Ban, CheckCircle2, ChevronDown, Loader2, Phone, RotateCcw, Search, Settings2 } from "lucide-react";
import BottomSheet from "@/components/BottomSheet";
import ResultSheet from "@/components/ResultSheet";
import { useSession } from "@/components/Shell";
import { api } from "@/lib/client";
import type { LookupResult } from "@/lib/rules";
import { CLOSE_REASONS, NOT_ORDERED, RECEIVED, problemText } from "@/lib/problemtext";
import { fmtDateTime } from "@/lib/time";
import { useCached } from "@/lib/useCached";

interface Person {
  name: string;
  size: string;
  formFaculty: string;
  phone: string | null;
}

interface Problem {
  studentId: string;
  /** pending = could get a shirt, not confirmed · blocked = can't get one at the desk it was scanned at */
  kind: "pending" | "blocked";
  result: string;
  scannedAt: string;
  faculty: string | null; // desk it was scanned at
  idFaculty: string | null; // faculty the id belongs to
  who: string;
  scans: number;
  outcome: "cancel" | "confirm_fail" | "none";
  outcomeDetail: string | null;
  name: string | null;
  phone: string | null;
  sizes: string[];
  people: Person[];
  /** closed with จัดการ → ไม่มารับ / ไม่ได้สั่งเสื้อ; null = open */
  closed: { at: string; who: string; reason: string } | null;
}

type Tab = "follow" | "wrong" | "missing";

const tel = (p: string | null) => (p ?? "").replace(/[^\d+]/g, "");

/**
 * "ปัญหาที่พบ" (overview): everyone scanned who has no handout, in 3 tabs —
 * แจกไม่สำเร็จ (could get a shirt, not confirmed) · มาผิดคณะ · ไม่มีในระบบ.
 * Each card says what happened; "จัดการ" → รับเสื้อแล้ว (normal confirm sheet) or ไม่มารับ (closes the case,
 * logged as case_close; it moves to "จัดการแล้ว" where it can be reopened).
 */
export default function PendingScans({ count }: { count?: number }) {
  const session = useSession();
  const { data, error, reload, loading } = useCached<Problem[]>("/api/pending-scans", { refreshMs: 30_000 });
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<Tab>("follow");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [sheet, setSheet] = useState<{ lookup: LookupResult; faculty: string; key: number } | null>(null);
  const [msg, setMsg] = useState("");
  const [manage, setManage] = useState<Problem | null>(null);

  const inTab: Record<Tab, (p: Problem) => boolean> = {
    follow: (p) => p.kind === "pending",
    wrong: (p) => p.result === "wrong_faculty",
    missing: (p) => p.result === "not_found",
  };
  const pick = (t: Tab, closed: boolean) => (data ?? []).filter((p) => inTab[t](p) && !!p.closed === closed);
  const groups: Record<Tab, Problem[]> = { follow: pick("follow", false), wrong: pick("wrong", false), missing: pick("missing", false) };
  const closedGroups: Record<Tab, Problem[]> = { follow: pick("follow", true), wrong: pick("wrong", true), missing: pick("missing", true) };
  const n = data ? groups.follow.length : count ?? 0;
  const others = groups.wrong.length + groups.missing.length;
  const admin = session?.role === "admin";

  async function markReceived(p: Problem) {
    // record at the faculty the id belongs to (for มาผิดคณะ that's not the desk it was scanned at)
    const faculty = p.idFaculty ?? p.faculty;
    if (!faculty) return;
    setBusyId(p.studentId);
    setMsg("");
    try {
      const lookup = await api<LookupResult>("/api/lookup", { body: { studentId: p.studentId, faculty, source: "search" } });
      setSheet({ lookup, faculty, key: Date.now() });
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusyId(null);
    }
  }

  /** close (with a reason) or reopen a case; returns true when saved */
  async function setCase(p: Problem, op: "close" | "reopen", reason?: string): Promise<boolean> {
    setBusyId(p.studentId);
    setMsg("");
    try {
      await api("/api/pending-scans", { body: { studentId: p.studentId, op, reason } });
      reload();
      return true;
    } catch (e) {
      setMsg((e as Error).message);
      return false;
    } finally {
      setBusyId(null);
    }
  }

  const TABS: { key: Tab; label: string }[] = [
    { key: "follow", label: "แจกไม่สำเร็จ" },
    { key: "wrong", label: "มาผิดคณะ" },
    { key: "missing", label: "ไม่มีในระบบ" },
  ];

  return (
    <section className={`card flex flex-col gap-2 ${n ? "border-amber-300" : ""}`}>
      <button className="flex items-center justify-between gap-2 text-left" onClick={() => setOpen((o) => !o)}>
        <span className="flex flex-wrap items-center gap-1.5 text-sm font-bold text-amber-700">
          <AlertTriangle size={16} /> ปัญหาที่พบ
          <span className={`rounded-full px-2 py-0.5 text-xs ${n ? "bg-amber-500 text-white" : "bg-emerald-50 text-emerald-700"}`}>
            {data || count != null ? `แจกไม่สำเร็จ ${n}` : "…"}
          </span>
          {others > 0 && <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-semibold text-gray-600">อื่นๆ {others}</span>}
        </span>
        <span className="flex shrink-0 items-center gap-1 text-xs font-semibold text-brand-700">
          {open ? "ซ่อน" : "ดู"} <ChevronDown size={14} className={`transition ${open ? "rotate-180" : ""}`} />
        </span>
      </button>
      {error && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {msg && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{msg}</p>}

      {open && (
        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-3 gap-1 rounded-xl bg-gray-100 p-1">
            {TABS.map((t) => (
              <button
                key={t.key}
                onClick={() => setTab(t.key)}
                className={`rounded-lg px-1 py-1.5 text-xs font-semibold transition ${tab === t.key ? "bg-white text-ink shadow-sm" : "text-muted"}`}
              >
                {t.label} <span className={t.key === "follow" && groups.follow.length ? "text-amber-600" : ""}>({groups[t.key].length})</span>
              </button>
            ))}
          </div>

          {tab === "follow" && (
            <>
              <p className="text-xs text-muted">สแกนแล้วระบบบอกว่าแจกได้ แต่ยังไม่มีการยืนยันแจก</p>
              {data && groups.follow.length === 0 && <Empty text="ไม่มี — ทุกคนที่สแกนผ่านได้รับเสื้อแล้ว" />}
              {groups.follow.map((p) => (
                <Card key={p.studentId} p={p} admin={admin} busy={busyId === p.studentId} onManage={() => setManage(p)} tone="amber" />
              ))}
              <ClosedList items={closedGroups.follow} busyId={busyId} onReopen={(p) => setCase(p, "reopen")} />
            </>
          )}

          {tab === "wrong" && (
            <>
              <p className="text-xs text-muted">สแกนที่โต๊ะคณะอื่น ระบบไม่ให้แจก และยังไม่ได้ไปรับที่คณะของตัวเอง</p>
              {data && groups.wrong.length === 0 && <Empty text="ไม่มี" />}
              {groups.wrong.map((p) => (
                <Card
                  key={p.studentId}
                  p={p}
                  admin={admin}
                  busy={busyId === p.studentId}
                  onManage={() => setManage(p)}
                  tone="red"
                />
              ))}
              <ClosedList items={closedGroups.wrong} busyId={busyId} onReopen={(p) => setCase(p, "reopen")} />
            </>
          )}

          {tab === "missing" && (
            <>
              <div className="rounded-xl bg-brand-50/70 px-3 py-2 text-xs text-brand-800">
                <div className="font-semibold">สแกนแล้วไม่เจอรหัสนี้ในข้อมูลสั่งเสื้อ</div>
              </div>
              {data && groups.missing.length === 0 && <Empty text="ไม่มี" />}
              {groups.missing.length > 0 && (
                <ul className="flex flex-col divide-y divide-line rounded-xl border border-line bg-white px-2.5">
                  {groups.missing.map((p) => (
                    <li key={p.studentId} className="flex items-center justify-between gap-2 py-1.5 text-xs">
                      <div className="min-w-0">
                        <div className="font-mono font-semibold text-ink">{p.studentId}</div>
                        <div className="truncate text-muted">
                          {fmtDateTime(p.scannedAt)} · {p.faculty ?? "-"} · {p.who}
                          {p.scans > 1 ? ` · ${p.scans} ครั้ง` : ""}
                        </div>
                      </div>
                      <button className="btn btn-ghost shrink-0 px-2.5 py-1 text-xs" disabled={busyId === p.studentId} onClick={() => setManage(p)}>
                        <Settings2 size={13} /> จัดการ
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <Link href="/roster" className="btn btn-soft py-2 text-sm">
                <Search size={15} /> ไปค้นชื่อในหน้ารายชื่อ
              </Link>
              <ClosedList items={closedGroups.missing} busyId={busyId} onReopen={(p) => setCase(p, "reopen")} />
            </>
          )}

          <button className="self-end text-xs text-muted" onClick={reload}>{loading ? "กำลังโหลด..." : "รีเฟรช"}</button>
        </div>
      )}

      {manage && (
        <ManageSheet
          p={manage}
          busy={busyId === manage.studentId}
          onReceived={() => {
            const p = manage;
            setManage(null);
            markReceived(p);
          }}
          onClose={async (reason) => {
            if (await setCase(manage, "close", reason)) setManage(null);
          }}
          onCancel={() => setManage(null)}
        />
      )}

      {sheet && (
        <ResultSheet
          key={sheet.key}
          lookup={sheet.lookup}
          faculty={sheet.faculty}
          note="ยืนยันว่าน้องได้รับเสื้อแล้ว? ตรวจชื่อ/ไซส์ แล้วกดยืนยันแจก"
          logCancel={false}
          via="manage"
          onRelookup={async (id) => {
            const lookup = await api<LookupResult>("/api/lookup", { body: { studentId: id, faculty: sheet.faculty, source: "search" } });
            setSheet({ lookup, faculty: sheet.faculty, key: Date.now() });
          }}
          onDone={() => {
            setSheet(null);
            reload();
          }}
        />
      )}
    </section>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{text}</p>;
}

/** One student: what happened (bold), details, the names on this id, call + "รับแล้ว". */
function Card({
  p,
  admin,
  busy,
  onManage,
  tone,
}: {
  p: Problem;
  admin: boolean;
  busy: boolean;
  onManage: () => void;
  tone: "amber" | "red";
}) {
  const many = p.people.length > 1 && new Set(p.people.map((x) => x.name)).size > 1;
  return (
    <div className="rounded-xl border border-line bg-white p-2.5 text-sm">
      <div className={`rounded-lg px-2 py-1.5 ${tone === "red" ? "bg-red-50 text-red-800" : "bg-amber-50 text-amber-900"}`}>
        <div className="text-[13px] font-bold">{problemText(p)}</div>
      </div>

      <div className="mt-2 flex items-start justify-between gap-2">
        <div className="min-w-0">
          {!many && <div className="truncate font-semibold">{p.name ?? "-"}</div>}
          <div className="font-mono text-xs text-muted">
            {p.studentId} · คณะ {p.idFaculty ?? "-"}
            {!many && (
              <>
                {" · "}
                <b className="font-sans text-ink">ไซส์ {p.sizes.length ? p.sizes.join(" / ") : "-"}</b>
              </>
            )}
          </div>
        </div>
        {admin && (
          <Link href={`/admin?studentId=${p.studentId}`} className="shrink-0 text-xs font-semibold text-brand-700 underline">
            ดูประวัติ
          </Link>
        )}
      </div>

      {many && (
        <div className="mt-1.5 flex flex-col gap-1">
          {p.people.map((x, i) => {
            const otherForm = !!p.idFaculty && x.formFaculty !== p.idFaculty;
            return (
              <div key={i} className="rounded-lg border border-line px-2 py-1 text-xs">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="truncate font-semibold text-ink">
                    {i + 1}. {x.name}
                  </span>
                  <b className="shrink-0">ไซส์ {x.size}</b>
                </div>
                <div className="text-muted">
                  กรอกในฟอร์มคณะ {x.formFaculty}
                  {otherForm && <span className="ml-1 font-semibold text-red-700">· ไม่ตรงกับคณะของรหัส อาจกรอกรหัสผิด</span>}
                  {x.phone && (
                    <>
                      {" · "}
                      <a href={`tel:${tel(x.phone)}`} className="font-semibold text-brand-700 underline">
                        {x.phone}
                      </a>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="mt-1.5 text-[11px] text-muted">
        สแกนล่าสุด {fmtDateTime(p.scannedAt)} · โต๊ะ {p.faculty ?? "-"} · {p.who}
        {p.scans > 1 ? ` · สแกน ${p.scans} ครั้ง` : ""}
      </div>

      <div className="mt-2 grid grid-cols-2 gap-2">
        {many ? (
          <span className="btn btn-ghost py-2 text-xs text-muted" aria-disabled>
            โทรจากเบอร์ด้านบน
          </span>
        ) : p.phone ? (
          <a href={`tel:${tel(p.phone)}`} className="btn btn-soft py-2 text-sm">
            <Phone size={15} /> {p.phone}
          </a>
        ) : (
          <span className="btn btn-ghost py-2 text-sm text-muted" aria-disabled>
            ไม่มีเบอร์
          </span>
        )}
        <button
          className="btn btn-primary py-2 text-sm"
          disabled={busy}
          onClick={onManage}
        >
          {busy ? <Loader2 size={15} className="animate-spin" /> : <Settings2 size={15} />} จัดการ
        </button>
      </div>
    </div>
  );
}

/** "จัดการ": รับเสื้อแล้ว (normal confirm sheet) or close the case with a reason. */
function ManageSheet({
  p,
  busy,
  onReceived,
  onClose,
  onCancel,
}: {
  p: Problem;
  busy: boolean;
  onReceived: () => void;
  onClose: (reason: string) => void;
  onCancel: () => void;
}) {
  const missing = p.result === "not_found";
  const reasons: string[] = missing ? [NOT_ORDERED] : [...CLOSE_REASONS];
  const [reason, setReason] = useState<string | null>(null);
  const [other, setOther] = useState("");
  const finalReason = reason === "อื่นๆ" ? other.trim() : reason;
  const canReceive = !missing && !!(p.idFaculty ?? p.faculty);
  return (
    <BottomSheet onClose={busy ? undefined : onCancel}>
      <div className="flex flex-col gap-3">
        <div className="pr-10">
          {/* 2 different people on one id → don't pick a name here, the confirm sheet asks which one */}
          <h3 className="font-bold">จัดการ · {new Set(p.people.map((x) => x.name)).size > 1 ? `รหัสนี้มี ${p.people.length} ชื่อ` : p.name ?? p.studentId}</h3>
          <div className="font-mono text-xs text-muted">{p.studentId}</div>
        </div>

        {canReceive && (
          <button className="flex items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-left" disabled={busy} onClick={onReceived}>
            <CheckCircle2 size={22} className="shrink-0 text-emerald-600" />
            <span>
              <span className="block text-sm font-bold text-emerald-800">รับเสื้อแล้ว</span>
              <span className="block text-xs text-emerald-700">เปิดหน้ายืนยันแจก เลือกคน/ไซส์ แล้วกดยืนยันแจก</span>
            </span>
          </button>
        )}

        <div className="rounded-2xl border border-line px-3.5 py-3">
          <div className="flex items-center gap-2 text-sm font-bold">
            <Ban size={18} className="text-gray-500" /> {missing ? "ปิดรายการ" : "ไม่มารับ (ปิดเรื่อง)"}
          </div>
          <div className="mt-0.5 text-xs text-muted">ย้ายไปอยู่ &quot;จัดการแล้ว&quot; ไม่นับในตัวเลข · เปิดเรื่องใหม่ได้ภายหลัง</div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {[...reasons, "อื่นๆ"].map((r) => (
              <button key={r} type="button" className={`chip px-3 py-1.5 text-xs ${reason === r ? "chip-on" : ""}`} onClick={() => setReason(r)}>
                {r}
              </button>
            ))}
          </div>
          {reason === "อื่นๆ" && <input className="input-sm mt-2" maxLength={100} value={other} onChange={(e) => setOther(e.target.value)} placeholder="พิมพ์เหตุผล" />}
          <button className="btn btn-ghost mt-2 w-full py-2 text-sm" disabled={busy || !finalReason} onClick={() => finalReason && onClose(finalReason)}>
            {busy ? <Loader2 size={15} className="animate-spin" /> : <Ban size={15} />} ปิดเรื่อง{finalReason ? `: ${finalReason}` : ""}
          </button>
        </div>
      </div>
    </BottomSheet>
  );
}

/** Closed cases of one tab, folded; each can be reopened. */
function ClosedList({ items, busyId, onReopen }: { items: Problem[]; busyId: string | null; onReopen: (p: Problem) => void }) {
  const [open, setOpen] = useState(false);
  // always shown (also at 0) so staff know where closed cases go
  if (!items.length) return <div className="rounded-xl border border-dashed border-line px-2.5 py-2 text-xs font-semibold text-muted">จัดการแล้ว (0)</div>;
  return (
    <div className="rounded-xl border border-dashed border-line px-2.5 py-2 text-xs">
      <button className="flex w-full items-center justify-between font-semibold text-muted" onClick={() => setOpen((o) => !o)}>
        จัดการแล้ว ({items.length}) <ChevronDown size={14} className={`transition ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <ul className="mt-1.5 flex flex-col divide-y divide-line">
          {items.map((p) => (
            <li key={p.studentId} className="flex items-center justify-between gap-2 py-1.5">
              <div className="min-w-0">
                <div className="truncate font-semibold text-ink">{p.name ?? p.studentId}</div>
                <div className="truncate text-muted">
                  {p.name ? `${p.studentId} · ` : ""}
                  {p.closed?.reason} · {p.closed?.who} · {p.closed ? fmtDateTime(p.closed.at) : ""}
                </div>
              </div>
              {p.closed?.reason.startsWith(RECEIVED) ? (
                // handed out: undo it with แก้ไข on the scan screen, not here
                <span className="shrink-0 rounded-lg bg-emerald-50 px-2 py-1 font-semibold text-emerald-700">
                  <CheckCircle2 size={13} className="mr-0.5 inline" /> แจกแล้ว
                </span>
              ) : (
                <button className="btn btn-ghost shrink-0 px-2.5 py-1 text-xs" disabled={busyId === p.studentId} onClick={() => onReopen(p)}>
                  <RotateCcw size={13} /> เปิดเรื่องใหม่
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
