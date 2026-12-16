// Orthographic projection keeps the plate edges, traces and labels aligned at every size.
const project = (x: number, y: number, z = 0) => [
  279 + (x - y) * 0.98,
  275 + (x + y) * 0.48 - z,
];
const point = (x: number, y: number, z = 0) =>
  project(x, y, z)
    .map((n) => n.toFixed(1))
    .join(",");
type Corner = readonly [number, number];
const path = (points: readonly Corner[], z: number, close = false) =>
  points.map(([x, y], i) => (i ? "L" : "M") + point(x, y, z)).join(" ") +
  (close ? " Z" : "");

function bevel(size: number, cut: number): Corner[] {
  const s = size,
    t = size - cut;
  return [
    [-t, -s],
    [t, -s],
    [s, -t],
    [s, t],
    [t, s],
    [-t, s],
    [-s, t],
    [-s, -t],
  ];
}

function Plate({
  size,
  z,
  thickness,
  upper = false,
}: {
  size: number;
  z: number;
  thickness: number;
  upper?: boolean;
}) {
  const corners = bevel(size, 9);
  const face = (a: Corner, b: Corner) =>
    [
      point(...a, z),
      point(...b, z),
      point(...b, z - thickness),
      point(...a, z - thickness),
    ].join(" ");
  return (
    <g>
      {corners.map((a, i) => (
        <polygon
          key={i}
          points={face(a, corners[(i + 1) % 8])}
          fill={i > 3 ? "url(#plate-side-b)" : "url(#plate-side-a)"}
          stroke="#a7714c"
          strokeWidth=".6"
        />
      ))}
      <path
        d={path(corners, z, true)}
        fill={upper ? "url(#top-metal)" : "url(#plate-glass)"}
        stroke={upper ? "#ffbb83" : "#d3976b"}
        strokeWidth={upper ? 1.6 : 1}
      />
      <path
        d={path(bevel(size - 4, 7), z, true)}
        fill="none"
        stroke={upper ? "#ffe0be" : "#b07c5d"}
        opacity=".47"
        strokeWidth=".7"
      />
      <path
        d={path(corners.slice(2, 7), z - thickness + 2)}
        fill="none"
        stroke="#fdab74"
        opacity={upper ? ".9" : ".55"}
      />
      {Array.from({ length: 26 }, (_, i) => {
        const a = -size + 12 + (i * (size * 2 - 24)) / 25;
        return (
          <g
            key={i}
            stroke="#ffc69a"
            strokeWidth=".75"
            opacity={i % 4 === 0 ? ".75" : ".31"}
          >
            <path
              d={`M${point(a, size, z - 2)}L${point(a, size, z - thickness + 3)}`}
            />
            <path
              d={`M${point(size, a, z - 2)}L${point(size, a, z - thickness + 3)}`}
            />
          </g>
        );
      })}
    </g>
  );
}

function CircuitTraces() {
  return (
    <g fill="none">
      {[-1, 1].map((sign) =>
        [false, true].map((swap) => (
          <g key={sign + String(swap)}>
            {Array.from({ length: 12 }, (_, i) => {
              const lane = -63 + i * 11;
              const bend = 101 + (i % 4) * 11;
              const end = 148 + ((i * 7) % 8) * 9;
              const raw: Corner[] = [
                [72, lane],
                [bend, lane],
                [bend + 16, lane + (i % 2 ? 16 : -16)],
                [end, lane + (i % 2 ? 16 : -16)],
              ];
              const coords: Corner[] = raw.map(([x, y]) =>
                swap ? [y, sign * x] : [sign * x, y],
              );
              const [a, b] = coords[coords.length - 1],
                [cx, cy] = project(a, b);
              return (
                <g
                  key={i}
                  opacity={i % 3 === 0 ? ".8" : ".38"}
                  stroke={i % 3 === 0 ? "#be8259" : "#6e665b"}
                >
                  <path
                    d={path(coords, 0)}
                    strokeWidth={i % 3 === 0 ? 1.1 : 0.7}
                  />
                  <ellipse cx={cx} cy={cy} rx={2.2} ry={1.3} fill="#282423" />
                </g>
              );
            })}
          </g>
        )),
      )}
    </g>
  );
}

function LayerLabel({
  x,
  y,
  title,
  right,
}: {
  x: number;
  y: number;
  title: string;
  right?: boolean;
}) {
  const dir = right ? 1 : -1;
  const labelX = right ? 450 : 27;
  return (
    <g>
      <path
        d={`M${x} ${y}l${dir * 24} -16H${right ? labelX - 8 : labelX + 70}`}
        fill="none"
        stroke="#9a8878"
        strokeWidth=".9"
      />
      <circle cx={x} cy={y} r="2.5" fill="#ffb988" />
      <text
        x={labelX}
        y={y - 12}
        fill="#c9b9aa"
        fontFamily="ui-monospace, monospace"
        fontSize="10"
        letterSpacing="1.1"
      >
        {title}
      </text>
    </g>
  );
}

