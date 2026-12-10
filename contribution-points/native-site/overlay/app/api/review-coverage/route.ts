import { contributionPointsPreviewEnabled } from "@/lib/contribution-points-preview";
import { env } from "cloudflare:workers";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store, max-age=0", "X-Robots-Tag": "noindex" };
const laneIds = ["tree", "reports", "ordinary", "targeted-v11", "d25-file", "d25-prmerge", "d25-queue", "d25-site", "d25-sweeper", "d25-verdict", "d25-worker"];
const timeKeys = ["firstReportedEventAt", "lastReportedEventAt", "latestArchivedKnownAt"] as const;
const count = (value: unknown) => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const isUtc = (value: unknown) => typeof value === "string" && /^20\d\d-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?Z$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 19) === value.slice(0, 19);
const nullableUtc = (value: unknown) => value === null || isUtc(value);
function orderedUtc(value: string) {
  const [whole, fraction = ""] = value.slice(0, -1).split(".");
  return `${whole}.${fraction.padEnd(6, "0")}Z`;
}
function laneClock(lanes: Lane[], key: typeof timeKeys[number], earliest = false) {
  const dates = lanes.flatMap(lane => lane[key] === null ? [] : [orderedUtc(lane[key])]).sort();
  return earliest ? dates[0] : dates.at(-1);
}
const open = () => Response.json({ status: "unavailable" }, { status: 503, headers });
type Lane = { id: string; coverageStatus: string; pages: number; observations: number; datedObservations: number; undatedObservations: number;
  firstReportedEventAt: string | null; lastReportedEventAt: string | null; latestArchivedKnownAt: string | null; contiguousCoverageThrough: null };
type Manifest = { schema: string; nonposting: boolean; coverageStatus: string; contiguousCoverageThrough: unknown;
  lastSuccessfulGenuineRefreshAt: unknown; scoringCompleteThrough: unknown; accountingCompleteThrough: unknown;
  archive: { uniqueObservationIds: number; documentaryGroups: number; linkedPrNumbers: number; sourceLanes: number;
    documentaryConfigurationAt: string } & Omit<Lane, "id" | "coverageStatus" | "contiguousCoverageThrough">; lanes: Lane[];
  fixedCohort: { selectedPrs: number; observations: number; windowStartInclusive: string; windowEndExclusive: string;
    lastSelectableEventAt: string; retrospectiveCollectedAt: string; strictAsKnownAdmitted: number };
  reviewData?: ReviewData;
};
type ReviewData = { revision: string; freshness: string; preferredRefreshHours: number; staleAfterHours: number;
  policy: { candidate: string; challenger: string; applied: boolean };
  populations: { rateFreeComparisons: number; heldResearchComparisons: number; conditionalDiagnosticFindings: number; pricedContributions: number } };

function verifiedReviewData(data: ReviewData) {
  const { revision, freshness, preferredRefreshHours, staleAfterHours, policy, populations } = data;
  const { candidate, challenger, applied } = policy;
  const { rateFreeComparisons, heldResearchComparisons, conditionalDiagnosticFindings, pricedContributions } = populations;
  if (typeof revision !== "string" || !/^[a-f0-9]{64}$/.test(revision) || freshness !== "unestablished" || preferredRefreshHours !== 6 || staleAfterHours !== 24 ||
    candidate !== "category-additive-marginal-v2" || challenger !== "category-nonlinear-challenger-v2" || applied !== false ||
    ![rateFreeComparisons, heldResearchComparisons, conditionalDiagnosticFindings].every(count) || pricedContributions !== 0) {
    throw new Error("Unverified review data");
  }
  return { revision, freshness, preferredRefreshHours, staleAfterHours, policy: { candidate, challenger, applied },
    populations: { rateFreeComparisons, heldResearchComparisons, conditionalDiagnosticFindings, pricedContributions } };
}

async function readPinnedCoverage(response: Response, commitment: string) {
  const reader = response.body?.getReader();
  if (!reader) throw new Error("Unavailable historical coverage body");
  const bytes = new Uint8Array(32768);
  let length = 0;
  try {
    for (;;) {
      const {done, value} = await reader.read();
      if (done) break;
      if (length + value.byteLength > bytes.byteLength) throw new Error("Historical coverage exceeds its bound");
      bytes.set(value, length);
      length += value.byteLength;
    }
  } finally { await reader.cancel().catch(() => undefined); }
  const content = bytes.subarray(0, length);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", content));
  const actual = [...digest].map(byte => byte.toString(16).padStart(2, "0")).join("");
  if (actual !== commitment) throw new Error("Historical coverage commitment mismatch");
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(content)) as Manifest;
}

