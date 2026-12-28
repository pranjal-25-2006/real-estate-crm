import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { STAGES, type PropertyStatus, type ScoredLead, type Stage } from '../../shared/types.ts';
import { Ring } from './charts.tsx';
import { useCrm } from './crm.tsx';
import { Icon, type IconName } from './icons.tsx';

export function Modal(props: {
  title: string;
  side?: boolean;
  lead?: ReactNode;
  children: ReactNode;
}) {
  const { close } = useCrm();
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useId();
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={props.side ? 'side' : 'modal'}
      aria-labelledby={heading}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <header>
        {props.lead}
        <h2 id={heading}>{props.title}</h2>
        <button type="button" className="round" aria-label="Close" onClick={close}>
          <Icon name="close" />
        </button>
      </header>
      {props.children}
    </dialog>
  );
}

/** A form that sends one change, shows the reason if it fails, and closes if it works. */
export function Form(props: {
  action: string;
  danger?: boolean;
  submit: () => Promise<string | null>;
  children: ReactNode;
  extra?: ReactNode;
}) {
  const { close } = useCrm();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    const error = await props.submit();
    setBusy(false);
    if (error) setProblem(error);
    else close();
  };
  return (
    <form onSubmit={onSubmit}>
      <div className="fields">{props.children}</div>
      {problem && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}
      <footer>
        <button className={props.danger ? 'danger' : 'primary'} disabled={busy}>
          {props.action}
        </button>
        <button type="button" onClick={close}>
          Cancel
        </button>
        {props.extra}
      </footer>
    </form>
  );
}

export function Field(props: {
  label: string;
  hint?: string;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <label className={props.wide ? 'field wide' : 'field'}>
      <span>{props.label}</span>
      {props.children}
      {props.hint && <small>{props.hint}</small>}
    </label>
  );
}

export function Select<T extends string>(props: {
  id: string;
  label?: string;
  value: T;
  options: readonly (T | { value: T; label: string })[];
  onChange: (value: T) => void;
}) {
  return (
    <select
      id={props.id}
      aria-label={props.label}
      value={props.value}
      onChange={(e) => props.onChange(e.target.value as T)}
    >
      {props.options.map((o) => {
        const option = typeof o === 'string' ? { value: o, label: o } : o;
        return (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        );
      })}
    </select>
  );
}

export function Segments<T extends string | number>(props: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="segments" role="group" aria-label={props.label}>
      {props.options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === props.value}
          onClick={() => props.onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** One of six calm tints, always the same for the same person. */
const tint = (name: string) => [...name].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 997, 7) % 6;
export const Avatar = ({ name, size = 36 }: { name: string; size?: number }) => (
  <span
    className={`avatar tint-${tint(name)}`}
    style={{ width: size, height: size, fontSize: size * 0.38 }}
    aria-hidden="true"
  >
    {name
      .split(' ')
      .slice(0, 2)
      .map((w) => w[0])
      .join('')}
  </span>
);

export const Score = ({ lead }: { lead: ScoredLead }) => (
  <span
    className={`rating ${lead.score.band.toLowerCase()}`}
    title={`Score ${lead.score.value} out of 100`}
  >
    <Ring value={lead.score.value} size={34}>
      {lead.score.value}
    </Ring>
    {lead.score.band}
  </span>
);

export const StagePill = ({ stage }: { stage: Stage }) => (
  <span className={`pill s-${STAGES.indexOf(stage)}`}>{stage}</span>
);

/** A panel with a title, an optional explanation and room for a control on the right. */
export const Card = (props: {
  title?: ReactNode;
  note?: ReactNode;
  side?: ReactNode;
  className?: string;
  children: ReactNode;
}) => (
  <section className={`card ${props.className ?? ''}`}>
    {(props.title || props.side) && (
      <header>
        <div>
          <h2>{props.title}</h2>
          {props.note && <p>{props.note}</p>}
        </div>
        {props.side}
      </header>
    )}
    {props.children}
  </section>
);

export const Stat = (props: {
  icon: IconName;
  label: string;
  value: ReactNode;
  note?: ReactNode;
  tone?: string;
}) => (
  <div className="stat">
    <span className={`chip ${props.tone ?? ''}`}>
      <Icon name={props.icon} />
    </span>
    <div>
      <span>{props.label}</span>
      <b>{props.value}</b>
      {props.note && <small>{props.note}</small>}
    </div>
  </div>
);

export const StatusTag = ({ status }: { status: PropertyStatus }) => (
  <span className="status">
    <i className={`swatch ${status.replace(' ', '-').toLowerCase()}`} />
    {status}
  </span>
);

export function LeadLink({ id }: { id: string }) {
  const { lead, open } = useCrm();
  return (
    <button type="button" className="link" onClick={() => open({ kind: 'lead', id })}>
      {lead(id)?.name ?? 'Another agent’s lead'}
    </button>
  );
}
export function PropertyLink({ id }: { id: string }) {
  const { property, open } = useCrm();
  return (
    <button type="button" className="link" onClick={() => open({ kind: 'property', id })}>
      {property(id)?.code}
    </button>
  );
}

export const Empty = ({ children }: { children: ReactNode }) => <p className="empty">{children}</p>;

export const Head = (props: { title: string; note?: ReactNode; children?: ReactNode }) => (
  <header className="head">
    <div>
      <h1>{props.title}</h1>
      {props.note && <p>{props.note}</p>}
    </div>
    {props.children && <div className="filters">{props.children}</div>}
  </header>
);
