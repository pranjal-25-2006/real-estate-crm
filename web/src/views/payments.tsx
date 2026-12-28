import { useState } from 'react';
import { DAY, monthKey } from '../../../shared/time.ts';
import type { Payment } from '../../../shared/types.ts';
import { Legend, TimeChart } from '../charts.tsx';
import { useCrm } from '../crm.tsx';
import { daysFromToday, fullDate, money, plural } from '../format.ts';
import { Avatar, Card, Empty, Head, LeadLink, PropertyLink, Stat } from '../ui.tsx';
import { month } from './dashboard.tsx';

const sum = (rows: Payment[]) => rows.reduce((n, p) => n + p.amount, 0);
type Tab = 'Late' | 'Next 30 days' | 'Later' | 'Received';

export function Payments() {
  const { payments, now, lead, leads } = useCrm();
  const [tab, setTab] = useState<Tab>('Late');
  const [all, setAll] = useState(false);
  const due = (p: Payment) => Date.parse(p.dueAt);
  const unpaid = payments.filter((p) => !p.paidAt).sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  const received = payments
    .filter((p) => p.paidAt)
    .sort((a, b) => b.paidAt!.localeCompare(a.paidAt!));
  const groups: Record<Tab, Payment[]> = {
    Late: unpaid.filter((p) => due(p) < now),
    'Next 30 days': unpaid.filter((p) => due(p) >= now && due(p) < now + 30 * DAY),
    Later: unpaid.filter((p) => due(p) >= now + 30 * DAY),
    Received: received,
  };
  const rows = groups[tab];

  // Six months back and five ahead, so the chart shows both what came in and what is coming.
  const [year, thisMonth] = monthKey(now).split('-').map(Number);
  const months = Array.from({ length: 12 }, (_, i) =>
    new Date(Date.UTC(year, thisMonth - 1 + i - 6, 1)).toISOString().slice(0, 7),
  );
  const byMonth = (list: Payment[], at: (p: Payment) => string) =>
    months.map((m) => sum(list.filter((p) => monthKey(Date.parse(at(p))) === m)));
  const share = Math.round((sum(received) / Math.max(1, sum(payments))) * 100);

  return (
    <>
      <Head
        title="Payments"
        note={`Every booking gets a five-part payment plan. ${share}% of the ${money(sum(payments))} booked has come in.`}
      />
      <div className="stats">
        <Stat
          icon="check"
          tone="good"
          label="Received"
          value={money(sum(received))}
          note={plural(received.length, 'payment')}
        />
        <Stat
          icon="followups"
          tone="bad"
          label="Late"
          value={money(sum(groups.Late))}
          note={plural(groups.Late.length, 'payment')}
        />
        <Stat
          icon="payments"
          label="Due in 30 days"
          value={money(sum(groups['Next 30 days']))}
          note={plural(groups['Next 30 days'].length, 'payment')}
        />
        <Stat
          icon="trend"
          label="Still to come"
          value={money(sum(unpaid))}
          note={`From ${plural(leads.filter((l) => l.stage === 'Booked').length, 'booking')}`}
        />
      </div>
      <Card
        title="Money in, by month"
        note="What came in each month, and what is still owed for it."
      >
        <Legend
          items={[
            { name: 'Received', color: 'var(--c4)' },
            { name: 'Due and unpaid', color: 'var(--c3)' },
          ]}
        />
        <TimeChart
          label="Payments by month"
          labels={months.map((m) => month(m))}
          titles={months.map((m) => month(m, true))}
          series={[
            {
              name: 'Received',
              color: 'var(--c4)',
              values: byMonth(received, (p) => p.paidAt!),
              columns: true,
            },
            {
              name: 'Due and unpaid',
              color: 'var(--c3)',
              values: byMonth(unpaid, (p) => p.dueAt),
              columns: true,
            },
          ]}
          format={money}
          height={250}
        />
      </Card>
      <Card>
        <div className="tabs" role="group" aria-label="Payments">
          {(Object.keys(groups) as Tab[]).map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={t === tab}
              onClick={() => {
                setTab(t);
                setAll(false);
              }}
            >
              {t} <b>{groups[t].length}</b>
            </button>
          ))}
        </div>
        {rows.length ? (
          <table className="stack">
            <thead>
              <tr>
                <th>Buyer</th>
                <th>Home</th>
                <th>Instalment</th>
                <th className="num">Amount</th>
                <th>{tab === 'Received' ? 'Received' : 'Due'}</th>
                <th>
                  <span className="sr">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {(all ? rows : rows.slice(0, 15)).map((p) => {
                const buyer = lead(p.leadId);
                const late = -daysFromToday(p.dueAt, now);
                return (
                  <tr key={p.id}>
                    <td data-l="Buyer">
                      <span className="person">
                        <Avatar name={buyer?.name ?? ''} />
                        <LeadLink id={p.leadId} />
                      </span>
                    </td>
                    <td data-l="Home">
                      {buyer?.propertyId && <PropertyLink id={buyer.propertyId} />}
                    </td>
                    <td data-l="Instalment">{p.label}</td>
                    <td data-l="Amount" className="num">
                      <b>{money(p.amount)}</b>
                    </td>
                    <td data-l={tab === 'Received' ? 'Received' : 'Due'}>
                      {fullDate(p.paidAt ?? p.dueAt)}
                      <small className={tab === 'Late' ? 'under late' : 'under'}>
                        {p.paidAt
                          ? p.mode
                          : tab === 'Late'
                            ? late
                              ? `${plural(late, 'day')} late`
                              : 'Today'
                            : ''}
                      </small>
                    </td>
                    <td className="tools">
                      <PaymentActions payment={p} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <Empty>
            {tab === 'Late' ? 'Nobody is late. Every instalment due has come in.' : 'Nothing here.'}
          </Empty>
        )}
        {rows.length > 15 && !all && (
          <button type="button" className="more" onClick={() => setAll(true)}>
            Show all {rows.length}
          </button>
        )}
      </Card>
    </>
  );
}

export function PaymentActions({ payment: p }: { payment: Payment }) {
  const { open, act, me } = useCrm();
  if (p.paidAt)
    return me.role === 'manager' ? (
      <button
        type="button"
        className="quiet"
        onClick={() =>
          open({
            kind: 'confirm',
            title: 'Undo this payment?',
            text: `“${p.label}” of ${money(p.amount)} goes back to unpaid. Use this for a mistake or a refund.`,
            action: 'Undo payment',
            run: () => act('POST', `/payments/${p.id}/undo`, undefined, 'Payment undone'),
          })
        }
      >
        Undo
      </button>
    ) : null;
  return (
    <>
      <button
        type="button"
        className="quiet"
        onClick={() => open({ kind: 'message', leadId: p.leadId, about: 'payment' })}
      >
        Remind
      </button>
      <button type="button" onClick={() => open({ kind: 'receive', paymentId: p.id })}>
        Record payment
      </button>
    </>
  );
}
