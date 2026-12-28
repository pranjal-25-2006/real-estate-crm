import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { backend } from '#backend';
import type {
  Agent,
  FollowUp,
  Me,
  Payment,
  Project,
  Property,
  ScoredLead,
  Snapshot,
  Stage,
  Visit,
} from '../../shared/types.ts';
import { readJson } from './backend.ts';

export type MessageKind = 'hello' | 'options' | 'visit' | 'after' | 'payment';

export type Dialog =
  | { kind: 'lead'; id: string }
  | { kind: 'property'; id: string }
  | { kind: 'leadForm'; id?: string }
  | { kind: 'propertyForm'; id?: string }
  | { kind: 'visitForm'; leadId?: string; propertyId?: string; visitId?: string }
  | { kind: 'visit'; visitId: string }
  | { kind: 'outcome'; visitId: string }
  | { kind: 'followUpForm'; leadId: string }
  | { kind: 'book'; leadId: string; propertyId?: string }
  | { kind: 'lose'; leadId: string }
  | { kind: 'message'; leadId: string; about?: MessageKind }
  | { kind: 'receive'; paymentId: string }
  | { kind: 'import' }
  | { kind: 'addAgent' }
  | { kind: 'retire'; agentId: string }
  | { kind: 'resetPassword'; agentId: string }
  | { kind: 'password' }
  | { kind: 'confirm'; title: string; text: string; action: string; run: () => Promise<boolean> };

interface Toast {
  text: string;
  bad?: boolean;
  undo?: () => void;
}

interface Crm {
  me: Me;
  now: number;
  /** Everything, already narrowed to the agent chosen in the header. */
  leads: ScoredLead[];
  visits: Visit[];
  followUps: FollowUp[];
  payments: Payment[];
  agents: Agent[];
  projects: Project[];
  properties: Property[];
  lead: (id: string) => ScoredLead | undefined;
  property: (id: string) => Property | undefined;
  agentName: (id: string) => string;
  agentId: string;
  setAgentId: (id: string) => void;
  /** Goes up after every change, so views that fetch their own data know to refetch. */
  version: number;
  /** Sends a change. Resolves to null when it worked, or to the reason it did not. */
  send: (
    method: string,
    path: string,
    body?: unknown,
    done?: string,
    answer?: (data: unknown) => void,
  ) => Promise<string | null>;
  /** Same, for one-tap buttons with no form to show an error in. */
  act: (method: string, path: string, body?: unknown, done?: string) => Promise<boolean>;
  say: (text: string, bad?: boolean) => void;
  move: (lead: ScoredLead, stage: Stage) => void;
  dialogs: Dialog[];
  open: (dialog: Dialog) => void;
  close: () => void;
  toast: Toast | null;
  dismiss: () => void;
}

const Context = createContext<Crm | null>(null);
export const useCrm = () => useContext(Context)!;

