import { useState } from 'react';
import { DAY, startOfDay } from '../../../shared/time.ts';
import type { Visit } from '../../../shared/types.ts';
import { useCrm } from '../crm.tsx';
import { date, day, daysFromToday, plural, time, weekday } from '../format.ts';
import { LeadLink, PropertyLink } from '../ui.tsx';

export function Visits() {
  const { now, visits, open } = useCrm();
  const [week, setWeek] = useState(0);
  const from = startOfDay(now) + week * 7 * DAY;
  const days = Array.from({ length: 7 }, (_, i) => from + i * DAY);
  const waiting = visits
    .filter((v) => v.status === 'Scheduled' && Date.parse(v.at) < now)
    .sort((a, b) => a.at.localeCompare(b.at));
  const count = visits.filter(
    (v) => v.status !== 'Cancelled' && days.some((d) => startOfDay(Date.parse(v.at)) === d),
  ).length;

  return (
    <>
      <header className="head">
        <div>
          <h1>Site visits</h1>
          <p>
            {plural(count, 'visit')} from {date(days[0])} to {date(days[6])}.
          </p>
        </div>
        <div className="filters">
          <button type="button" onClick={() => setWeek(week - 1)}>
            Earlier
          </button>
          <button type="button" disabled={week === 0} onClick={() => setWeek(0)}>
            Today
          </button>
          <button type="button" onClick={() => setWeek(week + 1)}>
            Later
          </button>
          <button type="button" className="primary" onClick={() => open({ kind: 'visitForm' })}>
            Schedule visit
          </button>
        </div>
      </header>
      {!!waiting.length && (
        <section className="waiting">
          <h2>How did these go?</h2>
          <ul className="rows">
            {waiting.map((v) => (
              <li key={v.id}>
                <div className="row-main">
                  <span>
                    <LeadLink id={v.leadId} /> at <PropertyLink id={v.propertyId} />
                  </span>
                  <small>
                    {day(v.at)}, {time(v.at)}
                  </small>
                </div>
                <div className="row-actions">
                  <button type="button" onClick={() => open({ kind: 'outcome', visitId: v.id })}>
                    Record outcome
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="week">
        {days.map((d) => (
          <section key={d} className={daysFromToday(d, now) === 0 ? 'is-today' : ''}>
            <h2>
              {weekday(d)} <small>{date(d)}</small>
            </h2>
            {visits
              .filter((v) => v.status !== 'Cancelled' && startOfDay(Date.parse(v.at)) === d)
              .sort((a, b) => a.at.localeCompare(b.at))
              .map((v) => (
                <VisitCard key={v.id} visit={v} />
              ))}
          </section>
        ))}
      </div>
    </>
  );
}

function VisitCard({ visit }: { visit: Visit }) {
  const { now, open, act, agentName, me } = useCrm();
  const ahead = visit.status === 'Scheduled' && Date.parse(visit.at) >= now;
  return (
    <article className={visit.status === 'Scheduled' ? 'visit' : 'visit past'}>
      <time>{time(visit.at)}</time>
      <LeadLink id={visit.leadId} />
      <span>
        <PropertyLink id={visit.propertyId} />
      </span>
      {me.role === 'manager' && <span>{agentName(visit.agentId)}</span>}
      {visit.status === 'Done' && <span>Interest {visit.interest} of 5</span>}
      {visit.status === 'No-show' && <span>No-show</span>}
      {ahead && (
        <span className="pair">
          <button
            type="button"
            className="link"
            onClick={() => open({ kind: 'visitForm', visitId: visit.id })}
          >
            Move
          </button>
          <button
            type="button"
            className="link"
            onClick={() =>
              open({
                kind: 'confirm',
                title: 'Cancel this visit?',
                text: 'The time is freed for the agent. The lead keeps its stage.',
                action: 'Cancel visit',
                run: () =>
                  act(
                    'POST',
                    `/visits/${visit.id}/close`,
                    { status: 'Cancelled' },
                    'Visit cancelled',
                  ),
              })
            }
          >
            Cancel
          </button>
        </span>
      )}
    </article>
  );
}
