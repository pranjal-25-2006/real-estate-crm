import type { FollowUp } from '../../../shared/types.ts';
import { useCrm } from '../crm.tsx';
import { day, daysFromToday, plural, time } from '../format.ts';
import { Empty, LeadLink } from '../ui.tsx';

export function FollowUpRow({ task }: { task: FollowUp }) {
  const { now, lead, act, me, agentName } = useCrm();
  const person = lead(task.leadId);
  const late = Date.parse(task.dueAt) < now;
  return (
    <li>
      <div className="row-main">
        <span>
          <LeadLink id={task.leadId} /> <small>{person?.phone}</small>
        </span>
        <span>
          {task.channel}: {task.note}
        </span>
        <small className={late ? 'late' : ''}>
          {late ? 'Late, due ' : ''}
          {day(task.dueAt)}, {time(task.dueAt)}
          {me.role === 'manager' && `, ${agentName(task.agentId)}`}
        </small>
      </div>
      <div className="row-actions">
        <button
          type="button"
          aria-label={`Mark done: ${task.note}, ${person?.name}`}
          onClick={() =>
            act('POST', `/follow-ups/${task.id}/complete`, undefined, 'Follow-up done')
          }
        >
          Done
        </button>
        <button
          type="button"
          className="quiet"
          aria-label={`Move a day later: ${task.note}, ${person?.name}`}
          onClick={() =>
            act('POST', `/follow-ups/${task.id}/snooze`, undefined, 'Moved a day later')
          }
        >
          Later
        </button>
      </div>
    </li>
  );
}

export function FollowUps() {
  const { now, followUps } = useCrm();
  const open = followUps.filter((f) => !f.doneAt).sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  const late = open.filter((f) => Date.parse(f.dueAt) < now);
  const ahead = open.filter((f) => Date.parse(f.dueAt) >= now);
  const groups: [string, FollowUp[]][] = [
    ['Late', late],
    ['Rest of today', ahead.filter((f) => daysFromToday(f.dueAt, now) === 0)],
    ['Tomorrow', ahead.filter((f) => daysFromToday(f.dueAt, now) === 1)],
    ['After that', ahead.filter((f) => daysFromToday(f.dueAt, now) > 1)],
  ];
  return (
    <>
      <header className="head">
        <div>
          <h1>Follow-ups</h1>
          <p>
            {plural(open.length, 'follow-up')} planned. New leads, finished visits and no-shows add
            their own.
          </p>
        </div>
      </header>
      {!open.length && <Empty>Nothing to follow up. Open a lead to plan the next step.</Empty>}
      <div className="columns">
        {groups.map(([name, tasks]) =>
          tasks.length ? (
            <section key={name}>
              <h2>
                {name} <small>{tasks.length}</small>
              </h2>
              <ul className="rows">
                {tasks.map((t) => (
                  <FollowUpRow key={t.id} task={t} />
                ))}
              </ul>
            </section>
          ) : null,
        )}
      </div>
    </>
  );
}
