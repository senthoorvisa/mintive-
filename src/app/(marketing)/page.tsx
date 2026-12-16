import Link from "next/link";
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  Database,
  LockKeyholeOpen,
} from "lucide-react";
import { WorkspacePreview } from "@/components/marketing/workspace-preview";
import { ModuleCard } from "@/components/module-card";
import { modules } from "@/lib/routes";

export default function HomePage() {
  return (
    <main id="main">
      <section className="hero">
        <div className="container hero-grid">
          <div className="hero-copy">
            <span className="hero-kicker">
              <i />
              Agent governance platform
            </span>
            <h1>
              Your agents,
              <br />
              <em>under control.</em>
            </h1>
            <p>
              Explore identity, access, and observability for AI agents in one
              local governance workspace.
            </p>
            <div className="hero-actions">
              <Link className="button primary" href="/app">
                Launch demo <ArrowUpRight size={17} />
              </Link>
              <a className="button secondary" href="#modules">
                Explore modules <ArrowDown size={16} />
              </a>
            </div>
            <div className="hero-notes">
              <span>
                <Database size={13} />
                Synthetic data
              </span>
              <i />
              <span>
                <LockKeyholeOpen size={14} />
                No sign-in required
              </span>
            </div>
          </div>
          <WorkspacePreview />
        </div>
      </section>
      <section
        className="catalog-section"
        id="modules"
        aria-labelledby="catalog-heading"
      >
        <div className="container">
          <div className="section-intro">
            <div>
              <span className="eyebrow">
                <i />
                Platform modules
              </span>
              <h2 id="catalog-heading">Explore the control plane</h2>
            </div>
            <Link className="text-link" href="/docs">
              Documentation <ArrowRight size={15} />
            </Link>
          </div>
          <div className="module-grid">
            {modules.map((m) => (
              <ModuleCard key={m.key} module={m} />
            ))}
          </div>
        </div>
      </section>
    </main>
  );
}
