import { contributionPointsPreviewEnabled } from "@/lib/contribution-points-preview";
import { env } from "cloudflare:workers";
import { REPO_URL } from "@/lib/site";
import { boundedJSON } from "@/lib/native-recognition/bounded-json";
import { PROFILE, utcSelection, type History, type Source } from "@/lib/native-history/contract";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store, max-age=0", "X-Robots-Tag": "noindex" };
const unavailable = () => Response.json({ error: "historical-source-unavailable" }, { status: 503, headers });
const invalid = () => Response.json({ error: "invalid-historical-selection" }, { status: 400, headers });
const source = /^https:\/\/api\.github\.com\/repos\/lefttosolve2\/open-math-agents\//;
const digest = /^[a-f0-9]{64}$/;
const sourcePin = "44d5c953f32c5654eb521c5b198380b390e3f7ab358c6672d8f960f446ffabd7";
const windowStart = "2026-11-26T20:50:47Z", windowEnd = "2026-12-01T20:50:47Z";
const latestWindowTime = "2026-12-01T20:50:46.999Z";
const cohortCollectedAt = "2026-12-10T06:27:55.000Z";
const limit = 192_000;

function publicSources(items: Source[]) {
  if (!Array.isArray(items) || items.length > 12) throw new Error("Unbounded sources");
  return items.filter(({ url, sha256 }) => (url.startsWith(`${REPO_URL}/`) || source.test(url)) && (sha256 === null || digest.test(sha256)))
    .map(({ url, sha256 }) => ({ url, sha256 }));
}

export async function GET(request: Request) {
  if (!contributionPointsPreviewEnabled()) return new Response(null, { status: 404, headers });
  const input = new URL(request.url).searchParams;
  const query = new URLSearchParams();
  for (const [key, value] of input) {
    if (query.has(key)) return invalid();
    if (key === "mode") {
      if (value !== "as-known" && value !== "retrospective") return invalid();
      query.set(key, value);
    } else if (key === "asOf" || key === "observedBy") {
      const time = utcSelection(value);
      if (!time) return invalid();
      query.set(key, time);
    } else return invalid();
  }
  try {
    const binding = (env as unknown as { NATIVE_HISTORICAL_READ?: { fetch: typeof fetch } }).NATIVE_HISTORICAL_READ;
    if (!binding) return unavailable();
    const response = await binding.fetch(`https://history.internal/v1/timeline?${query}`, {
      method: "GET", cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(4000), headers: { Accept: "application/json" },
    });
    if (response.status === 400) return invalid();
    if (!response.ok || !(response.headers.get("content-type") ?? "").startsWith("application/json")) return unavailable();
    const history = await boundedJSON(response, limit) as History;
    const { window, selection, coverage, counts, timeline, held, provenance } = history;
    const mode = query.get("mode") ?? "retrospective";
    const asOf = query.get("asOf") ?? latestWindowTime;
    const observedBy = query.get("observedBy") ?? (mode === "as-known" ? asOf : cohortCollectedAt);
    const cohortObserved = mode === "retrospective" && observedBy >= cohortCollectedAt;
    if (history.profile !== PROFILE || window.start !== windowStart || window.end !== windowEnd ||
      Date.parse(asOf) < Date.parse(windowStart) || Date.parse(asOf) >= Date.parse(windowEnd) ||
      coverage.valuation !== null || coverage.historicalComparison !== "held" || coverage.sourcePopulation !== "partial" ||
      coverage.precedingFrontier !== "missing" || coverage.authoritativeOriginalReceipts !== "unverified" ||
      coverage.selectedPullRequests !== 8 || coverage.totalWindowPopulation !== null || coverage.retainedObservations !== (cohortObserved ? 50 : null) ||
      selection.mode !== mode || utcSelection(selection.asOf) !== asOf || utcSelection(selection.observedBy) !== observedBy ||
      !Array.isArray(timeline) || !Array.isArray(held) || timeline.length > 60 || held.length > 16 ||
      provenance.cohort !== "public-github-pr-1-through-8" || provenance.sourceSha256 !== sourcePin || !digest.test(provenance.projectionSha256)) return unavailable();
    if (!cohortObserved && (timeline.length || held.length || Object.values(counts).some(count => count !== 0))) return unavailable();
    return Response.json({
      profile: PROFILE,
      window: { start: window.start, end: window.end },
      selection: { asOf: selection.asOf, mode: selection.mode, observedBy: selection.observedBy },
      coverage: {
        sourcePopulation: coverage.sourcePopulation, precedingFrontier: coverage.precedingFrontier,
        authoritativeOriginalReceipts: coverage.authoritativeOriginalReceipts, historicalComparison: coverage.historicalComparison, valuation: null,
        selectedPullRequests: coverage.selectedPullRequests, retainedObservations: coverage.retainedObservations, totalWindowPopulation: null,
      },
      counts: { confirmed: counts.confirmed, preWindow: counts.preWindow, inWindow: counts.inWindow, undatedOrUnresolved: counts.undatedOrUnresolved },
      timeline: timeline.map(({ start, end, chronology, observations }) => ({ start, end, chronology, observations: observations.map((row) => ({
        id: row.id, kind: row.kind, pullRequest: row.pullRequest, target: row.target, description: row.description,
        eventTime: { lo: row.eventTime.lo, hi: row.eventTime.hi }, availability: { lo: row.availability.lo, hi: row.availability.hi }, observedAt: row.observedAt,
        scopeRelation: row.scopeRelation, proofSha256: row.proofSha256, sources: publicSources(row.sources),
      })) })),
      held: held.map(({ id, reason, pullRequest, sources }) => ({ id, reason, pullRequest, sources: publicSources(sources) })),
      provenance: { cohort: provenance.cohort, sourceSha256: provenance.sourceSha256, projectionSha256: provenance.projectionSha256 },
    }, { headers });
  } catch {
    return unavailable();
  }
}
