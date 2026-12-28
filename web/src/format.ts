import { DAY, startOfDay, TIME_ZONE } from '../../shared/time.ts';
import type { Property } from '../../shared/types.ts';

const trim = (n: number, places: number) => String(Number(n.toFixed(places)));

/** Rupees the way property is quoted in India: lakh (1,00,000) and crore (1,00,00,000). */
export const money = (n: number) =>
  n >= 1e7 ? `₹${trim(n / 1e7, 2)} Cr` : n >= 1e5 ? `₹${trim(n / 1e5, 1)} L` : `₹${n}`;

const formatter = (options: Intl.DateTimeFormatOptions) => {
  const f = new Intl.DateTimeFormat('en-IN', { timeZone: TIME_ZONE, ...options });
  return (t: string | number) => f.format(new Date(t));
};
/** A phone number in the form WhatsApp accepts: digits only, with the country code. */
export const waNumber = (phone: string) => {
  const digits = phone.replace(/\D/g, '').replace(/^0+/, '');
  return digits.length === 10 ? `91${digits}` : digits;
};

export const time = formatter({ hour: 'numeric', minute: '2-digit' });
export const date = formatter({ day: 'numeric', month: 'short' });
export const fullDate = formatter({ day: 'numeric', month: 'short', year: 'numeric' });
export const weekday = formatter({ weekday: 'short' });
export const longDay = formatter({ weekday: 'long', day: 'numeric', month: 'long' });

export const daysFromToday = (t: string | number, now = Date.now()) =>
  Math.round((startOfDay(+new Date(t)) - startOfDay(now)) / DAY);

export function day(t: string | number) {
  const d = daysFromToday(t);
  if (d === 0) return 'Today';
  if (d === 1) return 'Tomorrow';
  if (d === -1) return 'Yesterday';
  if (d > 0 && d < 7) return weekday(t);
  return date(t);
}
export const ago = (t: string) => {
  const d = -daysFromToday(t);
  return d <= 0 ? 'Today' : d === 1 ? 'Yesterday' : `${d} days ago`;
};

/** For the middle of a sentence. */
export const inText = (words: string) =>
  words.replace(/^(Today|Tomorrow|Yesterday)/, (w) => w.toLowerCase());

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export const describe = (p: Pick<Property, 'bhk' | 'type' | 'area'>) =>
  `${p.bhk ? `${p.bhk} BHK ` : ''}${p.bhk ? p.type.toLowerCase() : p.type}, ${p.area.toLocaleString('en-IN')} sq ft`;
