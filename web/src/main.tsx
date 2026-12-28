import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { backend } from '#backend';
import type { Me } from '../../shared/types.ts';
import type { Visitor } from './backend.ts';
import { CrmProvider, useCrm } from './crm.tsx';
import { Dialogs } from './dialogs.tsx';
import { Icon, type IconName } from './icons.tsx';
import { Search } from './search.tsx';
import { Skyline } from './skyline.tsx';
import './styles.css';
import { Avatar, Select } from './ui.tsx';
import { Analytics } from './views/analytics.tsx';
import { Dashboard } from './views/dashboard.tsx';
import { Enquire } from './views/enquire.tsx';
import { FollowUps } from './views/follow-ups.tsx';
import { Leads } from './views/leads.tsx';
import { Payments } from './views/payments.tsx';
import { Pipeline } from './views/pipeline.tsx';
import { Properties } from './views/properties.tsx';
import { Team } from './views/team.tsx';
import { Visits } from './views/visits.tsx';

interface Page {
  id: string;
  label: string;
  icon: IconName;
  View: () => React.ReactNode;
  managers?: boolean;
}
const SELL: Page[] = [
  { id: 'dashboard', label: 'Dashboard', icon: 'dashboard', View: Dashboard },
  { id: 'leads', label: 'Leads', icon: 'leads', View: Leads },
  { id: 'pipeline', label: 'Pipeline', icon: 'pipeline', View: Pipeline },
  { id: 'visits', label: 'Site visits', icon: 'visits', View: Visits },
  { id: 'follow-ups', label: 'Follow-ups', icon: 'followups', View: FollowUps },
];
const MANAGE: Page[] = [
  { id: 'properties', label: 'Properties', icon: 'properties', View: Properties },
  { id: 'payments', label: 'Payments', icon: 'payments', View: Payments },
  { id: 'analytics', label: 'Analytics', icon: 'analytics', View: Analytics },
  { id: 'team', label: 'Team', icon: 'team', View: Team, managers: true },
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
  const hash = useHash();
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  const [problem, setProblem] = useState('');
  const load = useCallback(() => {
    backend.me().then(setMe, (e: Error) => setProblem(e.message));
  }, []);
  const signedOut = useCallback(() => setMe(null), []);
  useEffect(load, [load]);

  if (hash === 'enquire') return <Enquire />;
  if (problem) return <p className="loading">{problem}</p>;
  if (me === undefined) return <p className="loading">Loading the CRM</p>;
  if (me === null) return <SignIn done={load} />;
  return (
    <CrmProvider key={me.name} me={me} signedOut={signedOut}>
      <Shell hash={hash} change={setMe} signedOut={signedOut} />
    </CrmProvider>
  );
}

