import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { backend } from '#backend';
import type { Me } from '../../shared/types.ts';
import { CrmProvider, useCrm } from './crm.tsx';
import { Dialogs } from './dialogs.tsx';
import { Search } from './search.tsx';
import './styles.css';
import { Select } from './ui.tsx';
import { Analytics } from './views/analytics.tsx';
import { FollowUps } from './views/follow-ups.tsx';
import { Leads } from './views/leads.tsx';
import { Pipeline } from './views/pipeline.tsx';
import { Properties } from './views/properties.tsx';
import { Today } from './views/today.tsx';
import { Visits } from './views/visits.tsx';

const VIEWS = [
  { id: 'today', label: 'Today', View: Today },
  { id: 'properties', label: 'Properties', View: Properties },
  { id: 'leads', label: 'Leads', View: Leads },
  { id: 'pipeline', label: 'Pipeline', View: Pipeline },
  { id: 'visits', label: 'Site visits', View: Visits },
  { id: 'follow-ups', label: 'Follow-ups', View: FollowUps },
  { id: 'analytics', label: 'Analytics', View: Analytics },
];

function useHash() {
  const [hash, setHash] = useState(location.hash.slice(1));
  useEffect(() => {
    const update = () => setHash(location.hash.slice(1));
    addEventListener('hashchange', update);
    return () => removeEventListener('hashchange', update);
  }, []);
  return hash;
}

function App() {
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  const [problem, setProblem] = useState('');
  const load = useCallback(() => {
    backend.me().then(setMe, (e: Error) => setProblem(e.message));
  }, []);
  const signedOut = useCallback(() => setMe(null), []);
  useEffect(load, [load]);

  if (problem) return <p className="loading">{problem}</p>;
  if (me === undefined) return <p className="loading">Loading the CRM</p>;
  if (me === null) return <SignIn done={load} />;
  return (
    <CrmProvider key={me.name} me={me} signedOut={signedOut}>
      <Shell change={setMe} signedOut={signedOut} />
    </CrmProvider>
  );
}

const Logo = () => (
  <span className="logo">
    <svg viewBox="0 0 28 28" width="28" height="28" aria-hidden="true">
      <path
        d="M3 25V11l11-8 11 8v14h-8v-8h-6v8z"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.4"
      />
      <path d="M3 25h22" stroke="var(--sun)" strokeWidth="3" />
    </svg>
    Plotline
  </span>
);

/** Shown again on every change, so a message sits above any dialog opened since. */
const raise = (el: HTMLElement | null) => {
  if (!el?.showPopover) return;
  el.hidePopover();
  el.showPopover();
};

function Shell(props: { change: (me: Me) => void; signedOut: () => void }) {
  const { me, now, agents, agentId, setAgentId, followUps, visits, open, toast, dismiss } =
    useCrm();
  const hash = useHash();
  const current = VIEWS.find((v) => v.id === hash) ?? VIEWS[0];
  // On a phone the menu scrolls sideways, so bring the current page's link into view.
  useEffect(() => {
    document
      .querySelector('nav [aria-current]')
      ?.scrollIntoView({ block: 'nearest', inline: 'center' });
    scrollTo(0, 0);
  }, [current]);
  const late = followUps.filter((f) => !f.doneAt && Date.parse(f.dueAt) < now).length;
  const unclosed = visits.filter((v) => v.status === 'Scheduled' && Date.parse(v.at) < now).length;
  const badge: Record<string, number> = { 'follow-ups': late, visits: unclosed };

  return (
    <div className="shell">
      <aside>
        <Logo />
        <nav aria-label="Main">
          {VIEWS.map((v) => (
            <a key={v.id} href={`#${v.id}`} aria-current={v === current ? 'page' : undefined}>
              {v.label}
              {!!badge[v.id] && <b title="Overdue">{badge[v.id]}</b>}
            </a>
          ))}
        </nav>
        <FloorPlan />
        <div className="who">
          {backend.demo ? (
            <>
              <label htmlFor="viewing-as">Viewing as</label>
              <Select
                id="viewing-as"
                value={me.name}
                options={backend.people.map((p) => ({
                  value: p.name,
                  label: `${p.name} (${p.role})`,
                }))}
                onChange={(name) => {
                  const next = backend.people.find((p) => p.name === name)!;
                  backend.become(next);
                  props.change(next);
                }}
              />
              <button type="button" className="link" onClick={backend.reset}>
                Reset demo data
              </button>
            </>
          ) : (
            <>
              <span>
                {me.name}, {me.role}
              </span>
              <button
                type="button"
                className="link"
                onClick={() => backend.logout().then(props.signedOut, props.signedOut)}
              >
                Sign out
              </button>
            </>
          )}
        </div>
      </aside>
      <main>
        <div className="bar">
          <Search />
          {me.role === 'manager' && (
            <Select
              id="agent-filter"
              label="Show work for"
              value={agentId}
              options={[
                { value: '', label: 'Whole team' },
                ...agents.map((a) => ({ value: a.id, label: a.name })),
              ]}
              onChange={setAgentId}
            />
          )}
          <button type="button" className="primary" onClick={() => open({ kind: 'leadForm' })}>
            Add lead
          </button>
        </div>
        <current.View />
        <p className="sample">
          Sample data: the agency, buildings, buyers and prices here are made up.
        </p>
      </main>
      <Dialogs />
      <div className="toast-area" role="status" popover="manual" key={toast?.text} ref={raise}>
        {toast && (
          <div className={toast.bad ? 'toast bad' : 'toast'}>
            {toast.text}
            {toast.undo && (
              <button
                type="button"
                onClick={() => {
                  toast.undo!();
                  dismiss();
                }}
              >
                Undo
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

const FloorPlan = () => (
  <svg className="plan" viewBox="0 0 200 150" aria-hidden="true">
    <path d="M10 10h180v130H10zM10 80h50m20 0h40V10m0 40h0M120 80v20m0 22v18M120 60h30m22 0h18M60 80v60" />
    <path d="M60 80a20 20 0 0 1 20 20M80 80v20M150 60a22 22 0 0 1 22-22M172 60V38M120 100a22 22 0 0 0 22 22M120 122h22" />
    <path d="M20 20h34v24H20zM136 112m36 0h12v22h-34v-10M72 128h36v6H72zM22 94h22v36H22z" />
  </svg>
);

function SignIn({ done }: { done: () => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [problem, setProblem] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    backend.login(email, password).then(done, (error: Error) => setProblem(error.message));
  };
  return (
    <div className="sign-in">
      <FloorPlan />
      <form onSubmit={submit}>
        <Logo />
        <h1>Sign in</h1>
        <label className="field">
          <span>Email</span>
          <input
            id="email"
            type="email"
            autoComplete="username"
            required
            autoFocus
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label className="field">
          <span>Password</span>
          <input
            id="password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {problem && (
          <p className="problem" role="alert">
            {problem}
          </p>
        )}
        <button className="primary">Sign in</button>
      </form>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
