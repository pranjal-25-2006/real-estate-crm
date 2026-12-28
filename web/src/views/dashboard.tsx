import { useState } from 'react';
import { DAY, hourOf } from '../../../shared/time.ts';
import {
  SOURCES,
  type Activity,
  type Analytics,
  type ActivityKind,
  type Kpi,
} from '../../../shared/types.ts';
import { Donut, Funnel, Legend, Spark, TimeChart } from '../charts.tsx';
import { useCrm, useLoad } from '../crm.tsx';
import { ago, daysFromToday, longDay, money, plural, time } from '../format.ts';
import { Icon, type IconName } from '../icons.tsx';
import { Skyline, type SkylineTower } from '../skyline.tsx';
import { Avatar, Card, Empty, LeadLink, PropertyLink, Score, Segments, StagePill } from '../ui.tsx';

const month = (key: string, long = false) =>
  new Date(`${key}-01T00:00:00Z`).toLocaleDateString('en-IN', {
    timeZone: 'UTC',
    month: long ? 'long' : 'short',
    ...(long && { year: 'numeric' }),
  });
export { month };

export const PERIODS = [
  { value: 30, label: '30 days' },
  { value: 90, label: '90 days' },
  { value: 180, label: '6 months' },
];
/** A source keeps its colour everywhere, whatever its rank. */
export const sourceColor = (source: string) =>
  `var(--c${SOURCES.indexOf(source as (typeof SOURCES)[number]) + 1})`;

const KIND_ICON: Record<ActivityKind, IconName> = {
  created: 'plus',
  stage: 'pipeline',
  visit: 'visits',
  payment: 'payments',
  note: 'note',
  Call: 'call',
  WhatsApp: 'chat',
  Email: 'mail',
};