export async function GET(request: Request) {
  if (!contributionPointsPreviewEnabled()) return new Response(null, { status: 404, headers });
  if (new URL(request.url).search) return Response.json({ status: "unavailable" }, { status: 400, headers });
  try {
    const binding = (env as unknown as { NATIVE_HISTORICAL_READ?: { fetch: typeof fetch } }).NATIVE_HISTORICAL_READ;
    if (!binding) return open();
    const response = await binding.fetch("https://history.internal/v1/review-coverage", {
      method: "GET", cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(2500),
    });
    const commitment = response.headers.get("X-LTS-Coverage-SHA256");
    if (!response.ok || !commitment || !/^[a-f0-9]{64}$/.test(commitment)) return open();
    const data = await readPinnedCoverage(response, commitment);
    if (data.schema !== "lts-historical-coverage/1" || data.nonposting !== true || data.coverageStatus !== "partial" ||
      [data.contiguousCoverageThrough, data.lastSuccessfulGenuineRefreshAt, data.scoringCompleteThrough, data.accountingCompleteThrough].some(x => x !== null) ||
      !Array.isArray(data.lanes) || data.lanes.length !== laneIds.length) return open();
    const a = data.archive, f = data.fixedCohort;
    if (![a.pages, a.observations, a.uniqueObservationIds, a.documentaryGroups, a.linkedPrNumbers, a.datedObservations, a.undatedObservations, a.sourceLanes].every(count) ||
      a.sourceLanes !== laneIds.length || a.observations !== a.datedObservations + a.undatedObservations || a.uniqueObservationIds > a.observations ||
      !timeKeys.every(key => isUtc(a[key])) || !isUtc(a.documentaryConfigurationAt) ||
      f.selectedPrs !== 8 || f.observations !== 50 || f.strictAsKnownAdmitted !== 0 || f.windowEndExclusive !== "2026-12-01T20:50:47Z" ||
      ![f.windowStartInclusive, f.lastSelectableEventAt, f.retrospectiveCollectedAt].every(isUtc)) return open();
    const seen = new Set<string>();
    const lanes = data.lanes.map(lane => {
      if (!laneIds.includes(lane.id) || seen.has(lane.id) || lane.coverageStatus !== "partial" || lane.contiguousCoverageThrough !== null ||
        ![lane.pages, lane.observations, lane.datedObservations, lane.undatedObservations].every(count) ||
        lane.observations !== lane.datedObservations + lane.undatedObservations || !timeKeys.every(key => nullableUtc(lane[key]))) throw new Error("Unverified coverage lane");
      const { firstReportedEventAt: first, lastReportedEventAt: last } = lane;
      if (lane.datedObservations === 0 ? first !== null || last !== null :
        first === null || last === null || orderedUtc(first) > orderedUtc(last)) throw new Error("Unverified lane event range");
      seen.add(lane.id);
      return { id: lane.id, pages: lane.pages, observations: lane.observations, datedObservations: lane.datedObservations, undatedObservations: lane.undatedObservations,
        firstReportedEventAt: lane.firstReportedEventAt, lastReportedEventAt: lane.lastReportedEventAt, latestArchivedKnownAt: lane.latestArchivedKnownAt };
    });
    if (lanes.reduce((sum, lane) => sum + lane.pages, 0) !== a.pages ||
      lanes.reduce((sum, lane) => sum + lane.observations, 0) !== a.observations ||
      lanes.reduce((sum, lane) => sum + lane.datedObservations, 0) !== a.datedObservations ||
      laneClock(data.lanes, "firstReportedEventAt", true) !== orderedUtc(a.firstReportedEventAt!) ||
      laneClock(data.lanes, "lastReportedEventAt") !== orderedUtc(a.lastReportedEventAt!) ||
      laneClock(data.lanes, "latestArchivedKnownAt") !== orderedUtc(a.latestArchivedKnownAt!)) return open();
    return Response.json({ status: "partial", commitment, nonposting: true, pages: a.pages, observations: a.observations, uniqueObservationIds: a.uniqueObservationIds,
      documentaryGroups: a.documentaryGroups, linkedPrNumbers: a.linkedPrNumbers, archiveLatestReportedEvent: a.lastReportedEventAt,
      archivedObservationsStale: Date.now() - Date.parse(a.lastReportedEventAt!) >= 86_400_000,
      fixedReplayEndExclusive: f.windowEndExclusive, historicalCollection: f.retrospectiveCollectedAt, lanes,
      contiguousCoverageThrough: null, lastSuccessfulGenuineRefreshAt: null, scoringCompleteThrough: null, accountingCompleteThrough: null,
      ...(data.reviewData === undefined ? {} : { reviewData: verifiedReviewData(data.reviewData) }) }, { headers });
  } catch { return open(); }
}
