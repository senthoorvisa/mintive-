import { ScrollMotion } from "@/components/scroll-motion";
import type { Metadata } from "next";
import "@fontsource-variable/geist";
import "@/styles/globals.css";
import { AppearanceProvider } from "@/components/glass/appearance";

export const metadata: Metadata = {
  title: {
    default: "Tracefold — Agent governance",
    template: "%s · Tracefold",
  },
  description:
    "Explore a local demo of tool governance, model policies, agent identity, and observability.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-canvas font-sans text-ink antialiased">
        <a className="skip-link" href="#main">
          Skip to content
        </a>
        <AppearanceProvider>
          <ScrollMotion />
          {children}
        </AppearanceProvider>
      </body>
    </html>
  );
}
