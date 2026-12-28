import { useState } from 'react';
import { useCrm } from './crm.tsx';
import { describe, money } from './format.ts';

export function Search() {
  const { leads, properties, open } = useCrm();
  const [text, setText] = useState('');
  const q = text.trim().toLowerCase();
  const number = q.replace(/\D/g, '');
  const people = q
    ? leads
        .filter(
          (l) =>
            l.name.toLowerCase().includes(q) ||
            (number.length >= 4 && l.phone.replace(/\D/g, '').includes(number)),
        )
        .slice(0, 5)
    : [];
  const units = q ? properties.filter((p) => p.code.toLowerCase().includes(q)).slice(0, 5) : [];
  const go = (run: () => void) => () => {
    setText('');
    run();
  };
  return (
    <div className="search" onKeyDown={(e) => e.key === 'Escape' && setText('')}>
      <input
        id="search"
        type="search"
        placeholder="Find a buyer, phone or unit"
        aria-label="Find a buyer, phone or unit"
        autoComplete="off"
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      {q && (
        <div className="results">
          {people.map((l) => (
            <button key={l.id} type="button" onClick={go(() => open({ kind: 'lead', id: l.id }))}>
              <b>{l.name}</b> <span>{l.stage}</span>
            </button>
          ))}
          {units.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={go(() => open({ kind: 'property', id: p.id }))}
            >
              <b>{p.code}</b>{' '}
              <span>
                {describe(p)}, {money(p.price)}
              </span>
            </button>
          ))}
          {!people.length && !units.length && <p>Nothing matches “{text}”.</p>}
        </div>
      )}
    </div>
  );
}
