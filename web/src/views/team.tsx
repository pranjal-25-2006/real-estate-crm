import { useEffect, useState } from 'react';
import { backend } from '#backend';
import { STAGES, type Analytics, type Member } from '../../../shared/types.ts';
import { readJson } from '../backend.ts';
import { Legend } from '../charts.tsx';
import { useCrm, useLoad } from '../crm.tsx';
import { money, plural } from '../format.ts';
import { Avatar, Card, Head } from '../ui.tsx';

export function Team() {
  const { agents, leads, open, version } = useCrm();
  const data = useLoad<Analytics>('/analytics?days=90');
  const [members, setMembers] = useState<Member[]>([]);
  useEffect(() => {
    if (backend.demo) return;
    backend
      .request('GET', '/team')
      .then((r) => readJson<Member[]>(r))
      .then(setMembers, () => {});
  }, [version]);
  const active = agents.filter((a) => a.active);
  const most = Math.max(
    1,
    ...active.map(
      (a) =>
        leads.filter((l) => l.agentId === a.id && l.stage !== 'Booked' && l.stage !== 'Lost')
          .length,
    ),
  );
  const former = agents.filter((a) => !a.active);

  return (
    <>
      <Head
        title="Team"
        note={`${plural(active.length, 'agent')} taking leads. Website enquiries go to whoever has the fewest open.`}
      >
        <button type="button" className="primary" onClick={() => open({ kind: 'addAgent' })}>
          Add agent
        </button>
      </Head>
      <div className="people">
        {active.map((a) => {
          const stats = data?.agents.find((x) => x.agentId === a.id);
          const account = members.find((m) => m.agentId === a.id);
          const load = leads.filter(
            (l) => l.agentId === a.id && l.stage !== 'Booked' && l.stage !== 'Lost',
          );
          return (
            <Card key={a.id} className="member">
              <Avatar name={a.name} size={64} />
              <h2>{a.name}</h2>
              <p>{account?.email ?? 'Sales agent'}</p>
              <dl>
                <div>
                  <dt>Open</dt>
                  <dd>{load.length}</dd>
                </div>
                <div>
                  <dt>Hot</dt>
                  <dd>{load.filter((l) => l.score.band === 'Hot').length}</dd>
                </div>
                <div>
                  <dt>Visits</dt>
                  <dd>{stats?.visits ?? 0}</dd>
                </div>
                <div>
                  <dt>Bookings</dt>
                  <dd>{stats?.bookings ?? 0}</dd>
                </div>
              </dl>
              <strong>
                {stats?.value
                  ? `${money(stats.value)} booked in 90 days`
                  : 'No bookings in 90 days'}
              </strong>
              <div className="actions">
                {!backend.demo && (
                  <button
                    type="button"
                    onClick={() => open({ kind: 'resetPassword', agentId: a.id })}
                  >
                    Reset password
                  </button>
                )}
                {active.length > 1 && (
                  <button
                    type="button"
                    className="quiet"
                    onClick={() => open({ kind: 'retire', agentId: a.id })}
                  >
                    Remove
                  </button>
                )}
              </div>
            </Card>
          );
        })}
      </div>
      <Card title="Who is carrying what" note="Open leads for each agent, by stage">
        <Legend
          items={STAGES.slice(0, 5).map((name, i) => ({ name, color: `var(--stage-${i})` }))}
        />
        <ul className="loads">
          {active.map((a) => {
            const mine = leads.filter((l) => l.agentId === a.id);
            const counts = STAGES.slice(0, 5).map((s) => mine.filter((l) => l.stage === s).length);
            const total = counts.reduce((n, c) => n + c, 0);
            return (
              <li key={a.id}>
                <span>{a.name}</span>
                <div>
                  {counts.map(
                    (n, i) =>
                      !!n && (
                        <i
                          key={i}
                          title={`${STAGES[i]}: ${n}`}
                          style={{
                            width: `${(n / most) * 100}%`,
                            background: `var(--stage-${i})`,
                          }}
                        >
                          {n}
                        </i>
                      ),
                  )}
                </div>
                <b>{total}</b>
              </li>
            );
          })}
        </ul>
      </Card>
      {!!former.length && (
        <Card title="Former agents" note="Their past bookings and visits are kept in the reports.">
          <p>{former.map((a) => a.name).join(', ')}</p>
        </Card>
      )}
    </>
  );
}
