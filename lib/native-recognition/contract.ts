export type Scope = "contributor" | "problem" | "receipt";
export type State = "unavailable" | "stale" | "withdrawn" | "changed";
export type Amount = string;
export type Role = { handle: string; label: string };
export type Share = { beneficiary: string; amount: Amount };
export type FictionalAccrual = { amount: Amount; allocationComplete: boolean; allocation: Share[] };
export type Evidence = { label: string; url: string; version: string };
export type Support = {
  title: string;
  relation: "independent" | "alternative" | "prerequisite" | "reuse" | "unresolved";
  status: "checked" | "candidate" | "open" | "refuted";
  detail: string;
  evidence: Evidence;
  receipt?: string;
};
export type Change = {
  type: "allocation" | "valuation" | "attribution" | "support";
  date: string;
  reason: string;
  previous: Amount | null;
  current: Amount | null;
  delta: Amount | null;
  beneficiary: string | null;
  role: Role | null;
  evidence: Evidence | null;
};
export type RecordSummary = {
  id: string;
  title: string;
  occurrence: string;
  target: string;
  mathematicalSupport: string;
  recognition: "recognized" | "pending" | "ineligible" | "unknown";
  additionalBenefit: string | null;
  valuation: { state: "proposed" | "unpriced" | "posted"; amount: Amount | null; policy: string | null };
  attribution: Role[];
  allocationComplete: boolean;
  allocation: Share[];
  fictionalAccrual?: FictionalAccrual;
  accounting: "posted" | "unposted" | "unknown";
  evidence: Evidence | null;
  changes: Change[];
};
export type Read = { status: State } | {
  status: "current";
  fictional?: true;
  cutoff: string;
  expires: string;
  complete: boolean;
  records: RecordSummary[];
  support: Support[];
  next: string | null;
};

export const scopeKey = {
  contributor: /^[a-z0-9](?:[a-z0-9-]{0,38})$/,
  problem: /^[A-Za-z0-9_.'-]{1,300}$/,
  receipt: /^[a-z0-9][a-z0-9-]{0,63}$/,
} as const;
export const cursorShape = /^[A-Za-z0-9_~-]{1,256}$/;

/** Values stay in the exact representation supplied by accounting. */
export const formatAmount = (value: Amount | null) => value === null ? "Unavailable" : value.replace(/\/1$/, "");