export function Dashboard() {
  const { me, now, leads, visits, followUps, properties, projects, agentId, agentName, open } =
    useCrm();
  const [days, setDays] = useState(90);
  const [measure, setMeasure] = useState<'value' | 'open'>('value');
  const who = agentId ? `agentId=${agentId}` : '';
  const data = useLoad<Analytics>(`/analytics?days=${days}&${who}`);
  const feed = useLoad<Activity[]>(`/recent?${who}`);

  const today = visits
    .filter((v) => v.status !== 'Cancelled' && daysFromToday(v.at, now) === 0)
    .sort((a, b) => a.at.localeCompare(b.at));
  const due = followUps.filter((f) => !f.doneAt && daysFromToday(f.dueAt, now) <= 0);
  const openLeads = leads.filter((l) => l.stage !== 'Booked' && l.stage !== 'Lost');
  const quiet = openLeads
    .filter(
      (l) => l.score.band !== 'Cold' && now - Date.parse(l.lastContactAt ?? l.createdAt) > 6 * DAY,
    )
    .sort((a, b) => b.score.value - a.score.value)
    .slice(0, 5);

  const towers: SkylineTower[] = projects.map((project) => {
    const homes = properties.filter((p) => p.projectId === project.id);
    const floors = [...new Set(homes.map((h) => h.floor!))].sort((a, b) => b - a);
    return {
      project,
      floors: floors.map((f) =>
        homes.filter((h) => h.floor === f).sort((a, b) => a.line! - b.line!),
      ),
    };
  });
  const homes = properties.filter((p) => p.projectId);
  const lit = homes.filter((p) => p.status === 'Booked' || p.status === 'Sold').length;
  const hour = hourOf(now);
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  return (
    <div className="dashboard">
      <section className="hero">
        <Skyline towers={towers} right />
        <div>
          <h1>
            {greeting}, {me.name.split(' ')[0]}
          </h1>
          <p>
            {longDay(now)}. You have {plural(today.length, 'site visit')} and{' '}
            {plural(due.length, 'follow-up')} to get through today.
          </p>
          <div className="hero-links">
            <a className="button" href="#follow-ups">
              Start follow-ups
            </a>
            <a className="button ghost" href="#visits">
              See visits
            </a>
          </div>
        </div>
        <p className="lit">
          <i /> {lit} of {homes.length} homes sold
        </p>
      </section>

      <div className="kpi-bar">
        <h2>How sales are going</h2>
        <Segments label="Period" value={days} options={PERIODS} onChange={setDays} />
      </div>
      {data && (
        <div className="kpis">
          <Tile
            label="Booked value"
            value={money(data.kpis.value.now)}
            kpi={data.kpis.value}
            trend={data.trend.map((t) => t.value)}
            days={days}
          />
          <Tile
            label="Bookings"
            value={data.kpis.bookings.now}
            kpi={data.kpis.bookings}
            trend={data.trend.map((t) => t.bookings)}
            days={days}
          />
          <Tile
            label="New leads"
            value={data.kpis.leads.now}
            kpi={data.kpis.leads}
            trend={data.trend.map((t) => t.leads)}
            days={days}
          />
          <Tile
            label="Site visits done"
            value={data.kpis.visits.now}
            kpi={data.kpis.visits}
            trend={data.trend.map((t) => t.visits)}
            days={days}
          />
        </div>
      )}

      {data && (
        <div className="grid">
          <Card
            className="span-8"
            title={measure === 'value' ? 'Booked value by month' : 'Open pipeline by month'}
            note={
              measure === 'value'
                ? 'Agreed price of every home booked'
                : 'Top budget of every lead still open at the end of the month'
            }
            side={
              <Segments
                label="Measure"
                value={measure}
                options={[
                  { value: 'value', label: 'Booked' },
                  { value: 'open', label: 'Pipeline' },
                ]}
                onChange={setMeasure}
              />
            }
          >
            <TimeChart
              label={measure === 'value' ? 'Booked value by month' : 'Open pipeline by month'}
              labels={data.months.map((m) => month(m.month))}
              titles={data.months.map((m) => month(m.month, true))}
              series={[
                measure === 'value'
                  ? { name: 'Booked', color: 'var(--c1)', values: data.months.map((m) => m.value) }
                  : {
                      name: 'Pipeline',
                      color: 'var(--c2)',
                      values: data.months.map((m) => m.open),
                    },
              ]}
              format={money}
              height={345}
              note={(i) =>
                measure === 'value'
                  ? plural(data.months[i].bookings, 'booking')
                  : plural(data.months[i].leads, 'new lead')
              }
            />
          </Card>
          <Card
            className="span-4"
            title="Lead sources"
            note={`Leads added in the last ${days} days`}
          >
            <Donut
              middle={String(data.kpis.leads.now)}
              under="new leads"
              parts={data.sources.map((s) => ({
                name: s.source,
                value: s.leads,
                color: sourceColor(s.source),
              }))}
            />
          </Card>

          <Card
            className="span-5"
            title="Sales funnel"
            note="How far leads from this period have got"
          >
            <Funnel stages={data.funnel.map((f) => ({ name: f.stage, value: f.count }))} />
          </Card>
          <Card
            className="span-7"
            title="Buyers and stock by area"
            note="Open buyers who asked for each area, beside homes left there"
          >
            <Legend
              items={[
                { name: 'Buyers', color: 'var(--c2)' },
                { name: 'Available', color: 'var(--c1)' },
              ]}
            />
            <Areas demand={data.demand} />
          </Card>

          {data.agents.length > 1 && (
            <Card className="span-5" title="Top agents" note={`Booked value, last ${days} days`}>
              <ol className="leaders">
                {data.agents
                  .filter((a) => a.leads || a.visits || a.value)
                  .map((a) => (
                    <li key={a.agentId}>
                      <Avatar name={agentName(a.agentId)} size={40} />
                      <div>
                        <b>{agentName(a.agentId)}</b>
                        <small>
                          {plural(a.bookings, 'booking')}, {plural(a.visits, 'visit')}
                        </small>
                        <i
                          style={{
                            width: `${(a.value / Math.max(1, data.agents[0].value)) * 100}%`,
                          }}
                        />
                      </div>
                      <strong>{a.value ? money(a.value) : 'None yet'}</strong>
                    </li>
                  ))}
              </ol>
            </Card>
          )}
          <Card
            className={data.agents.length > 1 ? 'span-7' : 'span-12'}
            title="Good leads going quiet"
            note="Warm or hot, and nobody has spoken to them this week"
          >
            {!quiet.length && <Empty>Every good lead has heard from us this week.</Empty>}
            <ul className="rows">
              {quiet.map((l) => (
                <li key={l.id}>
                  <Avatar name={l.name} />
                  <div className="row-main">
                    <LeadLink id={l.id} />
                    <small>
                      {l.bhk ? `${l.bhk} BHK` : l.type}, up to {money(l.budgetMax)}. Last contact{' '}
                      {l.lastContactAt ? ago(l.lastContactAt) : 'never'}
                    </small>
                  </div>
                  <Score lead={l} />
                  <button type="button" onClick={() => open({ kind: 'message', leadId: l.id })}>
                    Message
                  </button>
                </li>
              ))}
            </ul>
          </Card>

          <Card
            className="span-5"
            title="Today’s site visits"
            side={<a href="#visits">Calendar</a>}
          >
            {!today.length && <Empty>No visits today. Schedule one from any lead.</Empty>}
            <ol className="agenda">
              {today.slice(0, 8).map((v) => (
                <li key={v.id} className={v.status === 'Scheduled' ? '' : 'closed'}>
                  <time>{time(v.at)}</time>
                  <div>
                    <LeadLink id={v.leadId} />
                    <small>
                      <PropertyLink id={v.propertyId} /> with {agentName(v.agentId)}
                    </small>
                  </div>
                  {v.status !== 'Scheduled' ? (
                    <small>{v.status}</small>
                  ) : (
                    Date.parse(v.at) < now && (
                      <button
                        type="button"
                        onClick={() => open({ kind: 'outcome', visitId: v.id })}
                      >
                        Record outcome
                      </button>
                    )
                  )}
                </li>
              ))}
            </ol>
            {today.length > 8 && <a href="#visits">And {today.length - 8} more</a>}
          </Card>
          <Card className="span-7" title="Latest activity">
            <ol className="feed">
              {feed?.map((a) => (
                <li key={a.id}>
                  <span className="chip">
                    <Icon name={KIND_ICON[a.kind]} size={17} />
                  </span>
                  <div>
                    <LeadLink id={a.leadId} /> <span>{a.text}</span>
                  </div>
                  <small>{daysFromToday(a.at, now) === 0 ? time(a.at) : ago(a.at)}</small>
                </li>
              ))}
            </ol>
          </Card>
          <Card
            className="span-12"
            title="Hottest open leads"
            side={<a href="#leads">All leads</a>}
          >
            <ul className="hot">
              {[...openLeads]
                .sort((a, b) => b.score.value - a.score.value)
                .slice(0, 4)
                .map((l) => (
                  <li key={l.id}>
                    <Avatar name={l.name} size={44} />
                    <LeadLink id={l.id} />
                    <span>
                      {l.bhk ? `${l.bhk} BHK ${l.type.toLowerCase()}` : l.type}, up to{' '}
                      {money(l.budgetMax)}
                    </span>
                    <StagePill stage={l.stage} />
                    <Score lead={l} />
                  </li>
                ))}
            </ul>
          </Card>
        </div>
      )}
    </div>
  );
}

