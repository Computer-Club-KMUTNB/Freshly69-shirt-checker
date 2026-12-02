"use client";

import { useState } from "react";
import Link from "next/link";
import { CheckCircle2, ChevronDown, Loader2, Phone, ScanLine } from "lucide-react";
import ResultSheet from "@/components/ResultSheet";
import { useSession } from "@/components/Shell";
import { api } from "@/lib/client";
import type { LookupResult } from "@/lib/rules";
import { fmtDateTime } from "@/lib/time";
import { useCached } from "@/lib/useCached";

interface PendingScan {
  studentId: string;
  name: string | null;
  phone: string | null;
  sizes: string[];
  result: string;
  scannedAt: string;
  faculty: string | null;
  who: string;
  scans: number;
  outcome: "cancel" | "confirm_fail" | "none";
  outcomeDetail: string | null;
}

const OUTCOME: Record<PendingScan["outcome"], { text: string; tone: string }> = {
  cancel: { text: "สตาฟกดยกเลิก / ✕ (ตั้งใจไม่แจก)", tone: "bg-gray-100 text-gray-700" },
  confirm_fail: { text: "กดยืนยันแล้วไม่สำเร็จ", tone: "bg-red-50 text-red-700" },
  none: { text: "ไม่มีการกดยืนยัน/ยกเลิก — อาจเน็ตหลุด หรือปิดแอปไปก่อน", tone: "bg-amber-50 text-amber-800" },
};

const tel = (p: string | null) => (p ?? "").replace(/[^\d+]/g, "");

/**
 * "สแกนแล้วยังไม่ยืนยัน": students whose scan said they could get a shirt but who have no handout.
 * Shows who scanned and what happened next, a call button, and "รับแล้ว" → the normal confirm sheet
 * (with its own ยืนยันแจก button) to record a handout that really happened.
 */
export default function PendingScans({ count }: { count?: number }) {
  const session = useSession();
  const { data, error, reload, loading } = useCached<PendingScan[]>("/api/pending-scans", { refreshMs: 30_000 });
  const [open, setOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [sheet, setSheet] = useState<{ lookup: LookupResult; faculty: string; key: number } | null>(null);
  const [msg, setMsg] = useState("");
  const n = data?.length ?? count ?? 0;

  async function markReceived(p: PendingScan) {
    if (!p.faculty) return;
    setBusyId(p.studentId);
    setMsg("");
    try {
      const lookup = await api<LookupResult>("/api/lookup", { body: { studentId: p.studentId, faculty: p.faculty, source: "search" } });
      setSheet({ lookup, faculty: p.faculty, key: Date.now() });
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className={`card flex flex-col gap-2 ${n ? "border-amber-300" : ""}`}>
      <button className="flex items-center justify-between gap-2 text-left" onClick={() => setOpen((o) => !o)}>
        <span className="flex items-center gap-1.5 text-sm font-bold text-amber-700">
          <ScanLine size={16} /> สแกนแล้วยังไม่ยืนยัน
          <span className={`ml-1 rounded-full px-2 py-0.5 text-xs ${n ? "bg-amber-500 text-white" : "bg-emerald-50 text-emerald-700"}`}>{data || count != null ? n : "…"}</span>
        </span>
        <span className="flex items-center gap-1 text-xs font-semibold text-brand-700">
          {open ? "ซ่อน" : "ดูรายชื่อ"} <ChevronDown size={14} className={`transition ${open ? "rotate-180" : ""}`} />
        </span>
      </button>
      {error && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {msg && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{msg}</p>}

      {open && (
        <div className="flex flex-col gap-2">
          {data && data.length === 0 && <p className="text-sm text-muted">ไม่มี — ทุกคนที่สแกนผ่านได้รับเสื้อแล้ว</p>}
          {(data ?? []).map((p) => (
            <div key={p.studentId} className="rounded-xl border border-line bg-white p-2.5 text-sm">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate font-semibold">{p.name ?? "-"}</div>
                  <div className="font-mono text-xs text-muted">{p.studentId} · คณะ {p.faculty ?? "-"}{" · "}<b className="font-sans text-ink">ไซส์ {p.sizes.length ? p.sizes.join(" / ") : "-"}</b></div>
                </div>
                {session?.role === "admin" && (
                  <Link href={`/admin?studentId=${p.studentId}`} className="shrink-0 text-xs font-semibold text-brand-700 underline">
                    ดูประวัติ
                  </Link>
                )}
              </div>
              <div className="mt-1 text-xs text-muted">
                สแกนล่าสุด {fmtDateTime(p.scannedAt)} โดย <b className="text-ink">{p.who}</b>
                {p.scans > 1 ? ` · สแกน ${p.scans} ครั้ง` : ""}
              </div>
              <div className={`mt-1.5 rounded-lg px-2 py-1 text-xs font-semibold ${OUTCOME[p.outcome].tone}`}>
                {OUTCOME[p.outcome].text}
                {p.outcomeDetail ? `: ${p.outcomeDetail}` : ""}
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {p.phone ? (
                  <a href={`tel:${tel(p.phone)}`} className="btn btn-soft py-2 text-sm">
                    <Phone size={15} /> {p.phone}
                  </a>
                ) : (
                  <span className="btn btn-ghost py-2 text-sm text-muted" aria-disabled>ไม่มีเบอร์</span>
                )}
                <button className="btn py-2 text-sm text-white bg-gradient-to-br from-emerald-500 to-emerald-600" disabled={busyId === p.studentId || !p.faculty} onClick={() => markReceived(p)}>
                  {busyId === p.studentId ? <Loader2 size={15} className="animate-spin" /> : <CheckCircle2 size={15} />} รับแล้ว
                </button>
              </div>
            </div>
          ))}
          <button className="self-end text-xs text-muted" onClick={reload}>{loading ? "กำลังโหลด..." : "รีเฟรช"}</button>
        </div>
      )}

      {sheet && (
        <ResultSheet
          key={sheet.key}
          lookup={sheet.lookup}
          faculty={sheet.faculty}
          note="ยืนยันว่าน้องได้รับเสื้อแล้ว? ตรวจชื่อ/ไซส์ แล้วกดยืนยันแจก"
          logCancel={false}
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
