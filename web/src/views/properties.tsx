import { useState } from 'react';
import {
  PROPERTY_STATUSES,
  PROPERTY_TYPES,
  type Project,
  type Property,
} from '../../../shared/types.ts';
import { Artwork } from '../artwork.tsx';
import { Icon } from '../icons.tsx';
import { useCrm } from '../crm.tsx';
import { describe, money, plural } from '../format.ts';
import { Card, Empty, Head, PropertyLink, Segments, Select, StatusTag } from '../ui.tsx';

const css = (p: Property) => p.status.replace(' ', '-').toLowerCase();
const BUDGETS = [0, 7500000, 10000000, 15000000, 25000000, 50000000];

export function Properties() {
  const { properties, projects, me, open } = useCrm();
  const [mode, setMode] = useState<'towers' | 'gallery' | 'list'>('towers');
  const [bhk, setBhk] = useState('Any size');
  const [budget, setBudget] = useState('0');
  const [status, setStatus] = useState('Any status');
  const [type, setType] = useState('Any type');

  const [count, setCount] = useState(12);
  const again =
    <T,>(set: (v: T) => void) =>
    (value: T) => {
      set(value);
      setCount(12);
    };

  const fits = (p: Property) =>
    (bhk === 'Any size' || p.bhk === Number(bhk[0])) &&
    (budget === '0' || p.price <= Number(budget)) &&
    (status === 'Any status' || p.status === status) &&
    (type === 'Any type' || p.type === type);
  const shown = properties.filter(fits);
  const free = shown.filter((p) => p.status === 'Available');
  const singles = properties.filter((p) => !p.projectId);

  const stock = (name: string) => properties.filter((p) => p.status === name);

  return (
    <>
      <Head
        title={`${plural(free.length, 'property', 'properties')} available`}
        note={`Worth ${money(free.reduce((n, p) => n + p.price, 0))} at list price`}
      >
        <Segments
          label="Layout"
          value={mode}
          options={[
            { value: 'towers', label: 'Buildings' },
            { value: 'gallery', label: 'Gallery' },
            { value: 'list', label: 'List' },
          ]}
          onChange={again(setMode)}
        />
        {me.role === 'manager' && (
          <button type="button" className="primary" onClick={() => open({ kind: 'propertyForm' })}>
            Add property
          </button>
        )}
      </Head>
      <Card className="stock-card">
        <div className="stock" aria-hidden="true">
          {PROPERTY_STATUSES.map(
            (s) =>
              !!stock(s).length && (
                <i
                  key={s}
                  className={`swatch ${s.replace(' ', '-').toLowerCase()}`}
                  style={{ flexGrow: stock(s).length }}
                />
              ),
          )}
        </div>
        <ul className="stock-key">
          {PROPERTY_STATUSES.map((s) => (
            <li key={s}>
              <StatusTag status={s} />
              <b>{stock(s).length}</b>
              <small>{money(stock(s).reduce((n, p) => n + p.price, 0))}</small>
            </li>
          ))}
        </ul>
        <div className="filters">
          <Select
            id="p-type"
            label="Type"
            value={type}
            options={['Any type', ...PROPERTY_TYPES]}
            onChange={again(setType)}
          />
          <Select
            id="p-bhk"
            label="Size"
            value={bhk}
            options={['Any size', '1 BHK', '2 BHK', '3 BHK', '4 BHK']}
            onChange={again(setBhk)}
          />
          <Select
            id="p-budget"
            label="Highest price"
            value={budget}
            options={BUDGETS.map((b) => ({
              value: String(b),
              label: b ? `Up to ${money(b)}` : 'Any price',
            }))}
            onChange={again(setBudget)}
          />
          <Select
            id="p-status"
            label="Status"
            value={status}
            options={['Any status', ...PROPERTY_STATUSES]}
            onChange={again(setStatus)}
          />
        </div>
      </Card>
      {mode === 'gallery' &&
        (shown.length ? (
          <>
            <div className="gallery">
              {shown.slice(0, count).map((p) => (
                <Tile key={p.id} property={p} />
              ))}
            </div>
            {shown.length > count && (
              <button type="button" className="more" onClick={() => setCount(count + 12)}>
                Show more of {shown.length}
              </button>
            )}
          </>
        ) : (
          <Empty>No properties match these filters.</Empty>
        ))}
      {mode === 'towers' ? (
        <>
          <div className="towers">
            {projects.map((p) => (
              <Tower
                key={p.id}
                project={p}
                units={properties.filter((u) => u.projectId === p.id)}
                fits={fits}
              />
            ))}
          </div>
          <section>
            <h2 className="gap">Villas, plots and offices</h2>
            <div className="gallery">
              {singles.map((p) => (
                <Tile key={p.id} property={p} dim={!fits(p)} />
              ))}
            </div>
          </section>
        </>
      ) : mode === 'gallery' ? null : shown.length ? (
        <Card>
          <table className="stack">
            <thead>
              <tr>
                <th>Property</th>
                <th>Status</th>
                <th>Description</th>
                <th>Area</th>
                <th>Facing</th>
                <th className="num">Price</th>
                <th className="num">Per sq ft</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((p) => (
                <tr key={p.id}>
                  <td data-l="Property">
                    <PropertyLink id={p.id} />
                  </td>
                  <td data-l="Status">
                    <StatusTag status={p.status} />
                  </td>
                  <td data-l="Description">{describe(p)}</td>
                  <td data-l="Area">{p.locality}</td>
                  <td data-l="Facing">{p.facing}</td>
                  <td data-l="Price" className="num">
                    {money(p.price)}
                  </td>
                  <td data-l="Per sq ft" className="num">
                    ₹{Math.round(p.price / p.area).toLocaleString('en-IN')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      ) : (
        <Empty>No properties match these filters.</Empty>
      )}
    </>
  );
}

/** The building drawn as it stands: top floor first, one cell for each flat. */
function Tower(props: { project: Project; units: Property[]; fits: (p: Property) => boolean }) {
  const { open } = useCrm();
  const floors = [...new Set(props.units.map((u) => u.floor!))].sort((a, b) => b - a);
  const free = props.units.filter((u) => u.status === 'Available').length;
  return (
    <section className="card tower">
      <div className="roof" aria-hidden="true" />
      <div className="walls">
        {floors.map((f) => (
          <div key={f} className="floor">
            <span>{f}</span>
            {props.units
              .filter((u) => u.floor === f)
              .sort((a, b) => a.line! - b.line!)
              .map((u) => (
                <button
                  key={u.id}
                  type="button"
                  className={`unit ${css(u)}${props.fits(u) ? '' : ' dim'}`}
                  title={`${u.code}: ${describe(u)}, ${money(u.price)}, ${u.status}`}
                  aria-label={`${u.code}, ${describe(u)}, ${money(u.price)}, ${u.status}`}
                  onClick={() => open({ kind: 'property', id: u.id })}
                >
                  {u.bhk} BHK
                </button>
              ))}
          </div>
        ))}
      </div>
      <h2>{props.project.name}</h2>
      <p>
        {props.project.locality}. {free} of {props.units.length} available
      </p>
    </section>
  );
}

function Tile({ property: p, dim }: { property: Property; dim?: boolean }) {
  const { open, visits } = useCrm();
  const seen = visits.filter((v) => v.propertyId === p.id && v.status === 'Done').length;
  return (
    <button
      type="button"
      className={dim ? 'home dim' : 'home'}
      onClick={() => open({ kind: 'property', id: p.id })}
    >
      <span className="home-art">
        <Artwork property={p} />
        <StatusTag status={p.status} />
      </span>
      <b>{money(p.price)}</b>
      <span>{p.code}</span>
      <small>
        {p.bhk && (
          <span>
            <Icon name="bed" size={17} /> {p.bhk} BHK
          </span>
        )}
        <span>
          <Icon name="area" size={16} /> {p.area.toLocaleString('en-IN')} sq ft
        </span>
        <span>
          <Icon name="visits" size={16} /> {p.locality}
        </span>
        {seen > 0 && <span>{plural(seen, 'visit')}</span>}
      </small>
    </button>
  );
}
