import { useEffect, useState, type FormEvent } from 'react';
import { backend } from '#backend';
import { PROPERTY_TYPES, TIMELINES, type Listing } from '../../../shared/types.ts';
import { readJson } from '../backend.ts';
import { money, plural } from '../format.ts';
import { Skyline } from '../skyline.tsx';
import { Field, Select } from '../ui.tsx';

const BUDGETS = [5000000, 7500000, 10000000, 15000000, 20000000, 30000000, 50000000, 80000000];

/** The agency's public page. What people send here becomes a lead, with an agent and a first call. */
export function Enquire() {
  const [listings, setListings] = useState<Listing[]>([]);
  const [problem, setProblem] = useState('');
  const [sent, setSent] = useState(false);
  const [f, setF] = useState({
    name: '',
    phone: '',
    email: '',
    type: PROPERTY_TYPES[0] as (typeof PROPERTY_TYPES)[number],
    bhk: '2',
    budget: String(BUDGETS[2]),
    place: 'Anywhere',
    timeline: TIMELINES[1] as (typeof TIMELINES)[number],
    message: '',
    website: '',
  });
  const set =
    <K extends keyof typeof f>(key: K) =>
    (value: (typeof f)[K]) =>
      setF({ ...f, [key]: value });
  useEffect(() => {
    backend
      .request('GET', '/public/listings')
      .then((r) => readJson<Listing[]>(r))
      .then(setListings, () => {});
  }, []);
  const rooms = f.type === 'Apartment' || f.type === 'Villa';

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await readJson(
        await backend.request('POST', '/public/enquiries', {
          name: f.name,
          phone: f.phone,
          email: f.email,
          type: f.type,
          bhk: rooms ? Number(f.bhk) : null,
          budgetMax: Number(f.budget),
          localities: f.place === 'Anywhere' ? [] : [f.place],
          timeline: f.timeline,
          message: f.message,
          website: f.website,
        }),
      );
      setSent(true);
      setProblem('');
    } catch (error) {
      setProblem((error as Error).message);
    }
  };

  return (
    <div className="public">
      <header className="hero">
        <Skyline right />
        <div>
          <h1>Find your home in Pune</h1>
          <p>
            Tell us what you are looking for. One person will look after you from the first call to
            the keys.
          </p>
        </div>
      </header>
      <div className="public-body">
        <section>
          <h2>On sale now</h2>
          <ul className="listings">
            {listings.map((l) => (
              <li key={l.name}>
                <div>
                  <b>{l.name}</b>
                  <span>
                    {l.sizes.length
                      ? `${new Intl.ListFormat('en-GB').format(l.sizes.map(String))} BHK ${l.type.toLowerCase()}s`
                      : `${l.type}s`}{' '}
                    in {l.locality}
                  </span>
                </div>
                <div>
                  <b>From {money(l.from)}</b>
                  <span>{l.available} available</span>
                </div>
              </li>
            ))}
          </ul>
        </section>
        {sent ? (
          <section className="card thanks" role="status">
            <h2>Thank you, {f.name.split(' ')[0]}</h2>
            <p>We have your enquiry. Someone from our team will call you on {f.phone}.</p>
            <a className="button" href="#dashboard">
              Open the CRM to see it arrive
            </a>
          </section>
        ) : (
          <form className="card" onSubmit={submit}>
            <h2>Ask us about a home</h2>
            <div className="fields">
              <Field label="Your name">
                <input
                  id="ef-name"
                  required
                  maxLength={120}
                  autoComplete="name"
                  value={f.name}
                  onChange={(e) => set('name')(e.target.value)}
                />
              </Field>
              <Field label="Phone">
                <input
                  id="ef-phone"
                  type="tel"
                  required
                  maxLength={20}
                  autoComplete="tel"
                  value={f.phone}
                  onChange={(e) => set('phone')(e.target.value)}
                />
              </Field>
              <Field label="Email (optional)" wide>
                <input
                  id="ef-email"
                  type="email"
                  autoComplete="email"
                  value={f.email}
                  onChange={(e) => set('email')(e.target.value)}
                />
              </Field>
              <Field label="Looking for">
                <Select
                  id="ef-type"
                  value={f.type}
                  options={PROPERTY_TYPES}
                  onChange={set('type')}
                />
              </Field>
              {rooms && (
                <Field label="Bedrooms">
                  <Select
                    id="ef-bhk"
                    value={f.bhk}
                    options={['1', '2', '3', '4', '5']}
                    onChange={set('bhk')}
                  />
                </Field>
              )}
              <Field label="Budget up to">
                <Select
                  id="ef-budget"
                  value={f.budget}
                  options={BUDGETS.map((b) => ({ value: String(b), label: money(b) }))}
                  onChange={set('budget')}
                />
              </Field>
              <Field label="Where">
                <Select
                  id="ef-place"
                  value={f.place}
                  options={['Anywhere', ...new Set(listings.map((l) => l.locality))]}
                  onChange={set('place')}
                />
              </Field>
              <Field label="When">
                <Select
                  id="ef-when"
                  value={f.timeline}
                  options={TIMELINES}
                  onChange={set('timeline')}
                />
              </Field>
              <Field label="Anything else (optional)" wide>
                <textarea
                  id="ef-message"
                  rows={3}
                  maxLength={500}
                  value={f.message}
                  onChange={(e) => set('message')(e.target.value)}
                />
              </Field>
              <input
                className="trap"
                tabIndex={-1}
                autoComplete="off"
                aria-hidden="true"
                name="website"
                value={f.website}
                onChange={(e) => set('website')(e.target.value)}
              />
            </div>
            {problem && (
              <p className="problem" role="alert">
                {problem}
              </p>
            )}
            <button className="primary">Send enquiry</button>
          </form>
        )}
      </div>
      <footer>
        <p>
          Sample page for a made-up agency.{' '}
          {listings.length > 0 &&
            plural(
              listings.reduce((n, l) => n + l.available, 0),
              'property',
              'properties',
            )}{' '}
          on sale.
        </p>
        <a href="#dashboard">Staff sign-in</a>
      </footer>
    </div>
  );
}