export function ControlPlane() {
  return (
    <figure className="control-plane">
      <div className="figure-heading">
        <span className="diagram-title">
          <i />
          Control plane
        </span>
        <span className="simulated">
          <b />
          Simulated
        </span>
      </div>
      <svg
        viewBox="0 32 560 338"
        role="img"
        aria-label="Exploded schematic of the Tracefold control plane with three layers for identity, policy and telemetry."
        className="plane-art"
      >
        <defs>
          <linearGradient
            id="plate-glass"
            x1="0"
            x2="1"
            y2="1"
            gradientUnits="objectBoundingBox"
          >
            <stop stopColor="#423c36" />
            <stop offset=".45" stopColor="#211f1c" />
            <stop offset="1" stopColor="#604734" />
          </linearGradient>
          <linearGradient id="top-metal" x1="0" y1="1" x2=".85" y2="0">
            <stop stopColor="#543623" />
            <stop offset=".43" stopColor="#ad7149" />
            <stop offset=".72" stopColor="#e2a479" />
            <stop offset="1" stopColor="#7a513a" />
          </linearGradient>
          <linearGradient id="plate-side-a">
            <stop stopColor="#513c2e" />
            <stop offset=".48" stopColor="#2e2823" />
            <stop offset="1" stopColor="#876449" />
          </linearGradient>
          <linearGradient id="plate-side-b">
            <stop stopColor="#4d423a" />
            <stop offset=".7" stopColor="#292623" />
            <stop offset="1" stopColor="#664a38" />
          </linearGradient>
          <pattern
            id="surface-grid"
            width="7"
            height="7"
            patternUnits="userSpaceOnUse"
            patternTransform="matrix(1 .49 -1 .49 279 100)"
          >
            <path
              d="M7 0H0V7"
              fill="none"
              stroke="#f2c3a1"
              opacity=".25"
              strokeWidth=".6"
            />
          </pattern>
          <pattern
            id="micro-lines"
            width="3.4"
            height="3.4"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(26)"
          >
            <path
              d="M0 0v3.4"
              stroke="#573c2b"
              opacity=".48"
              strokeWidth=".7"
            />
          </pattern>
          <radialGradient id="diagram-glow">
            <stop stopColor="#ca7d42" stopOpacity=".22" />
            <stop offset="1" stopColor="#c48b5f" stopOpacity="0" />
          </radialGradient>
        </defs>
        <ellipse
          cx="280"
          cy="245"
          rx="224"
          ry="122"
          fill="url(#diagram-glow)"
        />
        <CircuitTraces />
        <Plate size={82} z={10} thickness={9} />
        <path d={path(bevel(76, 6), 10, true)} fill="url(#surface-grid)" />
        {[-1, 1].flatMap((x) =>
          [-1, 1].map((y) => (
            <path
              key={x + "," + y}
              d={`M${point(x * 61, y * 61, 16)}L${point(x * 61, y * 61, 132)}`}
              stroke="#cc9369"
              strokeDasharray="2 5"
              opacity=".65"
            />
          )),
        )}
        <Plate size={76} z={66} thickness={11} />
        <path d={path(bevel(70, 6), 66, true)} fill="url(#surface-grid)" />
        <path
          d={path(bevel(47, 5), 67, true)}
          fill="none"
          stroke="#eea570"
          opacity=".7"
        />
        <Plate size={67} z={129} thickness={13} upper />
        <path d={path(bevel(63, 6), 129, true)} fill="url(#micro-lines)" />
        <g transform="matrix(.98 .48 -.98 .48 279 146)">
          <path
            d="M-34-30h68v60h-68z"
            fill="#563b2e"
            fillOpacity=".3"
            stroke="#e7b694"
            strokeWidth="1"
          />
          <g
            transform="translate(-23 -22) scale(1.35)"
            fill="#ffdec0"
            stroke="#72472f"
            strokeWidth=".6"
          >
            <path d="m2 11 15.6-8L34 11l-16.4 8.3L2 11Z" />
            <path d="m2 17.3 4.7-2.4 10.9 5.6 11.6-5.6 4.8 2.4-16.4 8.3L2 17.3Z" />
            <path d="m2 23.7 4.7-2.5 10.9 5.7 11.6-5.7 4.8 2.5L17.6 32 2 23.7Z" />
          </g>
        </g>
        <LayerLabel x={339} y={109} title="IDENTITY" right />
        <LayerLabel x={174} y={198} title="POLICY" />
        <LayerLabel x={391} y={250} title="TELEMETRY" right />
      </svg>
      <figcaption>
        <span>
          <i className="axis-symbol" />
          Layer topology
        </span>
        <span>Isometric view</span>
      </figcaption>
    </figure>
  );
}
