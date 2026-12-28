import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react';

/** Charts are drawn at their real width, so text and lines never stretch. */
function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current!;
    const measure = () => setWidth(el.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

/** A smooth line that never overshoots its points (monotone cubic). */
function curve(points: [number, number][]) {
  if (points.length < 2) return '';
  const slope = points.slice(1).map(([x, y], i) => (y - points[i][1]) / (x - points[i][0]));
  const tangent = points.map((_, i) => {
    const [a, b] = [slope[i - 1], slope[i]];
    if (a === undefined) return b;
    if (b === undefined) return a;
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  });
  return points.reduce((path, [x, y], i) => {
    if (!i) return `M${x},${y}`;
    const [px, py] = points[i - 1];
    const third = (x - px) / 3;
    return `${path}C${px + third},${py + tangent[i - 1] * third} ${x - third},${y - tangent[i] * third} ${x},${y}`;
  }, '');
}

/** A round step that gives about four gridlines. */
function scale(top: number) {
  const rough = Math.max(top, 1) / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((n) => n * power).find((n) => n >= rough)!;
  const ticks = Math.max(1, Math.ceil(top / step));
  return { max: step * ticks, ticks: Array.from({ length: ticks + 1 }, (_, i) => i * step) };
}

export interface Series {
  name: string;
  color: string;
  values: number[];
  /** Drawn as columns, each stacked on the columns before it. */
  columns?: boolean;
}

/** Lines or columns over time, all on one scale, with a readout that follows the pointer. */
export function TimeChart(props: {
  labels: string[];
  /** Longer names for the readout. */
  titles: string[];
  series: Series[];
  format: (n: number) => string;
  height?: number;
  label: string;
  note?: (index: number) => string;
}) {
  const { labels, titles, series, format, height = 270 } = props;
  const [ref, width] = useWidth();
  const [active, setActive] = useState<number | null>(null);
  const left = 62;
  const [top, bottom] = [12, 30];
  const below = (index: number, at: number) =>
    series.slice(0, index).reduce((n, s) => n + (s.columns ? s.values[at] : 0), 0);
  const inner = Math.max(0, width - left - 6);
  const { max, ticks } = scale(
    Math.max(
      ...series.filter((s) => !s.columns).flatMap((s) => s.values),
      ...labels.map((_, i) => below(series.length, i)),
    ),
  );
  const band = inner / labels.length;
  const x = (i: number) => left + band * (i + 0.5);
  const y = (n: number) => top + (height - top - bottom) * (1 - n / max);
  const every = Math.ceil(labels.length / Math.max(1, inner / 46));
  const onMove = (e: PointerEvent) => {
    const at = e.clientX - ref.current!.getBoundingClientRect().left - left;
    setActive(Math.max(0, Math.min(labels.length - 1, Math.floor(at / band))));
  };
  const step = (by: number) =>
    setActive((a) => Math.max(0, Math.min(labels.length - 1, (a ?? labels.length - 1 - by) + by)));

  return (
    <div
      ref={ref}
      className="chart"
      style={{ height }}
      role="group"
      aria-label={`${props.label}. Use the arrow keys to read each value.`}
      tabIndex={0}
      onPointerMove={onMove}
      onPointerDown={onMove}
      onPointerLeave={() => setActive(null)}
      onBlur={() => setActive(null)}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') step(1);
        else if (e.key === 'ArrowLeft') step(-1);
        else return;
        e.preventDefault();
      }}
    >
      {width > 0 && (
        <svg width={width} height={height} aria-hidden="true">
          <defs>
            {series.map((s, i) => (
              <linearGradient
                key={s.name}
                id={`fill-${props.label.length}-${i}`}
                x1="0"
                y1="0"
                x2="0"
                y2="1"
              >
                <stop offset="0" stopColor={s.color} stopOpacity="0.28" />
                <stop offset="1" stopColor={s.color} stopOpacity="0" />
              </linearGradient>
            ))}
          </defs>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={left} x2={width} y1={y(t)} y2={y(t)} className={t ? 'gridline' : 'axis'} />
              <text x={0} y={y(t) + 4}>
                {t ? format(t) : '0'}
              </text>
            </g>
          ))}
          {active !== null && (
            <rect
              x={x(active) - band / 2}
              y={top}
              width={band}
              height={height - top - bottom}
              className="hover"
              rx="6"
            />
          )}
          {series.map((s, i) => {
            if (s.columns) {
              const w = Math.min(30, band * 0.5);
              return s.values.map((v, j) => {
                const under = below(i, j);
                // A thin gap keeps stacked colours apart.
                const base = y(under) - (under && v ? 2 : 0);
                const h = Math.max(0, base - y(under + v));
                const r = Math.min(4, h);
                return (
                  <path
                    key={j}
                    fill={s.color}
                    d={`M${x(j) - w / 2},${base}v${-(h - r)}q0,${-r} ${r},${-r}h${w - 2 * r}q${r},0 ${r},${r}v${h - r}z`}
                  />
                );
              });
            }
            const line = curve(s.values.map((v, j) => [x(j), y(v)]));
            return (
              <g key={s.name}>
                <path
                  d={`${line}L${x(s.values.length - 1)},${y(0)}L${x(0)},${y(0)}Z`}
                  fill={`url(#fill-${props.label.length}-${i})`}
                />
                <path
                  d={line}
                  fill="none"
                  stroke={s.color}
                  strokeWidth="2.5"
                  strokeLinecap="round"
                />
                {(active ?? s.values.length - 1) >= 0 && (
                  <circle
                    cx={x(active ?? s.values.length - 1)}
                    cy={y(s.values[active ?? s.values.length - 1])}
                    r="5"
                    fill={s.color}
                    className="dot"
                  />
                )}
              </g>
            );
          })}
          {labels.map(
            (l, i) =>
              (labels.length - 1 - i) % every === 0 && (
                <text
                  key={l + i}
                  x={x(i)}
                  y={height - 8}
                  textAnchor="middle"
                  className={i === active ? 'on' : ''}
                >
                  {l}
                </text>
              ),
          )}
        </svg>
      )}
      {active !== null && (
        <div
          className="tip"
          role="status"
          style={
            x(active) > width / 2
              ? { right: width - x(active) + band / 2 + 6 }
              : { left: x(active) + band / 2 + 6 }
          }
        >
          <b>{titles[active]}</b>
          {series.map((s) => (
            <span key={s.name}>
              <i style={{ background: s.color }} />
              {s.name} <strong>{format(s.values[active])}</strong>
            </span>
          ))}
          {props.note && <small>{props.note(active)}</small>}
        </div>
      )}
    </div>
  );
}

