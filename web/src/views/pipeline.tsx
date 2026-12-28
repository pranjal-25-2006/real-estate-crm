import { useState } from 'react';
import { DAY } from '../../../shared/time.ts';
import { STAGES, type ScoredLead, type Stage } from '../../../shared/types.ts';
import { useCrm } from '../crm.tsx';
import { ago, daysFromToday, money, plural } from '../format.ts';
import { Icon } from '../icons.tsx';
import { Avatar, Head, LeadLink, Score } from '../ui.tsx';

const RECENT = 60;
const worth = (rows: ScoredLead[]) => rows.reduce((n, l) => n + (l.dealValue ?? l.budgetMax), 0);

export function Pipeline() {
  const { leads, lead, now, move } = useCrm();
  const [over, setOver] = useState<Stage | null>(null);
  const open = leads.filter((l) => l.stage !== 'Booked' && l.stage !== 'Lost');
  const total = Math.max(1, worth(open));

  return (
    <>
      <Head
        title={`${money(worth(open))} in play`}
        note={`${plural(open.length, 'open lead')}, counted at each buyer’s top budget. Drag a card to move it, or use its arrow menu. Booked and Lost show the last ${RECENT} days.`}
      />
      <div className="split" aria-hidden="true">
        {STAGES.slice(0, 5).map((s, i) => {
          const value = worth(open.filter((l) => l.stage === s));
          return value ? (
            <i key={s} style={{ flexGrow: value / total, background: `var(--stage-${i})` }} />
          ) : null;
        })}
      </div>
      <div className="board" tabIndex={0} role="group" aria-label="Pipeline stages">
        {STAGES.map((stage, i) => {
          const closed = stage === 'Booked' || stage === 'Lost';
          const cards = leads
            .filter(
              (l) => l.stage === stage && (!closed || now - Date.parse(l.stageAt) < RECENT * DAY),
            )
            .sort((a, b) =>
              closed ? b.stageAt.localeCompare(a.stageAt) : b.score.value - a.score.value,
            );
          return (
            <section
              key={stage}
              className={over === stage ? 'over' : ''}
              onDragOver={(e) => {
                e.preventDefault();
                setOver(stage);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                setOver(null);
                const dropped = lead(e.dataTransfer.getData('text/plain'));
                if (dropped) move(dropped, stage);
              }}
            >
              <header>
                <h2>
                  <i style={{ background: `var(--stage-${i})` }} />
                  {stage} <small>{cards.length}</small>
                </h2>
                <p>{stage === 'Lost' ? 'Last 60 days' : money(worth(cards))}</p>
              </header>
              <ul>
                {cards.map((l) => (
                  <DealCard key={l.id} lead={l} />
                ))}
                {!cards.length && <li className="none">Drop a lead here</li>}
              </ul>
            </section>
          );
        })}
      </div>
    </>
  );
}

function DealCard({ lead }: { lead: ScoredLead }) {
  const { move, property, agentName, now } = useCrm();
  const closed = lead.stage === 'Booked' || lead.stage === 'Lost';
  const days = -daysFromToday(lead.stageAt, now);
  return (
    <li
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData('text/plain', lead.id);
        e.dataTransfer.effectAllowed = 'move';
      }}
    >
      <div className="deal-top">
        <LeadLink id={lead.id} />
        <label className="mover" title="Move to another stage">
          <Icon name="later" size={17} />
          <select
            id={`move-${lead.id}`}
            aria-label={`Move ${lead.name} to another stage`}
            value={lead.stage}
            onChange={(e) => move(lead, e.target.value as Stage)}
          >
            {STAGES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
      </div>
      <strong>
        {lead.stage === 'Lost' ? lead.lostReason : money(lead.dealValue ?? lead.budgetMax)}
      </strong>
      <span>
        {lead.stage === 'Booked'
          ? property(lead.propertyId!)?.code
          : `${lead.bhk ? `${lead.bhk} BHK` : lead.type}${lead.localities.length ? ` in ${lead.localities[0]}` : ''}`}
      </span>
      <div className="deal-foot">
        <span title={agentName(lead.agentId)}>
          <Avatar name={agentName(lead.agentId)} size={28} />
          <span className="sr">{agentName(lead.agentId)}</span>
        </span>
        <small>
          {closed ? ago(lead.stageAt) : days ? `${plural(days, 'day')} here` : 'New here'}
        </small>
        {!closed && <Score lead={lead} />}
      </div>
    </li>
  );
}
