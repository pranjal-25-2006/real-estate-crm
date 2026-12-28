import { useState } from 'react';
import { DAY } from '../../../shared/time.ts';
import type { Channel, FollowUp } from '../../../shared/types.ts';
import { Ring } from '../charts.tsx';
import { useCrm } from '../crm.tsx';
import { day, daysFromToday, inText, plural, time } from '../format.ts';
import { Icon, type IconName } from '../icons.tsx';
import { Card, Empty, Head, LeadLink, Stat } from '../ui.tsx';

const CHANNEL_ICON: Record<Channel, IconName> = { Call: 'call', WhatsApp: 'chat', Email: 'mail' };

export function FollowUpRow({ task }: { task: FollowUp }) {
  const { now, lead, act, me, agentName, open } = useCrm();
  const person = lead(task.leadId);
  const late = Date.parse(task.dueAt) < now;
  return (
    <li>
      <span className={late ? 'chip late' : 'chip'} title={task.channel}>
        <Icon name={CHANNEL_ICON[task.channel]} size={18} />
      </span>
      <div className="row-main">
        <span>
          <LeadLink id={task.leadId} /> <small>{person?.phone}</small>
        </span>
        <span>{task.note}</span>
        <small className={late ? 'late' : ''}>
          {late ? `Late, due ${inText(day(task.dueAt))}` : day(task.dueAt)}, {time(task.dueAt)}
          {me.role === 'manager' && `, ${agentName(task.agentId)}`}
        </small>
      </div>
      <div className="row-actions">
        {task.channel === 'WhatsApp' && (
          <button
            type="button"
            className="round"
            aria-label={`Write to ${person?.name}`}
            title="Write the message"
            onClick={() => open({ kind: 'message', leadId: task.leadId })}
          >
            <Icon name="chat" />
          </button>
        )}
        <button
          type="button"
          className="round"
          aria-label={`Move a day later: ${task.note}, ${person?.name}`}
          title="Move a day later"
          onClick={() =>
            act('POST', `/follow-ups/${task.id}/snooze`, undefined, 'Moved a day later')
          }
        >
          <Icon name="later" />
        </button>
        <button
          type="button"
          className="round go"
          aria-label={`Mark done: ${task.note}, ${person?.name}`}
          title="Mark done"
          onClick={() =>
            act('POST', `/follow-ups/${task.id}/complete`, undefined, 'Follow-up done')
          }
        >
          <Icon name="check" />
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
  const doneToday = followUps.filter((f) => f.doneAt && daysFromToday(f.doneAt, now) === 0).length;
  const doneWeek = followUps.filter((f) => f.doneAt && now - Date.parse(f.doneAt) < 7 * DAY).length;
  const left = open.filter((f) => daysFromToday(f.dueAt, now) <= 0).length;
  const share = doneToday + left ? Math.round((doneToday / (doneToday + left)) * 100) : 100;
  const groups: [string, FollowUp[]][] = [
    ['Late', late],
    ['Rest of today', ahead.filter((f) => daysFromToday(f.dueAt, now) === 0)],
    ['Tomorrow', ahead.filter((f) => daysFromToday(f.dueAt, now) === 1)],
    ['After that', ahead.filter((f) => daysFromToday(f.dueAt, now) > 1)],
  ];
  return (
    <>
      <Head
        title="Follow-ups"
        note="New leads, finished visits and no-shows add their own. Plan the rest from any lead."
      />
      <div className="stats">
        <div className="stat">
          <Ring value={share} size={52}>
            {share}%
          </Ring>
          <div>
            <span>Today’s list</span>
            <b>
              {doneToday} of {doneToday + left} done
            </b>
          </div>
        </div>
        <Stat icon="followups" tone="bad" label="Late" value={late.length} />
        <Stat icon="later" label="Still ahead" value={ahead.length} />
        <Stat icon="check" tone="good" label="Done this week" value={doneWeek} />
      </div>
      {!open.length && <Empty>Nothing to follow up. Open a lead to plan the next step.</Empty>}
      <div className="columns">
        {groups.map(([name, tasks]) =>
          tasks.length ? <Group key={name} name={name} tasks={tasks} /> : null,
        )}
      </div>
    </>
  );
}

const FIRST = 10;
function Group({ name, tasks }: { name: string; tasks: FollowUp[] }) {
  const [all, setAll] = useState(false);
  return (
    <Card title={name} side={<small>{plural(tasks.length, 'follow-up')}</small>}>
      <ul className="rows">
        {(all ? tasks : tasks.slice(0, FIRST)).map((t) => (
          <FollowUpRow key={t.id} task={t} />
        ))}
      </ul>
      {tasks.length > FIRST && !all && (
        <button type="button" className="more" onClick={() => setAll(true)}>
          Show all {tasks.length}
        </button>
      )}
    </Card>
  );
}
