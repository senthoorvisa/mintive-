# Tracefold project rules

Read docs/product-spec.md, docs/routes.md, docs/design-system.md and docs/competitive-benchmark.md before changing product scope. The first milestone is the shell and route scaffold. Implement feature workflows only when a subsequent task asks for them.

## Product boundary

- Keep the MVP unauthenticated, local and demo-first. Every public launch CTA opens /app directly.
- Generate deterministic synthetic records. Mark simulated events, judgments, costs and connections visibly. Store only harmless demo preferences or records locally.
- Exclude real credentials, SSO, SCIM, M2M token issuance, provider proxying, MCP interception, secret stores, SIEM delivery, production DLP, chat bots and hosted agent execution. Never ask for API keys. Never present a simulated judgment as evidence of protection.
- Use the supplied competitive research to understand problems. Write original code and copy, draw original assets, and design independent layouts and navigation. Exclude competitor branding, catalog data, screenshots and customer-story pages.

## Code and design

- Use Next.js App Router, strict TypeScript and Tailwind. Separate the public route group from the /app layout. Use React Server Components by default. Isolate interactions in small client components.
- Use the typed route catalog for navigation and static parameters. Unknown paths must return HTTP 404.
- Place domain types in src/types, seeded data in src/lib/demo-data and transport-independent repository contracts in src/lib/repositories. Keep business logic out of components. Validate persisted inputs with Zod and handle storage failures.
- Prefer accessible HTML or Radix primitives, Lucide icons and local fonts. Use Motion for intentional transitions and Recharts for future analytics. Never render unsafe HTML.
- Follow the design-system tokens, visible focus, keyboard operation, responsive layouts, reduced motion and explicit status labels. Reserve translucent glass for low-density surfaces. Use sufficiently opaque tables and strong contrast for findings.
- Keep dependencies and components small. Preserve existing callers. Update the route reference when navigation changes.
- Run lint, typecheck, Vitest, production build and Playwright before delivering changes to the scaffold. Keep lockfiles in source control.
