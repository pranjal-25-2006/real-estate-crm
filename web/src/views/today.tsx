import { DAY } from '../../../shared/time.ts';
import { useCrm } from '../crm.tsx';
import { ago, daysFromToday, longDay, money, plural, time } from '../format.ts';
import { Band, Empty, LeadLink, PropertyLink } from '../ui.tsx';
import { FollowUpRow } from './follow-ups.tsx';

export function Today() {
  const { now, leads, visits, followUps, property, agentName, open } = useCrm();
  const todays = visits
    .filter((v) => v.status !== 'Cancelled' && daysFromToday(v.at, now) === 0)
    .sort((a, b) => a.at.localeCompare(b.at));
  const due = followUps
    .filter((f) => !f.doneAt && daysFromToday(f.dueAt, now) <= 0)
    .sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  const late = due.filter((f) => Date.parse(f.dueAt) < now).length;
  const quiet = leads
    .filter(
      (l) =>
        l.stage !== 'Booked' &&
        l.stage !== 'Lost' &&
        l.score.band !== 'Cold' &&
        now - Date.parse(l.lastContactAt ?? l.createdAt) > 7 * DAY,
    )
    .sort((a, b) => b.score.value - a.score.value)
    .slice(0, 6);

  return (
    <>
      <header className="head">
        <div>
          <h1>
            {todays.length ? plural(todays.length, 'site visit') : 'No site visits'} and{' '}
            {plural(due.length, 'follow-up')} today
          </h1>
          <p>
            {longDay(now)}.{' '}
            {late ? `${plural(late, 'follow-up')} already late.` : 'Nothing is late.'}
          </p>
        </div>
      </header>
      <div className="today">
        <section className="schedule">
          <h2>Site visits</h2>
          {!todays.length && <Empty>No visits today. Schedule one from any lead.</Empty>}
          <ol>
            {todays.map((v) => {
              const p = property(v.propertyId)!;
              const past = Date.parse(v.at) < now;
              return (
                <li key={v.id}>
                  <time>{time(v.at)}</time>
                  <div>
                    <LeadLink id={v.leadId} />
                    <span>
                      <PropertyLink id={p.id} />, {p.locality}, {money(p.price)}
                    </span>
                    <span>{agentName(v.agentId)}</span>
                    {v.status !== 'Scheduled' ? (
                      <span>
                        {v.status === 'Done' ? `Done, interest ${v.interest} of 5` : v.status}
                      </span>
                    ) : (
                      past && (
                        <button
                          type="button"
                          onClick={() => open({ kind: 'outcome', visitId: v.id })}
                        >
                          Record outcome
                        </button>
                      )
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
        <section>
          <h2>Follow-ups</h2>
          {!due.length && <Empty>All caught up.</Empty>}
          <ul className="rows">
            {due.slice(0, 8).map((f) => (
              <FollowUpRow key={f.id} task={f} />
            ))}
          </ul>
          {due.length > 8 && (
            <a className="more" href="#follow-ups">
              See all {due.length}
            </a>
          )}
        </section>
      </div>
      <section>
        <h2>Good leads going quiet</h2>
        <p className="lede">Warm and hot leads nobody has spoken to for more than a week.</p>
        {!quiet.length && <Empty>Every good lead has heard from us this week.</Empty>}
        <ul className="quiet-leads">
          {quiet.map((l) => (
            <li key={l.id}>
              <div>
                <LeadLink id={l.id} /> <Band lead={l} />
              </div>
              <span>
                {l.stage}, up to {money(l.budgetMax)}
              </span>
              <span>Last contact: {l.lastContactAt ? ago(l.lastContactAt) : 'never'}</span>
              <button type="button" onClick={() => open({ kind: 'followUpForm', leadId: l.id })}>
                Plan follow-up
              </button>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
