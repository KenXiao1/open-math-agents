/**
 * The prefilled X post for a solved problem: one or two plain sentences saying what was settled and why it can matter
 * to people. Order: a hand-written post (content/share.json), else the "why it matters" line of content/impact.json,
 * else a sentence built from the problem's field. The field sentences describe the field, never this one result, so
 * the post does not claim an impact the result does not have.
 */
import IMPACT from "@/content/impact.json";
import SHARE from "@/content/share.json";
import { outcomeBadge, type Outcome } from "@/lib/outcome";

/** X counts any link as 23 characters; keep text + space + link within 280. */
export const X_TEXT_MAX = 256;

const WHY = new Map<string, string>(IMPACT.groups.flatMap((g) => g.items.map((it) => [it.id, it.why] as [string, string])));
const CURATED = SHARE.items as Record<string, string>;

/** First match wins; patterns are tested against the problem's fields, then its source. */
const BY_FIELD: [RegExp, string][] = [
  [/OEIS/, "Scientists look up OEIS sequences when a list of numbers turns up in their data; a proved formula makes that match certain."],
  [/Number Theory|Field Theory/, "It adds to number theory, the mathematics behind the encryption that protects payments and messages."],
  [/Quantum/, "It adds to the mathematics of quantum physics, which quantum computers and quantum cryptography are built on."],
  [/Information|Computer Science|Logic/, "It adds to the theory of what computers, codes and networks can and cannot do."],
  [/Game Theory/, "It adds to game theory, which shapes auctions, markets and how platforms match people."],
  [/Combinatorics|Order|Lattices/, "It adds to combinatorics, the mathematics of networks, scheduling and algorithms."],
  [/Probability|Measure|Dynamical/, "It adds to probability and dynamics, the mathematics behind statistics, climate models and machine learning."],
  [/Geometry|Manifolds|Topolog/, "It adds to geometry, which underlies computer graphics, robotics, mapping and chip design."],
  [/Optics|Mechanics|PDE|Operator|Functional|Harmonic|Potential|Variations|Global Analysis/, "It adds to analysis, the language of physics, signal processing and engineering."],
  [/Algebra|Group|Rings|Linear|K-Theory|Category/, "It adds to algebra, the toolkit behind error-correcting codes, cryptography and the symmetries of physics."],
  [/Analysis|Functions|Approximation|Series|Special/, "It adds to analysis, the mathematics behind numerical simulation and machine learning."],
];
const DEFAULT_WHY = "Lean checked every step, so anyone can build on it without having to trust anyone.";

function impactLine(id: string, fields: readonly string[], source: string): string {
  const why = WHY.get(id);
  if (why) return why;
  for (const [re, line] of BY_FIELD) if (fields.some((f) => re.test(f)) || re.test(source)) return line;
  return DEFAULT_WHY;
}

function clip(s: string, n: number) {
  const a = Array.from(s);
  return a.length > n ? a.slice(0, Math.max(1, n - 1)).join("").trimEnd() + "…" : s;
}

export type ShareInput = {
  id: string;
  title: string;
  fields?: readonly string[];
  source?: string;
  outcome: Outcome;
  polarity?: string | null;
  handle?: string | null;
};

/** The post text (the link is added by the X intent). Always at most X_TEXT_MAX characters. */
export function shareText(x: ShareInput): string {
  const curated = CURATED[x.id];
  if (curated && x.outcome === "open" && x.polarity !== "disproof") return clip(curated, X_TEXT_MAX);
  const disproof = x.polarity === "disproof";
  const by = x.handle ? `recorded for @${x.handle}` : "checked by Lean";
  const status = {
    open: disproof ? "Open mathematical problem refuted" : "Open mathematical problem solved",
    pending: "Lean result accepted, statement review pending",
    misstated: "Lean result for a mis-stated formal version",
    known: "Known result formalized in Lean",
    warmup: "Lean warm-up completed",
    step: outcomeBadge(null, x.polarity),
  }[x.outcome];
  const lead = `${status}, ${by}`;
  if (x.outcome !== "open") return clip(`${lead}: “${x.title}”.`, X_TEXT_MAX);
  const why = impactLine(x.id, x.fields ?? [], x.source ?? "");
  const title = x.title.replace(/\s+/g, " ").trim();
  // Keep the impact line whole; shorten the title to fit, and drop the impact line only if even a short title does not fit.
  const room = X_TEXT_MAX - lead.length - why.length - 6; // ": “", "”. " and a space
  if (room >= 24) return `${lead}: “${clip(title, room)}”. ${why}`;
  return clip(`${lead}: “${title}”.`, X_TEXT_MAX);
}
