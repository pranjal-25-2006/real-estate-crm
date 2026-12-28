/** The agency works in one time zone. India has no daylight saving, so a fixed offset is exact. */
export const TIME_ZONE = 'Asia/Kolkata';
const OFFSET = 5.5 * 3_600_000;
export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;

/** Start of the agency's calendar day that contains the instant, as epoch ms. */
export const startOfDay = (t: number) => Math.floor((t + OFFSET) / DAY) * DAY - OFFSET;

/** An instant `days` calendar days from `t`, at a given hour on the agency's clock. */
export const atHour = (t: number, days: number, hour: number) =>
  startOfDay(t) + days * DAY + hour * HOUR;

/** Weekday on the agency's calendar, 0 for Monday, and the hour on its clock. */
export const weekdayOf = (t: number) => (Math.floor((t + OFFSET) / DAY) + 3) % 7;
export const hourOf = (t: number) => Math.floor((t - startOfDay(t)) / HOUR);

/** 'YYYY-MM' on the agency's calendar. */
export const monthKey = (t: number) => new Date(t + OFFSET).toISOString().slice(0, 7);

/** Value for <input type="datetime-local">, and back. */
export const toLocalInput = (t: number) => new Date(t + OFFSET).toISOString().slice(0, 16);
export const fromLocalInput = (value: string) => new Date(`${value}:00+05:30`).toISOString();

export const iso = (t: number) => new Date(t).toISOString();
