import { requestFlow } from "@/lib/demo-data/request-flow";

export function RequestFlow() {
  const points = requestFlow.map((stage, index) => ({
    x: index * 200,
    radius: (62 * stage.count) / requestFlow[0].count,
  }));
  function ribbon(scale: number) {
    const edge = (direction: number) =>
      points.map(({ x, radius }) => [x, 68 + direction * radius * scale]);
    const upper = edge(-1);
    const lower = edge(1).reverse();
    function curve(points: number[][]) {
      return points
        .slice(1)
        .map(([x, y], i) => {
          const [lastX, lastY] = points[i];
          const mid = (x + lastX) / 2;
          return `C${mid},${lastY} ${mid},${y} ${x},${y}`;
        })
        .join(" ");
    }
    return `M${upper[0]} ${curve(upper)} L${lower[0]} ${curve(lower)} Z`;
  }
  return (
    <figure className="flow-panel">
      <figcaption>
        <strong>Request flow</strong>
        <span>Simulated activity</span>
      </figcaption>
      <div className="flow-labels">
        {requestFlow.map((s) => (
          <span key={s.label}>{s.label}</span>
        ))}
      </div>
      <svg viewBox="0 0 600 136" preserveAspectRatio="none" aria-hidden="true">
        {[1, 0.82, 0.62, 0.42].map((scale, i) => (
          <path
            key={scale}
            d={ribbon(scale)}
            fill={["#c0eaf1", "#91d3ef", "#69b9ec", "#398edb"][i]}
          />
        ))}
      </svg>
      <div className="flow-counts">
        {requestFlow.map((s) => (
          <span key={s.label} aria-label={s.count + " " + s.label}>
            {s.count}
          </span>
        ))}
      </div>
    </figure>
  );
}
