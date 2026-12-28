import { useState } from 'react';
import {
  PROPERTY_STATUSES,
  PROPERTY_TYPES,
  type Project,
  type Property,
} from '../../../shared/types.ts';
import { useCrm } from '../crm.tsx';
import { describe, money, plural } from '../format.ts';
import { Empty, PropertyLink, Segments, Select, StatusTag } from '../ui.tsx';

const css = (p: Property) => p.status.replace(' ', '-').toLowerCase();
const BUDGETS = [0, 7500000, 10000000, 15000000, 25000000, 50000000];

export function Properties() {
  const { properties, projects, me, open } = useCrm();
  const [mode, setMode] = useState<'towers' | 'list'>('towers');
  const [bhk, setBhk] = useState('Any size');
  const [budget, setBudget] = useState('0');
  const [status, setStatus] = useState('Any status');
  const [type, setType] = useState('Any type');

  const fits = (p: Property) =>
    (bhk === 'Any size' || p.bhk === Number(bhk[0])) &&
    (budget === '0' || p.price <= Number(budget)) &&
    (status === 'Any status' || p.status === status) &&
    (type === 'Any type' || p.type === type);
  const shown = properties.filter(fits);
  const free = shown.filter((p) => p.status === 'Available');
  const singles = properties.filter((p) => !p.projectId);

  return (
    <>
      <header className="head">
        <div>
          <h1>{plural(free.length, 'property', 'properties')} available</h1>
          <p>Worth {money(free.reduce((n, p) => n + p.price, 0))} at list price.</p>
        </div>
        <div className="filters">
          <Segments
            label="Layout"
            value={mode}
            options={[
              { value: 'towers', label: 'Buildings' },
              { value: 'list', label: 'List' },
            ]}
            onChange={setMode}
          />
          <Select
            id="p-type"
            label="Type"
            value={type}
            options={['Any type', ...PROPERTY_TYPES]}
            onChange={setType}
          />
          <Select
            id="p-bhk"
            label="Size"
            value={bhk}
            options={['Any size', '1 BHK', '2 BHK', '3 BHK', '4 BHK']}
            onChange={setBhk}
          />
          <Select
            id="p-budget"
            label="Highest price"
            value={budget}
            options={BUDGETS.map((b) => ({
              value: String(b),
              label: b ? `Up to ${money(b)}` : 'Any price',
            }))}
            onChange={setBudget}
          />
          <Select
            id="p-status"
            label="Status"
            value={status}
            options={['Any status', ...PROPERTY_STATUSES]}
            onChange={setStatus}
          />
          {me.role === 'manager' && (
            <button
              type="button"
              className="primary"
              onClick={() => open({ kind: 'propertyForm' })}
            >
              Add property
            </button>
          )}
        </div>
      </header>
      {mode === 'towers' ? (
        <>
          <p className="key">
            {PROPERTY_STATUSES.map((s) => (
              <StatusTag key={s} status={s} />
            ))}
          </p>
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
            <h2>Villas, plots and offices</h2>
            <div className="singles">
              {singles.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={fits(p) ? 'single' : 'single dim'}
                  onClick={() => open({ kind: 'property', id: p.id })}
                >
                  <i className={`swatch ${css(p)}`} />
                  <b>{p.code}</b>
                  <span>{money(p.price)}</span>
                  <small>
                    {describe(p)}. {p.status}
                  </small>
                </button>
              ))}
            </div>
          </section>
        </>
      ) : shown.length ? (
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
    <section className="tower">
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
