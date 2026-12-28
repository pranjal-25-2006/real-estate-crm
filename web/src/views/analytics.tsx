import { useState } from 'react';
import type { Analytics as Data } from '../../../shared/types.ts';
import { Bars, Donut, Funnel, Heatmap, Legend, TimeChart } from '../charts.tsx';
import { useCrm, useLoad } from '../crm.tsx';
import { money, plural } from '../format.ts';
import { Avatar, Card, Empty, Head, Segments, Stat } from '../ui.tsx';
import { month, sourceColor } from './dashboard.tsx';

const percent = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : 'None');
const PERIODS = [
  { value: 30, label: '30 days' },
  { value: 90, label: '90 days' },
  { value: 180, label: '6 months' },
  { value: 365, label: '1 year' },
];

export function Analytics() {
  const { agentId, agentName, me } = useCrm();
  const [days, setDays] = useState(90);
  const data = useLoad<Data>(`/analytics?days=${days}${agentId ? `&agentId=${agentId}` : ''}`);
  return (
    <>
      <Head
        title={
          data
            ? `${money(data.kpis.value.now)} booked in ${days === 365 ? 'a year' : days === 180 ? 'six months' : `${days} days`}`
            : 'Analytics'
        }
        note={me.agentId ? 'Your own work' : agentId ? agentName(agentId) : 'The whole team'}
      >
        <Segments label="Period" value={days} options={PERIODS} onChange={setDays} />
      </Head>
      {data && <Report data={data} />}
    </>
  );
}

function Report({ data }: { data: Data }) {
  const { agentName } = useCrm();
  const { kpis, months } = data;
  const lost = data.lostReasons.filter((r) => r.count);
  const homes = data.inventory.reduce((n, i) => n + i.count, 0);
  const labels = months.map((m) => month(m.month));
  const titles = months.map((m) => month(m.month, true));
  const booked = data.funnel.at(-1)!.count;
  return (
    <>
      <div className="stats">
        <Stat
          icon="leads"
          label="New leads"
          value={kpis.leads.now}
          note={`${percent(booked, kpis.leads.now)} booked so far`}
        />
        <Stat icon="visits" label="Site visits done" value={kpis.visits.now} />
        <Stat
          icon="followups"
          label="Typical time to first call"
          value={
            data.medianFirstContactHours === null
              ? 'No calls yet'
              : `${data.medianFirstContactHours.toFixed(1)} hours`
          }
        />
        <Stat
          icon="trend"
          label="Average days to book"
          value={
            data.averageDaysToBook === null ? 'No bookings' : Math.round(data.averageDaysToBook)
          }
        />
        <Stat
          icon="payments"
          label="Average booking"
          value={kpis.bookings.now ? money(kpis.value.now / kpis.bookings.now) : 'No bookings'}
        />
      </div>
      <div className="grid">
        <Card className="span-6" title="Booked value" note="By month, over the last year">
          <TimeChart
            label="Booked value"
            labels={labels}
            titles={titles}
            series={[
              {
                name: 'Booked',
                color: 'var(--c1)',
                values: months.map((m) => m.value),
                columns: true,
              },
            ]}
            format={money}
            note={(i) => plural(months[i].bookings, 'booking')}
          />
        </Card>
        <Card className="span-6" title="New leads and bookings" note="By month, over the last year">
          <TimeChart
            label="New leads and bookings"
            labels={labels}
            titles={titles}
            series={[
              { name: 'New leads', color: 'var(--c2)', values: months.map((m) => m.leads) },
              { name: 'Bookings', color: 'var(--c1)', values: months.map((m) => m.bookings) },
            ]}
            format={String}
            height={240}
          />
          <Legend
            items={[
              { name: 'New leads', color: 'var(--c2)' },
              { name: 'Bookings', color: 'var(--c1)' },
            ]}
          />
        </Card>
        <Card
          className="span-6"
          title="Sales funnel"
          note="Leads added in the period, by the furthest stage reached"
        >
          <Funnel stages={data.funnel.map((f) => ({ name: f.stage, value: f.count }))} />
        </Card>
        <Card
          className="span-6"
          title="Where leads come from"
          note="Leads added in the period, and how many have booked"
        >
          <Donut
            middle={String(kpis.leads.now)}
            under="new leads"
            parts={data.sources.map((s) => ({
              name: s.source,
              value: s.leads,
              color: sourceColor(s.source),
              detail: s.leads ? `${s.booked} booked, ${percent(s.booked, s.leads)}` : 'No leads',
            }))}
          />
        </Card>
        <Card
          className="span-7"
          title="When leads arrive"
          note="Put your quickest callers on the strongest squares"
        >
          <Heatmap grid={data.arrivals} />
        </Card>
        <Card
          className="span-5"
          title="Why leads were lost"
          note="Leads added in the period and since lost"
        >
          {lost.length ? (
            <Bars rows={lost.map((r) => ({ name: r.reason, value: r.count }))} color="var(--c2)" />
          ) : (
            <Empty>No lost leads in this period.</Empty>
          )}
        </Card>
        <Card
          className="span-7"
          title="Team"
          note="Leads added, visits done and bookings made in the period"
        >
          <div className="scroll">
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
                    <td>
                      <span className="person">
                        <Avatar name={agentName(a.agentId)} size={30} />
                        {agentName(a.agentId)}
                      </span>
                    </td>
                    <td className="num">{a.leads}</td>
                    <td className="num">{a.visits}</td>
                    <td className="num">{a.bookings}</td>
                    <td className="num">{a.value ? money(a.value) : 'None'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
        <Card
          className="span-5"
          title="Stock today"
          note={`All ${homes} properties, whatever period is chosen`}
        >
          <Donut
            middle={String(homes)}
            under="properties"
            parts={data.inventory.map((i) => ({
              name: i.status,
              value: i.count,
              color: `var(--${i.status.replace(' ', '-').toLowerCase()})`,
              detail: money(i.value),
            }))}
          />
        </Card>
      </div>
    </>
  );
}
