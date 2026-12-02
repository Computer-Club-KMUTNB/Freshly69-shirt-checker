// Several PINs per role, each can be switched off or deleted; a session only stays valid while the
// PIN it was opened with is still on. Pure (only node:crypto) → unit-tested in pins.test.ts.
import { randomUUID } from "node:crypto";
import { constantTimeEqual, dailyPin, decryptPin, encryptPin, hashPin, isSixDigits, verifyPin } from "./pin";
import { isOpen, type Schedule } from "./time";

export type Role = "admin" | "staff";

export interface PinEntry {
  id: string;
  /** Who uses it, e.g. "บอส" or "ทีม A" — shown in the header and written to every log line. */
  label: string;
  hash: string; // scrypt "salt:hash" — what unlock checks
  /** AES-GCM encrypted PIN so an admin can reveal it (missing on PINs created before this feature). */
  enc?: string;
  createdAt: string;
  enabled?: boolean; // undefined = on
  /** Staff only: the PIN works only on these days / hours (undefined or enabled:false = any time). */
  schedule?: Schedule;
}

/**
 * The ADMIN_PIN / STAFF_PIN from Vercel env can't be deleted (owner's decision), only switched off.
 * "removed" is a legacy value from when deleting was allowed — it is read as "off", so the PIN shows
 * up in the list again (switched off) and can be switched back on.
 */
export type EnvPinState = "on" | "off" | "removed";

export interface PinSettings {
  adminPins: PinEntry[];
  staffPins: PinEntry[];
  staffPinDaily: boolean;
  envPins?: { admin?: EnvPinState; staff?: EnvPinState };
  /** Custom names for the two Vercel env PINs (default: ENV_LABEL). */
  envLabels?: { admin?: string; staff?: string };
  /** Open/close schedule for the Vercel env PINs (staff only). */
  envSchedules?: { admin?: Schedule; staff?: Schedule };
}

export interface PinEnv {
  adminPin?: string;
  staffPin?: string;
  secret: string;
  today: string; // YYYY-MM-DD (Bangkok)
  /** For PIN schedules; default = now. */
  now?: Date;
}

export interface PinMatch {
  role: Role;
  label: string | null;
  /** Stored in the session; checked on every request so a removed / switched-off PIN logs people out. */
  pinId: string;
}

/** Each check costs one scrypt (~30–50 ms), so keep the lists short. */
export const MAX_PINS_PER_ROLE = 10;

export const ENV_ID = { admin: "env:admin", staff: "env:staff" } as const;
export const ENV_LABEL = { admin: "รหัสตั้งต้น (ADMIN_PIN ใน Vercel)", staff: "รหัสตั้งต้น (STAFF_PIN ใน Vercel)" } as const;

const on = (p: PinEntry) => p.enabled !== false;
/** Name shown for a Vercel env PIN: the admin's custom name, else the default. */
export const envLabel = (s: PinSettings, role: Role) => s.envLabels?.[role]?.trim() || ENV_LABEL[role];
const envMatchLabel = (s: PinSettings, role: Role) => s.envLabels?.[role]?.trim() || null;
const envState = (s: PinSettings, role: Role): "on" | "off" => (s.envPins?.[role] === "removed" ? "off" : s.envPins?.[role] ?? "on");
const envValue = (env: PinEnv, role: Role) => (role === "admin" ? env.adminPin : env.staffPin);
const envUsable = (s: PinSettings, env: PinEnv, role: Role) => {
  const v = envValue(env, role);
  return !!v && isSixDigits(v) && envState(s, role) === "on";
};
const list = (s: PinSettings, role: Role) => (role === "admin" ? s.adminPins : s.staffPins);

/** Which role (and which PIN) does this PIN unlock? Admin PINs are checked first. */
export function matchPin(pin: string, s: PinSettings, env: PinEnv): PinMatch | null {
  if (!isSixDigits(pin)) return null;
  for (const p of s.adminPins) if (on(p) && verifyPin(pin, p.hash)) return { role: "admin", label: p.label, pinId: p.id };
  if (envUsable(s, env, "admin") && constantTimeEqual(pin, env.adminPin!)) return { role: "admin", label: envMatchLabel(s, "admin"), pinId: ENV_ID.admin };
  if (s.staffPinDaily) {
    return constantTimeEqual(pin, dailyPin(env.secret, env.today)) ? { role: "staff", label: null, pinId: `daily:${env.today}` } : null;
  }
  for (const p of s.staffPins) if (on(p) && verifyPin(pin, p.hash)) return { role: "staff", label: p.label, pinId: p.id };
  if (envUsable(s, env, "staff") && constantTimeEqual(pin, env.staffPin!)) return { role: "staff", label: envMatchLabel(s, "staff"), pinId: ENV_ID.staff };
  return null;
}

/** The open/close schedule set on one PIN (undefined = no limit). */
export function pinSchedule(role: Role, pinId: string, s: PinSettings): Schedule | undefined {
  if (pinId === ENV_ID[role]) return s.envSchedules?.[role];
  return list(s, role).find((p) => p.id === pinId)?.schedule;
}

/** Is this PIN inside its own open hours right now? Only staff PINs are limited (admins never get locked out). */
export function pinOpenNow(role: Role, pinId: string, s: PinSettings, now = new Date()): boolean {
  if (role !== "staff") return true;
  const sc = pinSchedule(role, pinId, s);
  return !sc || isOpen(sc, now);
}

/** Is the PIN a session was opened with still allowed? (false → the user is logged out) */
export function pinStillValid(role: Role, pinId: string | undefined, s: PinSettings, env: PinEnv): boolean {
  return pinOnNow(role, pinId, s, env) && pinOpenNow(role, pinId!, s, env.now);
}

