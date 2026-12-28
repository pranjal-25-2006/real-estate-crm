import type { Project, PropertyStatus } from '../../shared/types.ts';

export interface SkylineTower {
  project: Pick<Project, 'id' | 'name'>;
  /** Top floor first, each a row of homes from left to right. */
  floors: { code: string; status: PropertyStatus }[][];
}

/** Buildings for pages with no data to show, such as sign-in. */
const sample = (id: string, name: string, floors: number, lines: number): SkylineTower => ({
  project: { id, name },
  floors: Array.from({ length: floors }, (_, f) =>
    Array.from({ length: lines }, (_, l) => ({
      code: `${id}${f}${l}`,
      status: (f * 7 + l * 5 + f * l) % 3 ? 'Available' : 'Sold',
    })),
  ),
});
const SAMPLE = [sample('a', '', 9, 4), sample('b', '', 12, 4), sample('c', '', 8, 5)];

const far = [40, 70, 52, 95, 60, 82, 46, 110, 74, 58, 90, 66, 120, 50, 78, 100, 62, 86, 54, 72];
const near = [30, 54, 22, 64, 38, 48, 26, 58, 34, 20, 50, 42, 60, 28, 44];

/**
 * The agency's own buildings at dusk. A window is lit when that home is booked or sold,
 * so the skyline fills with light as the team sells.
 */
export function Skyline({
  towers = SAMPLE,
  right = false,
}: {
  towers?: SkylineTower[];
  right?: boolean;
}) {
  const ground = 300;
  const span = right ? [560, 1160] : [230, 970];
  const gap = (span[1] - span[0]) / towers.length;
  return (
    <svg
      className="skyline"
      viewBox="0 0 1200 340"
      preserveAspectRatio={right ? 'xMaxYMax slice' : 'xMidYMax slice'}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--sky-top)" />
          <stop offset="0.62" stopColor="var(--sky-mid)" />
          <stop offset="1" stopColor="var(--sky-low)" />
        </linearGradient>
        <radialGradient id="glow">
          <stop offset="0" stopColor="var(--sun)" stopOpacity="0.9" />
          <stop offset="1" stopColor="var(--sun)" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect x="-1200" y="-900" width="3600" height="1300" fill="url(#sky)" />
      <circle cx="700" cy="236" r="190" fill="url(#glow)" opacity="0.55" />
      <circle cx="700" cy="236" r="46" fill="var(--sun)" />
      <g fill="var(--far)">
        {far.map((h, i) => (
          <rect
            key={i}
            x={i * 64 - 20}
            y={ground - h - 20}
            width={i % 3 ? 48 : 66}
            height={h + 60}
          />
        ))}
      </g>
      <path d="M-20 268C180 216 330 262 520 250s360-52 720 8v90H-20z" fill="var(--hill)" />
      <g fill="var(--near)">
        {near.map((h, i) => (
          <rect key={i} x={i * 84 - 10} y={ground - h} width={i % 2 ? 58 : 74} height={h + 50} />
        ))}
      </g>
      {towers.map((t, i) => {
        const lines = t.floors[0]?.length ?? 1;
        const w = 26 * lines + 12;
        const h = t.floors.length * 19 + 14;
        const x = span[0] + gap * (i + 0.5) - w / 2;
        const y = ground - h;
        return (
          <g key={t.project.id}>
            <rect x={x + w} y={y + 10} width="16" height={h - 10} fill="var(--tower-side)" />
            <rect
              x={x + w * 0.55}
              y={y - 14}
              width={w * 0.26}
              height="14"
              fill="var(--tower-side)"
            />
            <path d={`M${x + w * 0.68} ${y - 14}v-22`} stroke="var(--tower-side)" strokeWidth="2" />
            <rect x={x} y={y} width={w} height={h} fill="var(--tower)" />
            {t.floors.map((homes, f) =>
              homes.map((home, l) => {
                const lit = home.status === 'Booked' || home.status === 'Sold';
                return (
                  <rect
                    key={home.code}
                    x={x + 8 + l * 26}
                    y={y + 9 + f * 19}
                    width="18"
                    height="11"
                    rx="1"
                    fill={
                      lit ? 'var(--lit)' : home.status === 'On hold' ? 'var(--half)' : 'var(--dim)'
                    }
                  />
                );
              }),
            )}
          </g>
        );
      })}
      <rect x="-1200" y={ground} width="3600" height="60" fill="var(--street)" />
      {[70, 190, 330, 470, 545, 800, 990, 1130].map((x, i) => (
        <g key={x} fill="var(--tree)">
          <path
            d={`M${x} ${ground + 6}v-${16 + (i % 3) * 5}`}
            stroke="var(--tree)"
            strokeWidth="3"
          />
          <ellipse
            cx={x}
            cy={ground - 20 - (i % 3) * 5}
            rx={11 + (i % 2) * 4}
            ry={15 + (i % 3) * 4}
          />
        </g>
      ))}
    </svg>
  );
}
