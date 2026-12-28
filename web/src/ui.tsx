import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import type { PropertyStatus, ScoredLead } from '../../shared/types.ts';
import { useCrm } from './crm.tsx';

export function Modal(props: { title: string; side?: boolean; children: ReactNode }) {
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
        <h2 id={heading}>{props.title}</h2>
        <button type="button" className="quiet" onClick={close}>
          Close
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

export const Band = ({ lead }: { lead: ScoredLead }) => (
  <span
    className={`band ${lead.score.band.toLowerCase()}`}
    title={`Score ${lead.score.value} of 100`}
  >
    {lead.score.band} {lead.score.value}
  </span>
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
