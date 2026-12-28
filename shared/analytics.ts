import { isContact } from './rules.ts';
import type { Store } from './store.ts';
import { DAY, HOUR, hourOf, monthKey, weekdayOf } from './time.ts';
import {
  LOST_REASONS,
  PROPERTY_STATUSES,
  SOURCES,
  STAGES,
  type Analytics,
  type Kpi,
} from './types.ts';

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

/**
 * Funnel, sources, lost reasons and speed follow the cohort of leads *created* in the period.
 * Visits, bookings and value count what *happened* in the period, whenever the lead arrived.
 */
export function computeAnalytics(
  store: Store,
  days: number,
  agentId: string | null,
  now: number,
): Analytics {
  const mine = <T extends { agentId: string }>(rows: T[]) =>
    agentId ? rows.filter((r) => r.agentId === agentId) : rows;
  const leads = mine(store.all('leads'));
  const visits = mine(store.all('visits')).filter((v) => v.status === 'Done');
  const booked = leads.filter((l) => l.bookedAt);

  const from = now - days * DAY;
  const within = (at: string | null, start: number, end: number) =>
    !!at && Date.parse(at) > start && Date.parse(at) <= end;
  const compare = <T>(rows: T[], at: (r: T) => string | null, value: (r: T) => number): Kpi => ({
    now: sum(rows.filter((r) => within(at(r), from, now)).map(value)),
    before: sum(rows.filter((r) => within(at(r), from - days * DAY, from)).map(value)),
  });

  const cohort = leads.filter((l) => within(l.createdAt, from, now));
  const recentBookings = booked.filter((l) => within(l.bookedAt, from, now));
  const recentVisits = visits.filter((v) => within(v.at, from, now));

  const firstContact = new Map<string, number>();
  for (const a of store.all('activities')) {
    if (!isContact(a)) continue;
    const t = Date.parse(a.at);
    if (t < (firstContact.get(a.leadId) ?? Infinity)) firstContact.set(a.leadId, t);
  }

  const slice = (at: string) =>
    Math.min(11, Math.floor(((Date.parse(at) - from) / (days * DAY)) * 12));
  const trend = Array.from({ length: 12 }, () => ({ leads: 0, visits: 0, bookings: 0, value: 0 }));
  for (const l of cohort) trend[slice(l.createdAt)].leads++;
  for (const v of recentVisits) trend[slice(v.at)].visits++;
  for (const l of recentBookings) {
    trend[slice(l.bookedAt!)].bookings++;
    trend[slice(l.bookedAt!)].value += l.dealValue ?? 0;
  }

  const arrivals = Array.from({ length: 7 }, () => Array<number>(12).fill(0));
  for (const l of cohort) {
    const t = Date.parse(l.createdAt);
    arrivals[weekdayOf(t)][hourOf(t) >> 1]++;
  }

  const isClosed = (l: (typeof leads)[number]) => l.stage === 'Booked' || l.stage === 'Lost';
  const months: Analytics['months'] = [];
  const [year, month] = monthKey(now).split('-').map(Number);
  for (let back = 11; back >= 0; back--) {
    const key = new Date(Date.UTC(year, month - 1 - back, 1)).toISOString().slice(0, 7);
    const openThen = leads.filter(
      (l) =>
        monthKey(Date.parse(l.createdAt)) <= key &&
        !(isClosed(l) && monthKey(Date.parse(l.stageAt)) <= key),
    );
    const rows = booked.filter((l) => monthKey(Date.parse(l.bookedAt!)) === key);
    months.push({
      month: key,
      value: sum(rows.map((l) => l.dealValue ?? 0)),
      bookings: rows.length,
      leads: leads.filter((l) => monthKey(Date.parse(l.createdAt)) === key).length,
      open: sum(openThen.map((l) => l.budgetMax)),
    });
  }

  const daysToBook = recentBookings.map(
    (l) => (Date.parse(l.bookedAt!) - Date.parse(l.createdAt)) / DAY,
  );
  const properties = store.all('properties');

  return {
    days,
    trend,
    arrivals,
    kpis: {
      leads: compare(
        leads,
        (l) => l.createdAt,
        () => 1,
      ),
      visits: compare(
        visits,
        (v) => v.at,
        () => 1,
      ),
      bookings: compare(
        booked,
        (l) => l.bookedAt,
        () => 1,
      ),
      value: compare(
        booked,
        (l) => l.bookedAt,
        (l) => l.dealValue ?? 0,
      ),
    },
    medianFirstContactHours: median(
      cohort
        .filter((l) => firstContact.has(l.id))
        .map((l) => (firstContact.get(l.id)! - Date.parse(l.createdAt)) / HOUR),
    ),
    averageDaysToBook: daysToBook.length ? sum(daysToBook) / daysToBook.length : null,
    funnel: STAGES.slice(0, 6).map((stage, i) => ({
      stage,
      count: cohort.filter((l) => l.furthest >= i).length,
    })),
    months,
    sources: SOURCES.map((source) => {
      const rows = cohort.filter((l) => l.source === source);
      return { source, leads: rows.length, booked: rows.filter((l) => l.bookedAt).length };
    }).sort((a, b) => b.leads - a.leads),
    agents: store
      .all('agents')
      .filter((a) => !agentId || a.id === agentId)
      .map((a) => {
        const wins = recentBookings.filter((l) => l.agentId === a.id);
        return {
          agentId: a.id,
          leads: cohort.filter((l) => l.agentId === a.id).length,
          visits: recentVisits.filter((v) => v.agentId === a.id).length,
          bookings: wins.length,
          value: sum(wins.map((l) => l.dealValue ?? 0)),
        };
      })
      .sort((a, b) => b.value - a.value),
    lostReasons: LOST_REASONS.map((reason) => ({
      reason,
      count: cohort.filter((l) => l.stage === 'Lost' && l.lostReason === reason).length,
    })).sort((a, b) => b.count - a.count),
    demand: [...new Set(properties.map((p) => p.locality))]
      .map((locality) => ({
        locality,
        buyers: leads.filter((l) => !isClosed(l) && l.localities.includes(locality)).length,
        available: properties.filter((p) => p.locality === locality && p.status === 'Available')
          .length,
      }))
      .sort((a, b) => b.buyers - a.buyers),
    inventory: PROPERTY_STATUSES.map((status) => {
      const rows = properties.filter((p) => p.status === status);
      return { status, count: rows.length, value: sum(rows.map((p) => p.price)) };
    }),
  };
}