export function CrmProvider(props: { me: Me; signedOut: () => void; children: ReactNode }) {
  const { me, signedOut } = props;
  const [data, setData] = useState<Snapshot | null>(null);
  const [failed, setFailed] = useState('');
  const [version, setVersion] = useState(0);
  const [now, setNow] = useState(Date.now);
  const [agentId, setAgentId] = useState('');
  const [dialogs, setDialogs] = useState<Dialog[]>([]);
  const [toast, setToast] = useState<Toast | null>(null);
  const latest = useRef(0);

  const refresh = useCallback(async () => {
    const turn = ++latest.current;
    const response = await backend.request('GET', '/snapshot');
    if (response.status === 401) return signedOut();
    const next = await readJson<Snapshot>(response);
    if (turn !== latest.current) return; // a newer refresh is already on its way
    setData(next);
    setNow(Date.now());
    setVersion((v) => v + 1);
  }, [signedOut]);

  useEffect(() => {
    refresh().catch((e: Error) => setFailed(e.message));
    // Keep "overdue" honest while the tab stays open. New data is fetched when someone comes
    // back to the tab, not on a timer, so an unattended screen lets the database sleep.
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    const back = () => {
      if (document.visibilityState === 'visible') refresh().catch(() => {});
    };
    document.addEventListener('visibilitychange', back);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', back);
    };
  }, [refresh]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), toast.undo || toast.bad ? 7000 : 3500);
    return () => clearTimeout(timer);
  }, [toast]);

  const send = useCallback<Crm['send']>(
    async (method, path, body, done, answer) => {
      try {
        const response = await backend.request(method, path, body);
        if (response.status === 401) {
          signedOut();
          return 'Your session ended. Please sign in again.';
        }
        const data = await readJson<unknown>(response);
        answer?.(data);
        await refresh();
        if (done) setToast({ text: done });
        return null;
      } catch (error) {
        return (error as Error).message;
      }
    },
    [refresh, signedOut],
  );
  const act = useCallback<Crm['act']>(
    async (...args) => {
      const problem = await send(...args);
      if (problem) setToast({ text: problem, bad: true });
      return !problem;
    },
    [send],
  );
  const open = useCallback((d: Dialog) => setDialogs((all) => [...all, d]), []);
  const close = useCallback(() => setDialogs((all) => all.slice(0, -1)), []);

  const value = useMemo<Crm | null>(() => {
    if (!data) return null;
    const leads = new Map(data.leads.map((l) => [l.id, l]));
    const properties = new Map(data.properties.map((p) => [p.id, p]));
    const agents = new Map(data.agents.map((a) => [a.id, a.name]));
    const mine = <T extends { agentId: string }>(rows: T[]) =>
      agentId ? rows.filter((r) => r.agentId === agentId) : rows;
    return {
      me,
      now,
      agents: data.agents,
      projects: data.projects,
      properties: data.properties,
      leads: mine(data.leads),
      visits: mine(data.visits),
      followUps: mine(data.followUps),
      payments: data.payments.filter((p) => {
        const lead = leads.get(p.leadId);
        return lead && (!agentId || lead.agentId === agentId);
      }),
      lead: (id) => leads.get(id),
      property: (id) => properties.get(id),
      agentName: (id) => agents.get(id) ?? '',
      agentId,
      setAgentId,
      version,
      send,
      act,
      say: (text, bad) => setToast({ text, bad }),
      move(lead, stage) {
        if (stage === lead.stage) return;
        if (stage === 'Booked') return open({ kind: 'book', leadId: lead.id });
        if (stage === 'Lost') return open({ kind: 'lose', leadId: lead.id });
        const go = (to: Stage) => act('POST', `/leads/${lead.id}/move`, { stage: to });
        if (lead.stage === 'Booked')
          return open({
            kind: 'confirm',
            title: 'Cancel this booking?',
            text: `${properties.get(lead.propertyId!)?.code} goes back on sale and ${lead.name} moves to ${stage}.`,
            action: 'Cancel booking',
            run: () => go(stage),
          });
        const from = lead.stage;
        go(stage).then((ok) => {
          if (ok)
            setToast({
              text: `${lead.name} moved to ${stage}`,
              undo: from === 'Lost' ? undefined : () => go(from),
            });
        });
      },
      dialogs,
      open,
      close,
      toast,
      dismiss: () => setToast(null),
    };
  }, [data, me, now, agentId, version, send, act, dialogs, open, close, toast]);

  if (!value) return <p className="loading">{failed || 'Loading the CRM'}</p>;
  return <Context value={value}>{props.children}</Context>;
}

/** Loads something that belongs to one view, and reloads it after any change. */
export function useLoad<T>(path: string): T | null {
  const { version } = useCrm();
  const [state, setState] = useState<{ path: string; data: T } | null>(null);
  useEffect(() => {
    let live = true;
    backend
      .request('GET', path)
      .then((r) => readJson<T>(r))
      .then((data) => live && setState({ path, data }))
      .catch(() => {});
    return () => void (live = false);
  }, [path, version]);
  return state?.path === path ? state.data : null;
}
