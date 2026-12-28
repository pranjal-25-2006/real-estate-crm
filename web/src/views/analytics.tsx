import { useState, type ReactNode } from 'react';
import type { Analytics as Data, Kpi } from '../../../shared/types.ts';
import { useCrm, useLoad } from '../crm.tsx';
import { money, plural } from '../format.ts';
import { Empty, Segments } from '../ui.tsx';

const percent = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : 'None');

export function Analytics() {
  const { agentId, agentName, me } = useCrm();
  const [days, setDays] = useState(90);
  const data = useLoad<Data>(`/analytics?days=${days}${agentId ? `&agentId=${agentId}` : ''}`);

  return (
    <>
      <header className="head">
        <div>
          <h1>
            {data
              ? `${money(data.kpis.value.now)} booked in ${days === 365 ? 'a year' : `${days} days`}`
              : 'Analytics'}
          </h1>
          <p>
            {me.agentId ? 'Your own work' : agentId ? agentName(agentId) : 'The whole team'},
            compared with the period before.
          </p>
        </div>
        <div className="filters">
          <Segments
            label="Period"
            value={days}
            options={[
              { value: 30, label: '30 days' },
              { value: 90, label: '90 days' },
              { value: 180, label: '6 months' },
              { value: 365, label: '1 year' },
            ]}
            onChange={setDays}
          />
        </div>
      </header>
      {data && <Report data={data} />}
    </>
  );
}

