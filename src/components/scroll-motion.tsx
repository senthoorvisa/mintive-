"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

export function ScrollMotion() {
  const pathname = usePathname();
  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (preference.matches || !("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        if (!preference.matches)
          entry.target.animate(
            [
              { opacity: 0.55, transform: "translateY(12px)" },
              { opacity: 1, transform: "translateY(0)" },
            ],
            { duration: 360, easing: "cubic-bezier(.22,1,.36,1)" },
          );
        observer.unobserve(entry.target);
      }
    });
    document
      .querySelectorAll(
        ".module-card, .section-intro, .detail-link, .flow-layout, .table-panel, .preview-surface, .settings-panel, .hero-copy, .hero-preview",
      )
      .forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [pathname]);
  return null;
}