function Tile(props: {
  label: string;
  value: React.ReactNode;
  kpi: Kpi;
  trend: number[];
  days: number;
}) {
  const { now, before } = props.kpi;
  const change = before ? Math.round(((now - before) / before) * 100) : null;
  return (
    <div className="tile">
      <span>{props.label}</span>
      <b>{props.value}</b>
      <small className={change === null ? '' : change > 0 ? 'up' : change < 0 ? 'down' : ''}>
        {change === null
          ? 'Nothing to compare yet'
          : change === 0
            ? `Same as the ${props.days} days before`
            : `${change > 0 ? '▲' : '▼'} ${Math.abs(change)}% on the ${props.days} days before`}
      </small>
      <Spark values={props.trend} />
    </div>
  );
}

function Areas({ demand }: { demand: Analytics['demand'] }) {
  const top = Math.max(1, ...demand.flatMap((d) => [d.buyers, d.available]));
  return (
    <ul className="areas">
      {demand.map((d) => (
        <li key={d.locality}>
          <span>{d.locality}</span>
          <div>
            <p>
              <i style={{ width: `${(d.buyers / top) * 88}%`, background: 'var(--c2)' }} />
              <b>{d.buyers}</b>
            </p>
            <p>
              <i style={{ width: `${(d.available / top) * 88}%`, background: 'var(--c1)' }} />
              <b>{d.available}</b>
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}
