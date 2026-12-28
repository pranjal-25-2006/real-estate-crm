import { useState } from 'react';
import { atHour, fromLocalInput, toLocalInput } from '../../shared/time.ts';
import {
  CHANNELS,
  LOST_REASONS,
  PROPERTY_STATUSES,
  PROPERTY_TYPES,
  SOURCES,
  STAGES,
  TIMELINES,
  type Activity,
  type Channel,
  type LostReason,
  type Match,
  type Property,
} from '../../shared/types.ts';
import { useCrm, useLoad, type Dialog } from './crm.tsx';
import { ago, day, describe, fullDate, money, time } from './format.ts';
import {
  Band,
  Empty,
  Field,
  Form,
  LeadLink,
  Modal,
  PropertyLink,
  Select,
  StatusTag,
} from './ui.tsx';
import { FollowUpRow } from './views/follow-ups.tsx';

export function Dialogs() {
  const { dialogs } = useCrm();
  return dialogs.map((d, i) => <One key={i} dialog={d} />);
}

function One({ dialog: d }: { dialog: Dialog }) {
  switch (d.kind) {
    case 'lead':
      return <LeadPanel id={d.id} />;
    case 'property':
      return <PropertyPanel id={d.id} />;
    case 'leadForm':
      return <LeadForm id={d.id} />;
    case 'propertyForm':
      return <PropertyForm id={d.id} />;
    case 'visitForm':
      return <VisitForm {...d} />;
    case 'outcome':
      return <Outcome visitId={d.visitId} />;
    case 'followUpForm':
      return <FollowUpForm leadId={d.leadId} />;
    case 'book':
      return <Book leadId={d.leadId} propertyId={d.propertyId} />;
    case 'lose':
      return <Lose leadId={d.leadId} />;
    case 'confirm':
      return (
        <Modal title={d.title}>
          <Form
            action={d.action}
            danger
            submit={async () => ((await d.run()) ? null : 'That did not work.')}
          >
            <p className="wide">{d.text}</p>
          </Form>
        </Modal>
      );
  }
}

// ---- panels

