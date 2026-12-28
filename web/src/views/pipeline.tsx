import { useState } from 'react';
import { DAY } from '../../../shared/time.ts';
import { STAGES, type ScoredLead, type Stage } from '../../../shared/types.ts';
import { useCrm } from '../crm.tsx';
import { ago, money, plural } from '../format.ts';
import { Band, LeadLink, Select } from '../ui.tsx';

const RECENT = 60;

export function Pipeline() {
  const { leads, lead, now, move } = useCrm();
  const [over, setOver] = useState<Stage | null>(null);
  const open = leads.filter((l) => l.stage !== 'Booked' && l.stage !== 'Lost');
  const worth = (rows: ScoredLead[]) => rows.reduce((n, l) => n + (l.dealValue ?? l.budgetMax), 0);

  return (
    <>
      <header className="head">
        <div>
          <h1>{money(worth(open))} in play</h1>
          <p>
            {plural(open.length, 'open lead')}, counted at each buyer’s top budget. Drag a card, or
            use its menu, to move it. Booked and Lost show the last {RECENT} days.
          </p>
        </div>
      </header>
      <div className="board" tabIndex={0} role="group" aria-label="Pipeline stages">
        {STAGES.map((stage) => {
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
              <h2>
                {stage} <small>{cards.length}</small>
              </h2>
              <p>{stage === 'Lost' ? 'No value' : money(worth(cards))}</p>
              <ul>
                {cards.map((l) => (
                  <Card key={l.id} lead={l} />
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </>
  );
}

function Card({ lead }: { lead: ScoredLead }) {
  const { move, property, me, agentName } = useCrm();
  const closed = lead.stage === 'Booked' || lead.stage === 'Lost';
  return (
    <li
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData('text/plain', lead.id);
        e.dataTransfer.effectAllowed = 'move';
      }}
    >
      <LeadLink id={lead.id} />
      <span>
        {lead.stage === 'Booked'
          ? `${property(lead.propertyId!)?.code}, ${money(lead.dealValue!)}`
          : lead.stage === 'Lost'
            ? lead.lostReason
            : `${lead.bhk ? `${lead.bhk} BHK` : lead.type}, up to ${money(lead.budgetMax)}`}
      </span>
      {!closed && (
        <span>
          <Band lead={lead} /> {lead.lastContactAt ? ago(lead.lastContactAt) : 'Not contacted'}
        </span>
      )}
      {me.role === 'manager' && <span>{agentName(lead.agentId)}</span>}
      <Select
        id={`move-${lead.id}`}
        label={`Move ${lead.name} to another stage`}
        value={lead.stage}
        options={STAGES}
        onChange={(stage) => move(lead, stage)}
      />
    </li>
  );
}
