import Link from "next/link";
import { PublicNavigation } from "@/components/marketing/public-navigation";
import { Brand } from "@/components/brand";

export default function MarketingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="marketing-shell">
      <PublicNavigation />
      {children}
      <footer className="public-footer">
        <div className="container footer-inner">
          <Brand />
          <nav aria-label="Footer">
            <Link href="/about">About</Link>
            <Link href="/contact">Contact</Link>
            <Link href="/resources">Resources</Link>
            <Link href="/docs">Documentation</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