export const Legend = ({ items }: { items: { name: string; color: string }[] }) => (
  <p className="legend">
    {items.map((s) => (
      <span key={s.name}>
        <i style={{ background: s.color }} />
        {s.name}
      </span>
    ))}
  </p>
);

/** A tiny line that shows the shape of a number over the period. */
export function Spark({ values }: { values: number[] }) {
  const top = Math.max(1, ...values);
  const points = values.map((v, i): [number, number] => [
    2 + (i / (values.length - 1)) * 96,
    30 - (v / top) * 26,
  ]);
  const line = curve(points);
  return (
    <svg className="spark" viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true">
      <path d={`${line}L98,32L2,32Z`} className="spark-fill" />
      <path d={line} className="spark-line" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** Parts of a whole, with every value also written in the list beside it. */
export function Donut(props: {
  parts: { name: string; value: number; color: string; detail?: string }[];
  middle: string;
  under: string;
}) {
  const [active, setActive] = useState<string | null>(null);
  const total = props.parts.reduce((n, p) => n + p.value, 0) || 1;
  const parts = props.parts.filter((p) => p.value);
  const chosen = parts.find((p) => p.name === active);
  const round = 2 * Math.PI * 42;
  let start = 0;
  return (
    <div className="donut">
      <div className="ring" onPointerLeave={() => setActive(null)}>
        <svg viewBox="0 0 100 100" aria-hidden="true">
          {parts.map((p) => {
            const length = (p.value / total) * round;
            const offset = start;
            start += length;
            return (
              <circle
                key={p.name}
                cx="50"
                cy="50"
                r="42"
                fill="none"
                stroke={p.color}
                strokeWidth={p.name === active ? 15 : 12}
                strokeDasharray={`${Math.max(0.5, length - (parts.length > 1 ? 1.6 : 0))} ${round}`}
                strokeDashoffset={-offset}
                transform="rotate(-90 50 50)"
                onPointerEnter={() => setActive(p.name)}
              />
            );
          })}
        </svg>
        <p>
          <b>{chosen ? `${Math.round((chosen.value / total) * 100)}%` : props.middle}</b>
          <span>{chosen ? chosen.name : props.under}</span>
        </p>
      </div>
      <ul>
        {props.parts.map((p) => (
          <li
            key={p.name}
            onPointerEnter={() => setActive(p.name)}
            onPointerLeave={() => setActive(null)}
          >
            <i style={{ background: p.color }} />
            <span>
              {p.name}
              {p.detail && <small>{p.detail}</small>}
            </span>
            <b>{p.value}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Each stage as a slab as wide as the leads that reached it, tapering into the next. */
export function Funnel({ stages }: { stages: { name: string; value: number }[] }) {
  const top = Math.max(1, stages[0].value);
  return (
    <ol className="funnel">
      {stages.map((s, i) => {
        const wide = (n: number) => Math.max(4, (n / top) * 100);
        const [a, b] = [wide(s.value), wide(stages[i + 1]?.value ?? s.value * 0.8)];
        const edge = (w: number) => 50 - w / 2;
        return (
          <li key={s.name}>
            <span>{s.name}</span>
            <div aria-hidden="true">
              <i
                style={{
                  clipPath: `polygon(${edge(a)}% 0, ${100 - edge(a)}% 0, ${100 - edge(b)}% 100%, ${edge(b)}% 100%)`,
                  background: `var(--stage-${i})`,
                }}
              />
            </div>
            <b>{s.value}</b>
            <small>{Math.round((s.value / top) * 100)}%</small>
          </li>
        );
      })}
    </ol>
  );
}

export function Bars(props: {
  rows: { name: string; value: number; text?: string }[];
  color?: string;
}) {
  const top = Math.max(1, ...props.rows.map((r) => r.value));
  return (
    <ul className="bars">
      {props.rows.map((r) => (
        <li key={r.name}>
          <span>{r.name}</span>
          <div>
            <i style={{ width: `${(r.value / top) * 100}%`, background: props.color }} />
          </div>
          <b>{r.text ?? r.value}</b>
        </li>
      ))}
    </ul>
  );
}

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const slot = (i: number) => {
  const name = (h: number) => `${h % 12 || 12} ${h % 24 < 12 ? 'am' : 'pm'}`;
  return `${name(i * 2)} to ${name(i * 2 + 2)}`;
};
/** Weekday by time of day. The stronger the cell, the more leads arrived then. */
export function Heatmap({ grid }: { grid: number[][] }) {
  // Nobody enquires at 4 am, so start the day at 8.
  const from = 4;
  const top = Math.max(1, ...grid.flat());
  const [text, setText] = useState('');
  return (
    <div className="heat">
      <div className="heat-grid" onPointerLeave={() => setText('')}>
        {grid.map((row, d) => (
          <div key={DAYS[d]}>
            <span>{DAYS[d]}</span>
            {row.slice(from).map((n, i) => {
              const words = `${DAYS[d]}, ${slot(i + from)}: ${n} ${n === 1 ? 'lead' : 'leads'}`;
              return (
                <i
                  key={i}
                  role="img"
                  aria-label={words}
                  style={{ '--heat': n / top } as React.CSSProperties}
                  onPointerEnter={() => setText(words)}
                />
              );
            })}
          </div>
        ))}
        <div className="heat-hours" aria-hidden="true">
          <span />
          {['8 am', '10', '12 pm', '2', '4', '6 pm', '8', '10'].map((h, i) => (
            <small key={i}>{h}</small>
          ))}
        </div>
      </div>
      <p>{text || 'Point at a square to read it.'}</p>
    </div>
  );
}

export function Ring({
  value,
  size = 40,
  children,
}: {
  value: number;
  size?: number;
  children?: React.ReactNode;
}) {
  const round = 2 * Math.PI * 15;
  return (
    <span className="score" style={{ width: size, height: size }}>
      <svg viewBox="0 0 36 36" aria-hidden="true">
        <circle cx="18" cy="18" r="15" className="track" />
        <circle
          cx="18"
          cy="18"
          r="15"
          strokeDasharray={`${(Math.min(100, value) / 100) * round} ${round}`}
          transform="rotate(-90 18 18)"
          className="fill"
        />
      </svg>
      <b>{children}</b>
    </span>
  );
}
