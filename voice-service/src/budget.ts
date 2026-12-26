import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const DAY_MS = 24 * 60 * 60 * 1000;

export type BudgetCheck =
  { ok: true } | { ok: false; retryAfterSeconds: number; code?: 'guest_limit_reached' };

type BudgetState = {
  day: string;
  usedChars: number;
  guestChars?: Record<string, number>;
  /** Parte de usedChars gastada por quienes compraron un paquete. */
  paidChars?: number;
  /** Por paquete o regalo. Aparte de guestChars: una versión anterior lo ignora. */
  packChars?: Record<string, number>;
};
const PACK_SUBJECT = /^(pack|gift)_[a-z0-9]{8,32}$/;
export type GuestBudget = { subject: string; maxChars: number };

function utcDay(nowMs: number): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

/**
 * Global daily ceiling for paid HeyGen characters. Characters are reserved
 * before the provider call and never refunded, because a failed or aborted
 * request may still be billed. With a file path the counter survives machine
 * restarts; an unreadable file fails closed instead of resetting to zero.
 */
export class DailyCharBudget {
  private state: BudgetState;
  private failedClosed = false;

  constructor(
    private readonly maxCharsPerDay: number,
    private readonly filePath?: string,
    private readonly nowMs: () => number = Date.now,
    /** Letras del día que el uso gratuito no puede tocar. */
    private readonly reservedForPaid = 0,
  ) {
    this.state = { day: utcDay(this.nowMs()), usedChars: 0 };
    if (!filePath) return;
    try {
      const parsed = JSON.parse(readFileSync(filePath, 'utf8')) as unknown;
      const fields = parsed as Partial<BudgetState> | null;
      if (
        !fields ||
        typeof fields.day !== 'string' ||
        typeof fields.usedChars !== 'number' ||
        !Number.isInteger(fields.usedChars) ||
        fields.usedChars < 0 ||
        (fields.paidChars !== undefined &&
          (!Number.isInteger(fields.paidChars) ||
            fields.paidChars < 0 ||
            fields.paidChars > fields.usedChars)) ||
        (fields.packChars !== undefined &&
          (!fields.packChars ||
            typeof fields.packChars !== 'object' ||
            Array.isArray(fields.packChars) ||
            Object.entries(fields.packChars).some(
              ([subject, chars]) =>
                !PACK_SUBJECT.test(subject) || !Number.isInteger(chars) || chars < 0,
            ))) ||
        (fields.guestChars !== undefined &&
          (!fields.guestChars ||
            typeof fields.guestChars !== 'object' ||
            Array.isArray(fields.guestChars) ||
            Object.entries(fields.guestChars).some(
              ([subject, chars]) =>
                !/^guest_[A-Za-z0-9_-]{43}$/.test(subject) ||
                !Number.isInteger(chars) ||
                chars < 0,
            ) ||
            Object.values(fields.guestChars).reduce((sum, chars) => sum + chars, 0) >
              fields.usedChars))
      ) {
        this.failedClosed = true;
        return;
      }
      this.state = {
        day: fields.day,
        usedChars: fields.usedChars,
        ...(fields.guestChars ? { guestChars: fields.guestChars } : {}),
        ...(fields.paidChars ? { paidChars: fields.paidChars } : {}),
        ...(fields.packChars ? { packChars: fields.packChars } : {}),
      };
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') this.failedClosed = true;
    }
  }

  private remaining(state: BudgetState, paid: boolean): number {
    const total = this.maxCharsPerDay - state.usedChars;
    const freeUsed = state.usedChars - (state.paidChars ?? 0);
    const free = this.maxCharsPerDay - this.reservedForPaid - freeUsed;
    return Math.max(0, paid ? total : Math.min(total, free));
  }

  availableChars(guest?: GuestBudget, pack?: GuestBudget): number {
    if (this.failedClosed || this.maxCharsPerDay <= 0) return 0;
    const today = utcDay(this.nowMs());
    const state = this.state.day === today ? this.state : { day: today, usedChars: 0 };
    const paid = pack?.subject.startsWith('pack_') ?? false;
    const globalRemaining = this.remaining(state, paid);
    if (pack)
      return Math.min(
        globalRemaining,
        Math.max(0, pack.maxChars - (state.packChars?.[pack.subject] ?? 0)),
      );
    return guest
      ? Math.min(
          globalRemaining,
          Math.max(0, guest.maxChars - (state.guestChars?.[guest.subject] ?? 0)),
        )
      : globalRemaining;
  }

  reserve(chars: number, guest?: GuestBudget, pack?: GuestBudget): BudgetCheck {
    const now = this.nowMs();
    const paid = pack?.subject.startsWith('pack_') ?? false;
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((Math.floor(now / DAY_MS) * DAY_MS + DAY_MS - now) / 1000),
    );
    if (
      this.failedClosed ||
      this.maxCharsPerDay <= 0 ||
      !Number.isInteger(chars) ||
      chars <= 0
    ) {
      return { ok: false, retryAfterSeconds };
    }
    const today = utcDay(now);
    const current: BudgetState =
      this.state.day === today ? this.state : { day: today, usedChars: 0 };
    const used = current.usedChars;
    if (chars > this.remaining(current, paid)) {
      return { ok: false, retryAfterSeconds };
    }
    const guestChars = current.guestChars;
    const paidChars = (current.paidChars ?? 0) + (paid ? chars : 0);
    const guestUsed = guest ? (guestChars?.[guest.subject] ?? 0) : 0;
    if (
      guest &&
      (!/^guest_[A-Za-z0-9_-]{43}$/.test(guest.subject) ||
        guest.maxChars <= 0 ||
        guestUsed + chars > guest.maxChars)
    ) {
      return { ok: false, retryAfterSeconds, code: 'guest_limit_reached' };
    }
    const packUsed = pack ? (current.packChars?.[pack.subject] ?? 0) : 0;
    if (
      pack &&
      (!PACK_SUBJECT.test(pack.subject) || packUsed + chars > pack.maxChars)
    ) {
      return { ok: false, retryAfterSeconds };
    }
    // One atomic write reserves both ceilings. Keep the legacy global total.
    // Only daily HMAC identifiers and counts are stored; never IPs or scripts.
    const next: BudgetState = {
      day: today,
      usedChars: used + chars,
      ...(paidChars ? { paidChars } : {}),
      ...(current.packChars || pack
        ? {
            packChars: {
              ...current.packChars,
              ...(pack ? { [pack.subject]: packUsed + chars } : {}),
            },
          }
        : {}),
      ...(guestChars || guest
        ? {
            guestChars: {
              ...guestChars,
              ...(guest ? { [guest.subject]: guestUsed + chars } : {}),
            },
          }
        : {}),
    };
    if (this.filePath) {
      try {
        mkdirSync(dirname(this.filePath), { recursive: true });
        const tmp = `${this.filePath}.tmp`;
        writeFileSync(tmp, JSON.stringify(next), { mode: 0o600 });
        renameSync(tmp, this.filePath);
      } catch {
        this.failedClosed = true;
        return { ok: false, retryAfterSeconds };
      }
    }
    this.state = next;
    return { ok: true };
  }
}
