import { notFound } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, ArrowRight, ArrowUpRight } from "lucide-react";
import { modules, publicRoutes } from "@/lib/routes";
import { ModuleCard } from "@/components/module-card";
import { ModuleIcon } from "@/components/module-icon";

export const dynamicParams = false;
export function generateStaticParams() {
  return publicRoutes
    .filter((r) => r.path !== "/")
    .map((r) => ({ slug: r.path.slice(1) }));
}
type Props = { params: Promise<{ slug: string }> };
async function getEntry(props: Props) {
  const { slug } = await props.params;
  return publicRoutes.find((r) => r.path === `/${slug}`) ?? notFound();
}
export async function generateMetadata(props: Props) {
  const r = await getEntry(props);
  return { title: r.title, description: r.description };
}

export default async function PublicPage(props: Props) {
  const entry = await getEntry(props);
  const mod = entry.module;
  return (
    <main id="main">
      <section className="subhero">
        <div className="container">
          <Link className="back-link" href="/">
            <ArrowLeft size={14} />
            Platform home
          </Link>
          <div className="subhero-inner">
            <div>
              <span className="hero-kicker">
                <i />
                {mod?.category ?? "Tracefold"}
              </span>
              <h1>{entry.title}</h1>
              <p>{entry.description}</p>
              <Link className="button primary" href="/app">
                Launch demo <ArrowUpRight size={16} />
              </Link>
            </div>
            {mod && (
              <div className="subhero-glyph">
                <ModuleIcon name={mod.key} size={76} />
              </div>
            )}
          </div>
        </div>
      </section>
      <section className="catalog-section">
        <div className="container">
          {mod ? (
            <>
              <span className="eyebrow">
                <i />
                Local demo
              </span>
              <h2>Inside {mod.title}</h2>
              <div className="link-grid">
                {[
                  { slug: "", title: "Overview", description: mod.description },
                  ...mod.children,
                ].map((c) => (
                  <Link
                    className="detail-link"
                    key={c.slug}
                    href={`/app/${mod.key}${c.slug ? "/" + c.slug : ""}`}
                  >
                    <span>
                      <strong>{c.title}</strong>
                      <small>{c.description}</small>
                    </span>
                    <ArrowRight size={17} />
                  </Link>
                ))}
              </div>
            </>
          ) : (
            <>
              <span className="eyebrow">
                <i />
                Workspace guide
              </span>
              <h2>Explore the modules</h2>
              <div className="module-grid">
                {modules.map((m) => (
                  <ModuleCard module={m} key={m.key} />
                ))}
              </div>
            </>
          )}
        </div>
      </section>
    </main>
  );
}
