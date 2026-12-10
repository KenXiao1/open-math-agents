export const WINDOW = { first: "2026-11-26T20:50:47", latest: "2026-12-01T20:50:46.999" };
export const PROFILE = "lts.historical-timeline-read/1";
export type Mode = "retrospective" | "as-known";
export type Selection = { asOf: string; mode: Mode; observedBy?: string };
export type TimeRange = { lo: string | null; hi: string | null };
export type Source = { url: string; sha256: string | null };
export type Event = {
  id: string;
  kind: "pr-open" | "pr-revision" | "pr-landing" | "pr-closed" | "source-observation";
  pullRequest: number;
  target: string;
  description: string;
  eventTime: TimeRange;
  availability: TimeRange;
  observedAt: string;
  scopeRelation: "pre-window-context" | "in-window" | "window-start-uncertain";
  proofSha256: string | null;
  sources: Source[];
};
export type History = {
  profile: typeof PROFILE;
  window: { start: string; end: string };
  selection: Required<Selection>;
  coverage: {
    sourcePopulation: "partial";
    precedingFrontier: "missing";
    authoritativeOriginalReceipts: "unverified";
    historicalComparison: "held";
    valuation: null;
    selectedPullRequests: number;
    retainedObservations: number | null;
    totalWindowPopulation: null;
  };
  timeline: { start: string; end: string; chronology: "exact" | "interval" | "same-instant-no-priority-inference" | "overlapping-order-unresolved"; observations: Event[] }[];
  counts: { confirmed: number; preWindow: number; inWindow: number; undatedOrUnresolved: number };
  held: { id: string; reason: "occurrence-time-unresolved"; pullRequest: number; sources: Source[] }[];
  provenance: { cohort: string; sourceSha256: string; projectionSha256: string };
};

// datetime-local input omits the UTC marker and may drop zero seconds.
export function utcSelection(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?Z?$/.test(value)) return null;
  const local = value.replace(/Z$/, "");
  const [whole, fraction = ""] = local.split(".");
  const iso = `${whole.length === 16 ? `${whole}:00` : whole}.${fraction.padEnd(3, "0")}Z`;
  return Number.isFinite(Date.parse(iso)) && new Date(iso).toISOString() === iso ? iso : null;
}