function Report({ data }: { data: Data }) {
  const { agentName } = useCrm();
  const { kpis, funnel } = data;
  const comparable = data.days < 365;
  const lost = data.lostReasons.filter((r) => r.count);
  const homes = data.inventory.reduce((n, i) => n + i.count, 0);
  return (
    <>
      <dl className="kpis">
        <Stat label="New leads" kpi={comparable ? kpis.leads : null} value={kpis.leads.now} />
        <Stat
          label="Site visits done"
          kpi={comparable ? kpis.visits : null}
          value={kpis.visits.now}
        />
        <Stat label="Bookings" kpi={comparable ? kpis.bookings : null} value={kpis.bookings.now} />
        <Stat
          label="Typical time to first call"
          value={
            data.medianFirstContactHours === null
              ? 'No calls yet'
              : `${data.medianFirstContactHours.toFixed(1)} hours`
          }
        />
        <Stat
          label="Average days to book"
          value={
            data.averageDaysToBook === null ? 'No bookings' : Math.round(data.averageDaysToBook)
          }
        />
      </dl>
      <Months months={data.months} />
      <div className="columns">
        <Figure
          title="How far new leads got"
          note="Leads added in the period, by the furthest stage reached."
        >
          <Bars
            rows={funnel.map((f) => ({
              name: f.stage,
              value: f.count,
              note: `${percent(f.count, funnel[0].count)} of new leads`,
            }))}
          />
        </Figure>
        <Figure title="Why leads were lost" note="Leads added in the period and since lost.">
          {lost.length ? (
            <Bars
              rows={lost.map((r) => ({
                name: r.reason,
                value: r.count,
                note: plural(r.count, 'lead'),
              }))}
            />
          ) : (
            <Empty>No lost leads in this period.</Empty>
          )}
        </Figure>
        <Figure
          title="Where leads come from"
          note="Booked so far, out of leads added in the period."
        >
          <table>
            <thead>
              <tr>
                <th>Source</th>
                <th className="num">Leads</th>
                <th className="num">Booked</th>
                <th className="num">Rate</th>
              </tr>
            </thead>
            <tbody>
              {data.sources.map((s) => (
                <tr key={s.source}>
                  <td>{s.source}</td>
                  <td className="num">{s.leads}</td>
                  <td className="num">{s.booked}</td>
                  <td className="num">{percent(s.booked, s.leads)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Figure>
        <Figure title="Team" note="Leads added, visits done and bookings made in the period.">
          <table>
            <thead>
              <tr>
                <th>Agent</th>
                <th className="num">Leads</th>
                <th className="num">Visits</th>
                <th className="num">Booked</th>
                <th className="num">Value</th>
              </tr>
            </thead>
            <tbody>
              {data.agents.map((a) => (
                <tr key={a.agentId}>
                  <td>{agentName(a.agentId)}</td>
                  <td className="num">{a.leads}</td>
                  <td className="num">{a.visits}</td>
                  <td className="num">{a.bookings}</td>
                  <td className="num">{a.value ? money(a.value) : 'None'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Figure>
      </div>
      <Figure
        title="Stock today"
        note={`All ${homes} properties, whatever period is chosen above.`}
      >
        <div
          className="stock"
          role="img"
          aria-label={data.inventory.map((i) => `${i.status} ${i.count}`).join(', ')}
        >
          {data.inventory.map(
            (i) =>
              !!i.count && (
                <i
                  key={i.status}
                  className={`swatch ${i.status.replace(' ', '-').toLowerCase()}`}
                  style={{ flexGrow: i.count }}
                />
              ),
          )}
        </div>
        <ul className="stock-key">
          {data.inventory.map((i) => (
            <li key={i.status}>
              <i className={`swatch ${i.status.replace(' ', '-').toLowerCase()}`} />
              {i.status} <b>{i.count}</b>
              <small>{money(i.value)} at list price</small>
            </li>
          ))}
        </ul>
      </Figure>
    </>
  );
}

const Figure = (props: { title: string; note: string; children: ReactNode }) => (
  <section>
    <h2>{props.title}</h2>
    <p className="lede">{props.note}</p>
    {props.children}
  </section>
);

function Stat(props: { label: string; value: ReactNode; kpi?: Kpi | null }) {
  const change = props.kpi ? props.kpi.now - props.kpi.before : 0;
  return (
    <div>
      <dt>{props.label}</dt>
      <dd>{props.value}</dd>
      {props.kpi && (
        <small className={change > 0 ? 'up' : change < 0 ? 'down' : ''}>
          {change
            ? `${Math.abs(change)} ${change > 0 ? 'more' : 'fewer'} than before`
            : 'Same as before'}
        </small>
      )}
    </div>
  );
}

const Bars = ({ rows }: { rows: { name: string; value: number; note: string }[] }) => {
  const top = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="bars">
      {rows.map((r) => (
        <li key={r.name} title={`${r.name}: ${r.note}`}>
          <span>{r.name}</span>
          <div>
            <i style={{ width: `${(r.value / top) * 85}%` }} />
            <b>{r.value}</b>
          </div>
        </li>
      ))}
    </ul>
  );
};

/** Booked value for each month. Hover, focus or tap a column to read it. */
function Months({ months }: { months: Data['months'] }) {
  const best = months.reduce((a, b) => (b.value > a.value ? b : a));
  const [picked, setPicked] = useState<string | null>(null);
  const active = months.find((m) => m.month === picked) ?? best;
  const top = Math.max(1, best.value);
  const step = [1e7, 2e7, 5e7, 1e8, 2e8, 5e8, 1e9].find((s) => top / s <= 4) ?? 2e9;
  const max = Math.ceil(top / step) * step;
  const name = (m: string, month: 'short' | 'long') =>
    new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-IN', {
      month,
      timeZone: 'UTC',
      ...(month === 'long' && { year: 'numeric' }),
    });
  return (
    <section className="months">
      <h2>Booked value by month</h2>
      <p className="lede" aria-live="polite">
        {!picked && best.value > 0 && 'Best month: '}
        {name(active.month, 'long')}, {active.value ? money(active.value) : 'nothing booked'}
        {active.bookings > 0 && ` from ${plural(active.bookings, 'booking')}`}.
      </p>
      <div className="plot">
        {Array.from({ length: Math.round(max / step) + 1 }, (_, i) => (
          <span key={i} className="grid" style={{ bottom: `${((i * step) / max) * 100}%` }}>
            {i ? money(i * step) : '0'}
          </span>
        ))}
        <div className="cols" onPointerLeave={() => setPicked(null)}>
          {months.map((m) => (
            <button
              key={m.month}
              type="button"
              className={m === active ? 'on' : ''}
              aria-label={`${name(m.month, 'long')}: ${money(m.value)}, ${plural(m.bookings, 'booking')}`}
              onPointerEnter={() => setPicked(m.month)}
              onFocus={() => setPicked(m.month)}
              onBlur={() => setPicked(null)}
              onClick={() => setPicked(m.month)}
            >
              <i style={{ height: `${(m.value / max) * 100}%` }} />
              <span>{name(m.month, 'short')}</span>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
