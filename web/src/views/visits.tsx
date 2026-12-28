import { useState } from 'react';
import { DAY, HOUR, hourOf, startOfDay } from '../../../shared/time.ts';
import type { Visit } from '../../../shared/types.ts';
import { useCrm } from '../crm.tsx';
import { date, day, daysFromToday, plural, time, weekday } from '../format.ts';
import { Icon } from '../icons.tsx';
import { Avatar, Card, Head, LeadLink, PropertyLink } from '../ui.tsx';

const [FIRST, LAST] = [9, 20];
const ROW = 62;

/** Visits at the same time share the width of the day. */
function lanes(visits: Visit[]) {
  const placed: { visit: Visit; lane: number; group: number }[] = [];
  let group = -1;
  let end = 0;
  for (const visit of visits) {
    const at = Date.parse(visit.at);
    if (at >= end) group++;
    end = Math.max(at >= end ? 0 : end, at + HOUR);
    const busy = placed.filter((p) => p.group === group && Date.parse(p.visit.at) + HOUR > at);
    let lane = 0;
    while (busy.some((b) => b.lane === lane)) lane++;
    placed.push({ visit, lane, group });
  }
  return placed.map((p) => ({
    ...p,
    of: Math.max(...placed.filter((x) => x.group === p.group).map((x) => x.lane)) + 1,
  }));
}

export function Visits() {
  const { now, visits, open } = useCrm();
  const [week, setWeek] = useState(0);
  const from = startOfDay(now) + week * 7 * DAY;
  const days = Array.from({ length: 7 }, (_, i) => from + i * DAY);
  const on = (d: number) =>
    visits
      .filter((v) => v.status !== 'Cancelled' && startOfDay(Date.parse(v.at)) === d)
      .sort((a, b) => a.at.localeCompare(b.at));
  const waiting = visits
    .filter((v) => v.status === 'Scheduled' && Date.parse(v.at) < now)
    .sort((a, b) => a.at.localeCompare(b.at));
  const count = days.reduce((n, d) => n + on(d).length, 0);
  const place = (t: number) =>
    (Math.max(FIRST, Math.min(LAST - 1, (t - startOfDay(t)) / HOUR)) - FIRST) * ROW;

  return (
    <>
      <Head
        title="Site visits"
        note={`${plural(count, 'visit')} from ${date(days[0])} to ${date(days[6])}`}
      >
        <div className="segments">
          <button type="button" onClick={() => setWeek(week - 1)}>
            Earlier
          </button>
          <button type="button" aria-pressed={week === 0} onClick={() => setWeek(0)}>
            This week
          </button>
          <button type="button" onClick={() => setWeek(week + 1)}>
            Later
          </button>
        </div>
        <button type="button" className="primary" onClick={() => open({ kind: 'visitForm' })}>
          Schedule visit
        </button>
      </Head>
      {!!waiting.length && (
        <Card
          className="waiting"
          title="How did these go?"
          note="Record each one, and the next call is planned for you."
        >
          <ul className="rows">
            {waiting.map((v) => (
              <li key={v.id}>
                <span className="chip">
                  <Icon name="visits" size={18} />
                </span>
                <div className="row-main">
                  <span>
                    <LeadLink id={v.leadId} /> at <PropertyLink id={v.propertyId} />
                  </span>
                  <small>
                    {day(v.at)}, {time(v.at)}
                  </small>
                </div>
                <button type="button" onClick={() => open({ kind: 'outcome', visitId: v.id })}>
                  Record outcome
                </button>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <div className="card calendar">
        <div className="hours" aria-hidden="true">
          {Array.from({ length: LAST - FIRST }, (_, i) => (
            <span key={i} style={{ height: ROW }}>
              {(FIRST + i) % 12 || 12} {FIRST + i < 12 ? 'am' : 'pm'}
            </span>
          ))}
        </div>
        {days.map((d) => {
          const today = daysFromToday(d, now) === 0;
          return (
            <section key={d} className={today ? 'is-today' : ''}>
              <h2>
                {weekday(d)} <b>{date(d).split(' ')[0]}</b>
              </h2>
              <div style={{ '--row': `${ROW}px`, '--rows': LAST - FIRST } as React.CSSProperties}>
                {today && hourOf(now) >= FIRST && hourOf(now) < LAST && (
                  <i className="now" style={{ top: place(now) }} />
                )}
                {lanes(on(d)).map(({ visit, lane, of }) => (
                  <VisitBlock
                    key={visit.id}
                    visit={visit}
                    style={{
                      top: place(Date.parse(visit.at)) + 1,
                      left: `${(lane / of) * 100}%`,
                      width: `${100 / of}%`,
                    }}
                  />
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}

function VisitBlock({ visit, style }: { visit: Visit; style: React.CSSProperties }) {
  const { lead, property, agentName, open, now } = useCrm();
  const who = lead(visit.leadId)?.name;
  const state =
    visit.status === 'Scheduled' ? (Date.parse(visit.at) < now ? 'due' : 'ahead') : 'past';
  return (
    <button
      type="button"
      className={`visit ${state}`}
      style={style}
      title={`${who} at ${property(visit.propertyId)?.code} with ${agentName(visit.agentId)}`}
      onClick={() => open({ kind: 'visit', visitId: visit.id })}
    >
      <b>{who}</b>
      <span>
        {time(visit.at)}, {property(visit.propertyId)?.code}
      </span>
      <Avatar name={agentName(visit.agentId)} size={22} />
    </button>
  );
}