function LeadPanel({ id }: { id: string }) {
  const {
    lead: find,
    move,
    open,
    close,
    act,
    visits,
    followUps,
    property,
    agentName,
    me,
  } = useCrm();
  const activities = useLoad<Activity[]>(`/leads/${id}/activities`);
  const matches = useLoad<Match[]>(`/leads/${id}/matches`);
  const lead = find(id);
  if (!lead)
    return (
      <Modal side title="Lead">
        <Empty>This lead is no longer available.</Empty>
      </Modal>
    );
  const closed = lead.stage === 'Booked' || lead.stage === 'Lost';
  const tasks = followUps.filter((f) => f.leadId === id && !f.doneAt);
  const ahead = visits.filter((v) => v.leadId === id && v.status === 'Scheduled');
  const remove = () =>
    open({
      kind: 'confirm',
      title: `Delete ${lead.name}?`,
      text: 'This removes the lead with its visits, follow-ups and history. It cannot be undone.',
      action: 'Delete lead',
      run: async () => {
        const ok = await act('DELETE', `/leads/${id}`, undefined, 'Lead deleted');
        if (ok) close(); // closes this confirmation, and the form then closes the panel
        return ok;
      },
    });

  return (
    <Modal side title={lead.name}>
      <div className="facts">
        <p>
          <a href={`tel:${lead.phone.replace(/\s/g, '')}`}>{lead.phone}</a>
          {lead.email && (
            <>
              <br />
              <a href={`mailto:${lead.email}`}>{lead.email}</a>
            </>
          )}
        </p>
        <Field label="Stage">
          <Select
            id="lead-stage"
            value={lead.stage}
            options={STAGES}
            onChange={(s) => move(lead, s)}
          />
        </Field>
      </div>
      {lead.stage === 'Booked' && (
        <p className="banner">
          Booked <PropertyLink id={lead.propertyId!} /> for {money(lead.dealValue!)} on{' '}
          {fullDate(lead.bookedAt!)}.
        </p>
      )}
      {lead.stage === 'Lost' && <p className="banner">Lost: {lead.lostReason!.toLowerCase()}.</p>}
      <dl className="details">
        <div>
          <dt>Looking for</dt>
          <dd>
            {lead.bhk ? `${lead.bhk} BHK ` : ''}
            {lead.type}
          </dd>
        </div>
        <div>
          <dt>Budget</dt>
          <dd>
            {lead.budgetMin ? `${money(lead.budgetMin)} to ` : 'Up to '}
            {money(lead.budgetMax)}
          </dd>
        </div>
        <div>
          <dt>Areas</dt>
          <dd>{lead.localities.join(', ') || 'Anywhere'}</dd>
        </div>
        <div>
          <dt>Buying</dt>
          <dd>{lead.timeline}</dd>
        </div>
        <div>
          <dt>Source</dt>
          <dd>{lead.source}</dd>
        </div>
        <div>
          <dt>Agent</dt>
          <dd>{agentName(lead.agentId)}</dd>
        </div>
      </dl>
      <div className="actions">
        {!closed && (
          <>
            <button
              type="button"
              className="primary"
              onClick={() => open({ kind: 'visitForm', leadId: id })}
            >
              Schedule visit
            </button>
            <button type="button" onClick={() => open({ kind: 'followUpForm', leadId: id })}>
              Plan follow-up
            </button>
          </>
        )}
        <button type="button" onClick={() => open({ kind: 'leadForm', id })}>
          Edit
        </button>
        {me.role === 'manager' && lead.stage !== 'Booked' && (
          <button type="button" className="quiet" onClick={remove}>
            Delete
          </button>
        )}
      </div>

      {!closed && (
        <section>
          <h3>
            Score <Band lead={lead} />
          </h3>
          <ul className="points">
            {lead.score.reasons.map((r) => (
              <li key={r.label}>
                <b>{r.points > 0 ? `+${r.points}` : `−${-r.points}`}</b> {r.label}
              </li>
            ))}
          </ul>
        </section>
      )}

      {(tasks.length > 0 || ahead.length > 0) && (
        <section>
          <h3>Next</h3>
          <ul className="rows">
            {ahead.map((v) => (
              <li key={v.id}>
                <div className="row-main">
                  <span>
                    Visit to <PropertyLink id={v.propertyId} />
                  </span>
                  <small>
                    {day(v.at)}, {time(v.at)}
                  </small>
                </div>
                <div className="row-actions">
                  {Date.parse(v.at) < Date.now() ? (
                    <button type="button" onClick={() => open({ kind: 'outcome', visitId: v.id })}>
                      Record outcome
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => open({ kind: 'visitForm', visitId: v.id })}
                    >
                      Move
                    </button>
                  )}
                </div>
              </li>
            ))}
            {tasks.map((f) => (
              <FollowUpRow key={f.id} task={f} />
            ))}
          </ul>
        </section>
      )}

      {!closed && (
        <section>
          <h3>Properties that fit</h3>
          {matches && !matches.length && (
            <Empty>Nothing available fits this buyer right now.</Empty>
          )}
          <ul className="rows">
            {matches?.map((m) => {
              const p = property(m.propertyId)!;
              return (
                <li key={p.id}>
                  <div className="row-main">
                    <span>
                      <PropertyLink id={p.id} /> {money(p.price)}
                    </span>
                    <small>
                      {m.fit}% fit: {m.notes.join(', ')}
                    </small>
                  </div>
                  <div className="row-actions">
                    <button
                      type="button"
                      aria-label={`Schedule a visit to ${p.code}`}
                      onClick={() => open({ kind: 'visitForm', leadId: id, propertyId: p.id })}
                    >
                      Visit
                    </button>
                    <button
                      type="button"
                      className="quiet"
                      aria-label={`Book ${p.code}`}
                      onClick={() => open({ kind: 'book', leadId: id, propertyId: p.id })}
                    >
                      Book
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section>
        <h3>History</h3>
        <LogForm leadId={id} />
        <ol className="history">
          {activities?.map((a) => (
            <li key={a.id}>
              <small>
                {ago(a.at)}, {time(a.at)}
              </small>
              <span>
                {CHANNELS.includes(a.kind as Channel) && <b>{a.kind}: </b>}
                {a.text}
              </span>
            </li>
          ))}
        </ol>
      </section>
    </Modal>
  );
}

function LogForm({ leadId }: { leadId: string }) {
  const { act } = useCrm();
  const [kind, setKind] = useState<Channel | 'note'>('Call');
  const [text, setText] = useState('');
  return (
    <form
      className="log"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await act('POST', `/leads/${leadId}/activities`, { kind, text }, 'Added to history'))
          setText('');
      }}
    >
      <Select
        id="log-kind"
        label="What happened"
        value={kind}
        options={[...CHANNELS, { value: 'note', label: 'Note' }]}
        onChange={setKind}
      />
      <input
        id="log-text"
        aria-label="What was said"
        placeholder="What was said"
        maxLength={500}
        required
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <button>Add</button>
    </form>
  );
}

function PropertyPanel({ id }: { id: string }) {
  const { property, projects, leads, visits, open, close, act, me } = useCrm();
  const matches = useLoad<Match[]>(`/properties/${id}/matches`);
  const p = property(id);
  if (!p)
    return (
      <Modal side title="Property">
        <Empty>This property is no longer listed.</Empty>
      </Modal>
    );
  const buyer = leads.find((l) => l.propertyId === id);
  const seen = visits.filter((v) => v.propertyId === id && v.status === 'Done');
  const free = p.status === 'Available' || p.status === 'On hold';
  return (
    <Modal side title={p.code}>
      <p>
        <StatusTag status={p.status} />
      </p>
      {buyer && (
        <p className="banner">
          {p.status} to <LeadLink id={buyer.id} /> for {money(buyer.dealValue!)}.
        </p>
      )}
      <dl className="details">
        <div>
          <dt>List price</dt>
          <dd>{money(p.price)}</dd>
        </div>
        <div>
          <dt>Per sq ft</dt>
          <dd>₹{Math.round(p.price / p.area).toLocaleString('en-IN')}</dd>
        </div>
        <div>
          <dt>Description</dt>
          <dd>{describe(p)}</dd>
        </div>
        <div>
          <dt>Location</dt>
          <dd>
            {p.projectId && `${projects.find((x) => x.id === p.projectId)?.name}, `}
            {p.locality}
          </dd>
        </div>
        {p.floor && (
          <div>
            <dt>Floor</dt>
            <dd>{p.floor}</dd>
          </div>
        )}
        <div>
          <dt>Facing</dt>
          <dd>{p.facing || 'Not recorded'}</dd>
        </div>
        <div>
          <dt>Listed</dt>
          <dd>{ago(p.listedAt)}</dd>
        </div>
        <div>
          <dt>Visits so far</dt>
          <dd>{seen.length}</dd>
        </div>
      </dl>
      <div className="actions">
        {free && (
          <button
            type="button"
            className="primary"
            onClick={() => open({ kind: 'visitForm', propertyId: id })}
          >
            Schedule visit
          </button>
        )}
        {me.role === 'manager' && (
          <>
            <button type="button" onClick={() => open({ kind: 'propertyForm', id })}>
              Edit
            </button>
            <button
              type="button"
              className="quiet"
              onClick={() =>
                open({
                  kind: 'confirm',
                  title: `Delete ${p.code}?`,
                  text: 'Only properties with no visits or bookings can be deleted.',
                  action: 'Delete property',
                  run: async () => {
                    const ok = await act(
                      'DELETE',
                      `/properties/${id}`,
                      undefined,
                      'Property deleted',
                    );
                    if (ok) close();
                    return ok;
                  },
                })
              }
            >
              Delete
            </button>
          </>
        )}
      </div>
      {free && (
        <section>
          <h3>Buyers who fit</h3>
          {matches && !matches.length && <Empty>No open lead fits this property yet.</Empty>}
          <ul className="rows">
            {matches?.map((m) => (
              <li key={m.leadId}>
                <div className="row-main">
                  <LeadLink id={m.leadId} />
                  <small>
                    {m.fit}% fit: {m.notes.join(', ')}
                  </small>
                </div>
                <div className="row-actions">
                  <button
                    type="button"
                    onClick={() => open({ kind: 'visitForm', leadId: m.leadId, propertyId: id })}
                  >
                    Visit
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      {!!seen.length && (
        <section>
          <h3>What visitors said</h3>
          <ol className="history">
            {seen
              .sort((a, b) => b.at.localeCompare(a.at))
              .map((v) => (
                <li key={v.id}>
                  <small>
                    {ago(v.at)}, interest {v.interest} of 5
                  </small>
                  <span>
                    <LeadLink id={v.leadId} /> {v.feedback}
                  </span>
                </li>
              ))}
          </ol>
        </section>
      )}
    </Modal>
  );
}

// ---- forms

const LAKH = 100000;
const toLakh = (n: number) => String(n / LAKH);
const fromLakh = (s: string) => Math.round(Number(s) * LAKH);
const lakhHint = (s: string) =>
  Number(s) > 0 ? money(fromLakh(s)) : 'In lakh, so 120 means ₹1.2 Cr';
const sizes = ['Any', '1', '2', '3', '4', '5'];
const hasRooms = (type: string) => type === 'Apartment' || type === 'Villa';

function LeadForm({ id }: { id?: string }) {
  const { lead: find, agents, me, agentId, send, properties } = useCrm();
  const lead = id ? find(id) : undefined;
  const places = [...new Set(properties.map((p) => p.locality))].sort();
  const [f, setF] = useState({
    name: lead?.name ?? '',
    phone: lead?.phone ?? '',
    email: lead?.email ?? '',
    source: lead?.source ?? SOURCES[0],
    agentId: lead?.agentId ?? me.agentId ?? (agentId || agents[0].id),
    min: lead ? toLakh(lead.budgetMin) : '',
    max: lead ? toLakh(lead.budgetMax) : '',
    type: lead?.type ?? PROPERTY_TYPES[0],
    bhk: lead?.bhk ? String(lead.bhk) : 'Any',
    localities: lead?.localities ?? [],
    timeline: lead?.timeline ?? TIMELINES[1],
  });
  const set =
    <K extends keyof typeof f>(key: K) =>
    (value: (typeof f)[K]) =>
      setF({ ...f, [key]: value });
  const submit = () => {
    const body = {
      name: f.name,
      phone: f.phone,
      email: f.email,
      source: f.source,
      agentId: f.agentId,
      budgetMin: fromLakh(f.min || '0'),
      budgetMax: fromLakh(f.max),
      type: f.type,
      bhk: hasRooms(f.type) && f.bhk !== 'Any' ? Number(f.bhk) : null,
      localities: f.localities,
      timeline: f.timeline,
    };
    return id
      ? send('PUT', `/leads/${id}`, body, 'Lead saved')
      : send('POST', '/leads', body, `${f.name} added, with a first call due within the hour`);
  };
  return (
    <Modal title={id ? `Edit ${lead?.name}` : 'Add lead'}>
      <Form action={id ? 'Save lead' : 'Add lead'} submit={submit}>
        <Field label="Name">
          <input
            id="lf-name"
            required
            maxLength={120}
            autoFocus
            value={f.name}
            onChange={(e) => set('name')(e.target.value)}
          />
        </Field>
        <Field label="Phone">
          <input
            id="lf-phone"
            type="tel"
            required
            maxLength={20}
            value={f.phone}
            onChange={(e) => set('phone')(e.target.value)}
          />
        </Field>
        <Field label="Email (optional)">
          <input
            id="lf-email"
            type="email"
            value={f.email}
            onChange={(e) => set('email')(e.target.value)}
          />
        </Field>
        <Field label="Source">
          <Select id="lf-source" value={f.source} options={SOURCES} onChange={set('source')} />
        </Field>
        <Field label="Looking for">
          <Select id="lf-type" value={f.type} options={PROPERTY_TYPES} onChange={set('type')} />
        </Field>
        {hasRooms(f.type) && (
          <Field label="Bedrooms (BHK)">
            <Select id="lf-bhk" value={f.bhk} options={sizes} onChange={set('bhk')} />
          </Field>
        )}
        <Field label="Lowest budget (₹ lakh, optional)">
          <input
            id="lf-min"
            type="number"
            min="0"
            step="any"
            value={f.min}
            onChange={(e) => set('min')(e.target.value)}
          />
        </Field>
        <Field label="Highest budget (₹ lakh)" hint={lakhHint(f.max)}>
          <input
            id="lf-max"
            type="number"
            min="1"
            step="any"
            required
            value={f.max}
            onChange={(e) => set('max')(e.target.value)}
          />
        </Field>
        <Field label="Buying">
          <Select
            id="lf-timeline"
            value={f.timeline}
            options={TIMELINES}
            onChange={set('timeline')}
          />
        </Field>
        {me.role === 'manager' && (
          <Field label="Agent">
            <Select
              id="lf-agent"
              value={f.agentId}
              options={agents.map((a) => ({ value: a.id, label: a.name }))}
              onChange={set('agentId')}
            />
          </Field>
        )}
        <fieldset className="wide">
          <legend>Preferred areas</legend>
          {places.map((place) => (
            <label key={place} className="check">
              <input
                id={`lf-place-${place}`}
                type="checkbox"
                checked={f.localities.includes(place)}
                onChange={(e) =>
                  set('localities')(
                    e.target.checked
                      ? [...f.localities, place]
                      : f.localities.filter((x) => x !== place),
                  )
                }
              />
              {place}
            </label>
          ))}
        </fieldset>
      </Form>
    </Modal>
  );
}

function PropertyForm({ id }: { id?: string }) {
  const { property, properties, send } = useCrm();
  const p = id ? property(id) : undefined;
  const [f, setF] = useState({
    code: p?.code ?? '',
    type: p?.type ?? PROPERTY_TYPES[1],
    bhk: p?.bhk ? String(p.bhk) : '3',
    area: p ? String(p.area) : '',
    price: p ? toLakh(p.price) : '',
    locality: p?.locality ?? '',
    facing: p?.facing ?? '',
    status: p?.status ?? 'Available',
  });
  const set =
    <K extends keyof typeof f>(key: K) =>
    (value: (typeof f)[K]) =>
      setF({ ...f, [key]: value });
  // Booked is set by the pipeline, so it is only offered where it is already true.
  const taken = p?.status === 'Booked' || p?.status === 'Sold';
  const statuses = PROPERTY_STATUSES.filter((s) =>
    taken ? s === 'Booked' || s === 'Sold' : s !== 'Booked',
  );
  const submit = () => {
    const body = {
      ...f,
      code: f.code.trim(),
      bhk: hasRooms(f.type) ? Number(f.bhk) : null,
      area: Math.round(Number(f.area)),
      price: fromLakh(f.price),
    };
    return id
      ? send('PUT', `/properties/${id}`, body, 'Property saved')
      : send('POST', '/properties', body, `${body.code} added`);
  };
  return (
    <Modal title={p ? `Edit ${p.code}` : 'Add property'}>
      <Form action={p ? 'Save property' : 'Add property'} submit={submit}>
        <Field label="Name or unit number">
          <input
            id="pf-code"
            required
            maxLength={60}
            autoFocus
            value={f.code}
            onChange={(e) => set('code')(e.target.value)}
          />
        </Field>
        <Field label="Type">
          <Select id="pf-type" value={f.type} options={PROPERTY_TYPES} onChange={set('type')} />
        </Field>
        {hasRooms(f.type) && (
          <Field label="Bedrooms (BHK)">
            <Select id="pf-bhk" value={f.bhk} options={sizes.slice(1)} onChange={set('bhk')} />
          </Field>
        )}
        <Field label="Area (sq ft)">
          <input
            id="pf-area"
            type="number"
            min="1"
            required
            value={f.area}
            onChange={(e) => set('area')(e.target.value)}
          />
        </Field>
        <Field label="Price (₹ lakh)" hint={lakhHint(f.price)}>
          <input
            id="pf-price"
            type="number"
            min="1"
            step="any"
            required
            value={f.price}
            onChange={(e) => set('price')(e.target.value)}
          />
        </Field>
        <Field label="Area of the city">
          <input
            id="pf-locality"
            list="places"
            required
            maxLength={60}
            value={f.locality}
            onChange={(e) => set('locality')(e.target.value)}
          />
          <datalist id="places">
            {[...new Set(properties.map((x) => x.locality))].map((x) => (
              <option key={x} value={x} />
            ))}
          </datalist>
        </Field>
        <Field label="Facing (optional)">
          <input
            id="pf-facing"
            maxLength={20}
            value={f.facing}
            onChange={(e) => set('facing')(e.target.value)}
          />
        </Field>
        <Field label="Status">
          <Select id="pf-status" value={f.status} options={statuses} onChange={set('status')} />
        </Field>
      </Form>
    </Modal>
  );
}

const unitOption = (p: Property) => ({
  value: p.id,
  label: `${p.code}, ${p.bhk ? `${p.bhk} BHK` : p.type}, ${money(p.price)}`,
});

function VisitForm(props: { leadId?: string; propertyId?: string; visitId?: string }) {
  const { leads, lead, property, properties, visits, send } = useCrm();
  const visit = visits.find((v) => v.id === props.visitId);
  const buyers = leads
    .filter((l) => l.stage !== 'Booked' && l.stage !== 'Lost')
    .sort((a, b) => a.name.localeCompare(b.name));
  const units = properties.filter((p) => p.status === 'Available' || p.status === 'On hold');
  const [leadId, setLeadId] = useState(visit?.leadId ?? props.leadId ?? '');
  const [propertyId, setPropertyId] = useState(visit?.propertyId ?? props.propertyId ?? '');
  const [at, setAt] = useState(
    toLocalInput(visit ? Date.parse(visit.at) : atHour(Date.now(), 1, 11)),
  );
  const submit = async () => {
    if (!at) return 'Choose a date and time.';
    const when = fromLocalInput(at);
    return visit
      ? send('POST', `/visits/${visit.id}/reschedule`, { at: when }, 'Visit moved')
      : send(
          'POST',
          '/visits',
          { leadId, propertyId, at: when },
          `Visit scheduled for ${day(when)}, ${time(when)}`,
        );
  };
  return (
    <Modal title={visit ? 'Move visit' : 'Schedule visit'}>
      <Form action={visit ? 'Move visit' : 'Schedule visit'} submit={submit}>
        {visit ? (
          <p className="wide">
            {lead(visit.leadId)?.name} at {property(visit.propertyId)?.code}
          </p>
        ) : (
          <>
            <Field label="Buyer" wide>
              <select
                id="vf-lead"
                required
                value={leadId}
                onChange={(e) => setLeadId(e.target.value)}
              >
                <option value="">Choose a buyer</option>
                {buyers.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            </Field>
            <UnitField value={propertyId} units={units} onChange={setPropertyId} />
          </>
        )}
        <Field
          label="Date and time (India)"
          hint="Visits take an hour. Clashes for the agent are refused."
          wide
        >
          <input
            id="vf-at"
            type="datetime-local"
            required
            value={at}
            onChange={(e) => setAt(e.target.value)}
          />
        </Field>
      </Form>
    </Modal>
  );
}

const UnitField = (props: { value: string; units: Property[]; onChange: (id: string) => void }) => (
  <Field label="Property" wide>
    <select id="unit" required value={props.value} onChange={(e) => props.onChange(e.target.value)}>
      <option value="">Choose a property</option>
      {props.units.map(unitOption).map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  </Field>
);

function Outcome({ visitId }: { visitId: string }) {
  const { visits, lead, property, send } = useCrm();
  const visit = visits.find((v) => v.id === visitId);
  const [status, setStatus] = useState<'Done' | 'No-show'>('Done');
  const [interest, setInterest] = useState(0);
  const [feedback, setFeedback] = useState('');
  if (!visit) return null;
  return (
    <Modal title="How did the visit go?">
      <Form
        action="Save outcome"
        submit={() =>
          send(
            'POST',
            `/visits/${visitId}/close`,
            { status, feedback, interest: status === 'Done' && interest ? interest : undefined },
            'Outcome saved, with a follow-up planned for tomorrow',
          )
        }
      >
        <p className="wide">
          {lead(visit.leadId)?.name} at {property(visit.propertyId)?.code}, {day(visit.at)},{' '}
          {time(visit.at)}
        </p>
        <fieldset className="wide">
          <legend>Did they come?</legend>
          {(['Done', 'No-show'] as const).map((s) => (
            <label key={s} className="check">
              <input
                id={`of-${s}`}
                type="radio"
                name="came"
                checked={status === s}
                onChange={() => setStatus(s)}
              />
              {s === 'Done' ? 'Yes' : 'No, they did not turn up'}
            </label>
          ))}
        </fieldset>
        {status === 'Done' && (
          <fieldset className="wide">
            <legend>How interested were they?</legend>
            {[1, 2, 3, 4, 5].map((n) => (
              <label key={n} className="check">
                <input
                  id={`of-i${n}`}
                  type="radio"
                  name="interest"
                  checked={interest === n}
                  onChange={() => setInterest(n)}
                />
                {n === 1 ? '1, not at all' : n === 5 ? '5, ready to buy' : n}
              </label>
            ))}
          </fieldset>
        )}
        <Field label="What they said (optional)" wide>
          <textarea
            id="of-feedback"
            rows={3}
            maxLength={500}
            value={feedback}
            onChange={(e) => setFeedback(e.target.value)}
          />
        </Field>
      </Form>
    </Modal>
  );
}

function FollowUpForm({ leadId }: { leadId: string }) {
  const { lead, send } = useCrm();
  const [channel, setChannel] = useState<Channel>('Call');
  const [due, setDue] = useState(toLocalInput(atHour(Date.now(), 1, 11)));
  const [note, setNote] = useState('');
  return (
    <Modal title={`Follow up with ${lead(leadId)?.name}`}>
      <Form
        action="Plan follow-up"
        submit={async () =>
          due
            ? send(
                'POST',
                '/follow-ups',
                { leadId, channel, note, dueAt: fromLocalInput(due) },
                'Follow-up planned',
              )
            : 'Choose a date and time.'
        }
      >
        <Field label="How">
          <Select id="ff-channel" value={channel} options={CHANNELS} onChange={setChannel} />
        </Field>
        <Field label="When (India)">
          <input
            id="ff-due"
            type="datetime-local"
            required
            value={due}
            onChange={(e) => setDue(e.target.value)}
          />
        </Field>
        <Field label="What about" wide>
          <input
            id="ff-note"
            required
            maxLength={200}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </Field>
      </Form>
    </Modal>
  );
}

function Book(props: { leadId: string; propertyId?: string }) {
  const { lead, property, properties, visits, send } = useCrm();
  const seen = visits
    .filter((v) => v.leadId === props.leadId && v.status === 'Done')
    .sort((a, b) => (b.interest ?? 0) - (a.interest ?? 0))
    .map((v) => property(v.propertyId)!)
    .filter((p) => p.status === 'Available' || p.status === 'On hold');
  const first = props.propertyId ?? seen[0]?.id ?? '';
  const [unit, setUnit] = useState(first);
  const [price, setPrice] = useState(first ? toLakh(property(first)!.price) : '');
  const list = property(unit)?.price;
  const gap = list && price ? 1 - fromLakh(price) / list : 0;
  return (
    <Modal title={`Book for ${lead(props.leadId)?.name}`}>
      <Form
        action="Confirm booking"
        submit={() =>
          send(
            'POST',
            `/leads/${props.leadId}/move`,
            { stage: 'Booked', propertyId: unit, dealValue: fromLakh(price) },
            `${property(unit)?.code} is booked`,
          )
        }
      >
        <UnitField
          value={unit}
          units={properties.filter((p) => p.status === 'Available' || p.status === 'On hold')}
          onChange={(id) => {
            setUnit(id);
            setPrice(id ? toLakh(property(id)!.price) : '');
          }}
        />
        <Field
          label="Agreed price (₹ lakh)"
          wide
          hint={
            list
              ? `${money(fromLakh(price || '0'))}, ${
                  Math.abs(gap) < 0.0005
                    ? 'the list price'
                    : `${Math.abs(gap * 100).toFixed(1)}% ${gap > 0 ? 'below' : 'above'} the list price of ${money(list)}`
                }`
              : 'Choose the property first'
          }
        >
          <input
            id="bf-price"
            type="number"
            min="1"
            step="any"
            required
            value={price}
            onChange={(e) => setPrice(e.target.value)}
          />
        </Field>
      </Form>
    </Modal>
  );
}

function Lose({ leadId }: { leadId: string }) {
  const { lead, send } = useCrm();
  const [reason, setReason] = useState<LostReason>(LOST_REASONS[0]);
  return (
    <Modal title={`Mark ${lead(leadId)?.name} as lost`}>
      <Form
        action="Mark as lost"
        submit={() =>
          send(
            'POST',
            `/leads/${leadId}/move`,
            { stage: 'Lost', lostReason: reason },
            'Marked as lost',
          )
        }
      >
        <Field label="Why" hint="Planned visits and follow-ups are cleared." wide>
          <Select id="lost-reason" value={reason} options={LOST_REASONS} onChange={setReason} />
        </Field>
      </Form>
    </Modal>
  );
}
