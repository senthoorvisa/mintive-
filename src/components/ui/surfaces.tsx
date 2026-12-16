import type { HTMLAttributes, ReactNode } from "react";

type SurfaceProps = HTMLAttributes<HTMLDivElement>;
function surface(style: string, { className = "", ...props }: SurfaceProps) {
  return <div className={style + " " + className} {...props} />;
}
export function GlassPanel(props: SurfaceProps) {
  return surface("ui-glass ui-panel", props);
}
export function GlassCard(props: SurfaceProps) {
  return surface("ui-glass ui-card", props);
}
export function DataCard(props: SurfaceProps) {
  return surface("ui-data ui-card", props);
}
export function MetricCard({
  label,
  value,
  detail,
}: {
  label: string;
  value: ReactNode;
  detail?: string;
}) {
  return (
    <DataCard>
      <dl>
        <dt className="ui-label">{label}</dt>
        <dd className="ui-display">{value}</dd>
      </dl>
      {detail && <p className="ui-meta">{detail}</p>}
    </DataCard>
  );
}
export function PageHeader({
  title,
  description,
  category,
}: {
  title: string;
  description?: string;
  category?: string;
}) {
  return (
    <header className="page-intro">
      {category && (
        <span className="eyebrow">
          <i />
          {category}
        </span>
      )}
      <h1>{title}</h1>
      {description && <p>{description}</p>}
    </header>
  );
}
export function SectionHeader({
  title,
  action,
}: {
  title: ReactNode;
  action?: ReactNode;
}) {
  return (
    <header className="ui-row">
      <h2 className="ui-section-title">{title}</h2>
      {action}
    </header>
  );
}
type Tone = "neutral" | "success" | "warning" | "danger" | "info";
export function StatusBadge({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: Tone;
}) {
  return (
    <span className="ui-badge" data-tone={tone}>
      {children}
    </span>
  );
}
export function RiskBadge({
  level,
}: {
  level: "low" | "medium" | "high" | "critical";
}) {
  return (
    <StatusBadge
      tone={
        { low: "info", medium: "warning", high: "danger", critical: "danger" }[
          level
        ] as Tone
      }
    >
      {level} risk
    </StatusBadge>
  );
}
export function Avatar({ name }: { name: string }) {
  return (
    <span role="img" aria-label={name} className="ui-avatar">
      {name
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((word) => word[0])
        .join("")
        .toUpperCase()}
    </span>
  );
}
export function AvatarStack({ names }: { names: readonly string[] }) {
  return (
    <span className="ui-avatars">
      {names.map((name, index) => (
        <Avatar key={index} name={name} />
      ))}
    </span>
  );
}
export function EmptyState({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="ui-empty">
      {children}
    </p>
  );
}
export function Skeleton({ label = "Loading" }: { label?: string }) {
  return <div role="status" aria-label={label} className="ui-skeleton" />;
}
export function ChartContainer({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <figure className="ui-data ui-panel">
      <figcaption className="ui-card-title">{title}</figcaption>
      {children}
    </figure>
  );
}
export function Timeline({
  children,
  label,
}: {
  children: ReactNode;
  label: string;
}) {
  return (
    <ol className="ui-timeline" aria-label={label}>
      {children}
    </ol>
  );
}
export function ActivityRow({
  time,
  children,
}: {
  time: string;
  children: ReactNode;
}) {
  return (
    <li>
      <time dateTime={time} className="ui-meta">
        {time}
      </time>
      <div>{children}</div>
    </li>
  );
}
export function DataTable({
  caption,
  headers,
  children,
}: {
  caption: string;
  headers: readonly string[];
  children: ReactNode;
}) {
  return (
    <div className="table-panel">
      <div
        className="table-scroll"
        role="region"
        aria-label={caption}
        tabIndex={0}
      >
        <table>
          <caption>{caption}</caption>
          <thead>
            <tr>
              {headers.map((h) => (
                <th key={h} scope="col">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>{children}</tbody>
        </table>
      </div>
    </div>
  );
}