const Logo = () => (
  <span className="logo">
    <svg viewBox="0 0 32 32" width="34" height="34" aria-hidden="true">
      <rect width="32" height="32" rx="9" fill="var(--coral)" />
      <path d="M8 25V13l6-3v15M14 25V7l10 4v14" fill="#fff" fillOpacity="0.95" />
      <path
        d="M17 13h1.8v2H17zM20.5 14h1.8v2h-1.8zM17 18h1.8v2H17zM20.5 18.5h1.8v2h-1.8z"
        fill="var(--coral)"
      />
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

function Shell(props: { hash: string; change: (me: Me) => void; signedOut: () => void }) {
  const crm = useCrm();
  const {
    me,
    now,
    agents,
    agentId,
    setAgentId,
    followUps,
    visits,
    payments,
    open,
    toast,
    dismiss,
  } = crm;
  const [menu, setMenu] = useState(false);
  const visible = [...SELL, ...MANAGE].filter((p) => !p.managers || me.role === 'manager');
  const current = visible.find((p) => p.id === props.hash) ?? visible[0];
  useEffect(() => {
    setMenu(false);
    scrollTo(0, 0);
  }, [current]);

  const past = (at: string) => Date.parse(at) < now;
  const badge: Record<string, number> = {
    'follow-ups': followUps.filter((f) => !f.doneAt && past(f.dueAt)).length,
    visits: visits.filter((v) => v.status === 'Scheduled' && past(v.at)).length,
    payments: payments.filter((p) => !p.paidAt && past(p.dueAt)).length,
  };
  const links = (pages: Page[]) =>
    pages
      .filter((p) => visible.includes(p))
      .map((p) => (
        <a key={p.id} href={`#${p.id}`} aria-current={p === current ? 'page' : undefined}>
          <Icon name={p.icon} />
          {p.label}
          {!!badge[p.id] && <b title="Need attention">{badge[p.id]}</b>}
        </a>
      ));

  return (
    <div className="shell">
      <aside className={menu ? 'open' : ''}>
        <div className="brand">
          <Logo />
          <button
            type="button"
            className="round menu"
            aria-label="Menu"
            aria-expanded={menu}
            onClick={() => setMenu(!menu)}
          >
            <Icon name={menu ? 'close' : 'menu'} />
          </button>
        </div>
        <nav aria-label="Main">
          <span>Sell</span>
          {links(SELL)}
          <span>Manage</span>
          {links(MANAGE)}
        </nav>
        <a className="site" href="#enquire">
          <Icon name="globe" />
          Enquiry page
        </a>
        <div className="who">
          <Avatar name={me.name} size={40} />
          <div>
            <b>{me.name}</b>
            <span>{me.role === 'manager' ? 'Sales manager' : 'Sales agent'}</span>
          </div>
          {!backend.demo && (
            <button
              type="button"
              className="round"
              aria-label="Sign out"
              onClick={() => backend.logout().then(props.signedOut, props.signedOut)}
            >
              <Icon name="exit" />
            </button>
          )}
        </div>
        {backend.demo ? (
          <div className="demo">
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
          </div>
        ) : (
          <button type="button" className="link change" onClick={() => open({ kind: 'password' })}>
            Change password
          </button>
        )}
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
                ...agents.filter((a) => a.active).map((a) => ({ value: a.id, label: a.name })),
              ]}
              onChange={setAgentId}
            />
          )}
          <button type="button" className="primary" onClick={() => open({ kind: 'leadForm' })}>
            <Icon name="plus" />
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

function SignIn({ done }: { done: () => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [problem, setProblem] = useState('');
  const [visitors, setVisitors] = useState<Visitor[] | null | undefined>(undefined);
  const [entering, setEntering] = useState(false);
  useEffect(() => {
    backend.visitors().then(setVisitors, () => setVisitors(null));
  }, []);
  const enter = (who: Visitor) => {
    setEntering(true);
    backend.visit(who.email).then(done, (error: Error) => {
      setProblem(error.message);
      setEntering(false);
    });
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    backend.login(email, password).then(done, (error: Error) => setProblem(error.message));
  };
  return (
    <div className="sign-in">
      <div className="scene">
        <Skyline />
        <p>Every lit window is a home your team has sold.</p>
      </div>
      {visitors && (
        <section>
          <Logo />
          <h1>Step into the agency</h1>
          <p>Choose who you want to be. No password needed.</p>
          {visitors.map((v) => (
            <button
              type="button"
              className="visitor"
              key={v.email}
              disabled={entering}
              onClick={() => enter(v)}
            >
              <Avatar name={v.name} size={44} />
              <span>
                <b>{v.name}</b>
                <small>
                  {v.role === 'manager'
                    ? 'Manager. Sees the whole team, prices and payments'
                    : 'Agent. Sees only their own leads and visits'}
                </small>
              </span>
            </button>
          ))}
          {problem && (
            <p className="problem" role="alert">
              {problem}
            </p>
          )}
          <small>
            {entering
              ? 'Opening the CRM'
              : 'The agency, buyers and prices are invented. All visitors share this demo and it starts over each day, so please don’t add real names or numbers.'}
          </small>
          <a href="#enquire">See the page where buyers enquire</a>
        </section>
      )}
      {visitors === null && (
        <form onSubmit={submit}>
          <Logo />
          <h1>Welcome back</h1>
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
      )}
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
