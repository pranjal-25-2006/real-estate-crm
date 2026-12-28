import { useState } from 'react';
import { SOURCES, STAGES, type ScoredLead } from '../../../shared/types.ts';
import { useCrm } from '../crm.tsx';
import { ago, money, plural } from '../format.ts';
import { Band, Empty, LeadLink, Select } from '../ui.tsx';

const PAGE = 25;
const SORTS = {
  'Highest score': (a, b) => b.score.value - a.score.value,
  'Newest first': (a, b) => b.createdAt.localeCompare(a.createdAt),
  'Biggest budget': (a, b) => b.budgetMax - a.budgetMax,
  'Longest silence': (a, b) =>
    (a.lastContactAt ?? a.createdAt).localeCompare(b.lastContactAt ?? b.createdAt),
} satisfies Record<string, (a: ScoredLead, b: ScoredLead) => number>;
type Sort = keyof typeof SORTS;

export function Leads() {
  const { leads, me, agentName } = useCrm();
  const [stage, setStage] = useState('Open leads');
  const [source, setSource] = useState('Any source');
  const [band, setBand] = useState('Any score');
  const [sort, setSort] = useState<Sort>('Highest score');
  const [shown, setShown] = useState(PAGE);

  const rows = leads
    .filter(
      (l) =>
        (stage === 'All leads' ||
          (stage === 'Open leads'
            ? l.stage !== 'Booked' && l.stage !== 'Lost'
            : l.stage === stage)) &&
        (source === 'Any source' || l.source === source) &&
        (band === 'Any score' || l.score.band === band),
    )
    .sort(SORTS[sort]);
  const filter = (set: (v: string) => void) => (value: string) => {
    set(value);
    setShown(PAGE);
  };

  return (
    <>
      <header className="head">
        <div>
          <h1>Leads</h1>
          <p>{plural(rows.length, 'lead')} in this list.</p>
        </div>
        <div className="filters">
          <Select
            id="f-stage"
            label="Stage"
            value={stage}
            options={['Open leads', 'All leads', ...STAGES]}
            onChange={filter(setStage)}
          />
          <Select
            id="f-source"
            label="Source"
            value={source}
            options={['Any source', ...SOURCES]}
            onChange={filter(setSource)}
          />
          <Select
            id="f-band"
            label="Score"
            value={band}
            options={['Any score', 'Hot', 'Warm', 'Cold']}
            onChange={filter(setBand)}
          />
          <Select
            id="f-sort"
            label="Sort"
            value={sort}
            options={Object.keys(SORTS) as Sort[]}
            onChange={setSort}
          />
        </div>
      </header>
      {rows.length ? (
        <table className="stack">
          <thead>
            <tr>
              <th>Buyer</th>
              <th>Score</th>
              <th>Stage</th>
              <th>Looking for</th>
              <th className="num">Budget</th>
              <th>Source</th>
              <th>Last contact</th>
              {me.role === 'manager' && <th>Agent</th>}
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, shown).map((l) => (
              <tr key={l.id}>
                <td data-l="Buyer">
                  <LeadLink id={l.id} />
                </td>
                <td data-l="Score">
                  <Band lead={l} />
                </td>
                <td data-l="Stage">{l.stage}</td>
                <td data-l="Looking for">
                  {l.bhk ? `${l.bhk} BHK ${l.type.toLowerCase()}` : l.type}
                  {l.localities.length ? `, ${l.localities.join(' or ')}` : ''}
                </td>
                <td data-l="Budget" className="num">
                  {money(l.budgetMax)}
                </td>
                <td data-l="Source">{l.source}</td>
                <td data-l="Last contact">{l.lastContactAt ? ago(l.lastContactAt) : 'Never'}</td>
                {me.role === 'manager' && <td data-l="Agent">{agentName(l.agentId)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <Empty>No leads match these filters.</Empty>
      )}
      {rows.length > shown && (
        <button type="button" className="more" onClick={() => setShown(shown + PAGE)}>
          Show {Math.min(PAGE, rows.length - shown)} more
        </button>
      )}
    </>
  );
}
