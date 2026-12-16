import Link from "next/link";
import { Brand } from "@/components/brand";

export default function NotFound() {
  return (
    <main id="main" className="not-found">
      <Brand />
      <span className="eyebrow">404</span>
      <h1>Page unavailable</h1>
      <p>This path is outside the demo workspace.</p>
      <Link className="button primary" href="/">
        Return home
      </Link>
    </main>
  );
}
