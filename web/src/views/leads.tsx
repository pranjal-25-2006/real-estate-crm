import { useEffect, useState } from 'react';
import { backend } from '#backend';
import { SOURCES, STAGES, type ScoredLead, type Stage } from '../../../shared/types.ts';
import { useCrm } from '../crm.tsx';
import { leadsCsv } from '../csv.ts';
import { ago, money, plural } from '../format.ts';
import { Icon } from '../icons.tsx';
import { Avatar, Card, Empty, Head, LeadLink, Score, Select, StagePill } from '../ui.tsx';

const PAGE = 25;
const SORTS = {
  'Highest score': (a, b) => b.score.value - a.score.value,
  'Newest first': (a, b) => b.createdAt.localeCompare(a.createdAt),
  'Biggest budget': (a, b) => b.budgetMax - a.budgetMax,
  'Longest silence': (a, b) =>
    (a.lastContactAt ?? a.createdAt).localeCompare(b.lastContactAt ?? b.createdAt),
} satisfies Record<string, (a: ScoredLead, b: ScoredLead) => number>;
type Sort = keyof typeof SORTS;
type Tab = 'All open' | Stage;

export function Leads() {
  const { leads, me, agentName, open, act, say } = useCrm();
  const [tab, setTab] = useState<Tab>('All open');
  const [source, setSource] = useState('Any source');
  const [band, setBand] = useState('Any score');
  const [sort, setSort] = useState<Sort>('Highest score');
  const [shown, setShown] = useState(PAGE);
  const [save, setSave] = useState<Awaited<ReturnType<typeof backend.saver>>>(null);
  useEffect(() => {
    backend.saver().then((s) => setSave(() => s));
  }, []);

  const inTab = (l: ScoredLead, t: Tab) =>
    t === 'All open' ? l.stage !== 'Booked' && l.stage !== 'Lost' : l.stage === t;
  const matching = leads.filter(
    (l) =>
      (source === 'Any source' || l.source === source) &&
      (band === 'Any score' || l.score.band === band),
  );
  const rows = matching.filter((l) => inTab(l, tab)).sort(SORTS[sort]);
  const again =
    <T,>(set: (v: T) => void) =>
    (value: T) => {
      set(value);
      setShown(PAGE);
    };

  return (
    <>
      <Head
        title="Leads"
        note="Every buyer, scored by how ready they are and how well we can serve them."
      >
        <button type="button" onClick={() => open({ kind: 'import' })}>
          <Icon name="upload" />
          Import
        </button>
        {save && (
          <button
            type="button"
            onClick={() =>
              save('plotline-leads.csv', leadsCsv(rows, agentName)).catch(() =>
                say('The file was not saved.', true),
              )
            }
          >
            <Icon name="download" />
            Export
          </button>
        )}
      </Head>
      <Card>
        <div className="tabs" role="group" aria-label="Stage">
          {(['All open', ...STAGES] as Tab[]).map((t) => (
            <button key={t} type="button" aria-pressed={t === tab} onClick={() => again(setTab)(t)}>
              {t} <b>{matching.filter((l) => inTab(l, t)).length}</b>
            </button>
          ))}
        </div>
        <div className="filters">
          <Select
            id="f-source"
            label="Source"
            value={source}
            options={['Any source', ...SOURCES]}
            onChange={again(setSource)}
          />
          <Select
            id="f-band"
            label="Score"
            value={band}
            options={['Any score', 'Hot', 'Warm', 'Cold']}
            onChange={again(setBand)}
          />
          <Select
            id="f-sort"
            label="Sort"
            value={sort}
            options={Object.keys(SORTS) as Sort[]}
            onChange={setSort}
          />
        </div>
        {rows.length ? (
          <table className="stack">
            <thead>
              <tr>
                <th>Buyer</th>
                <th>Score</th>
                <th>Stage</th>
                <th>Looking for</th>
                <th className="num">Budget</th>
                <th>Last contact</th>
                {me.role === 'manager' && <th>Agent</th>}
                <th>
                  <span className="sr">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, shown).map((l) => (
                <tr key={l.id}>
                  <td data-l="Buyer">
                    <span className="person">
                      <Avatar name={l.name} />
                      <span>
                        <LeadLink id={l.id} />
                        <small>{l.source}</small>
                      </span>
                    </span>
                  </td>
                  <td data-l="Score">
                    <Score lead={l} />
                  </td>
                  <td data-l="Stage">
                    <StagePill stage={l.stage} />
                  </td>
                  <td data-l="Looking for">
                    {l.bhk ? `${l.bhk} BHK ${l.type.toLowerCase()}` : l.type}
                    <small className="under">{l.localities.join(' or ') || 'Anywhere'}</small>
                  </td>
                  <td data-l="Budget" className="num">
                    {money(l.budgetMax)}
                  </td>
                  <td data-l="Last contact">{l.lastContactAt ? ago(l.lastContactAt) : 'Never'}</td>
                  {me.role === 'manager' && <td data-l="Agent">{agentName(l.agentId)}</td>}
                  <td className="tools">
                    <button
                      type="button"
                      className="round"
                      aria-label={`Message ${l.name}`}
                      title="Message"
                      onClick={() => open({ kind: 'message', leadId: l.id })}
                    >
                      <Icon name="chat" />
                    </button>
                    <button
                      type="button"
                      className="round"
                      aria-label={`Log a call with ${l.name}`}
                      title="Log a call"
                      onClick={() =>
                        act(
                          'POST',
                          `/leads/${l.id}/activities`,
                          { kind: 'Call', text: 'Spoke on the phone' },
                          `Call with ${l.name} logged`,
                        )
                      }
                    >
                      <Icon name="call" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <Empty>No leads match these filters.</Empty>
        )}
        <p className="count">
          Showing {Math.min(shown, rows.length)} of {plural(rows.length, 'lead')}
          {rows.length > shown && (
            <button type="button" onClick={() => setShown(shown + PAGE)}>
              Show more
            </button>
          )}
        </p>
      </Card>
    </>
  );
}
