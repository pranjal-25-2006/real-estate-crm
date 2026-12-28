import type { Property } from '../../shared/types.ts';

/** The light depends on which way the home faces: morning in the east, sunset in the west. */
const SKIES: Record<string, [string, string, string, number]> = {
  East: ['#ffd9b8', '#fff1d9', '#ffb35c', 62],
  West: ['#7d4a86', '#ff9a6b', '#ffd27a', 228],
  North: ['#a9cdea', '#e4f1f7', '#ffffff', 150],
  South: ['#7fb9e6', '#d3ebf5', '#fff3b8', 196],
};

/** An illustration for a property. The agency would put its own photos here. */
export function Artwork({ property: p }: { property: Property }) {
  const [top, low, sun, x] = SKIES[p.facing] ?? SKIES.North;
  const id = `art-${p.facing || 'none'}`;
  return (
    <svg
      className="artwork"
      viewBox="0 0 300 170"
      preserveAspectRatio="xMidYMax slice"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={top} />
          <stop offset="1" stopColor={low} />
        </linearGradient>
      </defs>
      <rect x="-200" width="700" height="170" fill={`url(#${id})`} />
      <circle cx={x} cy={p.facing === 'West' ? 104 : 40} r="16" fill={sun} />
      <path
        d="M-200 128c90-34 160-12 240-20s130-26 460 14v50h-700z"
        fill="#6f8f6a"
        opacity="0.55"
      />
      {p.type === 'Apartment' && <Block floors={p.floor ?? 6} />}
      {p.type === 'Villa' && <Villa big={(p.bhk ?? 3) > 3} />}
      {p.type === 'Plot' && <Plot />}
      {p.type === 'Office' && <Office />}
    </svg>
  );
}

const Tree = ({ x, y = 146, s = 1 }: { x: number; y?: number; s?: number }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}>
    <path d="M0 0v-18" stroke="#5a4030" strokeWidth="3" />
    <ellipse cy="-28" rx="13" ry="17" fill="#3f7350" />
    <ellipse cx="-4" cy="-32" rx="7" ry="10" fill="#5a9468" />
  </g>
);

function Block({ floors }: { floors: number }) {
  // The home's own floor is lit, counted up from the street.
  const shown = 9;
  const mine = Math.min(shown, floors);
  return (
    <>
      <rect x="-200" y="146" width="700" height="40" fill="#7d9a72" />
      <path d="M182 26h24v122h-24z" fill="#b9a7a0" />
      <path d="M98 18h84v130H98z" fill="#f4ece6" />
      <path d="M98 18h84v6H98z" fill="#d8482a" />
      {Array.from({ length: shown }, (_, i) => {
        const y = 134 - i * 13;
        const on = i + 1 === mine;
        return (
          <g key={i}>
            {[104, 124, 144, 164].map((x) => (
              <rect
                key={x}
                x={x}
                y={y - 6}
                width="13"
                height="8"
                fill={on ? '#ffb52e' : '#8fa9bd'}
              />
            ))}
            <path d={`M98 ${y + 4}h84`} stroke="#d9ccc4" strokeWidth="1.5" />
          </g>
        );
      })}
      <Tree x={74} />
      <Tree x={54} s={0.75} />
      <Tree x={228} s={1.1} />
    </>
  );
}

const Villa = ({ big }: { big: boolean }) => (
  <>
    <rect x="-200" y="140" width="700" height="40" fill="#7d9a72" />
    {big && <path d="M192 86h44v56h-44z" fill="#e6d8cf" />}
    {big && <path d="M186 80h56v7h-56z" fill="#8c3b28" />}
    <path d="M78 74h114v68H78z" fill="#f8f1eb" />
    <path d="M66 76l68-38 70 38z" fill="#c8452a" />
    <path d="M134 38l70 38h-34z" fill="#a4341d" />
    <path d="M92 90h28v22H92zM150 90h28v22h-28z" fill="#8fb4cc" />
    <path d="M106 90v22M164 90v22M92 101h28M150 101h28" stroke="#f8f1eb" strokeWidth="2" />
    <path d="M126 104h18v38h-18z" fill="#6d3b26" />
    <path d="M118 142h34l10 12h-54z" fill="#ddd0c4" />
    {big && <path d="M202 100h24v18h-24z" fill="#8fb4cc" />}
    <Tree x={52} y={146} s={1.2} />
    <Tree x={258} y={144} s={0.9} />
  </>
);

const Plot = () => (
  <>
    <rect x="-200" y="112" width="700" height="70" fill="#8fae7c" />
    <path d="M70 160l34-42h96l34 42z" fill="#c9a878" />
    <path
      d="M70 160l34-42h96l34 42z"
      fill="none"
      stroke="#fff"
      strokeWidth="2.5"
      strokeDasharray="7 5"
    />
    {[70, 104, 200, 234].map((x, i) => (
      <path key={x} d={`M${x} ${i % 3 ? 118 : 160}v-13`} stroke="#d8482a" strokeWidth="4" />
    ))}
    <path d="M152 134v-34" stroke="#5a4030" strokeWidth="3" />
    <path d="M132 84h40v20h-40z" fill="#fff" />
    <path d="M138 91h28M138 97h18" stroke="#d8482a" strokeWidth="2.5" />
    <Tree x={36} y={134} s={0.9} />
    <Tree x={262} y={136} s={1.1} />
  </>
);

const Office = () => (
  <>
    <rect x="-200" y="146" width="700" height="40" fill="#a9a5a0" />
    <path d="M176 44h52v104h-52z" fill="#4d7089" />
    <path d="M86 20h90v128H86z" fill="#6d9bb8" />
    {Array.from({ length: 7 }, (_, i) => (
      <path
        key={i}
        d={`M86 ${36 + i * 16}h90M176 ${60 + i * 13}h52`}
        stroke="#cfe2ec"
        strokeWidth="1.6"
      />
    ))}
    <path d="M116 20v128M146 20v128M202 44v104" stroke="#cfe2ec" strokeWidth="1.6" />
    <path d="M86 20l34 0-34 60z" fill="#fff" opacity="0.28" />
    <path d="M120 130h22v18h-22z" fill="#22303a" />
    <Tree x={62} s={0.9} />
    <Tree x={250} s={0.8} />
  </>
);