function pinOnNow(role: Role, pinId: string | undefined, s: PinSettings, env: PinEnv): boolean {
  if (!pinId) return false; // sessions from before per-PIN tracking
  if (pinId.startsWith("daily:")) return role === "staff" && s.staffPinDaily && pinId === `daily:${env.today}`;
  if (pinId === ENV_ID.admin) return role === "admin" && envUsable(s, env, "admin");
  if (pinId === ENV_ID.staff) return role === "staff" && !s.staffPinDaily && envUsable(s, env, "staff");
  if (role === "staff" && s.staffPinDaily) return false;
  return list(s, role).some((p) => p.id === pinId && on(p));
}

/** Validate + create a list entry. Throws a Thai message (shown to the admin). */
export function newPin(role: Role, pin: string, label: string, s: PinSettings, env: PinEnv): PinEntry {
  if (!isSixDigits(pin)) throw new Error("รหัสต้องเป็นตัวเลข 6 หลัก");
  const name = label.trim().slice(0, 30);
  if (!name) throw new Error("ใส่ชื่อว่ารหัสนี้ของใคร / ใช้ที่ไหน");
  if (list(s, role).length >= MAX_PINS_PER_ROLE) throw new Error(`เพิ่มได้สูงสุด ${MAX_PINS_PER_ROLE} รหัสต่อประเภท`);
  if ([...s.adminPins, ...s.staffPins].some((p) => verifyPin(pin, p.hash))) throw new Error("รหัสนี้มีอยู่แล้ว ใช้รหัสอื่น");
  for (const r of ["admin", "staff"] as const) {
    if (envValue(env, r) === pin) throw new Error("รหัสนี้ซ้ำกับรหัสตั้งต้นใน Vercel ใช้รหัสอื่น");
  }
  if (constantTimeEqual(pin, dailyPin(env.secret, env.today))) throw new Error("รหัสนี้ตรงกับรหัสสตาฟรายวัน ใช้รหัสอื่น");
  return { id: randomUUID(), label: name, hash: hashPin(pin), enc: encryptPin(pin, env.secret), createdAt: new Date().toISOString(), enabled: true };
}

/** How many admin PINs can still unlock — never let this reach 0 (the admin would be locked out). */
export function usableAdminPins(s: PinSettings, env: PinEnv): number {
  return s.adminPins.filter(on).length + (envUsable(s, env, "admin") ? 1 : 0);
}

export interface PublicPin {
  id: string;
  label: string;
  createdAt: string | null;
  enabled: boolean;
  env: boolean;
  /** false for old PINs saved only as a hash */
  revealable: boolean;
  /** open/close schedule (staff), null = any time */
  schedule: Schedule | null;
}

/** What the settings page shows. Never includes hashes. The env PIN (when set in Vercel) always appears first. */
export function publicPins(role: Role, s: PinSettings, env: PinEnv): PublicPin[] {
  const out: PublicPin[] = [];
  const v = envValue(env, role);
  if (v && isSixDigits(v)) {
    out.push({ id: ENV_ID[role], label: envLabel(s, role), createdAt: null, enabled: envState(s, role) === "on", env: true, revealable: true, schedule: s.envSchedules?.[role] ?? null });
  }
  for (const p of list(s, role)) out.push({ id: p.id, label: p.label, createdAt: p.createdAt, enabled: on(p), env: false, revealable: !!p.enc, schedule: p.schedule ?? null });
  return out;
}

/** The PIN itself, for the admin's "show" button. null = not stored in a recoverable form. */
export function revealPin(role: Role, id: string, s: PinSettings, env: PinEnv): string | null {
  if (id === ENV_ID[role]) {
    const v = envValue(env, role);
    return v && isSixDigits(v) ? v : null;
  }
  const p = list(s, role).find((x) => x.id === id);
  return p?.enc ? decryptPin(p.enc, env.secret) : null;
}

export const MAX_LABEL = 30;

/** Rename a PIN (list entry or Vercel env PIN). Returns the settings fields to save. Throws a Thai message. */
export function renamePin(role: Role, id: string, label: string, s: PinSettings): Partial<PinSettings> {
  const name = label.trim().slice(0, MAX_LABEL);
  if (!name) throw new Error("ใส่ชื่อรหัส");
  if (id === ENV_ID[role]) return { envLabels: { ...s.envLabels, [role]: name } };
  const l = list(s, role);
  if (!l.some((p) => p.id === id)) throw new Error("ไม่พบรหัสนี้");
  const updated = l.map((p) => (p.id === id ? { ...p, label: name } : p));
  return role === "admin" ? { adminPins: updated } : { staffPins: updated };
}

/** Set / clear one staff PIN's open hours. Returns the settings fields to save. Throws a Thai message. */
export function setPinSchedule(role: Role, id: string, schedule: Schedule | null, s: PinSettings): Partial<PinSettings> {
  if (role !== "staff") throw new Error("ตั้งเวลาได้เฉพาะรหัสสตาฟ");
  const sc = schedule?.enabled ? schedule : undefined;
  if (id === ENV_ID[role]) return { envSchedules: { ...s.envSchedules, [role]: sc } };
  const l = list(s, role);
  if (!l.some((p) => p.id === id)) throw new Error("ไม่พบรหัสนี้");
  return { staffPins: l.map((p) => (p.id === id ? { ...p, schedule: sc } : p)) };
}

/** Current name of the PIN a session was opened with (so a rename shows up without logging in again). */
export function currentPinLabel(role: Role, pinId: string | undefined, s: PinSettings): string | null {
  if (!pinId || pinId.startsWith("daily:")) return null;
  if (pinId === ENV_ID[role]) return envMatchLabel(s, role);
  return list(s, role).find((p) => p.id === pinId)?.label ?? null;
}
