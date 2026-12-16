// A fixed cohort of synthetic requests. Each value is a successive subset.
export const requestFlow = [
  { label: "Received", count: 128 },
  { label: "Scoped", count: 96 },
  { label: "Reviewed", count: 64 },
  { label: "Recorded", count: 32 },
] as const;
